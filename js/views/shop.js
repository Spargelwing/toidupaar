import * as store from '../store.js';
import { S, on, h, num, eur, openModal, closeModal, rerender, toast } from '../ui.js';
import { invalidateIngCache, allIngredients, ingMap } from '../nutrition.js';
import { getPlan, shoppingItems, fmtAmount, cost, STORES, fmtDate, planSettings, homeStock, cravings, today, addDays, mondayOf } from '../planner.js';
import { SECTIONS } from '../data/ingredients.js';
import { openBarbora } from './barbora.js';

function shopDoc() { return { checked: {}, manual: [], ...store.get('shopping', {}) }; }

export function renderShop() {
  const plan = getPlan();
  const doc = shopDoc();
  const storeIdx = store.local.get('store', 1);
  const scope = S.ui.shopScope || 'all';
  const ids = scope === 'all' ? null : [scope];
  const home = homeStock();
  const homeG = {};
  for (const x of home) if (x.ing) homeG[x.ing] = (homeG[x.ing] ?? 0) + (x.g ?? Infinity);
  const raw = shoppingItems(plan, ids);
  const items = raw.map(x => homeG[x.id] ? { ...x, g: Math.max(0, x.g - homeG[x.id]), home: true } : x).filter(x => x.g > 0.5);
  const covered = raw.filter(x => homeG[x.id] && x.g - homeG[x.id] <= 0.5);
  const budget = planSettings().budget;
  const wkStart = mondayOf(today());
  const spent = store.get('spend', []).filter(x => x.d >= wkStart && x.d < addDays(wkStart, 7));
  const spentSum = spent.reduce((a, x) => a + x.eur, 0);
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
        <span class="sname2">${h(x.ing.name)}${x.home ? ' <span class="muted small">(osa kodus)</span>' : ''}</span>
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
      ${budget ? `<div class="mt-s ${totals[storeIdx] > budget ? 'warnc' : 'okc'}">💶 Eelarve ${eur(budget)}: ${totals[storeIdx] > budget ? `${['Maximas', 'Rimis', 'Prismas'][storeIdx]} üle ${eur(totals[storeIdx] - budget)}` : `mahub, jääb ${eur(budget - totals[storeIdx])}`}</div>` : ''}
      <div class="muted small mt-s">Kui osta iga asi sealt, kus see on odavaim: <b>${eur(best)}</b>. Hinnad on ligikaudsed: puuduta hinda, et seda muuta. Arvestatud on täpne kogus, mitte terve pakk.</div>
    </div>
    <button class="btn block primary" data-act="barbora">🛒 Telli Barborast</button>
    ${sections}
    ${pantry.length ? `<details class="card"><summary>🧂 Kontrolli, kas kodus on olemas (${pantry.length})</summary>
      ${pantry.map(x => `<label class="shoprow ${ck(x.id) ? 'checked' : ''}"><input type="checkbox" ${ck(x.id) ? 'checked' : ''} data-change="shopCheck" data-id="${x.id}"><span class="sname2">${h(x.ing.name)}</span><span class="samt">${fmtAmount(x.ing, x.g)}</span></label>`).join('')}</details>` : ''}`}
    <h3>🏠 Kodus olemas</h3>
    <div class="card list-tight">
      ${home.map(x => `<div class="shoprow"><span class="sname2">${h(x.name)}</span><span class="samt">${x.g ? fmtAmount(ingMap()[x.ing] || {}, x.g) : ''}</span><button class="iconbtn" data-act="homeDel" data-id="${x.id}">✕</button></div>`).join('') || '<div class="muted small">Märgi siia, mis kodus juba olemas on (või mida ostsite). Need arvatakse ostunimekirjast maha ja plaan eelistab retsepte, mis need ära kasutavad.</div>'}
      ${covered.length ? `<div class="muted small">Seetõttu ei pea ostma: ${covered.map(x => h(x.ing.name)).join(', ')}</div>` : ''}
      <form class="row gap" id="home-form"><input name="n" list="home-dl" placeholder="nt kanafilee" class="grow"><input name="g" type="number" inputmode="numeric" placeholder="g" style="width:70px"><button class="btn small">Lisa</button></form>
      <datalist id="home-dl">${allIngredients().filter(i => !i.pantry).map(i => `<option value="${h(i.name)}">`).join('')}</datalist>
    </div>
    ${cravings().length ? `<h3>😋 Isud</h3><div class="card list-tight">${cravings().map(c => `<div class="shoprow"><span class="sname2">${h(c.text)}</span><button class="iconbtn" data-act="craveDel" data-id="${c.id}">✕</button></div>`).join('')}</div>` : ''}
    <h3>💶 Kulutused sel nädalal</h3>
    <div class="card list-tight">
      ${spent.map(x => `<div class="shoprow"><span class="sname2">${fmtDate(x.d)} ${h(x.note || '')}</span><span class="samt">${eur(x.eur)}</span><button class="iconbtn" data-act="spendDel" data-id="${x.id}">✕</button></div>`).join('')}
      <div class="${budget && spentSum > budget ? 'warnc' : ''}"><b>Kokku ${eur(spentSum)}</b>${budget ? ` / ${eur(budget)}` : ''}</div>
      <form class="row gap" id="spend-form"><input name="e" type="number" step="0.01" inputmode="decimal" placeholder="€" style="width:80px" required><input name="n" placeholder="nt Rimi" class="grow"><button class="btn small">Märgi</button></form>
    </div>
    <h3>✍️ Muud asjad</h3>
    <div class="card list-tight">${manual}
      <form class="row gap" id="manual-form"><input name="n" placeholder="nt hambapasta, kohv…" class="grow"><button class="btn small">Lisa</button></form></div>
    <div class="row gap center mt"><button class="btn ghost small" data-act="shopClear">Eemalda linnukesed</button></div>`;
}

export function addHome(name, g = null, ingId = null) {
  const byName = Object.fromEntries(allIngredients().map(i => [i.name.toLowerCase(), i.id]));
  const ing = ingId || byName[String(name).toLowerCase()] || null;
  const nm = ing ? ingMap()[ing]?.name || name : name;
  store.update('home', l => { l.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nm, ing, g: g || null, t: Date.now() }); }, []);
}
export function addSpend(eurV, note = '') {
  store.update('spend', l => { l.push({ id: Date.now().toString(36), d: today(), eur: eurV, note }); while (l.length > 200) l.shift(); }, []);
}

export function mountShop() {
  document.getElementById('home-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const n = e.target.n.value.trim();
    if (!n) return;
    addHome(n, Number(e.target.g.value) || null);
    rerender();
  });
  document.getElementById('spend-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const v = Number(e.target.e.value);
    if (!v) return;
    addSpend(v, e.target.n.value.trim());
    rerender();
  });
  document.getElementById('manual-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const v = e.target.n.value.trim();
    if (!v) return;
    store.update('shopping', d => { d.manual ??= []; d.manual.push({ name: v, done: false }); }, shopDoc());
    rerender();
  });
}

on('barbora', () => {
  const plan = getPlan();
  const scope = S.ui.shopScope || 'all';
  const wk = plan?.weekStart || '';
  const homeG = {};
  for (const x of homeStock()) if (x.ing) homeG[x.ing] = (homeG[x.ing] ?? 0) + (x.g ?? Infinity);
  const order = k => SECTIONS[k]?.order ?? 99;
  const items = shoppingItems(plan, scope === 'all' ? null : [scope])
    .map(x => ({ ...x, g: Math.max(0, x.g - (homeG[x.id] || 0)) }))
    .filter(x => x.g > 0.5 && !x.ing.pantry)
    .sort((a, b) => order(a.ing.sec) - order(b.ing.sec) || a.ing.name.localeCompare(b.ing.name))
    .map(x => ({ key: `${wk}:${scope}:${x.id}`, id: x.id, name: x.ing.name, amount: fmtAmount(x.ing, x.g), g: x.g }));
  shopDoc().manual.forEach((m, i) => items.push({ key: 'm:' + i, id: null, name: m.name, amount: '', g: 0 }));
  if (!items.length) return toast('Nimekiri on tühi');
  const isDone = key => key.startsWith('m:') ? !!shopDoc().manual[Number(key.slice(2))]?.done : !!shopDoc().checked[key];
  openBarbora(items, (key, checked) => {
    store.update('shopping', d => {
      d.checked ??= {};
      if (key.startsWith('m:')) d.manual[Number(key.slice(2))].done = checked;
      else if (checked) d.checked[key] = 1; else delete d.checked[key];
    }, shopDoc());
  }, isDone);
});
on('homeDel', el => { store.update('home', l => l.filter(x => x.id !== el.dataset.id), []); rerender(); });
on('craveDel', el => { store.update('cravings', l => l.filter(x => x.id !== el.dataset.id), []); rerender(); });
on('spendDel', el => { store.update('spend', l => l.filter(x => x.id !== el.dataset.id), []); rerender(); });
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
