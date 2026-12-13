// Ühised väljakutsed ja plaksud. Kaalu ei näidata kunagi – ainult valgu-eesmärk, märgitud söögikorrad
// ning (kui inimene ise lubab) trennipäevad ja kaalulanguse %.
import * as store from '../store.js';
import { S, on, h, num, rerender, toast, partner } from '../ui.js';
import { names, personCfg, PEOPLE } from '../nutrition.js';
import { today, addDays, dayMeals, mondayOf, parseIso } from '../planner.js';
import { eatenTotals } from './today.js';
import { priv, savePrivate } from './me.js';
import { floatUp, burst } from '../fx.js';

const CHEERS = ['👏', '💪', '❤️', '🔥', '🥗', '🌟'];
const WD = ['E', 'T', 'K', 'N', 'R', 'L', 'P'];

const eaten = p => store.get('eaten_' + p, {});
const shared = p => store.get('share_' + p, null);

export function proteinHit(p, d) {
  const target = personCfg(p).protein;
  return target > 0 && eatenTotals(p, d).p >= target * 0.9;
}
function allMarked(p, d) {
  const ms = dayMeals(p, d).filter(m => !m.away);
  const e = eaten(p)[d] || {};
  return ms.length > 0 && ms.every(m => typeof e[m.meal.id] === 'number');
}
function trained(p, d) {
  if (p === S.me && priv()) return (priv().data.workouts || []).some(w => w.d === d);
  return (shared(p)?.workouts || []).includes(d);
}

// mitu päeva järjest on mõlemad valgu kätte saanud (täna loeb, kui juba käes; muidu alustatakse eilsest)
export function streak() {
  let d = today();
  if (!PEOPLE.every(p => proteinHit(p, d))) d = addDays(d, -1);
  let n = 0;
  while (n < 365 && PEOPLE.every(p => proteinHit(p, d))) { n++; d = addDays(d, -1); }
  return n;
}

function weekStats() {
  const mon = mondayOf(today());
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const past = days.filter(d => d <= today());
  const per = Object.fromEntries(PEOPLE.map(p => [p, {
    prot: days.map(d => d <= today() ? proteinHit(p, d) : null),
    marked: past.filter(d => allMarked(p, d)).length,
    train: (p === S.me || shared(p)?.workouts) ? past.filter(d => trained(p, d)).length : null,
  }]));
  const both = past.filter(d => PEOPLE.every(p => proteinHit(p, d))).length;
  return { days, past, per, both };
}

function goalRow(icon, label, have, goal) {
  const ok = have >= goal;
  return `<div class="goal ${ok ? 'ok' : ''}"><span>${icon} ${label}</span><b>${Math.min(have, goal)}/${goal} ${ok ? '✅' : ''}</b></div>`;
}

export function challengeCard() {
  const nm = names();
  const { days, per, both } = weekStats();
  const st = streak();
  const pt = partner();
  const sp = shared(pt);
  const trainBoth = per[S.me].train != null && per[pt].train != null;
  const rows = PEOPLE.map(p => `<div class="crow"><span class="cname">${h(nm[p])}</span>${per[p].prot.map((v, i) => `<span class="cdot ${v === true ? 'on' : v === false ? 'off' : ''}" title="${WD[i]}">${WD[i]}</span>`).join('')}</div>`).join('');
  return `<div class="card chal">
    <div class="row" style="justify-content:space-between;align-items:center"><b>🤝 Meie nädal</b>${st ? `<span class="badge">🔥 ${st} ${st === 1 ? 'päev' : 'päeva'} järjest</span>` : ''}</div>
    <div class="muted small">Valgu-eesmärk käes (≥90%)</div>
    ${rows}
    <div class="mt-s">
      ${goalRow('🥩', 'Mõlemad said valgu kätte', both, 5)}
      ${goalRow('✅', `${h(nm[S.me])}: kõik söögikorrad söödud`, per[S.me].marked, 5)}
      ${goalRow('✅', `${h(nm[pt])}: kõik söögikorrad söödud`, per[pt].marked, 5)}
      ${trainBoth ? goalRow('🏋️', 'Trennid kokku', per.a.train + per.b.train, 5) : ''}
    </div>
    ${sp?.lossPct != null ? `<div class="small mt-s">🎉 ${h(nm[pt])} on kaotanud <b>${num(sp.lossPct, 1)}%</b> algkaalust</div>` : ''}
    <div class="row gap wrap mt-s" style="align-items:center"><span class="small muted">Plaks partnerile:</span>${CHEERS.map(c => `<button class="cheerbtn" data-act="cheer" data-e="${c}">${c}</button>`).join('')}</div>
  </div>`;
}

// partneri saadetud plaksud, mida pole veel nähtud
export function cheersBanner() {
  const seen = store.local.get('cheerSeen_' + S.me, 0);
  const mine = (store.get('cheers', []) || []).filter(c => c.to === S.me && c.t > seen);
  if (!mine.length) return '';
  const nm = names();
  return `<div class="card cheerin"><span class="big2">${mine.slice(-5).map(c => c.e).join(' ')}</span>
    <div><b>${h(nm[mine[0].from])}</b> saatis sulle ${mine.length === 1 ? 'plaksu' : mine.length + ' plaksu'}!</div>
    <button class="btn small" data-act="cheerSeen">Aitäh 💚</button></div>`;
}

// avalik jagamine (ainult siis, kui inimene ise lubab)
export function publishShare(me, data) {
  const s = data.share || {};
  if (!s.workouts && !s.loss) { if (store.get('share_' + me)) store.set('share_' + me, null); return; }
  const pr = data.profile || {};
  const ws = [...(data.weights || [])].sort((a, b) => a.d.localeCompare(b.d));
  const cur = ws.at(-1)?.v ?? pr.startWeight;
  const out = { t: Date.now() };
  if (s.workouts) out.workouts = (data.workouts || []).map(w => w.d).filter(d => d >= addDays(today(), -60));
  if (s.loss && pr.startWeight && cur) out.lossPct = Math.round(((pr.startWeight - cur) / pr.startWeight) * 1000) / 10;
  store.set('share_' + me, out);
}

export function shareSettingsCard() {
  const s = priv()?.data.share || {};
  const nm = names();
  return `<div class="card">
    <div class="small muted">Vaikimisi ei näe ${h(nm[partner()])} sinu kaalu, trenne ega päevikut. Siin saad ise valida, mida ühise väljakutse jaoks jagada. Kilogramme ei jagata kunagi.</div>
    <label class="ck rowck mt-s"><input type="checkbox" data-change="shareSet" data-k="workouts" ${s.workouts ? 'checked' : ''}> Jaga trennipäevi (ainult kuupäevad)</label>
    <label class="ck rowck"><input type="checkbox" data-change="shareSet" data-k="loss" ${s.loss ? 'checked' : ''}> Jaga kaalulangust protsentides</label>
  </div>`;
}

on('shareSet', async el => {
  const d = priv().data;
  d.share = { ...(d.share || {}), [el.dataset.k]: el.checked };
  await savePrivate();
  toast(el.checked ? 'Jagatud partneriga' : 'Enam ei jagata');
});

on('cheer', el => {
  const to = partner();
  store.update('cheers', arr => {
    arr.push({ from: S.me, to, e: el.dataset.e, t: Date.now() });
    return arr.slice(-30);
  }, []);
  floatUp(el, el.dataset.e);
  toast(`${el.dataset.e} saadetud!`);
});

on('cheerSeen', el => { burst(el, ['💚', '✨'], 9); store.local.set('cheerSeen_' + S.me, Date.now()); rerender(); });
