// SPDX-License-Identifier: AGPL-3.0-only — © 2026 ITSI APP
// ══════════════════════════ SAISIE D'ADRESSE IP EN 4 CASES ══════════════════════════
// Composant commun pour tout champ d'adresse IPv4 (même comportement que
// Marmotte) : 4 cases de 0 à 255, un libellé par case.
//   • « . » ou « , » passe à la case suivante ; 3 chiffres, ou une valeur qui
//     ne peut plus grandir (26 → 260 > 255, 0), aussi ;
//   • Retour arrière dans une case vide revient à la précédente ;
//     ← au début / → à la fin d'une case passent à la voisine ;
//   • coller une adresse complète (« 192.168.1.20 », « 10,0,0,5 ») remplit
//     les 4 cases ;
//   • une valeur au-delà de 255 met la case en erreur (message sous les cases).
// Aujourd'hui, aucun écran de SetRemote ne demande d'adresse IP : l'IP de la
// passerelle DMX est lue sur l'appareil (net:info, lecture seule) et se règle
// dans les réglages du système. Le composant est prêt pour le premier champ.
//   ipInputHtml(id, label)  → HTML (conteneur .ip4#id)
//   ipInputValue(id)        → 'a.b.c.d' | null (incomplète ou invalide)
//   ipInputSet(id, ip)      → remplit les 4 cases (texte « a.b.c.d »)
// Événement 'ip4change' (detail : { value }) sur le conteneur à chaque saisie.
const IP4_MAX = 255;
const IP4_ERR = 'Chaque nombre va de 0 à 255.';
const _IP4_PASTE_RE = /^\s*(\d{1,3})\s*[.,]\s*(\d{1,3})\s*[.,]\s*(\d{1,3})\s*[.,]\s*(\d{1,3})\s*$/;

function ipInputHtml(id, label) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let h = '<div class="ip4" id="' + esc(id) + '" role="group" aria-labelledby="' + esc(id) + '-lbl">'
    + '<span class="ip4-label" id="' + esc(id) + '-lbl">' + esc(label) + '</span><div class="ip4-boxes">';
  for (let i = 0; i < 4; i++) {
    h += (i ? '<span class="ip4-dot" aria-hidden="true">.</span>' : '')
      + '<label class="ip4-box"><input type="text" inputmode="decimal" maxlength="3" autocomplete="off" spellcheck="false"'
      + ' class="ip4-in" id="' + esc(id) + '-' + i + '" data-i="' + i + '" aria-describedby="' + esc(id) + '-err">'
      + '<span class="ip4-sub">Octet ' + (i + 1) + '</span></label>';
  }
  return h + '</div><p class="ip4-err" id="' + esc(id) + '-err" role="alert"></p></div>';
}
function _ip4Inputs(root) { return [...root.querySelectorAll('.ip4-in')]; }
function ipInputValue(id) {
  const root = document.getElementById(id);
  if (!root) return null;
  const v = _ip4Inputs(root).map((el) => el.value);
  return v.every((x) => /^\d{1,3}$/.test(x) && +x <= IP4_MAX) ? v.map((x) => String(+x)).join('.') : null;
}
function ipInputSet(id, ip) {
  const root = document.getElementById(id);
  const m = root && _IP4_PASTE_RE.exec(String(ip || ''));
  if (!root) return;
  _ip4Inputs(root).forEach((el, i) => { el.value = m ? m[i + 1] : ''; });
  _ip4Check(root);
}
// Erreur : une case au-delà de 255
function _ip4Check(root) {
  let bad = false;
  for (const el of _ip4Inputs(root)) {
    const b = el.value !== '' && +el.value > IP4_MAX;
    el.classList.toggle('bad', b);
    el.setAttribute('aria-invalid', String(b));
    bad = bad || b;
  }
  const err = root.querySelector('.ip4-err');
  if (err) err.textContent = bad ? IP4_ERR : '';
  root.dispatchEvent(new CustomEvent('ip4change', { detail: { value: ipInputValue(root.id) } }));
  return !bad;
}
function _ip4Go(root, i, atEnd) {
  const el = _ip4Inputs(root)[i];
  if (!el) return false;
  el.focus();
  const p = atEnd ? el.value.length : 0;
  try { el.setSelectionRange(atEnd ? p : 0, el.value.length); } catch (_) {}
  return true;
}
// La valeur ne peut plus grandir : 3 chiffres, « 0 », ou ×10 au-delà de 255
const _ip4Full = (v) => v.length >= 3 || v === '0' || (v !== '' && +v * 10 > IP4_MAX);

document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.classList || !el.classList.contains('ip4-in')) return;
  const root = el.closest('.ip4'), i = +el.dataset.i;
  // Séparateur tapé (claviers sans keydown fiable) : passe à la case suivante
  const sep = /[.,]/.test(el.value);
  el.value = el.value.replace(/\D/g, '').slice(0, 3);
  const ok = _ip4Check(root);
  if (sep) { if (el.value !== '') _ip4Go(root, i + 1, false); return; }
  if (ok && e.inputType !== 'deleteContentBackward' && _ip4Full(el.value)) _ip4Go(root, i + 1, false);
});
document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (!el.classList || !el.classList.contains('ip4-in')) return;
  const root = el.closest('.ip4'), i = +el.dataset.i;
  const start = el.selectionStart, end = el.selectionEnd;
  if (e.key === '.' || e.key === ',' || e.key === 'Decimal') {
    e.preventDefault();
    if (el.value !== '') _ip4Go(root, i + 1, false);
  } else if (e.key === 'Backspace' && el.value === '' && i > 0) {
    e.preventDefault();
    _ip4Go(root, i - 1, true);
  } else if (e.key === 'ArrowLeft' && start === 0 && end === 0 && i > 0) {
    e.preventDefault();
    _ip4Go(root, i - 1, true);
  } else if (e.key === 'ArrowRight' && start === el.value.length && i < 3) {
    e.preventDefault();
    _ip4Go(root, i + 1, false);
  }
});
document.addEventListener('paste', (e) => {
  const el = e.target;
  if (!el.classList || !el.classList.contains('ip4-in')) return;
  const txt = (e.clipboardData || window.clipboardData).getData('text');
  const m = _IP4_PASTE_RE.exec(txt || '');
  if (!m) return; // morceau d'adresse : collé dans la case, filtré par l'événement input
  e.preventDefault();
  const root = el.closest('.ip4');
  _ip4Inputs(root).forEach((x, k) => { x.value = m[k + 1]; });
  _ip4Check(root);
  _ip4Go(root, 3, true);
});
