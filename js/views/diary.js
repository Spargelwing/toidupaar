// Emotsiooni- ja enesetundepäevik. Privaatne: krüpteeritud koos kaalu ja süstidega (PIN).
import { S, on, h, num, openModal, updateModal, closeModal, rerender, toast } from '../ui.js';
import { today, addDays, fmtDate, parseIso } from '../planner.js';
import { priv, savePrivate } from './me.js';

export const MOODS = ['😞', '🙁', '😐', '🙂', '😄'];
export const MOOD_L = ['Väga halb', 'Halb', 'Keskmine', 'Hea', 'Väga hea'];
const ENERGY_L = ['Tühi', 'Väsinud', 'Normaalne', 'Hea', 'Täis energiat'];
const NAUSEA = ['Pole', 'Kerge', 'Tugev'];
export const SYM = [
  ['pea', '😵‍💫 Pearinglus'], ['vasimus', '😴 Väsimus'], ['kinnisus', '🚽 Kõhukinnisus'], ['korvetis', '🔥 Kõrvetised'],
  ['peavalu', '🤕 Peavalu'], ['isutus', '🙅 Isu pole'], ['nalg', '😋 Nälg / isud'], ['stress', '😣 Stress'], ['uni', '🛌 Halb uni'], ['rahul', '🌟 Rahul endaga'],
];
const SYML = Object.fromEntries(SYM);

export const entries = () => [...(priv()?.data.diary || [])].sort((a, b) => a.d.localeCompare(b.d));
export const entryFor = d => (priv()?.data.diary || []).find(x => x.d === d);

// Raske päev: tugev iiveldus, väga halb enesetunne/energia või pearinglus
export function hardDay(e) {
  return !!e && (e.nausea === 2 || e.mood <= 1 || e.energy <= 1 || e.sym?.includes('pea'));
}

function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }

function insights() {
  const es = entries();
  if (es.length < 5) return '<div class="muted small">Täida päevikut vähemalt 5 päeva, siis hakkab äpp seoseid näitama.</div>';
  const out = [];
  const t = today();
  const wk = es.filter(e => e.d > addDays(t, -7)), prev = es.filter(e => e.d <= addDays(t, -7) && e.d > addDays(t, -14));
  const a = avg(wk.map(e => e.mood)), b = avg(prev.map(e => e.mood));
  if (a != null) out.push(`Tuju sel nädalal keskmiselt ${MOODS[Math.round(a) - 1]} (${num(a, 1)})${b != null ? `, eelmisel ${num(b, 1)}` : ''}.`);
  // iiveldus vs päevad pärast süsti
  const inj = (priv().data.injections || []).map(x => x.d).sort();
  if (inj.length) {
    const by = {};
    for (const e of es) {
      const last = inj.filter(d => d <= e.d).at(-1);
      if (!last) continue;
      const k = Math.round((parseIso(e.d) - parseIso(last)) / 86400000);
      if (k > 6) continue;
      (by[k] ??= []).push(e.nausea > 0 ? 1 : 0);
    }
    const ks = Object.keys(by).filter(k => by[k].length >= 2);
    if (ks.length >= 3) {
      const worst = ks.sort((x, y) => avg(by[y]) - avg(by[x]))[0];
      if (avg(by[worst]) > 0) out.push(`Iiveldust on kõige sagedamini ${worst === '0' ? 'süstipäeval' : `${worst}. päeval pärast süsti`} (${Math.round(avg(by[worst]) * 100)}% päevadest). Tee neil päevadel portsjonid väiksemaks.`);
    }
  }
  // tuju vs trenn
  const wdays = new Set((priv().data.workouts || []).map(w => w.d));
  const mw = avg(es.filter(e => wdays.has(e.d)).map(e => e.mood)), mn = avg(es.filter(e => !wdays.has(e.d)).map(e => e.mood));
  if (mw != null && mn != null && es.filter(e => wdays.has(e.d)).length >= 3 && mw - mn >= 0.3) out.push(`Trennipäevadel on tuju keskmiselt parem (${num(mw, 1)} vs ${num(mn, 1)}). 💪`);
  // vesi
  const wa = avg(wk.filter(e => e.water != null).map(e => e.water));
  if (wa != null) out.push(`Vett keskmiselt ${num(wa, 1)} klaasi päevas${wa < 8 ? ' (eesmärk ~8–10; Wegovyga on vesi eriti oluline)' : ' 👍'}.`);
  // sagedasemad sümptomid
  const cnt = {};
  for (const e of wk) for (const s of e.sym || []) cnt[s] = (cnt[s] || 0) + 1;
  const top = Object.entries(cnt).filter(([k]) => k !== 'rahul').sort((x, y) => y[1] - x[1]).slice(0, 2);
  if (top.length) out.push(`Sel nädalal kõige sagedamini: ${top.map(([k, n]) => `${SYML[k]} (${n}×)`).join(', ')}.`);
  return out.map(x => `<div class="small">• ${x}</div>`).join('') || '<div class="muted small">Selgeid seoseid veel pole.</div>';
}

export function diaryCard() {
  const t = today();
  const e = entryFor(t);
  const last = entries().filter(x => x.d > addDays(t, -14)).reverse();
  return `<div class="card">
    ${e ? `<div class="row gap" style="align-items:center;justify-content:space-between"><span>Täna: <span class="big2">${MOODS[e.mood - 1] || ''}</span> ${e.nausea ? `· iiveldus ${NAUSEA[e.nausea].toLowerCase()}` : ''} ${e.water != null ? `· 💧${e.water}` : ''}</span><button class="btn small" data-act="diaryOpen" data-d="${t}">Muuda</button></div>`
    : `<div class="center"><div class="muted small">Kuidas end täna tunned?</div><div class="moodrow">${MOODS.map((m, i) => `<button class="moodbtn" data-act="diaryQuick" data-v="${i + 1}" aria-label="${MOOD_L[i]}">${m}</button>`).join('')}</div></div>`}
    ${last.length ? `<div class="dstrip">${last.map(x => `<button class="dday" data-act="diaryOpen" data-d="${x.d}" title="${fmtDate(x.d)}"><span>${MOODS[x.mood - 1] || '·'}</span><small>${parseIso(x.d).getDate()}.</small></button>`).join('')}</div>` : ''}
    <details class="mt-s"><summary class="small">📈 Mida päevik näitab</summary><div class="mt-s">${insights()}</div></details>
    <button class="linkbtn small mt-s" data-act="diaryOpen" data-d="${addDays(t, -1)}">+ Täida mõni varasem päev</button>
  </div>`;
}

function formHtml(ds) {
  const dr = S.ui.dDraft;
  const scale = (key, labels, icons) => `<div class="scale">${labels.map((l, i) => `<button type="button" class="sbtn ${dr[key] === i + 1 ? 'on' : ''}" data-act="dSet" data-k="${key}" data-v="${i + 1}" data-d="${ds}" title="${l}">${icons ? icons[i] : i + 1}</button>`).join('')}</div>`;
  return `<h2>📔 ${ds === today() ? 'Täna' : fmtDate(ds)}</h2>
    <label class="small">Päev<input type="date" value="${ds}" max="${today()}" data-change="dDate"></label>
    <h3>Tuju ${dr.mood ? `<span class="muted small">${MOOD_L[dr.mood - 1]}</span>` : ''}</h3>${scale('mood', MOOD_L, MOODS)}
    <h3>Energia ${dr.energy ? `<span class="muted small">${ENERGY_L[dr.energy - 1]}</span>` : ''}</h3>${scale('energy', ENERGY_L, ['🪫', '😪', '🙂', '😊', '⚡'])}
    <h3>Iiveldus</h3><div class="chips">${NAUSEA.map((l, i) => `<button type="button" class="chip ${dr.nausea === i ? 'on' : ''}" data-act="dSet" data-k="nausea" data-v="${i}" data-d="${ds}">${l}</button>`).join('')}</div>
    <h3>Veel</h3><div class="chips wrap">${SYM.map(([k, l]) => `<button type="button" class="chip ${dr.sym.includes(k) ? 'on' : ''}" data-act="dSym" data-k="${k}" data-d="${ds}">${l}</button>`).join('')}</div>
    <h3>💧 Vesi (klaase)</h3><div class="stepper big"><button type="button" data-act="dWater" data-v="-1" data-d="${ds}">−</button><b>${dr.water ?? 0}</b><button type="button" data-act="dWater" data-v="1" data-d="${ds}">+</button></div>
    <form id="d-form" class="form mt-s"><label>Märkmed (ainult sulle)<textarea name="note" rows="3" placeholder="Mis täna hästi läks? Mis oli raske?">${h(dr.note || '')}</textarea></label>
      <button class="btn primary block">Salvesta</button></form>`;
}

function keepNote() { const f = document.getElementById('d-form'); if (f) S.ui.dDraft.note = f.note.value; }
function mount(ds) {
  const body = document.querySelector('.modal-wrap:last-child .modal-body');
  body.querySelector('#d-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    keepNote();
    const dr = S.ui.dDraft;
    if (!dr.mood) return toast('Vali vähemalt tuju');
    const arr = (priv().data.diary ??= []);
    const i = arr.findIndex(x => x.d === ds);
    const entry = { ...dr, d: ds, note: (dr.note || '').trim() };
    if (i >= 0) arr[i] = entry; else arr.push(entry);
    await savePrivate();
    closeModal();
    toast(hardDay(entry) ? 'Salvestatud. Hoia end täna 💚' : 'Salvestatud ✓');
    rerender();
  });
}
function open(ds, preset = {}) {
  S.ui.dDraft = { mood: null, energy: null, nausea: 0, sym: [], water: null, note: '', ...structuredClone(entryFor(ds) || {}), ...preset };
  openModal(formHtml(ds), { onClose: () => { S.ui.dDraft = null; } });
  mount(ds);
}
const refresh = ds => { keepNote(); updateModal(formHtml(ds)); mount(ds); };

on('diaryOpen', el => open(el.dataset.d));
on('diaryQuick', el => open(today(), entryFor(today()) ? {} : { mood: Number(el.dataset.v) }));
on('dSet', el => { S.ui.dDraft[el.dataset.k] = Number(el.dataset.v); refresh(el.dataset.d); });
on('dSym', el => { const s = S.ui.dDraft.sym; const k = el.dataset.k; S.ui.dDraft.sym = s.includes(k) ? s.filter(x => x !== k) : [...s, k]; refresh(el.dataset.d); });
on('dWater', el => { S.ui.dDraft.water = Math.max(0, Math.min(20, (S.ui.dDraft.water ?? 0) + Number(el.dataset.v))); refresh(el.dataset.d); });
on('dDate', el => { if (!el.value) return; closeModal(); open(el.value); });
