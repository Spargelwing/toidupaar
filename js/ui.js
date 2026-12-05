// Ühised UI abivahendid, rakenduse olek ja tegevuste register.
import * as store from './store.js';

export const S = {
  tab: 'tana',
  me: store.local.get('me'),
  unlocked: {},   // p -> { key, salt, data }
  ui: {},         // vaadete ajutine olek
};

export const actions = {};
export const on = (name, fn) => { actions[name] = fn; };

let _render = () => {};
export const setRenderer = fn => { _render = fn; };
export const rerender = () => _render();

export const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (n, d = 0) => (Math.round((n || 0) * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
export const eur = n => (n || 0).toFixed(2).replace('.', ',') + ' €';
export const EQ = { af: '🌀 Airfryer', ahi: '♨️ Ahi', pliit: '🍳 Pliit', mikro: '📡 Mikro' };
export const CAT = { prep: 'Meal prep', hommik: 'Hommik', snack: 'Snäkk' };

export function partner() { return S.me === 'a' ? 'b' : 'a'; }

// ---------- modaal ----------
let modalStack = [];
export function openModal(html, { onClose, cls = '' } = {}) {
  const root = document.getElementById('modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">
      <button class="modal-x" data-act="closeModal" aria-label="Sulge">✕</button>
      <div class="modal-body">${html}</div></div>`;
  wrap.addEventListener('click', e => { if (e.target === wrap) closeModal(); });
  root.appendChild(wrap);
  modalStack.push({ wrap, onClose });
  document.body.classList.add('noscroll');
  requestAnimationFrame(() => wrap.classList.add('open'));
  return wrap.querySelector('.modal-body');
}
export function updateModal(html) {
  const top = modalStack[modalStack.length - 1];
  if (top) top.wrap.querySelector('.modal-body').innerHTML = html;
}
export function closeModal() {
  const top = modalStack.pop();
  if (!top) return;
  top.wrap.remove();
  top.onClose?.();
  if (!modalStack.length) document.body.classList.remove('noscroll');
}
export function closeAllModals() { while (modalStack.length) closeModal(); }
export const modalOpen = () => modalStack.length > 0;
on('closeModal', () => closeModal());

export function toast(msg, ms = 2400) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

export function confirmBox(text, okLabel = 'Jah') {
  return new Promise(res => {
    const body = openModal(`<p class="confirm-text">${h(text)}</p>
      <div class="row gap end"><button class="btn ghost" data-r="0">Tühista</button><button class="btn primary" data-r="1">${h(okLabel)}</button></div>`,
    { onClose: () => res(false), cls: 'small' });
    body.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.r === '1';
      modalStack[modalStack.length - 1].onClose = null;
      closeModal();
      res(v);
    }));
  });
}

export function bar(val, target, label, unit = '', cls = '') {
  const pct = target ? Math.min(100, (val / target) * 100) : 0;
  return `<div class="bar ${cls}">
    <div class="bar-top"><span>${label}</span><span><b>${num(val)}</b> / ${num(target)} ${unit}</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>`;
}

export function nutrTable(n, title = '') {
  const kcalP = n.k ? Math.round((n.p * 4 / n.k) * 100) : 0;
  const rows = [
    ['Energia', `${num(n.k)} kcal`],
    ['Valk', `${num(n.p)} g <span class="muted">(${kcalP}% kcal)</span>`],
    ['Süsivesikud', `${num(n.c)} g`],
    ['…millest suhkrud', `${num(n.s)} g`],
    ['Rasvad', `${num(n.f)} g`],
    ['Kiudained', `${num(n.fi)} g`],
    ['Sool', `${num(n.na, 1)} g`],
  ];
  return `<table class="ntable">${title ? `<caption>${title}</caption>` : ''}${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
}

export function macroPills(n) {
  return `<span class="pill kcal">${num(n.k)} kcal</span><span class="pill prot">${num(n.p)} g valku</span><span class="pill carb">${num(n.c)} g süs.</span>`;
}
