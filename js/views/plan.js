import * as store from '../store.js';
import { S, on, actions, h, num, eur, EQ, openModal, updateModal, closeModal, rerender, toast, confirmBox } from '../ui.js';
import { names, personCfg, recipeById, nutr, MEAL_TYPES, PEOPLE } from '../nutrition.js';
import {
  getPlan, generatePlan, today, mondayOf, addDays, fmtDate, fmtDateLong, planSettings, prepEstimate,
  sessionBatches, scaledIngredients, fmtAmount, dayTotals, ranked, recipeVerdict, slotFactor,
  MODES, planCost, cravings, optimizeBudget, minPossibleCost, isAway, sortedMeals,
} from '../planner.js';
import { recipeCard } from './recipes.js';
import { recipeImg } from '../images.js';
import { openCook } from './cook.js';
import './attend.js';

const ORDER = ['hommik', 'louna', 'snack', 'ohtu'];

function sessionCard(s) {
  const nm = names();
  const st = planSettings();
  const est = prepEstimate([s.recipes.louna, s.recipes.ohtu]);
  const eqs = [...new Set([s.recipes.louna, s.recipes.ohtu].map(recipeById).filter(Boolean).flatMap(r => r.eq))];
  const rows = ORDER.map(t => {
    const r = recipeById(s.recipes[t]);
    const v = r ? recipeVerdict(r.id) : {};
    return `<div class="slot"><span class="stype">${MEAL_TYPES[t].replace(' (prep)', '')}</span>
      ${r ? `<button class="slink" data-act="showRecipe" data-id="${h(r.id)}">${recipeImg(r, 'sthumb rimg')} ${h(r.name)} ${v.match ? '💞' : ''}</button>` : '<span class="muted">—</span>'}
      <button class="iconbtn" data-act="swapSlot" data-s="${s.id}" data-t="${t}" aria-label="Vaheta">🔄</button></div>`;
  }).join('');
  return `<div class="card session">
    <div class="shead"><div><b>🔪 Prep: ${fmtDateLong(s.prepDate)}</b><div class="muted small">Söögid ${fmtDate(s.days[0])} – ${fmtDate(s.days[s.days.length - 1])} (${s.days.length} päeva)</div></div>
      <div class="est ${est > st.maxPrep ? 'over' : ''}">⏱ ~${est} min</div></div>
    <div class="eqs">${eqs.map(e => `<span class="tag">${EQ[e]}</span>`).join('')}</div>
    ${rows}
    <button class="btn block primary mt-s" data-act="prepGuide" data-s="${s.id}">📋 Valmistamise juhend ja karbid</button>
  </div>`;
}

export function renderPlan() {
  const plan = getPlan();
  const nm = names();
  const st = planSettings();
  if (!plan) {
    return `<header class="vh"><h1>Nädala plaan</h1></header>
      <div class="card empty"><div class="big">📅</div>Plaan puudub.<br>Äpp valib retseptid, mis <b>mõlemale</b> meeldivad (swipe'i neid!), ja arvutab kummalegi õige portsjoni.
      <div class="row gap wrap center mt"><button class="btn primary" data-act="regenPlan">📅 Koosta plaan</button><button class="btn" data-act="attend">👥 Kes mida sööb</button></div></div>
      ${settingsCard(st)}`;
  }
  const days = plan.sessions.flatMap(s => s.days);
  const avg = Object.fromEntries(PEOPLE.map(p => {
    const t = days.map(d => dayTotals(p, d));
    return [p, { k: t.reduce((a, x) => a + x.k, 0) / t.length, p: t.reduce((a, x) => a + x.p, 0) / t.length }];
  }));
  const summary = PEOPLE.map(p => {
    const c = personCfg(p);
    // mujal söödud kordi ei loeta: võrdleme ainult kodus söödava osaga
    const home = days.reduce((t, d) => t + sortedMeals(p).reduce((a, m) => a + (isAway(p, d, m.id) ? 0 : m.share / 100), 0), 0) / days.length;
    const lowP = avg[p].p < c.protein * home * 0.9;
    return `<div class="psum"><b>${h(nm[p])}</b>: ~${num(avg[p].k)} kcal / ${num(avg[p].p)} g valku päevas
      <span class="muted">(eesmärk ${c.kcal} / ${c.protein} g${home < 0.99 ? `, sellest kodus ~${num(home * 100)}%` : ''})</span>${lowP ? '<div class="small warnc">Valku jääb veidi puudu. Lisa proteiinijook või skyr vahepalaks.</div>' : ''}</div>`;
  }).join('');
  const pc = planCost(plan).min;
  const budget = st.budget;
  const cr = cravings();
  const costLine = `<div class="psum">💶 Ostukorv ~<b>${eur(pc)}</b>${budget ? ` / eelarve ${eur(budget)}` : ''}
    ${budget ? `<div class="bar-track mt-s"><div class="bar-fill" style="width:${Math.min(100, pc / budget * 100)}%;${pc > budget ? 'background:var(--danger)' : ''}"></div></div>` : ''}
    ${budget && pc > budget + 0.01 ? (() => { const mn = minPossibleCost(plan); return `<div class="small warnc">Üle eelarve ${eur(pc - budget)}.</div>
      ${mn < pc - 0.3 ? `<button class="btn small primary mt-s" data-act="cheaper">💸 Suru eelarvesse</button>` : ''}
      ${mn > budget ? `<div class="small muted mt-s">Teie portsjonite juures on odavaim võimalik nädal ~${eur(mn)}. Odavamaks saab: lisa odavaid retsepte (🌐 Retseptid → Leia internetist, nt „odavad”), vähenda lihatoite või tõsta eelarvet.</div>` : ''}`; })() : ''}</div>`;
  return `<header class="vh"><h1>Nädala plaan</h1><button class="btn small" data-act="regenPlan">🎲 Uus plaan</button></header>
    <div class="muted center">${fmtDate(plan.weekStart)} – ${fmtDate(addDays(plan.weekStart, days.length - 1))}${plan.mode && MODES[plan.mode] ? ` · ${MODES[plan.mode].l}` : ''}</div>
    <div class="card">${summary}${costLine}</div>
    <button class="btn block" data-act="attend">👥 Kes mida sööb</button>
    ${cr.length ? `<div class="card info small">😋 Isud: ${cr.map(c => h(c.text)).join(', ')}. Neid arvestatakse järgmise plaani koostamisel.</div>` : ''}
    ${plan.sessions.map(sessionCard).join('')}
    <button class="btn block mt" data-act="goTab" data-tab="ostud">🛒 Vaata ostunimekirja</button>
    ${settingsCard(st)}`;
}

function settingsCard(st) {
  return `<details class="card"><summary>⚙️ Prepi seaded</summary>
    <div class="form mt-s">
      <label>Prep-sessioonid nädalas (päevade arv igaühe kohta)
        <select data-change="planLengths">${[['4,3', '2× nädalas: 4 + 3 päeva'], ['3,4', '2× nädalas: 3 + 4 päeva'], ['5,2', '5 + 2 päeva'], ['3,3', '2× 3 päeva (6 päeva)'], ['4', '1× 4 päeva'], ['5', '1× 5 päeva'], ['3,2,2', '3× nädalas: 3 + 2 + 2']].map(([v, l]) => `<option value="${v}" ${st.lengths.join() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Retsepte ühe prepi kohta
        <select data-change="planRpp"><option value="2" ${st.recipesPerPrep === 2 ? 'selected' : ''}>2 (eri lõuna ja õhtu)</option><option value="1" ${st.recipesPerPrep === 1 ? 'selected' : ''}>1 (sama lõunaks ja õhtuks)</option></select></label>
      <label>Max prepi aeg (min)<input type="number" value="${st.maxPrep}" data-change="planMax"></label>
      <label>Nädala toidueelarve (€, tühi = piiranguta)<input type="number" inputmode="decimal" value="${st.budget || ''}" placeholder="nt 120" data-change="planBudget"></label>
      <p class="muted small">Muudatused rakenduvad järgmisel plaani genereerimisel. Söögikordade aja ja kalorijaotuse saab igaüks muuta vahekaardil <b>Mina</b>.</p>
    </div></details>`;
}

on('planLengths', el => store.update('plan_settings', s => { s.lengths = el.value.split(',').map(Number); }, {}));
on('planRpp', el => store.update('plan_settings', s => { s.recipesPerPrep = Number(el.value); }, {}));
on('planBudget', el => { store.update('plan_settings', s => { s.budget = Number(el.value) || null; }, {}); rerender(); });
on('planMax', el => store.update('plan_settings', s => { s.maxPrep = Number(el.value) || 90; }, {}));

function genHtml() {
  const st = planSettings();
  const mode = S.ui.genMode || st.mode || 'tavaline';
  return `<h2>📅 Koosta plaan</h2>
    <button class="btn block" data-act="attend">👥 Kes mida sööb (nt lõuna tööl)</button>
    <h3>Milline nädal tuleb?</h3>
    <div class="list">${Object.entries(MODES).map(([k, m]) => `<button class="modeopt ${mode === k ? 'on' : ''}" data-act="genMode" data-m="${k}"><b>${m.l}</b><span class="muted small">${m.d}</span></button>`).join('')}</div>
    <label class="mt">Eelarve nädalaks (€)<input type="number" inputmode="decimal" id="gen-budget" value="${st.budget || ''}" placeholder="piiranguta"></label>
    <p class="muted small">Eelarvega proovib äpp läbi kümneid kombinatsioone ja valib parima, mis eelarvesse mahub. Mõlema peale ~100 € nädalas on realistlik miinimum, ~150 € mugav.</p>
    <div class="row gap wrap mt"><button class="btn primary" data-act="genPlan" data-w="this">See nädal</button><button class="btn" data-act="genPlan" data-w="next">Järgmine nädal</button></div>`;
}
on('cheaper', () => {
  const plan = getPlan();
  const o = optimizeBudget(plan, planSettings().budget);
  if (!o.swaps.length) return toast('Odavamaks ei saa, ilma et kasutaksin tagasi lükatud retsepte.');
  store.set('plan', o.plan);
  toast(`${o.ok ? 'Mahub eelarvesse' : 'Odavam'}: ~${eur(o.cost)}. Vahetasin: ${o.swaps.join('; ')}`, 6000);
  rerender();
});
on('regenPlan', () => { S.ui.genMode = null; openModal(genHtml(), { cls: 'small' }); });
on('genMode', el => { S.ui.genMode = el.dataset.m; const b = document.getElementById('gen-budget')?.value; updateModal(genHtml()); if (b != null) document.getElementById('gen-budget').value = b; });
on('genPlan', el => {
  const base = mondayOf(today());
  const ws = el.dataset.w === 'next' ? addDays(base, 7) : base;
  const mode = S.ui.genMode || planSettings().mode || 'tavaline';
  const bEl = document.getElementById('gen-budget');
  const budget = bEl ? Number(bEl.value) || null : planSettings().budget;
  store.update('plan_settings', s => { s.mode = mode; s.budget = budget; }, {});
  const plan = generatePlan(ws, { mode, budget });
  store.set('plan', plan);
  closeModal();
  if (budget && plan.cost > budget + 0.01) toast(`Tegin nii odava kui võimalik: ~${eur(plan.cost)}. Eelarvesse ${eur(budget)} see teie portsjonitega ei mahu. Vaata plaani all soovitusi.`, 6000);
  else toast(`Plaan valmis! 🎉 Ostukorv ~${eur(plan.cost)}${plan.swaps?.length ? ` (${plan.swaps.length} toitu vahetatud odavamate vastu)` : ''}`, 4000);
  rerender();
});

// ---------- vahetamine ----------
function swapHtml(sid, type) {
  const cat = type === 'louna' || type === 'ohtu' ? 'prep' : type;
  const q = (S.ui.swapQ || '').toLowerCase();
  const list = ranked(cat).filter(r => !q || r.name.toLowerCase().includes(q)).slice(0, 40);
  return `<h2>Vaheta: ${MEAL_TYPES[type]}</h2>
    <p class="muted small">Ülemised sobivad teile kõige paremini (swipe'id + valgusisaldus). Välja jäetud on retseptid, mille keegi on tagasi lükanud.</p>
    <button class="btn block" data-act="swapRandom" data-s="${sid}" data-t="${type}">🎲 Juhuslik hea valik</button>
    <div class="list mt-s">${list.map(r => `<div class="swaprow">${recipeCard(r)}<button class="btn small primary" data-act="swapPick" data-s="${sid}" data-t="${type}" data-id="${h(r.id)}">Vali</button></div>`).join('')}</div>`;
}
on('swapSlot', el => { S.ui.swapQ = ''; openModal(swapHtml(el.dataset.s, el.dataset.t)); });
function setSlot(sid, type, id) {
  store.update('plan', p => {
    const s = p.sessions.find(x => x.id === sid);
    s.recipes[type] = id;
    if (planSettings().recipesPerPrep === 1 && (type === 'louna' || type === 'ohtu')) { s.recipes.louna = id; s.recipes.ohtu = id; }
    s.cooked = {};
  });
}
on('swapPick', el => { setSlot(el.dataset.s, el.dataset.t, el.dataset.id); closeModal(); rerender(); });
on('swapRandom', el => {
  const t = el.dataset.t;
  const cat = t === 'louna' || t === 'ohtu' ? 'prep' : t;
  const cur = getPlan().sessions.find(s => s.id === el.dataset.s).recipes[t];
  const opts = ranked(cat).filter(r => r.id !== cur).slice(0, 6);
  const r = opts[Math.floor(Math.random() * opts.length)];
  if (r) setSlot(el.dataset.s, t, r.id);
  closeModal();
  rerender();
});

// ---------- prepi juhend ----------
function guideHtml(sid) {
  const plan = getPlan();
  const s = plan.sessions.find(x => x.id === sid);
  const nm = names();
  const batches = sessionBatches(s).sort((a, b) => (b.recipe.cat.includes('prep') ? 1 : 0) - (a.recipe.cat.includes('prep') ? 1 : 0));
  const prep = batches.filter(b => b.recipe.cat.includes('prep') && (b.types.has('louna') || b.types.has('ohtu')));
  const quick = batches.filter(b => !prep.includes(b));
  const est = prepEstimate(prep.map(b => b.recipe.id));

  const order = prep.length > 1 ? `<div class="card info"><b>Järjekord:</b> alusta retseptist, millel on kõige pikem ooteaeg (${h(prep.slice().sort((a, b) => (b.recipe.t - b.recipe.a) - (a.recipe.t - a.recipe.a))[0].recipe.name)}). Riis/pasta/tatar keeb samal ajal pliidil. Airfryeri 2 korvi lubavad teha 2 asja korraga.</div>` : '';

  const block = b => {
    const r = b.recipe;
    const cooked = s.cooked?.[r.id];
    const split = PEOPLE.filter(p => b.pp[p].boxes).map(p => {
      const per = b.pp[p].sum / b.pp[p].boxes;
      const pct = per / b.servings * 100;
      const n = nutr(r, per);
      return `<div class="boxrow"><b>${h(nm[p])}</b>: ${b.pp[p].boxes} karpi × ${cooked ? `<b>${Math.round(cooked * per / b.servings)} g</b>` : `${num(pct, 1)}% potist`}
        <span class="muted small">(${num(n.k)} kcal, ${num(n.p)} g valku karbis)</span></div>`;
    }).join('');
    return `<div class="card">
      <h3>${r.emoji} ${h(r.name)}</h3>
      <div class="muted small">${num(b.servings, 1)} portsjonit · ${r.t} min · ${r.eq.map(e => EQ[e]).join(', ')}</div>
      <ul class="ings">${scaledIngredients(r, b.servings).map(x => `<li><span>${h(x.ing.name)}</span><span>${fmtAmount(x.ing, x.g)}</span></li>`).join('')}</ul>
      <ol class="steps">${r.steps.map(t => `<li>${h(t)}</li>`).join('')}</ol>
      ${r.cat.includes('prep') ? `<div class="boxes"><b>📦 Karpidesse jagamine</b>
        <label class="small">Kaalu valmis toit kokku (g, ilma potita):
        <input type="number" inputmode="numeric" value="${cooked || ''}" data-change="cookedWeight" data-s="${sid}" data-id="${h(r.id)}" placeholder="nt 3200"></label>
        ${split}</div>` : `<div class="boxes small">${PEOPLE.map(p => b.pp[p].boxes ? `<div><b>${h(nm[p])}</b>: ${num(b.pp[p].sum / b.pp[p].boxes, 2)} portsj. korraga × ${b.pp[p].boxes}</div>` : '').join('')}</div>`}
    </div>`;
  };
  return `<h2>📋 Prep ${fmtDateLong(s.prepDate)}</h2>
    <div class="muted">Hinnanguline aeg ~${est} min</div>
    <button class="btn primary block mt-s" data-act="cookSession" data-s="${sid}">👩‍🍳 Alusta küpsetusrežiimi</button>
    ${order}
    ${prep.map(block).join('')}
    ${quick.length ? `<h3 class="mt">Hommikud ja vahepalad (tee jooksvalt)</h3>${quick.map(block).join('')}` : ''}`;
}
on('cookSession', el => {
  const s = getPlan().sessions.find(x => x.id === el.dataset.s);
  const prep = sessionBatches(s).filter(b => b.recipe.cat.includes('prep') && (b.types.has('louna') || b.types.has('ohtu')))
    .sort((a, b) => (b.recipe.t - b.recipe.a) - (a.recipe.t - a.recipe.a));
  openCook(prep.map(b => ({ recipe: b.recipe, servings: b.servings })), `Prep ${fmtDateLong(s.prepDate)}`);
});
on('prepGuide', el => openModal(guideHtml(el.dataset.s)));
on('cookedWeight', el => {
  store.update('plan', p => { const s = p.sessions.find(x => x.id === el.dataset.s); s.cooked ??= {}; s.cooked[el.dataset.id] = Number(el.value) || null; });
  updateModal(guideHtml(el.dataset.s));
});
