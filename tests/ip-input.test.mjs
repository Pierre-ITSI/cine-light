// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// Saisie d'adresse IP en 4 cases (web/js/47-ip-input.js) : « . » / « , »,
// 3 chiffres ou valeur qui ne peut plus grandir → case suivante, retour
// arrière dans une case vide → case précédente, coller une adresse complète,
// erreur au-delà de 255, un libellé par case.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launchBrowser, openPage } from './helpers/harness.mjs';

let browser, ctx;
before(async () => {
  browser = await launchBrowser();
  ctx = await openPage(browser);
  await ctx.page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'ipTest';
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;padding:16px';
    d.innerHTML = ipInputHtml('ipA', 'Adresse IP');
    document.body.append(d);
    window.__ipEvents = [];
    document.getElementById('ipA').addEventListener('ip4change', (e) => window.__ipEvents.push(e.detail.value));
  });
});
after(async () => { await ctx?.close(); await browser?.close(); });

const vals = () => ctx.page.evaluate(() => [0, 1, 2, 3].map((i) => document.getElementById('ipA-' + i).value));
const focused = () => ctx.page.evaluate(() => document.activeElement.id);
const reset = () => ctx.page.evaluate(() => { ipInputSet('ipA', ''); window.__ipEvents = []; document.getElementById('ipA-0').focus(); });

test('libellés : groupe nommé, un libellé par case, 3 chiffres au plus', async () => {
  const { page } = ctx;
  assert.equal(await page.getAttribute('#ipA', 'role'), 'group');
  assert.equal(await page.textContent('#ipA-lbl'), 'Adresse IP');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#ipA .ip4-box')].map((b) => [b.querySelector('.ip4-sub').textContent, b.querySelector('input').maxLength])),
    [['Octet 1', 3], ['Octet 2', 3], ['Octet 3', 3], ['Octet 4', 3]]);
  // Le libellé de chaque case la nomme (label englobant)
  assert.equal(await page.evaluate(() => document.getElementById('ipA-2').labels[0].textContent), 'Octet 3');
});

test('« . » et « , » passent à la case suivante ; 3 chiffres aussi ; une valeur qui ne peut plus grandir aussi', async () => {
  const { page } = ctx;
  await reset();
  await page.keyboard.type('192.168,1.20');
  assert.deepEqual(await vals(), ['192', '168', '1', '20']);
  assert.equal(await page.evaluate(() => ipInputValue('ipA')), '192.168.1.20');
  await reset();
  await page.keyboard.type('10010010');
  assert.deepEqual(await vals(), ['100', '100', '10', ''], '3 chiffres → suivante');
  await reset();
  await page.keyboard.type('2605');
  assert.deepEqual(await vals(), ['26', '0', '5', ''], '26 ne peut plus grandir (260 > 255), 0 non plus');
  await reset();
  await page.keyboard.type('.');
  assert.equal(await focused(), 'ipA-0', 'case vide : le point ne saute pas');
  assert.deepEqual(await vals(), ['', '', '', '']);
  // Séparateur arrivé par l'événement input (clavier mobile sans keydown fiable)
  await page.evaluate(() => { const el = document.getElementById('ipA-0'); el.value = '12.'; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '.' })); });
  assert.deepEqual(await vals(), ['12', '', '', '']);
  assert.equal(await focused(), 'ipA-1');
  // Lettres filtrées
  await page.keyboard.type('a7b');
  assert.deepEqual(await vals(), ['12', '7', '', '']);
});

test('retour arrière dans une case vide : case précédente ; flèches aux bords', async () => {
  const { page } = ctx;
  await reset();
  await page.keyboard.type('10.0.');
  assert.equal(await focused(), 'ipA-2');
  await page.keyboard.press('Backspace');
  assert.equal(await focused(), 'ipA-1');
  await page.keyboard.press('Backspace');
  assert.deepEqual(await vals(), ['10', '', '', '']);
  await page.keyboard.press('Backspace');
  assert.equal(await focused(), 'ipA-0');
  await page.keyboard.press('Backspace');
  assert.deepEqual(await vals(), ['1', '', '', '']);
  await page.keyboard.press('ArrowRight');
  assert.equal(await focused(), 'ipA-1');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focused(), 'ipA-0');
});

test('coller une adresse complète remplit les 4 cases ; un morceau reste dans la case', async () => {
  const { page } = ctx;
  await reset();
  const paste = (txt, id) => page.evaluate(([txt, id]) => {
    const dt = new DataTransfer(); dt.setData('text', txt);
    const el = document.getElementById(id); el.focus();
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    const used = !el.dispatchEvent(ev);
    return used;
  }, [txt, id]);
  assert.equal(await paste(' 10,0,0,5 ', 'ipA-2'), true);
  assert.deepEqual(await vals(), ['10', '0', '0', '5']);
  assert.equal(await focused(), 'ipA-3');
  assert.equal(await page.evaluate(() => ipInputValue('ipA')), '10.0.0.5');
  assert.equal(await page.evaluate(() => window.__ipEvents.at(-1)), '10.0.0.5');
  await reset();
  assert.equal(await paste('192', 'ipA-0'), false, 'morceau : collage normal');
});

test('au-delà de 255 : case en erreur, message, adresse refusée ; corrigée : message retiré', async () => {
  const { page } = ctx;
  await reset();
  // Au clavier, 30 ne peut plus grandir : le 0 suivant part dans la case 2
  await page.keyboard.type('300');
  assert.deepEqual(await vals(), ['30', '0', '', '']);
  // Collé ou corrigé dans la case : 300 reste, en erreur, sans sauter
  await reset();
  await page.fill('#ipA-0', '300');
  assert.deepEqual(await vals(), ['300', '', '', '']);
  assert.equal(await focused(), 'ipA-0', 'valeur fausse : on reste sur la case');
  assert.equal(await page.getAttribute('#ipA-0', 'aria-invalid'), 'true');
  assert.equal(await page.textContent('#ipA-err'), 'Chaque nombre va de 0 à 255.');
  assert.equal(await page.isVisible('#ipA-err'), true);
  await page.evaluate(() => ipInputSet('ipA', '192.168.1.999'));
  assert.equal(await page.evaluate(() => ipInputValue('ipA')), null);
  assert.equal(await page.getAttribute('#ipA-3', 'aria-invalid'), 'true');
  await page.evaluate(() => ipInputSet('ipA', '192.168.1.9'));
  assert.equal(await page.textContent('#ipA-err'), '');
  assert.equal(await page.isVisible('#ipA-err'), false);
  assert.equal(await page.evaluate(() => ipInputValue('ipA')), '192.168.1.9');
  assert.deepEqual(ctx.errors, []);
});
