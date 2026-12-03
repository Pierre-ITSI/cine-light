// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// Étendu 18 (effets enregistrés, médias à n° fixe) et table des emplacements :
// décodage, plages, « emplacement libre = pas de changement », moteur, messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONALITIES, FixtureDecoder, decode, directOf, footprint, defaultSlice, EFFECTS,
  SAVED_EFFECT_ITEMS, MEDIA_NUMBERS,
} from '../personalities.js';
import { encodeLook, expandLook, lookKey, slotMessages, slotPage, SLOT_PAGES, SLOT_PAGE_SIZE } from '../messages.js';
import { GatewayEngine } from '../engine.js';
import { explainInvalid } from '../../protocol/schema.js';
import { sacnData, fakeClock } from './helpers.js';

const fx = (entries) => new Map(entries);
// Trame Étendu 18 : dimmer plein, couleur blanche ; ch(n) = valeur du canal n
function frame(over) {
  const f = [255, 255, 255, 255, 255, 54, 128, 0, 0, 0, 128, 0, 0, 0, 0, 0, 0, 0];
  for (const [n, v] of Object.entries(over || {})) f[Number(n) - 1] = v;
  return f;
}

test('Étendu 18 : canaux 1 à 16 identiques à l’Étendu 16, canaux 17 et 18 directs', () => {
  const e16 = PERSONALITIES.extended16, e18 = PERSONALITIES.extended18;
  assert.equal(e18.name, 'Étendu 18');
  assert.equal(footprint('extended18'), 18);
  assert.equal(footprint('extended16'), 16, 'Étendu 16 inchangé');
  assert.deepEqual(e18.channels.slice(0, 16), e16.channels, 'mêmes 16 premiers canaux (consoles existantes)');
  assert.deepEqual(e18.channels.slice(16).map((c) => [c.n, c.key, c.label, c.default]), [
    [17, 'savedEffect', 'Effet enregistré', 0],
    [18, 'mediaNumber', 'Média n°', 0],
  ]);
  for (const c of e18.channels.slice(16)) {
    assert.deepEqual(c.ranges.map((r) => [r.from, r.to]), [[0, 0], [1, 255]]);
  }
  assert.deepEqual([...defaultSlice('extended18')].slice(16), [0, 0]);
  assert.deepEqual([SAVED_EFFECT_ITEMS, MEDIA_NUMBERS], [255, 255]);
  assert.deepEqual([directOf(0, 255), directOf(1, 255), directOf(255, 255), directOf(30, 20)], [0, 1, 255, null]);
});

test('Étendu 16 : canal Effet toujours 10–149, 150–255 pas de changement (aucun emplacement ajouté)', () => {
  const ranges = PERSONALITIES.extended16.channels[9].ranges;
  assert.deepEqual(ranges.at(-1), { from: 150, to: 255, label: 'Pas de changement' });
  assert.equal(ranges.length, 2 + EFFECTS.length + 1);
});

test('Étendu 18 : effet enregistré (0 = le canal 10 décide, libre = pas de changement)', () => {
  const slots = { effects: fx([[1, { name: 'fire', speed: 'fixed' }], [7, { name: 'police', speed: 'channel' }]]), media: null };
  const d = new FixtureDecoder('extended18', slots);
  const eff = (o) => d.decode(frame(o)).look.effect;
  assert.equal(eff({}), null, 'repos : aucun effet');
  assert.deepEqual(eff({ 17: 1 }), { slot: 1, intensity: 100 }, 'vitesse figée : aucune vitesse envoyée');
  assert.deepEqual(eff({ 17: 2 }), { slot: 1, intensity: 100 }, 'n° 2 libre : pas de changement');
  assert.deepEqual(eff({ 17: 7, 11: 0 }), { slot: 7, intensity: 100, speed: 0.5 }, 'vitesse au canal 11 : min de Police');
  assert.deepEqual(eff({ 17: 7, 11: 255 }), { slot: 7, intensity: 100, speed: 8 });
  assert.deepEqual(eff({ 17: 7, 1: 128, 2: 0 }).intensity, 50, 'le Dimmer reste maître');
  assert.deepEqual(eff({ 17: 0, 10: 140 }), { name: 'fire', speed: 5.269, intensity: 100 }, '0 : le canal 10 décide (vitesse 128)');
  assert.deepEqual(eff({ 17: 7, 10: 140 }).slot, 7, 'l’effet enregistré passe avant le canal 10');
  assert.deepEqual(eff({ 17: 0, 10: 0 }), null);
});

test('Étendu 18 : sans table (null), aucun effet enregistré n’existe', () => {
  const d = new FixtureDecoder('extended18');
  assert.equal(d.decode(frame({ 17: 5 })).look.effect, null);
  assert.equal(d.decode(frame({ 17: 5, 10: 10 })).look.effect.name, 'chaser');
});

test('emplacement supprimé ensuite : l’effet enregistré s’arrête, le canal 10 reprend', () => {
  const slots = { effects: fx([[3, { name: 'candle', speed: 'fixed' }]]), media: null };
  const d = new FixtureDecoder('extended18', slots);
  assert.equal(d.decode(frame({ 17: 3, 10: 20 })).look.effect.slot, 3);
  d.slots = { effects: fx([]), media: null };
  assert.equal(d.decode(frame({ 17: 3, 10: 20 })).look.effect.name, 'noise');
});

test('médias : n° DMX → position dans le pool ; n° libre = pas de changement (Étendu 16 et 18)', () => {
  const slots = { effects: null, media: fx([[1, 4], [2, 1], [30, 2]]) };
  const d16 = new FixtureDecoder('extended16', slots);
  const m16 = (v) => d16.decode(frame({ 12: v }).slice(0, 16)).look.media;
  assert.deepEqual(m16(10), { index: 4, playback: 'play' }, 'n° 1 → 4e du pool');
  assert.deepEqual(m16(30), { index: 4, playback: 'play' }, 'n° 3 libre : pas de changement');
  assert.deepEqual(m16(20), { index: 1, playback: 'play' });
  assert.equal(m16(0), null, '0 : masqué');
  const d18 = new FixtureDecoder('extended18', slots);
  const m18 = (o) => d18.decode(frame(o)).look.media;
  assert.deepEqual(m18({ 18: 30 }), { index: 2, playback: 'play' }, 'canal 18 : n° 30 = valeur 30');
  assert.deepEqual(m18({ 18: 31 }), { index: 2, playback: 'play' }, 'n° 31 libre : pas de changement');
  assert.deepEqual(m18({ 18: 0, 12: 10 }), { index: 4, playback: 'play' }, '0 : le canal 12 décide');
  assert.deepEqual(m18({ 18: 2, 12: 10, 13: 128 }), { index: 1, playback: 'loop' }, 'le canal 18 passe avant le 12');
  assert.equal(m18({ 18: 0, 12: 0 }), null);
});

test('médias sans table : comportement d’avant (n° = position)', () => {
  assert.deepEqual(decode('extended16', frame({ 12: 30 }).slice(0, 16)).media, { index: 3, playback: 'play' });
  assert.deepEqual(decode('extended18', frame({ 18: 200 })).media, { index: 200, playback: 'play' });
});

test('look : forme réseau d’un effet enregistré, clé, retour, schéma', () => {
  const look = { color: '#ffffff', strobe: { active: false, freq: 0, dur: 0 }, effect: { slot: 12, intensity: 80 }, media: { index: 120, playback: 'play' }, blackout: false };
  const w = encodeLook(look);
  assert.deepEqual(w, { color: '#ffffff', effect: { slot: 12, intensity: 80 }, media: { index: 120, playback: 'play' } });
  assert.deepEqual(expandLook(w), look);
  assert.equal(explainInvalid({ type: 'dmx:look', seq: 1, live: true, look: w }), null);
  const withSpeed = encodeLook({ ...look, effect: { slot: 12, intensity: 80, speed: 2.5 } });
  assert.deepEqual(withSpeed.effect, { slot: 12, intensity: 80, speed: 2.5 });
  assert.notEqual(lookKey(look), lookKey({ ...look, effect: { slot: 12, intensity: 80, speed: 2.5 } }));
  assert.notEqual(lookKey(look), lookKey({ ...look, effect: { slot: 13, intensity: 80 } }));
  for (const bad of [{ slot: 0, intensity: 1 }, { slot: 256, intensity: 1 }, { slot: 3, name: 'fire', speed: 1, intensity: 1 }, { slot: 3 }]) {
    assert.equal(expandLook({ color: '#000000', effect: bad }), null, JSON.stringify(bad));
    assert.notEqual(explainInvalid({ type: 'dmx:look', seq: 1, live: true, look: { color: '#000000', effect: bad } }), null);
  }
  assert.equal(expandLook({ color: '#000000', media: { index: 501, playback: 'play' } }), null, 'position ≤ 500 (taille du pool)');
});

test('dmx:slots : pages de 32 n°, plage remplacée, conformes au schéma', () => {
  assert.deepEqual([SLOT_PAGE_SIZE, SLOT_PAGES], [32, 8]);
  assert.deepEqual([slotPage(1), slotPage(32), slotPage(33), slotPage(255)], [0, 0, 1, 7]);
  const list = [
    { n: 33, effect: 'fire', params: { speed: 3, intensity: 100, color1: '#ff7314', color2: '#3c0a00' }, speed: 'fixed' },
    { n: 1, effect: 'police', params: { speed: 2 }, speed: 'channel' },
    { n: 255, effect: 'tv', params: { speed: 4, blocks: ['#2552ff', '#ff3414'] } },
    { n: 256, effect: 'fire' }, { n: 2, effect: 'inconnu' },
  ];
  const all = slotMessages(list);
  assert.equal(all.length, 8, 'toutes les pages : les plages libres sont vidées aussi');
  assert.deepEqual(all.map((m) => m.effects.map((e) => e.n)), [[1], [33], [], [], [], [], [], [255]]);
  assert.equal(all[7].effects[0].speed, 'fixed', 'vitesse figée par défaut');
  for (const m of all) assert.equal(explainInvalid(m, { direction: 'r2s' }), null, JSON.stringify(m));
  assert.deepEqual(slotMessages(list, [1]).map((m) => m.page), [1]);
  assert.notEqual(explainInvalid({ type: 'dmx:slots', page: 0, effects: [list[1], list[1]] }), null, 'doublon refusé');
  assert.notEqual(explainInvalid({ type: 'dmx:slots', page: 8, effects: [] }), null);
  assert.notEqual(explainInvalid({ type: 'dmx:slots', page: 0, effects: [], target: { screens: ['abc'] } }), null);
  assert.equal(explainInvalid({ type: 'dmx:slots', page: 0, effects: [] }, { direction: 's2r' }) !== null, true, 'télécommande → écran seulement');
  // 32 emplacements aux réglages les plus longs : sous le plafond d'un message (40 Kio)
  const full = Array.from({ length: 32 }, (_, i) => ({
    n: i + 1, effect: 'chaser', speed: 'channel',
    params: { speed: 6, intensity: 100, chaos: 100, drift: 100, count: 12, dir: 'out', shape: 'diamond', mode: 'bounce', invert: true, width: 100, wing: 4, rot: 359, lead: 1000, smooth: 100, fade: 1000, color1: '#ffffff', color2: '#000000', blocks: Array(8).fill('#123456') },
  }));
  const [big] = slotMessages(full, [0]);
  assert.equal(explainInvalid(big), null);
  assert.ok(JSON.stringify(big).length < 40 * 1024, JSON.stringify(big).length + ' octets');
});

test('moteur : setSlots re-décode aussitôt, sans redéclencher d’appel', () => {
  const clock = fakeClock();
  const sent = [];
  const A = 'screenAAAA01';
  const engine = new GatewayEngine({
    now: clock.now, patch: { [A]: { protocol: 'sacn', universe: 1, address: 1, personality: 'extended18' } },
    send: (m) => { assert.equal(explainInvalid(JSON.parse(JSON.stringify(m)), { direction: 'r2s' }), null, JSON.stringify(m)); sent.push(m); },
    callEntries: [{ kind: 'call', name: 'Maman' }, { kind: 'call', name: 'Papa' }],
  });
  engine.setSlots({ effects: { 5: { name: 'candle', speed: 'fixed' } }, media: [[2, 3]] });
  let seq = 0;
  const push = (o) => { clock.advance(50); engine.handlePacket(sacnData({ seq: ++seq, slots: frame(o) }), { address: '10.0.0.1' }); };
  push({ 17: 5, 18: 2, 14: 10 });
  assert.deepEqual(sent.at(-1).look.effect, { slot: 5, intensity: 100 });
  assert.deepEqual(sent.at(-1).look.media, { index: 3, playback: 'play' });
  push({ 17: 5, 18: 2, 14: 20 });
  const calls = () => sent.filter((m) => m.type === 'call:start').length;
  assert.equal(calls(), 1, 'appel 2 déclenché');
  // Le pool est réordonné : le n° 2 est maintenant 1er ; l'emplacement 5 est supprimé
  clock.advance(50);
  engine.setSlots({ effects: {}, media: { 2: 1 } });
  const last = sent.filter((m) => m.type === 'dmx:look').at(-1);
  assert.equal(last.look.effect, undefined, 'effet supprimé : arrêt');
  assert.deepEqual(last.look.media, { index: 1, playback: 'play' });
  assert.equal(calls(), 1, 'aucun appel rejoué');
  engine.setSlots(null);
  assert.equal(engine.slots, null);
});
