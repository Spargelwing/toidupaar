import * as store from '../store.js';
import { S, on, actions, h, num, bar, openModal, closeModal, rerender, toast } from '../ui.js';
import { recipeImg } from '../images.js';
import { burst, confetti } from '../fx.js';
import { challengeCard, cheersBanner } from './challenges.js';
import './attend.js';
import { entryFor, hardDay, MOODS, MOOD_L } from './diary.js';
import { names, personCfg, nutr, allRecipes, recipeById, emptyN, addN, swipeReminder } from '../nutrition.js';
import { dayMeals, today, addDays, fmtDateLong, getPlan, ranked, prefs, mondayOf, parseIso } from '../planner.js';

const TIPS = [
  'Söö valk esimesena – nii saad selle kätte ka siis, kui kõht kiiresti täis saab.',
  'Väiksemad ja sagedasemad söögikorrad sobivad Wegovyga paremini kui 2 suurt.',
  'Joo päevas vähemalt 2–2,5 l vett. Janu ajab kergesti segi näljaga ja süstimisega võib tekkida kõhukinnisus.',
  'Kui isu pole, on proteiinijook või skyr parem kui vahele jätmine.',
  'Rasvane ja praetud toit võib iiveldust süvendada. Vali pigem airfryer või ahi.',
  'Pearinglus tühja kõhuga on märk, et vaja süüa. Ära oota, kuni nälg tuleb.',
  'Jõutrenn 2–3 korda nädalas koos piisava valguga aitab hoida lihasmassi.',
  'Söö aeglaselt ja lõpeta enne, kui tunned end täis. Ülesöömine tekitab Wegovyga ebamugavust.',
];

function eatenDoc(p) { return store.get('eaten_' + p, {}); }

export function eatenTotals(p, date) {
  const e = eatenDoc(p)[date] || {};
  const t = emptyN();
  for (const m of dayMeals(p, date)) if (typeof e[m.meal.id] === 'number') addN(t, m.n, e[m.meal.id]); // 'skip' = vahele jäetud
  for (const x of e.extra || []) addN(t, { k: x.k, p: x.p, c: x.c || 0, f: x.f || 0 });
  return t;
}

function feelCard() {
  if (!S.unlocked[S.me]) return `<button class="card feelbtn" data-act="goTab" data-tab="mina">📔 Kuidas end täna tunned? <span class="muted small">Mina → päevik</span></button>`;
  const e = entryFor(today());
  if (!e) return `<div class="card center"><div class="small muted">📔 Kuidas end täna tunned?</div><div class="moodrow">${MOODS.map((m, i) => `<button class="moodbtn" data-act="diaryQuick" data-v="${i + 1}" aria-label="${MOOD_L[i]}">${m}</button>`).join('')}</div></div>`;
  if (!hardDay(e)) return '';
  const light = ['smuuti', 'skyr-mandlid', 'proteiinijook', 'riisikoogid-sink'].map(id => recipeById(id)).filter(Boolean);
  return `<div class="card alert"><b>💚 Raske päev – võta rahulikult</b>
    <div class="small mt-s">${e.sym?.includes('pea') ? '<b>Pearinglus:</b> istu maha ja söö kohe midagi väikest, valguga. ' : ''}Söö täna <b>pool portsjonit korraga, aga tihedamini</b> (iga 2–3 h). Vali kergemad toidud, väldi rasvast. Joo vett väikeste lonksudega.${e.nausea === 2 ? ' Iiveldusega aitavad külmad toidud (skyr, smuuti) sageli paremini kui soojad.' : ''}</div>
    <div class="row gap wrap mt-s">${light.map(r => `<button class="btn small" data-act="quickEat" data-id="${r.id}">${r.emoji} ${h(r.name)}</button>`).join('')}</div>
    <div class="muted small mt-s">Kui oksendad korduvalt, ei suuda juua või valu on tugev, võta ühendust arstiga.</div></div>`;
}

function swipeCard() {
  const t = today();
  const sw = swipeReminder(S.me);
  const plan = getPlan();
  const tomorrowPrep = plan?.sessions.some(s => s.prepDate === addDays(t, 1));
  const isDay = sw && parseIso(t).getDay() === sw.weekday;
  if (!isDay && !tomorrowPrep) return '';
  const unrated = allRecipes().filter(r => prefs(S.me).recipe[r.id] === undefined).length;
  const nextWeek = addDays(mondayOf(t), 7);
  const needPlan = !plan || plan.weekStart < nextWeek && isDay;
  return `<div class="card info"><b>🔔 Homme on prep!</b><br>${unrated ? `Tee oma swipe'id: <b>${unrated}</b> retsepti ootab hindamist.` : 'Kõik retseptid on hinnatud. 👍'}
    ${needPlan ? 'Siis koosta järgmise nädala plaan ja vaata ostunimekirja.' : ''}
    <div class="row gap wrap mt-s"><button class="btn small primary" data-act="goTab" data-tab="swipe">💞 Swipe</button>${needPlan ? '<button class="btn small" data-act="goTab" data-tab="plaan">📅 Plaan</button>' : '<button class="btn small" data-act="goTab" data-tab="ostud">🛒 Ostud</button>'}</div></div>`;
}

const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const minutes = hm => { const [a, b] = hm.split(':').map(Number); return a * 60 + b; };

export function renderToday() {
  const p = S.me;
  const nm = names();
  const cfg = personCfg(p);
  const date = S.ui.todayDate || today();
  const isToday = date === today();
  const meals = dayMeals(p, date);
  const e = eatenDoc(p)[date] || {};
  const tot = eatenTotals(p, date);
  const planned = meals.reduce((t, m) => addN(t, m.n), emptyN());
  const nowM = minutes(nowHM());
  const next = isToday ? meals.find(m => !m.away && !e[m.meal.id] && minutes(m.meal.time) >= nowM - 30) : null;
  const overdue = isToday ? meals.filter(m => !m.away && !e[m.meal.id] && nowM - minutes(m.meal.time) > 60) : [];
  const tip = TIPS[(new Date(date).getDate()) % TIPS.length];

  const mealRows = meals.map(m => {
    const val = e[m.meal.id];
    const late = overdue.includes(m);
    const r = m.recipe;
    return `<div class="meal ${val === 'skip' ? 'skipped' : val ? 'done' : ''} ${next === m ? 'next' : ''} ${late ? 'late' : ''}">
      <div class="mtime">${h(m.meal.time)}</div>
      <div class="mbody" ${r ? `data-act="showRecipe" data-id="${h(r.id)}"` : ''}>
        <div class="mname">${h(m.meal.name)}${next === m ? ' <span class="badge">⏰ järgmine</span>' : ''}${late ? ' <span class="badge no">unustasid?</span>' : ''}${val === 'skip' ? ' <span class="badge no">vahele jäetud</span>' : ''}</div>
        ${r ? `<div class="mrec">${recipeImg(r, 'sthumb rimg')} ${h(r.name)}</div>
        <div class="mmeta">${num(m.factor, 2)} portsj. · ${num(m.n.k)} kcal · <b>${num(m.n.p)} g valku</b></div>` : m.away ? '<div class="muted">🏢 Sööd mujal</div>' : '<div class="muted">Plaanis pole</div>'}
      </div>
      ${r ? `<div class="mbtns"><button class="eat ${val === 1 ? 'on' : ''}" data-act="eat" data-m="${m.meal.id}" data-v="1" aria-label="Söödud">✓</button>
        <button class="eat half ${val === 0.5 ? 'on' : ''}" data-act="eat" data-m="${m.meal.id}" data-v="0.5" aria-label="Pool">½</button>
        <button class="eat skip ${val === 'skip' ? 'on' : ''}" data-act="eat" data-m="${m.meal.id}" data-v="skip" aria-label="Jätsin vahele">vahele</button></div>` : ''}
      ${m.away ? '<div class="mbtns"><button class="eat skip" data-act="addExtra">+ sõin</button></div>' : ''}
    </div>`;
  }).join('');

  const extras = (e.extra || []).map((x, i) => `<div class="extra"><span>${h(x.n)}</span><span class="muted">${num(x.k)} kcal · ${num(x.p)} g valku</span><button class="iconbtn" data-act="delExtra" data-i="${i}">✕</button></div>`).join('');

  return `<header class="vh"><h1>Tere, ${h(nm[p])}! 👋</h1></header>
    <div class="daynav"><button class="iconbtn" data-act="dayNav" data-d="-1">‹</button><b>${isToday ? 'Täna, ' : ''}${fmtDateLong(date)}</b><button class="iconbtn" data-act="dayNav" data-d="1">›</button></div>
    ${isToday ? cheersBanner() + feelCard() + swipeCard() : ''}
    ${!cfg.configured ? `<div class="card info">⚙️ Kalorid ja valgu eesmärk on praegu üldised. Seadista oma profiil vahekaardil <b>Mina</b>, siis arvutab äpp portsjonid täpselt sinu järgi.</div>` : ''}
    ${overdue.length ? `<div class="card alert"><b>🍽 Söögikord jäi vahele!</b><br>Kui pea hakkab ringi käima, söö kohe midagi kerget ja valgurikast:
      <div class="row gap wrap mt-s">${['proteiinijook', 'skyr-mandlid', 'kohupiim-banaan', 'keedumunad'].map(id => recipeById(id)).filter(Boolean).map(r => `<button class="btn small" data-act="quickEat" data-id="${r.id}">${r.emoji} ${h(r.name)}</button>`).join('')}</div></div>` : ''}
    <div class="card">
      ${bar(tot.k, cfg.kcal, 'Kalorid', 'kcal', 'kcal')}
      ${bar(tot.p, cfg.protein, 'Valk', 'g', 'prot')}
      ${bar(tot.c, cfg.carbs, 'Süsivesikud', 'g', 'carb')}
      ${meals.length ? `<div class="muted small mt-s">Plaani järgi tuleb täna ${num(planned.k)} kcal ja ${num(planned.p)} g valku.</div>` : ''}
    </div>
    ${meals.length ? `<div class="meals">${mealRows}</div>` : `<div class="card empty">Selle päeva jaoks pole veel plaani.<br><button class="btn primary mt" data-act="goTab" data-tab="plaan">📅 Koosta nädala plaan</button></div>`}
    ${meals.length ? '<button class="btn block ghost mt-s" data-act="attend">👥 Muuda, mida kodus sööd</button>' : ''}
    ${extras ? `<h3>Lisaks söödud</h3><div class="card">${extras}</div>` : ''}
    <button class="btn block ghost mt" data-act="addExtra">+ Sõin midagi muud</button>
    ${isToday ? challengeCard() : ''}
    <div class="card tip">💡 ${h(tip)}</div>`;
}

on('dayNav', el => { S.ui.todayDate = addDays(S.ui.todayDate || today(), Number(el.dataset.d)); rerender(); });

on('eat', el => {
  const date = S.ui.todayDate || today();
  const v = el.dataset.v === 'skip' ? 'skip' : Number(el.dataset.v);
  if (v === 'skip' && eatenDoc(S.me)[date]?.[el.dataset.m] !== 'skip') toast('Märgitud vahele. Kui jõuad, võta kasvõi midagi väikest valguga 💚', 4000);
  const before = eatenTotals(S.me, date).p;
  store.update('eaten_' + S.me, d => {
    d[date] ??= {};
    if (d[date][el.dataset.m] === v) delete d[date][el.dataset.m]; else d[date][el.dataset.m] = v;
    // vanad päevad (>90 päeva) minema
    for (const k of Object.keys(d)) if (k < addDays(today(), -90)) delete d[k];
  }, {});
  rerender();
  const marked = typeof v === 'number' && eatenDoc(S.me)[date]?.[el.dataset.m] === v;
  if (marked) {
    const btn = document.querySelector(`.eat.on[data-m="${el.dataset.m}"]`);
    btn?.closest('.meal')?.classList.add('pop');
    burst(btn);
    celebrate(before, date);
  }
});

// konfetti, kui päeva valgu-eesmärk sai just täis
function celebrate(before, date) {
  const goal = personCfg(S.me).protein * 0.9;
  if (goal > 0 && before < goal && eatenTotals(S.me, date).p >= goal) { confetti(); toast('🎉 Valgu-eesmärk täis!', 3000); }
}

function addExtraEntry(x) {
  const date = S.ui.todayDate || today();
  store.update('eaten_' + S.me, d => { d[date] ??= {}; (d[date].extra ??= []).push(x); }, {});
}

on('quickEat', el => {
  const r = recipeById(el.dataset.id);
  const n = nutr(r, 1);
  const date = S.ui.todayDate || today();
  const before = eatenTotals(S.me, date).p;
  burst(el);
  addExtraEntry({ n: r.name, k: Math.round(n.k), p: Math.round(n.p), c: Math.round(n.c), f: Math.round(n.f) });
  toast('Hästi! Lisatud ✓');
  rerender();
  celebrate(before, date);
});

on('delExtra', el => {
  const date = S.ui.todayDate || today();
  store.update('eaten_' + S.me, d => { d[date].extra.splice(Number(el.dataset.i), 1); }, {});
  rerender();
});

on('addExtra', () => {
  const snacks = ranked('snack').concat(ranked('hommik')).slice(0, 12);
  const body = openModal(`<h2>Sõin midagi muud</h2>
    <h3>Kiirvalik (1 portsjon)</h3>
    <div class="list">${snacks.map(r => { const n = nutr(r, 1); return `<button class="rcard compact" data-act="quickEatClose" data-id="${r.id}"><span class="remoji">${r.emoji}</span><span class="rbody"><span class="rname">${h(r.name)}</span><span class="rmeta">${num(n.k)} kcal · ${num(n.p)} g valku</span></span></button>`; }).join('')}</div>
    <h3>Või sisesta käsitsi</h3>
    <form class="form" id="extra-form"><label>Mis?<input name="n" required placeholder="nt kohvikus wrap"></label>
    <div class="row gap"><label>kcal<input type="number" name="k" required></label><label>Valk g<input type="number" name="p" value="0"></label></div>
    <button class="btn primary block">Lisa</button></form>`);
  body.querySelector('#extra-form').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    addExtraEntry({ n: fd.get('n'), k: Number(fd.get('k')) || 0, p: Number(fd.get('p')) || 0 });
    closeModal();
    rerender();
  });
});
on('quickEatClose', el => { closeModal(); actions.quickEat(el); });
