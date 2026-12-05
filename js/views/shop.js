import * as store from '../store.js';
import { S, on, h, num, eur, openModal, closeModal, rerender, toast } from '../ui.js';
import { invalidateIngCache } from '../nutrition.js';
import { getPlan, shoppingItems, fmtAmount, cost, STORES, fmtDate } from '../planner.js';
import { SECTIONS } from '../data/ingredients.js';

function shopDoc() { return { checked: {}, manual: [], ...store.get('shopping', {}) }; }

export function renderShop() {
  const plan = getPlan();
  const doc = shopDoc();
  const storeIdx = store.local.get('store', 1);
  const scope = S.ui.shopScope || 'all';
  const ids = scope === 'all' ? null : [scope];
  const items = shoppingItems(plan, ids);
  const wk = plan?.weekStart || '';
  const ck = id => doc.checked[`${wk}:${scope}:${id}`];

  const buy = items.filter(x => !x.ing.pantry);
  const pantry = items.filter(x => x.ing.pantry);
  const totals = STORES.map((_, i) => buy.reduce((s, x) => s + cost(x.ing, x.g, i), 0));
  const best = buy.reduce((s, x) => s + Math.min(...STORES.map((_, i) => cost(x.ing, x.g, i))), 0);
  const cheapest = totals.indexOf(Math.min(...totals));

  const bySec = {};
  for (const x of buy) (bySec[x.ing.sec] ??= []).push(x);
  const sections = Object.entries(SECTIONS).filter(([k]) => bySec[k]).map(([k, s]) => `<h3>${s.emoji} ${s.name}</h3>
    <div class="card list-tight">${bySec[k].sort((a, b) => a.ing.name.localeCompare(b.ing.name)).map(x => {
      const prices = STORES.map((_, i) => cost(x.ing, x.g, i));
      const minI = prices.indexOf(Math.min(...prices));
      return `<label class="shoprow ${ck(x.id) ? 'checked' : ''}">
        <input type="checkbox" ${ck(x.id) ? 'checked' : ''} data-change="shopCheck" data-id="${x.id}">
        <span class="sname2">${h(x.ing.name)}</span>
        <span class="samt">${fmtAmount(x.ing, x.g)}</span>
        <button class="sprice ${minI === storeIdx ? 'best' : ''}" data-act="editPrice" data-id="${x.id}" title="Muuda hinda">${eur(prices[storeIdx])}</button>
      </label>`;
    }).join('')}</div>`).join('');

  const manual = doc.manual.map((m, i) => `<label class="shoprow ${m.done ? 'checked' : ''}"><input type="checkbox" ${m.done ? 'checked' : ''} data-change="manualCheck" data-i="${i}"><span class="sname2">${h(m.name)}</span><button class="iconbtn" data-act="manualDel" data-i="${i}">✕</button></label>`).join('');

  return `<header class="vh"><h1>Ostunimekiri</h1></header>
    ${!plan ? '<div class="card empty">Ostunimekiri tekib nädala plaanist.<br><button class="btn primary mt" data-act="goTab" data-tab="plaan">Koosta plaan</button></div>' : `
    <div class="chips">
      <button class="chip ${scope === 'all' ? 'on' : ''}" data-act="shopScope" data-s="all">Kogu nädal</button>
      ${plan.sessions.map(s => `<button class="chip ${scope === s.id ? 'on' : ''}" data-act="shopScope" data-s="${s.id}">Prep ${fmtDate(s.prepDate)}</button>`).join('')}
    </div>
    <div class="card">
      <div class="stores">${STORES.map((n, i) => `<button class="store ${i === storeIdx ? 'on' : ''} ${i === cheapest ? 'cheap' : ''}" data-act="pickStore" data-i="${i}"><span>${n}</span><b>${eur(totals[i])}</b>${i === cheapest ? '<small>odavaim</small>' : ''}</button>`).join('')}</div>
      <div class="muted small mt-s">Kui osta iga asi sealt, kus see on odavaim: <b>${eur(best)}</b>. Hinnad on ligikaudsed: puuduta hinda, et seda muuta. Arvestatud on täpne kogus, mitte terve pakk.</div>
    </div>
    ${sections}
    ${pantry.length ? `<details class="card"><summary>🧂 Kontrolli, kas kodus on olemas (${pantry.length})</summary>
      ${pantry.map(x => `<label class="shoprow ${ck(x.id) ? 'checked' : ''}"><input type="checkbox" ${ck(x.id) ? 'checked' : ''} data-change="shopCheck" data-id="${x.id}"><span class="sname2">${h(x.ing.name)}</span><span class="samt">${fmtAmount(x.ing, x.g)}</span></label>`).join('')}</details>` : ''}`}
    <h3>✍️ Muud asjad</h3>
    <div class="card list-tight">${manual}
      <form class="row gap" id="manual-form"><input name="n" placeholder="nt hambapasta, kohv…" class="grow"><button class="btn small">Lisa</button></form></div>
    <div class="row gap center mt"><button class="btn ghost small" data-act="shopClear">Eemalda linnukesed</button></div>`;
}

export function mountShop() {
  document.getElementById('manual-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const v = e.target.n.value.trim();
    if (!v) return;
    store.update('shopping', d => { d.manual ??= []; d.manual.push({ name: v, done: false }); }, shopDoc());
    rerender();
  });
}

on('shopScope', el => { S.ui.shopScope = el.dataset.s; rerender(); });
on('pickStore', el => { store.local.set('store', Number(el.dataset.i)); rerender(); });
on('shopCheck', el => {
  const wk = getPlan()?.weekStart || '';
  const key = `${wk}:${S.ui.shopScope || 'all'}:${el.dataset.id}`;
  store.update('shopping', d => { d.checked ??= {}; if (el.checked) d.checked[key] = 1; else delete d.checked[key]; }, shopDoc());
  el.closest('.shoprow').classList.toggle('checked', el.checked);
});
on('manualCheck', el => {
  store.update('shopping', d => { d.manual[Number(el.dataset.i)].done = el.checked; }, shopDoc());
  el.closest('.shoprow').classList.toggle('checked', el.checked);
});
on('manualDel', el => { store.update('shopping', d => { d.manual.splice(Number(el.dataset.i), 1); }, shopDoc()); rerender(); });
on('shopClear', () => {
  store.update('shopping', d => { d.checked = {}; d.manual = (d.manual || []).filter(m => !m.done); }, shopDoc());
  rerender();
});

on('editPrice', (el, e) => {
  e?.preventDefault();
  const id = el.dataset.id;
  import('../nutrition.js').then(({ ingMap }) => {
    const ing = ingMap()[id];
    const body = openModal(`<h2>Hind: ${h(ing.name)}</h2><p class="muted small">€ kilogrammi kohta${ing.unit ? ` (1 ${ing.unit} ≈ ${ing.ug} g)` : ''}</p>
      <form class="form" id="price-form"><div class="grid3">${STORES.map((n, i) => `<label>${n}<input type="number" step="0.01" name="p${i}" value="${ing.pr?.[i] ?? 0}"></label>`).join('')}</div>
      <button class="btn primary block">Salvesta</button></form>`, { cls: 'small' });
    body.querySelector('#price-form').addEventListener('submit', ev => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      store.update('prices', d => { d[id] = STORES.map((_, i) => Number(fd.get('p' + i)) || 0); }, {});
      invalidateIngCache();
      closeModal();
      toast('Hind salvestatud (ühine mõlemale)');
      rerender();
    });
  });
});
