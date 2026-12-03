// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// ══════════════════════════ EMPLACEMENTS DMX (télécommande) ══════════════════════════
// Maquette « Emplacements DMX » (pools d'effets et de médias appelés par la
// console, docs/DMX.md § 2 « Étendu 18 » et § 7).
//
// Effets enregistrés : « Enregistrer pour le DMX » fige l'effet réglé (effet,
// direction, tous ses paramètres) dans un emplacement numéroté 1 à 255 :
// COPIE figée, une retouche de l'effet ou d'une mémoire ne change pas un cue.
// Vitesse figée par défaut ; « Canal Vitesse » par emplacement : le canal 11
// reprend la main. La console l'appelle par le canal 17 de l'Étendu 18
// (valeur = n°). Le n° est stable : supprimer le 16 ne décale jamais le 17.
//   localStorage FX_SLOTS_KEY : { v: 1, list: [{ n, name, effect, params, speed }] }
//
// Médias : chaque média du pool porte un n° DMX (1 à 255, ou aucun),
// INDÉPENDANT de l'ordre du pool. Un média ajouté prend le n° qu'avait un
// média de même nom et de même type (le pool ne vit qu'en mémoire : un
// rechargement le vide), sinon le premier n° libre — pour un pool neuf, c'est
// sa position, comme avant. Table persistée (n° → nom, type) :
//   localStorage DMX_MEDIA_KEY : { v: 1, list: [{ n, name, kind }] }
// Un n° de la table sans média dans le pool reste réservé (« absent ») tant
// qu'on ne le libère pas.
//
// Synchronisation :
//   • passerelle (86-dmx-gateway.js) : engine.setSlots({ effects, media }),
//     n° de média → position dans le pool ; un n° libre ne change rien ;
//   • écrans : 'dmx:slots' (packages/dmx slotMessages), la page de 32 n°
//     d'un emplacement modifié envoyée à tous, et les pages non vides à un
//     écran qui revient (sendPoolOrder → 24-resync.js, 93-offline.js). Une
//     page périmée sur un écran est sans risque : la passerelle n'appelle
//     jamais un n° libre.
const FX_SLOTS_KEY = 'setremote-fx-slots-v1';
const DMX_MEDIA_KEY = 'setremote-dmx-media-v1';
const FX_SLOT_MAX = 255;          // = SRDMX.SAVED_EFFECT_ITEMS (canal 17)
const MEDIA_DMX_MAX = 255;        // = SRDMX.MEDIA_NUMBERS (canal 18)
const MEDIA_DMX_E16 = 25;         // n° joignables par le canal 12 (Étendu 16 et 18)
const FX_SLOT_NAME_MAX = 40;
const FX_SLOT_SPEEDS = ['fixed', 'channel'];
// Paramètres d'un effet (schéma EFFECT_PARAMS du paquet protocole)
const _FXS_PARAM_KEYS = ['speed', 'intensity', 'chaos', 'drift', 'count', 'dir', 'shape', 'mode', 'invert', 'width', 'wing', 'rot', 'lead', 'smooth', 'fade', 'color1', 'color2', 'blocks'];
const _FXS_ENUMS = { dir: ['h', 'v', 'd', 'out', 'in'], shape: ['band', 'circle', 'diamond'], mode: ['loop', 'bounce'] };

let fxSlots = [];                 // [{ n, name, effect, params, speed }] triés par n°
let dmxMediaTable = new Map();    // n° → { name, kind }

const _fxsLine = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// ── Validation (stockage local, projet .rem) ──
function fxSlotParams(name, p) {
  const src = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  const m = clampOutgoing({ type: 'effect', params: JSON.parse(JSON.stringify(src)) }); // bornes du protocole (22-protocol.js)
  const out = {};
  for (const k of _FXS_PARAM_KEYS) {
    const v = m.params[k];
    if (v === undefined) continue;
    if (_FXS_ENUMS[k]) { if (_FXS_ENUMS[k].includes(v)) out[k] = v; }
    else if (k === 'invert') { if (typeof v === 'boolean') out[k] = v; }
    else if (k === 'color1' || k === 'color2') { if (_P.hex(v)) out[k] = v.toLowerCase(); }
    else if (k === 'blocks') { if (Array.isArray(v) && v.length) out[k] = v.map((x) => x.toLowerCase()); }
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}
function fxSlotSanitize(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.n) || e.n < 1 || e.n > FX_SLOT_MAX) return null;
  if (typeof e.effect !== 'string' || !Object.prototype.hasOwnProperty.call(EFFECT_CONFIG, e.effect)) return null;
  return {
    n: e.n, name: _fxsLine(e.name, FX_SLOT_NAME_MAX) || EFFECT_CONFIG[e.effect].name,
    effect: e.effect, params: fxSlotParams(e.effect, e.params), speed: FX_SLOT_SPEEDS.includes(e.speed) ? e.speed : 'fixed',
  };
}
function fxSlotsSanitize(list) {
  const seen = new Set(), out = [];
  for (const e of Array.isArray(list) ? list : []) {
    const s = fxSlotSanitize(e);
    if (!s || seen.has(s.n)) continue;
    seen.add(s.n); out.push(s);
  }
  return out.sort((a, b) => a.n - b.n);
}
function dmxMediaSanitize(list) {
  const t = new Map();
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || !Number.isInteger(e.n) || e.n < 1 || e.n > MEDIA_DMX_MAX || t.has(e.n)) continue;
    const name = _fxsLine(e.name, 120);
    if (!name) continue;
    t.set(e.n, { name, kind: e.kind === 'vid' ? 'vid' : 'img' });
  }
  return t;
}

// ── Persistance ──
function loadDmxSlots() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(FX_SLOTS_KEY)); } catch (_) { o = null; }
  fxSlots = fxSlotsSanitize(o && o.list);
  try { o = JSON.parse(localStorage.getItem(DMX_MEDIA_KEY)); } catch (_) { o = null; }
  dmxMediaTable = dmxMediaSanitize(o && o.list);
}
function _fxSlotsPersist() {
  try { localStorage.setItem(FX_SLOTS_KEY, JSON.stringify({ v: 1, list: fxSlots })); } catch (_) {}
}
function _dmxMediaPersist() {
  const list = [...dmxMediaTable.entries()].sort((a, b) => a[0] - b[0]).map(([n, e]) => ({ n, name: e.name, kind: e.kind }));
  try { localStorage.setItem(DMX_MEDIA_KEY, JSON.stringify({ v: 1, list })); } catch (_) {}
}

// ══════════ Effets enregistrés ══════════
function fxSlotGet(n) { return fxSlots.find((s) => s.n === n) || null; }
function fxSlotFirstFree() {
  for (let n = 1; n <= FX_SLOT_MAX; n++) if (!fxSlotGet(n)) return n;
  return 0;
}
// Effet réglé en ce moment (onglet Effets) : copie de ses réglages
function fxSlotCurrent() {
  if (!activeScreenEffect || !EFFECT_CONFIG[activeScreenEffect]) return null;
  return { effect: activeScreenEffect, params: fxSlotParams(activeScreenEffect, buildEffectParams()) };
}
// Enregistre l'effet réglé en n° n (nouveau ou remplacé) ; name vide : nom de l'effet
function fxSlotSave(n, name, speed) {
  const cur = fxSlotCurrent();
  if (!cur || !Number.isInteger(n) || n < 1 || n > FX_SLOT_MAX) return null;
  const old = fxSlotGet(n);
  const s = fxSlotSanitize({ n, name: name == null && old ? old.name : name, effect: cur.effect, params: cur.params, speed: speed || (old ? old.speed : 'fixed') });
  fxSlots = fxSlots.filter((x) => x.n !== n).concat([s]).sort((a, b) => a.n - b.n);
  _fxSlotsPersist();
  dmxSlotsChanged([n]);
  return s;
}
function fxSlotRename(n, name) {
  const s = fxSlotGet(n);
  if (!s) return false;
  s.name = _fxsLine(name, FX_SLOT_NAME_MAX) || EFFECT_CONFIG[s.effect].name;
  _fxSlotsPersist();
  dmxSlotsChanged([]); // le nom ne part pas aux écrans
  return true;
}
function fxSlotSetSpeed(n, speed) {
  const s = fxSlotGet(n);
  if (!s || !FX_SLOT_SPEEDS.includes(speed)) return false;
  s.speed = speed;
  _fxSlotsPersist();
  dmxSlotsChanged([n]);
  return true;
}
function fxSlotDelete(n) {
  if (!fxSlotGet(n)) return false;
  fxSlots = fxSlots.filter((s) => s.n !== n);
  _fxSlotsPersist();
  dmxSlotsChanged([n]);
  return true;
}
// Remplace tous les emplacements (import de projet)
function fxSlotsReplaceAll(list) {
  fxSlots = fxSlotsSanitize(list);
  _fxSlotsPersist();
}
// ▶ Tester : rejoue l'emplacement sur la cible, comme un rappel de mémoire
function fxSlotTest(n, acked) {
  const s = fxSlotGet(n);
  if (!s) return;
  if (!acked && activeScreenEffect !== s.effect && needsFlashWarning('effect', s.effect)) {
    openFlashWarning(() => fxSlotTest(n, true));
    return;
  }
  if (activeScreenEffect !== s.effect) { activeScreenEffect = null; selectEffect(s.effect, true); }
  loadEffectParamsToUI(s.effect, s.params, s.params.dir);
}
// Effet à flashs rapides (récapitulatif « Flashs ») : même liste que l'avertissement de la télécommande
function fxSlotFlashes(s) { return FLASH_RISK.effect.includes(s.effect); }

// ══════════ N° DMX des médias ══════════
function mediaDmxUsed() { return new Set(_mediaPool.map((m) => m.dmx).filter(Number.isInteger)); }
function mediaByDmx(n) { return _mediaPool.find((m) => m.dmx === n) || null; }
// Premier n° ni pris par un média du pool, ni réservé par la table
function mediaDmxFirstFree() {
  const used = mediaDmxUsed();
  for (let n = 1; n <= MEDIA_DMX_MAX; n++) if (!used.has(n) && !dmxMediaTable.has(n)) return n;
  return 0;
}
// Média ajouté au pool : n° de la table (même nom et même type) ou premier n° libre
function mediaDmxOnAdd(item) {
  const used = mediaDmxUsed();
  let n = 0;
  for (const [k, e] of [...dmxMediaTable.entries()].sort((a, b) => a[0] - b[0])) {
    if (!used.has(k) && e.name === _fxsLine(item.name, 120) && e.kind === item.kind) { n = k; break; }
  }
  if (!n) n = mediaDmxFirstFree();
  item.dmx = n || null;
  if (n) { dmxMediaTable.set(n, { name: _fxsLine(item.name, 120) || 'media', kind: item.kind === 'vid' ? 'vid' : 'img' }); _dmxMediaPersist(); }
}
// Assigne le n° n au média id ; n pris par un autre média du pool : les deux échangent
function mediaDmxSet(id, n) {
  const it = _mediaPool.find((m) => m.id === id);
  if (!it || !Number.isInteger(n) || n < 1 || n > MEDIA_DMX_MAX || it.dmx === n) return false;
  const other = mediaByDmx(n), old = Number.isInteger(it.dmx) ? it.dmx : null;
  if (old) dmxMediaTable.delete(old);
  if (other) {
    other.dmx = old;
    if (old) dmxMediaTable.set(old, { name: _fxsLine(other.name, 120) || 'media', kind: other.kind });
  }
  it.dmx = n;
  dmxMediaTable.set(n, { name: _fxsLine(it.name, 120) || 'media', kind: it.kind });
  _dmxMediaPersist();
  mediaDmxChanged();
  return true;
}
// Libère un n° : celui d'un média du pool, ou une réservation sans média
function mediaDmxFree(n) {
  if (!dmxMediaTable.has(n) && !mediaByDmx(n)) return false;
  const it = mediaByDmx(n);
  if (it) it.dmx = null;
  dmxMediaTable.delete(n);
  _dmxMediaPersist();
  mediaDmxChanged();
  return true;
}
// Média retiré du pool par l'utilisateur : son n° est libéré
function mediaDmxOnRemove(item) {
  if (item && Number.isInteger(item.dmx)) { dmxMediaTable.delete(item.dmx); _dmxMediaPersist(); }
}
// Migration : un pool sans n° (ancien projet .rem) reçoit sa position actuelle
function mediaDmxMigrate(items) {
  items.forEach((it, i) => { if (!Number.isInteger(it.dmx) && i < MEDIA_DMX_MAX) it.dmx = i + 1; });
}
// N° n pris par item (import de projet) : remplace une réservation
function mediaDmxTake(item, n) {
  item.dmx = n;
  dmxMediaTable.set(n, { name: _fxsLine(item.name, 120) || 'media', kind: item.kind === 'vid' ? 'vid' : 'img' });
  _dmxMediaPersist();
}
// Après un changement de table (import de projet) : un média du pool garde son
// n° s'il ne contredit pas la table, un média sans n° reprend celui de son nom
function mediaDmxRelink() {
  for (const it of _mediaPool) {
    if (!Number.isInteger(it.dmx)) continue;
    const t = dmxMediaTable.get(it.dmx), name = _fxsLine(it.name, 120) || 'media';
    if (t && (t.name !== name || t.kind !== it.kind)) it.dmx = null;
    else dmxMediaTable.set(it.dmx, { name, kind: it.kind === 'vid' ? 'vid' : 'img' });
  }
  const used = mediaDmxUsed();
  for (const it of _mediaPool) {
    if (Number.isInteger(it.dmx)) continue;
    for (const [n, t] of [...dmxMediaTable.entries()].sort((a, b) => a[0] - b[0])) {
      if (!used.has(n) && t.name === _fxsLine(it.name, 120) && t.kind === it.kind) { it.dmx = n; used.add(n); break; }
    }
  }
  _dmxMediaPersist();
  mediaDmxChanged();
}
// Table entière (import de projet) : réservations comprises
function dmxMediaReplaceAll(list) {
  dmxMediaTable = dmxMediaSanitize(list);
  _dmxMediaPersist();
}
function mediaDmxChanged() {
  dmxSlotsChanged(null);
  if (typeof renderPool === 'function') renderPool();
}

// ══════════ Synchronisation : passerelle et écrans ══════════
// Table pour packages/dmx : effets (n° → effet, vitesse) et médias (n° → position)
function dmxSlotTable() {
  const effects = new Map(fxSlots.map((s) => [s.n, { name: s.effect, speed: s.speed }]));
  const media = new Map();
  _mediaPool.forEach((m, i) => { if (Number.isInteger(m.dmx)) media.set(m.dmx, i + 1); });
  return { effects, media };
}
function _fxSlotsMessages(pages) {
  return SRDMX.slotMessages(fxSlots.map((s) => ({ n: s.n, effect: s.effect, params: s.params, speed: s.speed })), pages);
}
// ns : n° modifiés (leurs pages partent aux écrans) ; 'all' : les 8 pages ;
// null : médias seulement (rien pour les écrans)
function dmxSlotsChanged(ns) {
  if (typeof gwSyncSlots === 'function') gwSyncSlots();
  if (Array.isArray(ns) || ns === 'all') {
    if (mode === 'remote') {
      const pages = ns === 'all' ? undefined : [...new Set(ns.map(SRDMX.slotPage))];
      for (const m of _fxSlotsMessages(pages)) sendMsg(m);
    }
    if (typeof renderDmxSlotsUi === 'function') renderDmxSlotsUi();
  }
}
// Écrans qui (re)viennent (target), ou tous : pages non vides
function sendDmxSlots(target) {
  if (mode !== 'remote' || !fxSlots.length) return;
  for (const m of _fxSlotsMessages()) {
    if (m.effects.length) sendMsg(Object.assign(m, target ? { target } : {}));
  }
}
