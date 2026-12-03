// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// Emplacements DMX (maquette « Emplacements DMX », web/js/63-dmx-slots.js,
// 65-dmx-slots-ui.js, docs/DMX.md « Étendu 18 ») : enregistrer un effet pour
// le DMX (copie figée, vitesse, n° stable), liste (renommer, remplacer,
// supprimer, libres visibles), n° DMX des médias (tuile, vue Emplacements,
// assigner, échanger, libérer, réservation après rechargement), passerelle
// et écran réels (dmx:slots chiffré, canal 17 et canal 18 de l'Étendu 18,
// canal 12 de l'Étendu 16), PDF, projet .rem (aller-retour et migration).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launchBrowser, openPage, waitFor, sleep, FakeBroker, pairingHash } from './helpers/harness.mjs';
import { unzip, zip, json } from './helpers/zip.mjs';
import { buildSacnDataPacket } from '../packages/dmx/index.js';

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

async function remote(opts = {}) {
  const p = await openPage(browser, opts);
  await p.page.evaluate(() => startMode('remote'));
  return p;
}
// Images du pool (File réels, couleurs distinctes)
const addImages = (page, names) => page.evaluate((names) => {
  const files = names.map((n, i) => {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const g = c.getContext('2d'); g.fillStyle = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12'][i % 5]; g.fillRect(0, 0, 8, 8);
    const b64 = c.toDataURL('image/png').split(',')[1];
    return new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], n, { type: 'image/png' });
  });
  onAddImages(files);
}, names);
const pool = (page) => page.evaluate(() => _mediaPool.map((m) => [m.name, m.dmx]));
const badges = (page) => page.evaluate(() => [...document.querySelectorAll('#mediaPool .pool-num')].map((b) => [b.textContent, b.classList.contains('free')]));

test('effets : enregistrer pour le DMX (premier libre, nom, vitesse), copie figée, liste, renommer, remplacer, supprimer', async () => {
  const { page, errors, close } = await remote();
  await page.evaluate(() => switchTab('effects'));
  assert.equal(await page.isDisabled('#fxSlotSaveBtn'), true, 'aucun effet réglé : bouton grisé');
  await page.evaluate(() => selectEffect('fire', true));
  await page.evaluate(() => { const s = document.getElementById('effectSpeedSlider'); s.value = '3'; onEffectParamChange(); });
  assert.equal(await page.isDisabled('#fxSlotSaveBtn'), false);
  await page.click('#fxSlotSaveBtn');
  assert.equal(await page.textContent('#srSheetTitle'), 'Enregistrer pour le DMX');
  assert.equal(await page.getAttribute('#fxsCp-1', 'aria-pressed'), 'true', 'premier n° libre présélectionné');
  assert.equal(await page.inputValue('#srName'), 'Feu');
  await page.fill('#srName', 'Feu foyer');
  await page.click('#fxsCp-3');
  assert.equal(await page.inputValue('#srName'), 'Feu foyer', 'le nom saisi reste');
  assert.match(await page.textContent('.fxs-res'), /Canal 17 = 3/);
  assert.equal(await page.textContent('#fxsSaveOk'), 'Enregistrer en n° 3');
  await page.click('#fxsSaveOk');
  let slots = await page.evaluate(() => JSON.parse(localStorage.getItem(FX_SLOTS_KEY)).list);
  assert.deepEqual(slots.map((s) => [s.n, s.name, s.effect, s.speed, s.params.speed]), [[3, 'Feu foyer', 'fire', 'fixed', 3]]);
  // Liste : ligne, ▶, libres visibles ; panneau : compte et n°
  assert.equal(await page.textContent('#srSheetTitle'), 'Emplacements DMX');
  assert.match(await page.textContent('#fxsRow-3'), /Feu foyer.*Canal 17 = 3.*Vitesse figée/);
  assert.equal(await page.locator('.fxs-row.free').count(), 3);
  assert.equal(await page.textContent('#fxSlotsCount'), '1 / 255');
  // Copie figée : retoucher l'effet ne change pas l'emplacement
  await page.evaluate(() => { const s = document.getElementById('effectSpeedSlider'); s.value = '7'; onEffectParamChange(); });
  assert.equal(await page.evaluate(() => fxSlotGet(3).params.speed), 3);
  // Menu : vitesse au canal 11, renommer
  await page.click('#fxsRow-3 .fxs-row-main');
  await page.click('#fxsSpeed-channel');
  assert.equal(await page.evaluate(() => fxSlotGet(3).speed), 'channel');
  await page.click('.dc-menu-btn:has-text("Renommer")');
  await page.fill('#srName', 'Cheminée');
  await page.click('#sr-sheet .sr-ok');
  assert.equal(await page.evaluate(() => fxSlotGet(3).name), 'Cheminée');
  // ▶ Tester : rejoue les réglages figés
  await page.evaluate(() => openFxSlotsList());
  await page.click('#fxsRow-3 .fxs-play');
  assert.equal(await page.evaluate(() => [activeScreenEffect, document.getElementById('effectSpeedSlider').value]).then((r) => r.join()), 'fire,3');
  // Remplacer par l'effet réglé : même n°, même nom
  await page.evaluate(() => { selectEffect('candle', true); openFxSlotMenu(3); });
  await page.click('.dc-menu-btn:has-text("Remplacer")');
  assert.equal(await page.textContent('#fxsSaveOk'), 'Remplacer le n° 3');
  assert.match(await page.textContent('.fxs-res'), /Remplace « Cheminée »/);
  await page.click('#fxsSaveOk');
  assert.deepEqual(await page.evaluate(() => [fxSlotGet(3).effect, fxSlotGet(3).name, fxSlotGet(3).speed]), ['candle', 'Cheminée', 'channel']);
  // Un autre n° : stable quand on supprime le précédent
  await page.evaluate(() => fxSlotSave(4, 'Bougie 2', 'fixed'));
  await page.evaluate(() => openFxSlotMenu(3));
  await page.click('.dc-menu-btn.danger');
  assert.equal(await page.textContent('#acTitle'), 'Supprimer le n° 3 ?');
  await page.click('#acOk');
  assert.deepEqual(await page.evaluate(() => fxSlots.map((s) => [s.n, s.name])), [[4, 'Bougie 2']]);
  // « Autre n° » : au-delà de la grille, et refus hors 1–255
  await page.evaluate(() => openFxSlotSave());
  await page.fill('#fxsOther', '300'); await page.dispatchEvent('#fxsOther', 'change');
  assert.equal(await page.textContent('.fxs-err'), 'N° de 1 à 255');
  await page.fill('#fxsOther', '200'); await page.dispatchEvent('#fxsOther', 'change');
  assert.equal(await page.textContent('#fxsSaveOk'), 'Enregistrer en n° 200');
  // Rechargement : relu du stockage
  await page.reload();
  await page.evaluate(() => startMode('remote'));
  assert.deepEqual(await page.evaluate(() => fxSlots.map((s) => [s.n, s.name, s.effect])), [[4, 'Bougie 2', 'candle']]);
  assert.deepEqual(errors, []);
  await close();
});

test('médias : n° DMX sur la tuile, indépendant de l\'ordre, assigner, échanger, libérer, vue Emplacements, réservation', async () => {
  const { page, errors, close } = await remote();
  await page.evaluate(() => switchTab('media'));
  await addImages(page, ['lettre.png', 'photo.png', 'carte.png']);
  assert.deepEqual(await pool(page), [['lettre.png', 1], ['photo.png', 2], ['carte.png', 3]], 'pool neuf : n° = position');
  assert.deepEqual(await badges(page), [['1', false], ['2', false], ['3', false]]);
  // Réordonner ne change pas les n°
  await page.evaluate(() => { _mediaPool.reverse(); renderPool(); sendPoolOrder(); });
  assert.deepEqual(await badges(page), [['3', false], ['2', false], ['1', false]]);
  // Échanger : « lettre » prend le 3 de « carte »
  await page.click('#mediaPool .pool-tile:last-child .pool-num');
  assert.equal(await page.textContent('#srSheetTitle'), 'N° DMX de « lettre »');
  await page.click('#mdxCp-3');
  assert.match(await page.textContent('#srSheetBody'), /Le n° 3 est pris par « carte\.png » : les deux médias échangent leur numéro\./);
  assert.equal(await page.textContent('#mdxOk'), 'Échanger avec le n° 3');
  await page.click('#mdxOk');
  assert.deepEqual(await page.evaluate(() => _mediaPool.map((m) => [m.name, m.dmx]).sort()), [['carte.png', 1], ['lettre.png', 3], ['photo.png', 2]]);
  // Au-delà de 25 (canal 18) puis libérer
  await page.evaluate(() => openMediaDmxSheet(_mediaPool.find((m) => m.name === 'photo.png').id));
  await page.fill('#mdxOther', '40'); await page.dispatchEvent('#mdxOther', 'change');
  assert.match(await page.textContent('#srSheetBody'), /Canal 18 = 40/);
  await page.click('#mdxOk');
  assert.equal(await page.evaluate(() => _mediaPool.find((m) => m.name === 'photo.png').dmx), 40);
  await page.evaluate(() => openMediaDmxSheet(_mediaPool.find((m) => m.name === 'carte.png').id));
  await page.click('#mdxFree');
  assert.equal(await page.evaluate(() => _mediaPool.find((m) => m.name === 'carte.png').dmx), null);
  assert.deepEqual((await badges(page)).find((b) => b[1]), ['–', true], 'sans n° : pastille en pointillés');
  // Vue Emplacements : 1 à 40, libres, « Sans n° DMX »
  await page.click('#mdxSeg-slots');
  assert.equal(await page.isVisible('#mediaPool'), false);
  assert.equal(await page.locator('#mediaDmxSlots .mdx-row[id^="mdxRow-"]').count(), 40);
  assert.match(await page.textContent('#mdxRow-3'), /lettre\.png.*Canal 12 = 30–39 · canal 18 = 3/);
  assert.match(await page.textContent('#mdxRow-25'), /libre.*Canal 12 = 250–255/);
  assert.match(await page.textContent('#mdxRow-40'), /photo\.png.*Canal 18 = 40/);
  assert.match(await page.textContent('#mediaDmxSlots'), /Sans n° DMX · 1.*carte\.png/);
  await page.click('#mdxRow-40 .mdx-x');
  assert.equal(await page.evaluate(() => _mediaPool.find((m) => m.name === 'photo.png').dmx), null);
  await page.click('#mdxSeg-pool');
  // Réservation : le pool se vide au rechargement, le n° revient au même média
  const table = await page.evaluate(() => JSON.parse(localStorage.getItem(DMX_MEDIA_KEY)).list);
  assert.deepEqual(table, [{ n: 3, name: 'lettre.png', kind: 'img' }]);
  await page.reload();
  await page.evaluate(() => { startMode('remote'); switchTab('media'); });
  await addImages(page, ['autre.png']);
  assert.deepEqual(await pool(page), [['autre.png', 1]]);
  await page.click('#mdxSeg-slots');
  assert.match(await page.textContent('#mdxRow-3'), /lettre\.png absent/);
  await addImages(page, ['lettre.png']);
  assert.deepEqual(await pool(page), [['autre.png', 1], ['lettre.png', 3]]);
  // Retirer un média du pool libère son n°
  await page.evaluate(() => removeMedia(_mediaPool[1].id));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem(DMX_MEDIA_KEY)).list.map((e) => e.n)), [1]);
  assert.deepEqual(errors, []);
  await close();
});

// ── Passerelle (app native simulée) + écran réel ──
const CID = '5f1e7a52-3c4b-4d8e-9a10-2b3c4d5e6f70';
const NATIVE = { fn: () => { window.SETREMOTE_NATIVE = { platform: 'android', bridge: 1 }; window.__posted = []; window.ReactNativeWebView = { postMessage: (m) => window.__posted.push(JSON.parse(m)) }; } };
const connected = (page) => waitFor(page, () => !!mqttClient && mqttClient.connected && !!_sec, null, { timeout: 8000 });
async function rig() {
  const broker = new FakeBroker();
  const r = await openPage(browser, { broker, seed: 7, autoConnect: true, init: NATIVE });
  await r.page.evaluate(() => startMode('remote'));
  await connected(r.page);
  const s = await openPage(browser, { broker, seed: 71, autoConnect: true, hash: await pairingHash(r.page) });
  await connected(s.page);
  s.id = await s.page.evaluate(() => screenId());
  await waitFor(r.page, () => _screenOfSender.size === 1);
  await waitFor(r.page, () => _resyncTimer === null);
  await sleep(150);
  await broker.flush();
  let seq = 0;
  const sacn = (slots) => r.page.evaluate((p) => window.SRNative.receive({ type: 'dmx:packets', packets: p }),
    [{ src: '10.0.0.10', port: 5568, data: Buffer.from(buildSacnDataPacket({ cid: CID, universe: 1, data: slots, sequence: (++seq) & 0xff, sourceName: 'Console' })).toString('base64') }]);
  return { broker, r, s, sacn, close: async () => { await s.close(); await r.close(); } };
}
// Étendu 16 + 17 (effet enregistré) + 18 (média n°)
const E18 = ({ dim = 255, fx = 0, speed = 128, media = 0, saved = 0, num = 0 } = {}) => [dim, 0, 255, 255, 255, 54, 128, 0, 0, fx, speed, media, 0, 0, 0, 0, saved, num];

test('passerelle → écran : dmx:slots chiffré, canal 17 (figée, canal 11, libre), canal 18 et canal 12 par n° DMX', async () => {
  const { broker, r, s, sacn, close } = await rig();
  const rp = r.page, sp = s.page;
  // Emplacements enregistrés sur la télécommande → page 0 chez l'écran (chiffrée comme le reste)
  await rp.evaluate(() => {
    selectEffect('fire', true);
    const sl = document.getElementById('effectSpeedSlider'); sl.value = '3'; onEffectParamChange();
    fxSlotSave(16, 'Feu foyer', 'fixed');
    selectEffect('police', true);
    fxSlotSave(17, 'Gyro', 'channel');
    stopAllEffects();
  });
  await broker.flush();
  await waitFor(sp, () => _dmxSlotTable().has(16) && _dmxSlotTable().has(17));
  assert.deepEqual(await sp.evaluate(() => JSON.parse(localStorage.getItem('setremote-dmx-slots-v1')).list.map((e) => [e.n, e.effect, e.speed])), [[16, 'fire', 'fixed'], [17, 'police', 'channel']]);
  assert.equal(await sp.evaluate(() => typeof _dmxSlotTable().get(16).name), 'undefined', 'le nom ne part pas aux écrans');
  // Pool : 2 images préchargées sur l'écran, la 2e porte le n° 40
  await rp.evaluate(() => switchTab('media'));
  await addImages(rp, ['a.png', 'b.png']);
  await rp.evaluate(() => mediaDmxSet(_mediaPool[1].id, 40));
  await waitFor(sp, () => _mediaCache.size === 2, null, { timeout: 8000 });
  // Passerelle, écran patché en Étendu 18
  await rp.evaluate((id) => { openDmxGateway(); gwPatchSet(id, { universe: 1, address: 1, personality: 'extended18' }); }, s.id);
  await sacn(E18({ saved: 16 }));
  await broker.flush();
  await waitFor(sp, () => _screenEffect === 'fire');
  assert.deepEqual(await sp.evaluate(() => [_screenFxParams.speed, _screenFxParams.intensity]), [3, 100], 'réglages figés, Dimmer 100 %');
  // Dimmer à moitié : intensité enregistrée × Dimmer ; vitesse figée (canal 11 ignoré)
  await sacn(E18({ saved: 16, dim: 128, speed: 255 }));
  await broker.flush();
  await waitFor(sp, () => _screenFxParams && _screenFxParams.intensity === 50);
  assert.equal(await sp.evaluate(() => _screenFxParams.speed), 3);
  // N° libre : rien ne change
  await sacn(E18({ saved: 99, dim: 128 }));
  await broker.flush(); await sleep(100);
  assert.equal(await sp.evaluate(() => _screenEffect), 'fire');
  // Vitesse au canal 11 : plage de l'effet (Police 0,5 → 8)
  await sacn(E18({ saved: 17, speed: 255 }));
  await broker.flush();
  await waitFor(sp, () => _screenEffect === 'police');
  assert.equal(await sp.evaluate(() => _screenFxParams.speed), 8);
  // Canal 17 = 0 : le canal 10 décide (Feu intégré)
  await sacn(E18({ fx: 140 }));
  await broker.flush();
  await waitFor(sp, () => _screenEffect === 'fire' && _screenFxParams.chaos === 0);
  // Média n° 40 (canal 18) = 2e image ; canal 12 = 10 → n° 1 = 1re ; n° 2 libre : inchangé
  const ids = await rp.evaluate(() => _mediaPool.map((m) => m.id));
  await sacn(E18({ num: 40 }));
  await broker.flush();
  await waitFor(sp, (id) => _screenActiveId === id, ids[1]);
  await sacn(E18({ media: 10 }));
  await broker.flush();
  await waitFor(sp, (id) => _screenActiveId === id, ids[0]);
  await sacn(E18({ media: 20 }));
  await broker.flush(); await sleep(100);
  assert.equal(await sp.evaluate(() => _screenActiveId), ids[0], 'n° libre : pas de changement');
  // Moniteur : sens des canaux 17 et 18
  await sacn(E18({ saved: 16, num: 40 }));
  await rp.evaluate((id) => gwOpenMonitor(id), s.id);
  const rows = await rp.evaluate(() => [...document.querySelectorAll('#gwMonRows .gw-ch')].map((el) => el.querySelector('.gw-ch-m').textContent));
  assert.equal(rows.length, 18);
  assert.equal(rows[16], 'n°16 · Feu foyer');
  assert.equal(rows[17], 'n°40 · b.png');
  assert.equal(rows[10], 'figée');
  // PDF : récapitulatif des emplacements
  const html = await rp.evaluate(() => gwChannelsPdfHtml(new Date(2026, 11, 3, 9, 41)));
  assert.match(html, /Étendu 18 — 18 canaux/);
  assert.match(html, /Effets enregistrés — canal 17/);
  assert.match(html, /<td class="num">16<\/td><td class="num">16<\/td><td>Feu foyer · Feu · vitesse figée<\/td>/);
  assert.match(html, /Gyro · Police · vitesse au canal 11 · <b>Flashs<\/b>/);
  assert.match(html, /1–15, 18–255<\/td><td class="num">1–15, 18–255<\/td><td>Libres : ne font rien/);
  assert.match(html, /Médias — canaux 12 et 18/);
  assert.match(html, /<td class="num">10–19<\/td><td class="num">1<\/td><td>a\.png<\/td>/);
  assert.match(html, /<td class="num">—<\/td><td class="num">40<\/td><td>b\.png<\/td>/);
  assert.match(html, /20–255<\/td><td class="num">2–39, 41–255<\/td>/);
  await close();
});

test('écran : page dmx:slots validée (schéma), remplace sa plage, effet en cours réappliqué ; look d\'un n° absent : effet arrêté', async () => {
  const { page, errors, close } = await openPage(browser);
  await page.evaluate(() => screenJoinSession(SRP.createPairing()));
  const r = await page.evaluate(() => {
    const ok = MSG_ROUTES['dmx:slots'].validate({ page: 0, effects: [{ n: 2, effect: 'fire', params: { speed: 2, intensity: 80 }, speed: 'fixed' }] });
    const bad = [
      { page: 0, effects: [{ n: 40, effect: 'fire', params: {}, speed: 'fixed' }] },
      { page: 0, effects: [{ n: 2, effect: 'fire', params: { eval: 1 }, speed: 'fixed' }] },
      { page: 9, effects: [] },
    ].map((m) => MSG_ROUTES['dmx:slots'].validate(m));
    screenDmxSlots({ page: 0, effects: [{ n: 2, effect: 'fire', params: { speed: 2, intensity: 80 }, speed: 'fixed' }] });
    screenApplyDmxLook({ seq: 1, live: true, look: { color: '#000000', effect: { slot: 2, intensity: 50 } } });
    const a = [_screenEffect, _screenFxParams.speed, _screenFxParams.intensity];
    screenDmxSlots({ page: 0, effects: [{ n: 2, effect: 'fire', params: { speed: 4, intensity: 80 }, speed: 'fixed' }] });
    const b = _screenFxParams.speed;
    screenDmxSlots({ page: 0, effects: [] });
    screenApplyDmxLook({ seq: 2, live: true, look: { color: '#000000', effect: { slot: 3, intensity: 50 } } });
    return { ok, bad, a, b, after: _screenEffect, stored: localStorage.getItem('setremote-dmx-slots-v1') };
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.bad, [false, false, false]);
  assert.deepEqual(r.a, ['fire', 2, 40]);
  assert.equal(r.b, 4, 'table changée : réappliquée');
  assert.equal(r.after, null);
  assert.equal(r.stored, JSON.stringify({ v: 1, list: [] }));
  assert.deepEqual(errors, []);
  await close();
});

// ── Projet .rem ──
const exportB64 = (page, opts) => page.evaluate(async (o) => _prjBytesToB64(new Uint8Array(await (await projectExport(o)).arrayBuffer())), opts);
const setFile = (page, buf) => page.evaluate((b64) => { window.__f = new File([_prjB64ToBytes(b64)], 'p.rem', { type: 'application/zip' }); }, Buffer.from(buf).toString('base64'));

test('.rem : emplacements et n° DMX toujours exportés (sans les fichiers), aller-retour, « Ajouter » sans renuméroter', async () => {
  const A = await remote();
  await A.page.evaluate(() => { selectEffect('fire', true); fxSlotSave(5, 'Feu foyer', 'channel'); stopAllEffects(); });
  await addImages(A.page, ['lettre.png', 'carte.png']);
  await A.page.evaluate(() => mediaDmxSet(_mediaPool[1].id, 30));
  const z = unzip(Buffer.from(await exportB64(A.page, { name: 'DMX' }), 'base64'));
  const mem = json(z, 'data/memories.json');
  assert.deepEqual(mem.slots.map((s) => [s.n, s.name, s.effect, s.speed]), [[5, 'Feu foyer', 'fire', 'channel']]);
  assert.deepEqual(mem.dmxMedia, [{ n: 1, name: 'lettre.png', kind: 'img' }, { n: 30, name: 'carte.png', kind: 'img' }]);
  assert.ok(!z.has('data/media.json'), 'fichiers des médias facultatifs');
  const zm = unzip(Buffer.from(await exportB64(A.page, { name: 'DMX', includeMedia: true }), 'base64'));
  assert.deepEqual(json(zm, 'data/media.json').list.map((m) => [m.name, m.dmx]), [['lettre.png', 1], ['carte.png', 30]]);
  // Remplacer dans une page vierge : tout revient
  const B = await remote();
  await setFile(B.page, Buffer.from(await exportB64(A.page, { name: 'DMX', includeMedia: true }), 'base64'));
  let r = await B.page.evaluate(() => projectImport(window.__f, { mode: 'replace', sections: ['memories', 'media'] }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(await B.page.evaluate(() => fxSlots.map((s) => [s.n, s.name, s.effect, s.speed])), [[5, 'Feu foyer', 'fire', 'channel']]);
  assert.deepEqual(await pool(B.page), [['lettre.png', 1], ['carte.png', 30]]);
  // Ajouter : un n° déjà pris est gardé, l'importé ignoré
  await B.page.evaluate(() => { selectEffect('candle', true); fxSlotSave(5, 'Bougie', 'fixed'); fxSlotSave(6, 'Bougie 6', 'fixed'); });
  await setFile(B.page, Buffer.from(await exportB64(A.page, { name: 'DMX' }), 'base64'));
  r = await B.page.evaluate(() => projectImport(window.__f, { mode: 'merge', sections: ['memories'] }));
  assert.equal(r.ok, true);
  assert.deepEqual(await B.page.evaluate(() => fxSlots.map((s) => [s.n, s.name])), [[5, 'Bougie'], [6, 'Bougie 6']]);
  assert.equal(r.sections.memories.skipped, 1);
  assert.deepEqual(A.errors, []); assert.deepEqual(B.errors, []);
  await A.close(); await B.close();
});

test('.rem : migration d\'un ancien projet (médias sans n° DMX → position, sans emplacements)', async () => {
  const A = await remote();
  await addImages(A.page, ['un.png', 'deux.png', 'trois.png']);
  const z = unzip(Buffer.from(await exportB64(A.page, { name: 'Ancien', includeMedia: true }), 'base64'));
  // Fichier d'avant les n° DMX : ni dmx dans media.json, ni slots / dmxMedia
  const media = json(z, 'data/media.json');
  for (const m of media.list) delete m.dmx;
  const mem = json(z, 'data/memories.json');
  delete mem.slots; delete mem.dmxMedia;
  const entries = [...z.entries()].map(([name, e]) => ({ name, data: name === 'data/media.json' ? Buffer.from(JSON.stringify(media)) : name === 'data/memories.json' ? Buffer.from(JSON.stringify(mem)) : e.data }));
  const B = await remote();
  await addImages(B.page, ['existant.png']);
  await setFile(B.page, zip(entries));
  const r = await B.page.evaluate(() => projectImport(window.__f, { mode: 'replace', sections: ['memories', 'media'] }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(await pool(B.page), [['un.png', 1], ['deux.png', 2], ['trois.png', 3]]);
  assert.deepEqual(await B.page.evaluate(() => fxSlots), []);
  assert.deepEqual(A.errors, []); assert.deepEqual(B.errors, []);
  await A.close(); await B.close();
});
