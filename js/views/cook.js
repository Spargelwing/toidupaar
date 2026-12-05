// Küpsetusrežiim: suur kiri, üks samm korraga, ekraan ei lähe kustu.
import { h, on, EQ } from '../ui.js';
import { scaledIngredients, fmtAmount } from '../planner.js';

let st = null; // { pages, i, checked:Set, lock }

function buildPages(list, title) {
  const pages = [{ type: 'ings' }];
  for (const { recipe: r } of list) {
    r.steps.forEach((s, k) => pages.push({ type: 'step', r, k, n: r.steps.length, text: s }));
  }
  pages.push({ type: 'done' });
  return { pages, list, title };
}

function pageHtml() {
  const p = st.pages[st.i];
  const prog = `<div class="cprog"><div style="width:${(st.i / (st.pages.length - 1)) * 100}%"></div></div>`;
  let body = '';
  if (p.type === 'ings') {
    const eqs = [...new Set(st.list.flatMap(x => x.recipe.eq))];
    body = `<div class="ctitle">${h(st.title)}</div><h2>Vaja läheb</h2>
      ${eqs.length ? `<div class="muted">${eqs.map(e => EQ[e]).join(' · ')}</div>` : ''}
      ${st.list.map(({ recipe: r, servings }) => `<h3>${r.emoji || '🍽'} ${h(r.name)} <span class="muted small">(${Math.round(servings * 10) / 10} portsj.)</span></h3>
        <ul class="cings">${scaledIngredients(r, servings).map(x => { const k = r.id + ':' + x.id; return `<li class="${st.checked.has(k) ? 'on' : ''}" data-act="cookCheck" data-k="${h(k)}"><span>${st.checked.has(k) ? '✅' : '⬜'} ${h(x.ing.name)}</span><b>${fmtAmount(x.ing, x.g)}</b></li>`; }).join('')}</ul>`).join('')}
      <div class="muted small">Puuduta rida, kui see on laual. Edasi: nupp all või puuduta ekraani paremat serva.</div>`;
  } else if (p.type === 'step') {
    body = `<div class="ctitle">${p.r.emoji || '🍽'} ${h(p.r.name)}</div>
      <div class="cstepn">Samm ${p.k + 1} / ${p.n}</div>
      <div class="cstep">${h(p.text)}</div>`;
  } else {
    body = `<div class="cdone">🎉</div><h2 class="center">Valmis!</h2>
      <p class="center">${st.list.some(x => x.recipe.cat.includes('prep')) ? 'Kaalu valmis toit ja sisesta kaal prepi juhendis: äpp ütleb, mitu grammi läheb kummagi karpi.' : 'Head isu!'}</p>`;
  }
  return `${prog}<button class="cclose" data-act="cookClose" aria-label="Sulge">✕</button>
    <div class="cbody">${body}</div>
    <div class="cnav"><button class="btn" data-act="cookNav" data-d="-1" ${st.i === 0 ? 'disabled' : ''}>‹ Tagasi</button>
      ${st.i < st.pages.length - 1 ? '<button class="btn primary" data-act="cookNav" data-d="1">Edasi ›</button>' : '<button class="btn primary" data-act="cookClose">Lõpeta</button>'}</div>`;
}

function paint() {
  const el = document.getElementById('cook');
  if (el) { el.innerHTML = pageHtml(); el.querySelector('.cbody').scrollTop = 0; }
}

async function lock() {
  try { if ('wakeLock' in navigator && st && !st.lock) { st.lock = await navigator.wakeLock.request('screen'); st.lock.addEventListener?.('release', () => { if (st) st.lock = null; }); } } catch { /* ei toetata */ }
}
function onVis() { if (document.visibilityState === 'visible' && st) lock(); }
function onKey(e) { if (!st) return; if (e.key === 'ArrowRight') nav(1); if (e.key === 'ArrowLeft') nav(-1); if (e.key === 'Escape') close(); }

function nav(d) { st.i = Math.max(0, Math.min(st.pages.length - 1, st.i + d)); paint(); }
function close() {
  st?.lock?.release?.();
  st = null;
  document.getElementById('cook')?.remove();
  document.body.classList.remove('noscroll');
  document.removeEventListener('visibilitychange', onVis);
  document.removeEventListener('keydown', onKey);
}

export function openCook(list, title = 'Küpsetusrežiim') {
  close();
  st = { ...buildPages(list, title), i: 0, checked: new Set(), lock: null };
  const el = document.createElement('div');
  el.id = 'cook';
  document.body.appendChild(el);
  document.body.classList.add('noscroll');
  paint();
  lock();
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('keydown', onKey);
  // puudutus ekraani paremale/vasakule servale ja pühkimine
  let x0 = null;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; });
  el.addEventListener('pointerup', e => {
    if (x0 == null) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 60) return nav(dx < 0 ? 1 : -1);
    if (e.target.closest('button,[data-act],a,input')) return;
    const w = el.clientWidth;
    if (st?.pages[st.i].type === 'step') { if (e.clientX > w * 0.6) nav(1); else if (e.clientX < w * 0.3) nav(-1); }
  });
}

on('cookNav', el => nav(Number(el.dataset.d)));
on('cookClose', () => close());
on('cookCheck', el => { const k = el.dataset.k; st.checked.has(k) ? st.checked.delete(k) : st.checked.add(k); paint(); });
