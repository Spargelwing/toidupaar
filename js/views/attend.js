// „Kes mida sööb": nädala alguses märgib kumbki, milliseid söögikordi ta kodus ei söö (nt lõuna tööl).
// Ühine dokument away: { 'YYYY-MM-DD': { a: [söögikorra id], b: [...] } }
import * as store from '../store.js';
import { S, on, h, openModal, updateModal, rerender, toast } from '../ui.js';
import { names, PEOPLE, MEAL_TYPES } from '../nutrition.js';
import { today, addDays, mondayOf, parseIso, fmtDate, sortedMeals, isAway } from '../planner.js';

const WD = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
const weekDays = () => Array.from({ length: 7 }, (_, i) => addDays(addDays(mondayOf(today()), (S.ui.attWeek || 0) * 7), i));

// muuda korraga mitut kirjet: items = [[kuupäev, söögikorra id, kas sööb mujal]]
function setAway(p, items) {
  store.update('away', d => {
    for (const [date, id, away] of items) {
      const set = new Set(d[date]?.[p] || []);
      away ? set.add(id) : set.delete(id);
      (d[date] ??= {})[p] = [...set];
      if (PEOPLE.every(x => !d[date][x]?.length)) delete d[date];
    }
    for (const k of Object.keys(d)) if (k < addDays(today(), -30)) delete d[k];
  }, {});
}

function html() {
  const nm = names();
  const p = S.ui.attWho || S.me;
  const meals = sortedMeals(p);
  const days = weekDays();
  const short = m => m.name.length > 8 ? m.name.slice(0, 7) + '.' : m.name;
  return `<h2>👥 Kes mida sööb</h2>
    <p class="muted small">Puuduta söögikorda, mida kodus ei sööda (nt lõuna tööl). Selle võrra tehakse vähem süüa ja ostunimekiri on väiksem. Meeldetuletust selle korra kohta ei tule.</p>
    <div class="chips">${[0, 1].map(w => `<button class="chip ${(S.ui.attWeek || 0) === w ? 'on' : ''}" data-act="attWeek" data-w="${w}">${w ? 'Järgmine nädal' : 'See nädal'}</button>`).join('')}</div>
    <div class="chips">${PEOPLE.map(x => `<button class="chip ${p === x ? 'on' : ''}" data-act="attWho" data-p="${x}">${h(nm[x])}</button>`).join('')}</div>
    <div class="attgrid" style="grid-template-columns: 58px repeat(${meals.length}, 1fr)">
      <span></span>${meals.map(m => `<span class="atth" title="${h(MEAL_TYPES[m.type] || '')}">${h(short(m))}</span>`).join('')}
      ${days.map(d => `<span class="attd"><b>${WD[parseIso(d).getDay()]}</b> <small>${fmtDate(d)}</small></span>${meals.map(m => {
        const away = isAway(p, d, m.id);
        return `<button class="attc ${away ? 'away' : ''}" data-act="attToggle" data-d="${d}" data-m="${m.id}" aria-label="${h(m.name)}: ${away ? 'mujal' : 'kodus'}">${away ? '🏢' : '✓'}</button>`;
      }).join('')}`).join('')}
    </div>
    <div class="row gap wrap mt-s">
      <button class="btn small" data-act="attWorkLunch">🏢 Lõuna tööl E–R</button>
      <button class="btn small" data-act="attCopy">↩ Nagu eelmisel nädalal</button>
      <button class="btn small ghost" data-act="attClear">Kõik kodus</button>
    </div>
    <div class="muted small mt-s">✓ = sööb kodus / võtab karbi · 🏢 = sööb mujal</div>`;
}

const refresh = () => updateModal(html());

export function openAttend(week = 0) {
  S.ui.attWeek = week;
  S.ui.attWho = S.me;
  openModal(html(), { onClose: rerender });
}

on('attend', el => openAttend(Number(el.dataset.w || 0)));
on('attWeek', el => { S.ui.attWeek = Number(el.dataset.w); refresh(); });
on('attWho', el => { S.ui.attWho = el.dataset.p; refresh(); });
on('attToggle', el => {
  const p = S.ui.attWho, { d, m } = el.dataset;
  setAway(p, [[d, m, !isAway(p, d, m)]]);
  refresh();
});
on('attWorkLunch', () => {
  const p = S.ui.attWho;
  const lunch = sortedMeals(p).filter(m => m.type === 'louna');
  if (!lunch.length) return toast('Lõunasööki pole söögikordade hulgas');
  setAway(p, weekDays().slice(0, 5).flatMap(d => lunch.map(m => [d, m.id, true])));
  refresh();
});
on('attCopy', () => {
  const p = S.ui.attWho;
  setAway(p, weekDays().flatMap(d => sortedMeals(p).map(m => [d, m.id, isAway(p, addDays(d, -7), m.id)])));
  refresh();
});
on('attClear', () => {
  const p = S.ui.attWho;
  setAway(p, weekDays().flatMap(d => sortedMeals(p).map(m => [d, m.id, false])));
  refresh();
});
