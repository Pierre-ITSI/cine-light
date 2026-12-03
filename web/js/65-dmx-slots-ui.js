// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// ══════════════════════════ EMPLACEMENTS DMX — INTERFACE (télécommande) ══════════════════════════
// Maquette « Emplacements DMX » (sections 1 et 2), données : 63-dmx-slots.js.
//   Onglet Effets, panneau « Emplacements DMX » : n° utilisés, « Enregistrer
//     pour le DMX » (feuille fxsSave : nom, vitesse Figée | Canal 11, n°,
//     premier libre présélectionné, un n° pris = remplacer), « Voir la liste »
//     (feuille fxsList : ▶ tester, puis fxsMenu : renommer, remplacer par
//     l'effet réglé, vitesse, supprimer avec confirmation ; libres visibles).
//   Onglet Média : n° DMX sur chaque tuile (pointillés « – » : sans n°), vue
//     « Emplacements DMX » (n° 1 à 25 au moins, libres et réservés visibles,
//     libérer), feuille mdxAssign : assigner, échanger, libérer.
// Feuilles : système commun de 39-screens-ui.js (renderSheet, sheetSave).
const FXS_GRID_MIN = 12;          // n° proposés dans la feuille d'enregistrement (+ champ « Autre n° »)
const FXS_FREE_ROWS = 3;          // emplacements libres montrés dans la liste
let _mdxView = 'pool';            // onglet Média : 'pool' | 'slots'
let _dmxSheetRendering = false;   // champ « Autre n° » : son change au blur ne relance pas un rendu en cours

// Rendu de la feuille ; le champ remplacé perd le focus (change au blur) : ignoré pendant le rendu
function _dmxSheetRender(focus) {
  if (_dmxSheetRendering) return;
  _dmxSheetRendering = true;
  try { renderSheet(focus); } finally { _dmxSheetRendering = false; }
}

const _fxsNum = (v, d) => String(Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).replace('.', ',');
// « Feu · vitesse 3,0 · 100 % »
function fxSlotSummary(effect, params) {
  const cfg = EFFECT_CONFIG[effect] || {};
  const p = params || {};
  const parts = [cfg.name || effect];
  if (typeof p.speed === 'number') parts.push('vitesse ' + _fxsNum(p.speed, cfg.step >= 1 ? 0 : 1));
  if (typeof p.intensity === 'number') parts.push(p.intensity + ' %');
  return parts.join(' · ');
}
const _fxsSpeedTag = (speed) => (speed === 'channel' ? 'Vitesse canal 11' : 'Vitesse figée');

// ══════════ Onglet Effets : panneau ══════════
function renderDmxSlotsUi() {
  renderFxSlotsPanel();
  renderMediaDmxSlots();
  if (_sheet && (_sheet.kind === 'fxsList' || _sheet.kind === 'fxsMenu')) renderSheet();
}
function renderFxSlotsPanel() {
  const cnt = document.getElementById('fxSlotsCount');
  if (!cnt) return;
  cnt.textContent = fxSlots.length + ' / ' + FX_SLOT_MAX;
  const free = fxSlotFirstFree();
  document.getElementById('fxSlotsStrip').innerHTML = fxSlots.map((s) => '<span class="fxs-n">' + s.n + '</span>').join('')
    + (free ? '<span class="fxs-n free">' + free + '</span>' : '');
  const btn = document.getElementById('fxSlotSaveBtn');
  if (btn) btn.disabled = !fxSlotCurrent();
}

// ── Feuille « Enregistrer pour le DMX » ──
function openFxSlotSave(n) {
  const cur = fxSlotCurrent();
  if (!cur) { renderFxSlotsPanel(); return; }
  const pick = Number.isInteger(n) ? n : (fxSlotFirstFree() || 1);
  const old = fxSlotGet(pick);
  _sheet = { kind: 'fxsSave', n: pick, speed: old ? old.speed : 'fixed', name: old && Number.isInteger(n) ? old.name : _fxsDefaultName(cur.effect), err: '' };
  renderSheet(true);
}
function _fxsDefaultName(effect) {
  const base = EFFECT_CONFIG[effect].name, names = new Set(fxSlots.map((s) => s.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let i = 2; i < 1000; i++) if (!names.has((base + ' ' + i).toLowerCase())) return base + ' ' + i;
  return base;
}
function fxsPick(n) {
  const s = _sheet;
  if (!s || s.kind !== 'fxsSave') return;
  s.n = n; s.err = '';
  const old = fxSlotGet(n);
  if (old) s.speed = old.speed;
  _dmxSheetRender();
}
function fxsPickOther(v) {
  if (_dmxSheetRendering) return;
  const s = _sheet;
  if (!s || s.kind !== 'fxsSave') return;
  const n = /^\s*\d{1,3}\s*$/.test(v) ? parseInt(v, 10) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > FX_SLOT_MAX) { s.err = 'N° de 1 à ' + FX_SLOT_MAX; _dmxSheetRender(); return; }
  fxsPick(n);
}
function fxsSpeed(sp) {
  const s = _sheet;
  if (!s || (s.kind !== 'fxsSave' && s.kind !== 'fxsMenu')) return;
  if (s.kind === 'fxsMenu') { fxSlotSetSpeed(s.n, sp); return; }
  s.speed = sp;
  renderSheet();
}
function _fxsSpeedSeg(cur) {
  const b = (k, label) => '<button type="button" class="chip' + (cur === k ? ' active' : '') + '" role="radio" aria-checked="' + (cur === k) + '" id="fxsSpeed-' + k + '" onclick="fxsSpeed(\'' + k + '\')">' + label + '</button>';
  return '<div class="chips-wrap seg" role="radiogroup" aria-label="Vitesse">' + b('fixed', 'Figée') + b('channel', 'Canal 11') + '</div>';
}

// ── Contenu des feuilles : { title, html, form } ; null : emplacement disparu ──
function dmxSlotsSheetContent(s) {
  const close = '<div class="sr-actions"><button type="button" class="sr-cancel" onclick="closeSheet()">Fermer</button></div>';
  if (s.kind === 'fxsSave') {
    const cur = fxSlotCurrent();
    if (!cur) return null;
    const old = fxSlotGet(s.n);
    const maxUsed = fxSlots.length ? fxSlots[fxSlots.length - 1].n : 0;
    const top = Math.min(FX_SLOT_MAX, Math.max(FXS_GRID_MIN, Math.ceil((Math.max(maxUsed, s.n) + 1) / 6) * 6));
    let chips = '';
    for (let n = 1; n <= top; n++) {
      const t = fxSlotGet(n), on = n === s.n;
      chips += '<button type="button" class="fxs-cp' + (on ? ' on' : t ? ' taken' : '') + '" id="fxsCp-' + n + '" aria-pressed="' + on + '" onclick="fxsPick(' + n + ')"><b>' + n + '</b><small>'
        + (on ? 'choisi' : t ? 'pris' : 'libre') + '</small></button>';
    }
    return {
      title: 'Enregistrer pour le DMX', form: true,
      html: '<form class="sr-form fxs-form" onsubmit="event.preventDefault();sheetSave()">'
        + '<div class="fxs-cur"><span class="fxs-cur-t">' + escapeHtml(EFFECT_CONFIG[cur.effect].name) + '</span><span class="fxs-cur-s">' + escapeHtml(fxSlotSummary(cur.effect, cur.params)) + '</span></div>'
        + '<label class="sr-sublabel" for="srName">Nom</label>'
        + '<input type="text" id="srName" class="text-input sr-input" maxlength="' + FX_SLOT_NAME_MAX + '" autocomplete="off" placeholder="' + escapeHtml(EFFECT_CONFIG[cur.effect].name) + '" value="' + escapeHtml(s.name || '') + '" oninput="_sheet.name=this.value">'
        + '<div class="sr-sublabel">Vitesse</div>' + _fxsSpeedSeg(s.speed)
        + '<div class="sr-sublabel">Emplacement</div>'
        + '<div class="fxs-chips">' + chips + '</div>'
        + '<label class="fxs-other">Autre n°<input type="text" inputmode="numeric" id="fxsOther" class="text-input" maxlength="3" autocomplete="off" value="' + (s.n > top ? s.n : '') + '" onchange="fxsPickOther(this.value)"></label>'
        + (s.err ? '<p class="fxs-err" role="alert">' + escapeHtml(s.err) + '</p>' : '')
        + '<div class="fxs-res"><b>Canal 17 = ' + s.n + '</b>' + (old ? '<span class="fxs-warn">' + icon('triangle-alert', 'ic-sm') + ' Remplace « ' + escapeHtml(old.name) + ' »</span>' : '') + '</div>'
        + '<div class="sr-actions"><button type="button" class="sr-cancel" onclick="closeSheet()">Annuler</button>'
        + '<button type="submit" class="sr-ok" id="fxsSaveOk">' + (old ? 'Remplacer le n° ' : 'Enregistrer en n° ') + s.n + '</button></div></form>',
    };
  }
  if (s.kind === 'fxsList') {
    const rows = fxSlots.map((x) => '<div class="fxs-row" id="fxsRow-' + x.n + '">'
      + '<button type="button" class="fxs-row-main" onclick="openFxSlotMenu(' + x.n + ')">'
      + '<span class="fxs-badge">' + x.n + '</span><span class="fxs-row-txt"><span class="fxs-row-name">' + escapeHtml(x.name) + '</span>'
      + '<span class="fxs-row-sub">' + escapeHtml(fxSlotSummary(x.effect, x.params)) + '</span>'
      + '<span class="fxs-tags"><span class="fxs-tag mono">Canal 17 = ' + x.n + '</span><span class="fxs-tag">' + _fxsSpeedTag(x.speed) + '</span>'
      + (fxSlotFlashes(x) ? '<span class="fxs-tag warn">' + icon('triangle-alert', 'ic-sm') + ' Flashs</span>' : '') + '</span></span></button>'
      + '<button type="button" class="fxs-play" aria-label="Tester ' + escapeHtml(x.name) + '" onclick="fxSlotTest(' + x.n + ')">' + icon('play', 'ic-sm') + '</button></div>').join('');
    const free = [];
    for (let n = 1; n <= FX_SLOT_MAX && free.length < FXS_FREE_ROWS; n++) if (!fxSlotGet(n)) free.push(n);
    const freeRows = free.map((n) => '<div class="fxs-row free"><span class="fxs-badge free">' + n + '</span><span class="fxs-row-sub">Canal 17 = ' + n + ' · libre</span></div>').join('');
    const canSave = !!fxSlotCurrent() && free.length > 0;
    return {
      title: 'Emplacements DMX', form: false,
      html: '<div class="fxs-list-head"><span><b>' + fxSlots.length + ' utilisés</b> · ' + (FX_SLOT_MAX - fxSlots.length) + ' libres</span>'
        + '<button type="button" class="chip" id="fxsListSave" onclick="openFxSlotSave()"' + (canSave ? '' : ' disabled') + '>' + icon('plus', 'ic-sm') + ' Enregistrer</button></div>'
        + rows + freeRows + close,
    };
  }
  const x = fxSlotGet(s.n);
  if (!x) return null;
  if (s.kind === 'fxsMenu') {
    const b = (cls, js, label, ico, dis) => '<button type="button" class="dc-menu-btn' + cls + '" onclick="' + js + '"' + (dis ? ' disabled' : '') + '>' + icon(ico) + escapeHtml(label) + '</button>';
    const cur = fxSlotCurrent();
    return {
      title: x.n + ' · ' + x.name, form: false,
      html: '<div class="dc-menu-meta"><span>' + escapeHtml(fxSlotSummary(x.effect, x.params)) + '</span><b>Canal 17 = ' + x.n + '</b></div>'
        + b('', 'fxSlotTest(' + x.n + ')', 'Tester', 'play')
        + b('', 'openFxSlotRename(' + x.n + ')', 'Renommer', 'pencil')
        + b('', 'openFxSlotSave(' + x.n + ')', cur ? 'Remplacer par ' + EFFECT_CONFIG[cur.effect].name + ' (réglage actuel)' : 'Remplacer', 'refresh-cw', !cur)
        + '<div class="sr-sublabel">Vitesse</div>' + _fxsSpeedSeg(x.speed)
        + b(' danger', 'fxSlotAskDelete(' + x.n + ')', 'Supprimer', 'trash-2')
        + '<div class="sr-actions"><button type="button" class="sr-cancel" onclick="openFxSlotsList()">Retour</button></div>',
    };
  }
  if (s.kind === 'fxsRename') {
    return {
      title: 'Renommer le n° ' + x.n, form: true,
      html: '<form class="sr-form" onsubmit="event.preventDefault();sheetSave()">'
        + '<label class="sr-sublabel" for="srName">Nom</label>'
        + '<input type="text" id="srName" class="text-input sr-input" maxlength="' + FX_SLOT_NAME_MAX + '" autocomplete="off" placeholder="' + escapeHtml(EFFECT_CONFIG[x.effect].name) + '" value="' + escapeHtml(x.name) + '">'
        + '<div class="sr-actions"><button type="button" class="sr-cancel" onclick="openFxSlotMenu(' + x.n + ')">Annuler</button><button type="submit" class="sr-ok">Enregistrer</button></div></form>',
    };
  }
  return null;
}
function dmxSlotsSheetSave(s, value) {
  if (s.kind === 'fxsSave') {
    const n = s.n;
    if (!fxSlotSave(n, value, s.speed)) return;
    openFxSlotsList();
    return;
  }
  if (s.kind === 'fxsRename') { fxSlotRename(s.n, value); openFxSlotMenu(s.n); }
}
function openFxSlotsList() { _sheet = { kind: 'fxsList' }; renderSheet(); }
function openFxSlotMenu(n) { if (fxSlotGet(n)) { _sheet = { kind: 'fxsMenu', n }; renderSheet(); } }
function openFxSlotRename(n) { if (fxSlotGet(n)) { _sheet = { kind: 'fxsRename', n }; renderSheet(true); } }
function fxSlotAskDelete(n) {
  const x = fxSlotGet(n);
  if (!x) return;
  openAppConfirm({ title: 'Supprimer le n° ' + n + ' ?', text: '« ' + x.name + ' » · canal 17 = ' + n, ok: 'Supprimer' }, () => {
    fxSlotDelete(n);
    openFxSlotsList();
  });
}

// ══════════ Onglet Média : n° DMX ══════════
const _mdxRange = (n) => (n <= MEDIA_DMX_E16 ? 'Canal 12 = ' + (n === MEDIA_DMX_E16 ? '250–255' : (n * 10) + '–' + (n * 10 + 9)) + ' · canal 18 = ' + n : 'Canal 18 = ' + n);
function setMediaDmxView(v) {
  _mdxView = v === 'slots' ? 'slots' : 'pool';
  renderMediaDmxSlots();
}
function renderMediaDmxSlots() {
  const seg = document.getElementById('mediaDmxSeg');
  if (!seg) return;
  const any = _mediaPool.length > 0 || dmxMediaTable.size > 0;
  seg.style.display = any ? 'flex' : 'none';
  if (!any) _mdxView = 'pool';
  for (const k of ['pool', 'slots']) {
    const b = document.getElementById('mdxSeg-' + k);
    b.classList.toggle('active', _mdxView === k);
    b.setAttribute('aria-selected', String(_mdxView === k));
  }
  const grid = document.getElementById('mediaPool'), box = document.getElementById('mediaDmxSlots');
  grid.style.display = _mdxView === 'slots' ? 'none' : '';
  box.style.display = _mdxView === 'slots' ? 'block' : 'none';
  if (_mdxView !== 'slots') { box.innerHTML = ''; return; }
  const used = [...mediaDmxUsed(), ...dmxMediaTable.keys()];
  const top = Math.max(MEDIA_DMX_E16, ...used);
  let h = '';
  for (let n = 1; n <= top; n++) {
    const it = mediaByDmx(n), t = dmxMediaTable.get(n);
    if (it) {
      const th = it.thumb ? '<img src="' + it.thumb + '" alt="">' : icon(it.kind === 'vid' ? 'video' : 'image', 'ic-sm');
      h += '<div class="mdx-row" id="mdxRow-' + n + '"><button type="button" class="mdx-main" onclick="openMediaDmxSheet(\'' + it.id + '\')">'
        + '<span class="fxs-badge">' + n + '</span><span class="mdx-th">' + th + '</span>'
        + '<span class="mdx-txt"><span class="mdx-name">' + escapeHtml(it.name) + '</span><span class="mdx-rng">' + _mdxRange(n) + '</span></span></button>'
        + '<button type="button" class="mdx-x" aria-label="Libérer le n° ' + n + '" onclick="mediaDmxFree(' + n + ')">' + icon('x', 'ic-sm') + '</button></div>';
    } else if (t) {
      h += '<div class="mdx-row absent" id="mdxRow-' + n + '"><span class="mdx-main"><span class="fxs-badge">' + n + '</span><span class="mdx-th">' + icon(t.kind === 'vid' ? 'video' : 'image', 'ic-sm') + '</span>'
        + '<span class="mdx-txt"><span class="mdx-name">' + escapeHtml(t.name) + ' <span class="fxs-tag">absent</span></span><span class="mdx-rng">' + _mdxRange(n) + '</span></span></span>'
        + '<button type="button" class="mdx-x" aria-label="Libérer le n° ' + n + '" onclick="mediaDmxFree(' + n + ')">' + icon('x', 'ic-sm') + '</button></div>';
    } else {
      h += '<div class="mdx-row free" id="mdxRow-' + n + '"><span class="mdx-main"><span class="fxs-badge free">' + n + '</span>'
        + '<span class="mdx-txt"><span class="mdx-name">libre</span><span class="mdx-rng">' + _mdxRange(n) + '</span></span></span></div>';
    }
  }
  const none = _mediaPool.filter((m) => !Number.isInteger(m.dmx));
  if (none.length) {
    h += '<div class="sr-sublabel mdx-none-h">Sans n° DMX · ' + none.length + '</div>'
      + none.map((it) => '<button type="button" class="mdx-row mdx-main nodmx" onclick="openMediaDmxSheet(\'' + it.id + '\')"><span class="fxs-badge free">–</span>'
        + '<span class="mdx-txt"><span class="mdx-name">' + escapeHtml(it.name) + '</span></span></button>').join('');
  }
  box.innerHTML = h;
}

// ── Feuille « N° DMX de … » ──
function openMediaDmxSheet(id) {
  const it = _mediaPool.find((m) => m.id === id);
  if (!it) return;
  _sheet = { kind: 'mdxAssign', id, pick: Number.isInteger(it.dmx) ? it.dmx : (mediaDmxFirstFree() || null), err: '' };
  renderSheet();
}
function mdxPick(n) { const s = _sheet; if (s && s.kind === 'mdxAssign') { s.pick = n; s.err = ''; _dmxSheetRender(); } }
function mdxPickOther(v) {
  if (_dmxSheetRendering) return;
  const s = _sheet;
  if (!s || s.kind !== 'mdxAssign') return;
  const n = /^\s*\d{1,3}\s*$/.test(v) ? parseInt(v, 10) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > MEDIA_DMX_MAX) { s.err = 'N° de 1 à ' + MEDIA_DMX_MAX; _dmxSheetRender(); return; }
  mdxPick(n);
}
function mdxAssignOk() {
  const s = _sheet;
  if (!s || s.kind !== 'mdxAssign' || !s.pick) return;
  mediaDmxSet(s.id, s.pick);
  closeSheet();
}
function mdxFreeOwn() {
  const s = _sheet, it = s && _mediaPool.find((m) => m.id === s.id);
  if (it && Number.isInteger(it.dmx)) mediaDmxFree(it.dmx);
  closeSheet();
}
function mediaDmxSheetContent(s) {
  const it = _mediaPool.find((m) => m.id === s.id);
  if (!it) return null;
  const own = Number.isInteger(it.dmx) ? it.dmx : null;
  const short = (nm) => String(nm).replace(/\.\w+$/, '').slice(0, 6);
  let chips = '';
  for (let n = 1; n <= MEDIA_DMX_E16; n++) {
    const m = mediaByDmx(n), t = dmxMediaTable.get(n);
    const on = n === s.pick, here = n === own;
    const cls = on ? ' on' : here ? ' here' : (m || t) ? ' taken' : '';
    const sub = on ? 'choisi' : here ? 'ici' : m ? short(m.name) : t ? short(t.name) : 'libre';
    chips += '<button type="button" class="fxs-cp' + cls + '" id="mdxCp-' + n + '" aria-pressed="' + on + '" onclick="mdxPick(' + n + ')"><b>' + n + '</b><small>' + escapeHtml(sub) + '</small></button>';
  }
  const p = s.pick, other = p && p !== own ? mediaByDmx(p) : null, resv = p && p !== own && !other ? dmxMediaTable.get(p) : null;
  let status = '';
  if (other) status = '<div class="fxs-res warn">' + icon('arrow-left-right', 'ic-sm') + ' <span>Le n° ' + p + ' est pris par « ' + escapeHtml(other.name) + ' » : ' + (own ? 'les deux médias échangent leur numéro.' : 'il passe sans n° DMX.') + '</span></div>';
  else if (resv) status = '<div class="fxs-res warn">' + icon('triangle-alert', 'ic-sm') + ' <span>Le n° ' + p + ' est réservé à « ' + escapeHtml(resv.name) + ' » (absent du pool).</span></div>';
  const okLabel = !p || p === own ? '' : other ? (own ? 'Échanger avec le n° ' : 'Prendre le n° ') + p : 'Assigner le n° ' + p;
  return {
    title: 'N° DMX de « ' + it.name.replace(/\.\w+$/, '') + ' »', form: false,
    html: '<div class="fxs-res"><b>' + (own ? _mdxRange(own) : 'Sans n° DMX') + '</b></div>'
      + '<div class="fxs-chips mdx-chips">' + chips + '</div>'
      + '<label class="fxs-other">N° ' + (MEDIA_DMX_E16 + 1) + ' à ' + MEDIA_DMX_MAX + '<input type="text" inputmode="numeric" id="mdxOther" class="text-input" maxlength="3" autocomplete="off" value="' + (p > MEDIA_DMX_E16 ? p : '') + '" onchange="mdxPickOther(this.value)"></label>'
      + (s.err ? '<p class="fxs-err" role="alert">' + escapeHtml(s.err) + '</p>' : '')
      + (p && p > MEDIA_DMX_E16 && p !== own ? '<div class="fxs-res"><b>' + _mdxRange(p) + '</b></div>' : '')
      + status
      + '<div class="sr-actions mdx-actions">'
      + (own ? '<button type="button" class="sr-del" id="mdxFree" onclick="mdxFreeOwn()">Libérer le n° ' + own + '</button>' : '')
      + '<button type="button" class="sr-cancel" onclick="closeSheet()">Annuler</button>'
      + (okLabel ? '<button type="button" class="sr-ok" id="mdxOk" onclick="mdxAssignOk()">' + okLabel + '</button>' : '')
      + '</div>',
  };
}
