import * as store from '../store.js';
import { S, on, h, num, openModal, updateModal, closeModal, rerender, toast, confirmBox } from '../ui.js';
import { names, personCfg, calcTargets, ACTIVITY, MEAL_TYPES, DEFAULT_MEALS, swipeReminder } from '../nutrition.js';
import { today, fmtDate, addDays, WD_LONG, parseIso, mondayOf } from '../planner.js';
import { diaryCard } from './diary.js';
import { publishShare, shareSettingsCard } from './challenges.js';
import { pushCard } from '../push.js';
import { deriveKey, encryptJSON, decryptJSON, randomSalt } from '../crypto.js';
import { lineChart, buildIcs, shareOrDownload, compressImage, savePhoto, listPhotos, photoUrl, deletePhoto, deleteAllPhotos } from '../extras.js';

const DOSES = ['0,25 mg', '0,5 mg', '1 mg', '1,7 mg', '2,4 mg', '7,2 mg'];
const SITES = ['kõht', 'reis', 'õlavars'];

export const priv = () => S.unlocked[S.me];
const blankData = () => ({ profile: {}, weights: [], waist: [], injections: [], injDay: null, workouts: [], diary: [] });
const WTYPES = [['jous', '🏋️ Jõusaal'], ['kond', '🚶 Kõnd'], ['jooks', '🏃 Jooks'], ['ratas', '🚴 Ratas'], ['ujumine', '🏊 Ujumine'], ['muu', '⚡ Muu']];
const WICON = Object.fromEntries(WTYPES.map(([k, l]) => [k, l.split(' ')[0]]));

export async function savePrivate() {
  const u = priv();
  const blob = await encryptJSON(u.key, u.salt, u.data);
  store.set('private_' + S.me, blob);
  // avalik osa: ainult eesmärgid, mida portsjonid vajavad
  const pr = u.data.profile;
  if (pr.height && pr.startWeight && pr.birthYear) {
    const w = latest(u.data.weights)?.v || pr.startWeight;
    const t = calcTargets(pr, w);
    store.update('person_' + S.me, d => {
      Object.assign(d, { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, fiber: t.fiber, configured: true });
      d.meals ??= DEFAULT_MEALS;
    }, {});
  }
  publishShare(S.me, u.data);
}

const latest = arr => [...(arr || [])].sort((a, b) => a.d.localeCompare(b.d)).at(-1);

// ---------- lukk ----------
function lockHtml() {
  const has = !!store.get('private_' + S.me);
  return `<div class="card lock">
    <div class="big">🔒</div>
    <h2>${has ? 'Sisesta PIN' : 'Loo oma PIN-kood'}</h2>
    <p class="muted small">${has ? 'Sinu kaal, mõõdud, süstid ja pildid on krüpteeritud ja nähtavad ainult selle PIN-iga.'
    : 'Sinu progressi andmed krüpteeritakse selle PIN-iga. Partner (ega keegi teine) ei näe neid ilma PIN-ita. Kasuta vähemalt 6 märki. <b>Kui PIN ununeb, ei saa andmeid taastada.</b>'}</p>
    <form id="pin-form" class="form">
      <input type="password" name="pin" inputmode="numeric" autocomplete="${has ? 'current-password' : 'new-password'}" placeholder="PIN" required minlength="4">
      ${has ? '' : '<input type="password" name="pin2" inputmode="numeric" autocomplete="new-password" placeholder="Korda PIN-i" required minlength="4">'}
      <button class="btn primary block">${has ? 'Ava' : 'Loo PIN'}</button>
    </form>
    ${has ? '<button class="linkbtn small" data-act="forgotPin">Unustasin PIN-i</button>' : ''}
  </div>`;
}

async function onPinSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const pin = fd.get('pin');
  const btn = e.target.querySelector('button');
  btn.disabled = true; btn.textContent = '…';
  const blob = store.get('private_' + S.me);
  try {
    if (blob) {
      const key = await deriveKey(pin, blob.s);
      const data = await decryptJSON(key, blob);
      S.unlocked[S.me] = { key, salt: blob.s, data: { ...blankData(), ...data } };
    } else {
      if (pin !== fd.get('pin2')) { toast('PIN-id ei kattu'); btn.disabled = false; btn.textContent = 'Loo PIN'; return; }
      const salt = randomSalt();
      const key = await deriveKey(pin, salt);
      S.unlocked[S.me] = { key, salt, data: blankData() };
      await savePrivate();
    }
    rerender();
  } catch {
    toast('Vale PIN');
    btn.disabled = false; btn.textContent = 'Ava';
  }
}

on('forgotPin', async () => {
  if (!await confirmBox('PIN-i ei saa taastada. Kas kustutada sinu krüpteeritud progressi andmed (kaal, mõõdud, süstid, pildid) ja alustada uue PIN-iga? Toiduplaan ja hinnangud jäävad alles.', 'Kustuta ja alusta uuesti')) return;
  store.set('private_' + S.me, null);
  await deleteAllPhotos(S.me);
  location.reload();
});
on('lock', () => { delete S.unlocked[S.me]; rerender(); });

// ---------- vaade ----------
export function renderMe() {
  const nm = names();
  const head = `<header class="vh"><h1>${h(nm[S.me])}</h1>${priv() ? '<button class="btn small" data-act="lock">🔒 Lukusta</button>' : ''}</header>`;
  const u = priv();
  if (!u) return head + lockHtml() + mealsCard();
  const d = u.data;
  const pr = d.profile;
  if (!pr.height) return head + profileForm(pr, true);
  const ws = [...d.weights].sort((a, b) => a.d.localeCompare(b.d));
  const cur = ws.at(-1)?.v ?? pr.startWeight;
  const lost = pr.startWeight - cur;
  const t = calcTargets(pr, cur);
  const toGoal = pr.goalWeight ? cur - pr.goalWeight : null;
  const pct = pr.goalWeight ? Math.max(0, Math.min(100, (lost / (pr.startWeight - pr.goalWeight)) * 100)) : 0;
  const pts = [{ d: pr.startDate || ws[0]?.d || today(), v: pr.startWeight }, ...ws].filter((p, i, a) => i === 0 || p.d !== a[0].d || p.v !== a[0].v);
  const lastInj = [...d.injections].sort((a, b) => a.d.localeCompare(b.d)).at(-1);
  const nextInj = lastInj ? addDays(lastInj.d, 7) : null;
  const daysTo = nextInj ? Math.round((parseIso(nextInj) - parseIso(today())) / 86400000) : null;
  const waistL = latest(d.waist), waistF = [...d.waist].sort((a, b) => a.d.localeCompare(b.d))[0];
  const weeks = Math.max(1, (parseIso(today()) - parseIso(pr.startDate || today())) / (7 * 86400000));

  return head + `
    <div class="stats">
      <div class="stat"><span>Praegu</span><b>${num(cur, 1)} kg</b></div>
      <div class="stat good"><span>Kaotatud</span><b>${lost > 0 ? '−' : lost < 0 ? '+' : ''}${num(Math.abs(lost), 1)} kg</b><small>${num((lost / pr.startWeight) * 100, 1)}%</small></div>
      <div class="stat"><span>KMI</span><b>${num(t.bmi, 1)}</b></div>
      <div class="stat"><span>Eesmärgini</span><b>${toGoal != null ? num(Math.max(0, toGoal), 1) + ' kg' : '—'}</b></div>
    </div>
    ${pr.goalWeight ? `<div class="card"><div class="bar"><div class="bar-top"><span>Teekond eesmärgini</span><span>${num(pct)}%</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
      <div class="muted small mt-s">Keskmiselt ${num(lost / weeks, 2)} kg nädalas alates ${fmtDate(pr.startDate || today())}.</div></div>` : ''}
    <div class="card">${lineChart(pts, { goal: pr.goalWeight || null })}
      <div class="row gap wrap mt-s"><button class="btn primary" data-act="addMeasure" data-k="weights">+ Kaal</button><button class="btn" data-act="addMeasure" data-k="waist">+ Vööümbermõõt</button><button class="btn ghost small" data-act="showLog">Ajalugu</button></div>
      ${waistL ? `<div class="muted small mt-s">Vöö: ${num(waistL.v)} cm${waistF && waistF !== waistL ? ` (algus ${num(waistF.v)} cm, ${num(waistL.v - waistF.v)} cm)` : ''}</div>` : ''}</div>

    <h3>📔 Enesetunde päevik</h3>
    ${diaryCard()}

    <h3>🏋️ Trennikalender</h3>
    <div class="card">${calendarHtml(d.workouts || [])}</div>

    <h3>🤝 Partneriga jagamine</h3>
    ${shareSettingsCard()}

    <h3>💉 Wegovy</h3>
    <div class="card">
      ${lastInj ? `<div>Viimane süst: <b>${fmtDate(lastInj.d)}</b>, ${h(lastInj.dose)} (${h(lastInj.site || '')})</div>
        <div class="${daysTo <= 0 ? 'warnc' : 'muted'}">Järgmine: ${fmtDate(nextInj)} ${daysTo === 0 ? '– <b>täna!</b>' : daysTo < 0 ? `– <b>${-daysTo} päeva hiljaks jäänud</b>` : `(${daysTo} päeva pärast)`}</div>` : '<div class="muted">Süste pole veel märgitud.</div>'}
      ${lastInj?.note ? `<div class="small muted">Märkus: ${h(lastInj.note)}</div>` : ''}
      <div class="row gap wrap mt-s"><button class="btn primary" data-act="addInjection">+ Märgi süst</button><button class="btn ghost small" data-act="showInjections">Kõik süstid</button></div>
    </div>

    <h3>📸 Progressipildid</h3>
    <div class="card"><div id="photos" class="photos"><span class="muted small">Laen…</span></div>
      <label class="btn mt-s">+ Lisa pilt<input type="file" accept="image/*" hidden data-change="addPhoto"></label>
      <div class="muted small mt-s">Pildid on krüpteeritud ja jäävad ainult sellesse telefoni (ei sünki).</div></div>

    <h3>🎯 Sinu päevaeesmärgid</h3>
    <div class="card">
      <div class="targets"><div><b>${t.kcal}</b><span>kcal</span></div><div><b>${t.protein} g</b><span>valku</span></div><div><b>${t.carbs} g</b><span>süsivesikuid</span></div><div><b>${t.fat} g</b><span>rasva</span></div></div>
      ${t.manual ? `<div class="small mt-s"><span class="badge">✍️ käsitsi määratud</span> Automaatne arvutus oleks ${t.autoKcal} kcal / ${t.autoProtein} g valku.</div>` : ''}
      <div class="muted small mt-s">Põhiainevahetus ~${t.bmr} kcal, kulu ~${t.tdee} kcal päevas. Valk ${pr.proteinFactor || 1.5} g × ${t.adj} kg (kohandatud kehakaal). Arvutused on hinnangulised. Pea nõu oma arsti või toitumisnõustajaga, eriti Wegovy kasutamise ajal.</div>
      <div class="row gap wrap mt-s"><button class="btn small" data-act="editProfile">Muuda profiili</button><button class="btn small" data-act="editTargets">✍️ Määra ise kcal / valk</button></div></div>
    ${mealsCard()}
    <details class="card"><summary>🔐 Turvalisus</summary>
      <div class="row gap wrap mt-s"><button class="btn small" data-act="changePin">Muuda PIN-i</button><button class="btn small danger" data-act="forgotPin">Kustuta progressi andmed</button></div></details>`;
}

export async function mountMe() {
  const f = document.getElementById('pin-form');
  if (f) { f.addEventListener('submit', onPinSubmit); f.querySelector('input').focus(); }
  const pf = document.getElementById('profile-form');
  if (pf) pf.addEventListener('submit', onProfileSubmit);
  const box = document.getElementById('photos');
  if (box && priv()) {
    const list = await listPhotos(S.me);
    if (!list.length) { box.innerHTML = '<span class="muted small">Pilte pole veel. Tee esimene pilt kohe, hiljem on hea võrrelda!</span>'; return; }
    const u = priv();
    const urls = await Promise.all(list.map(p => photoUrl(p, u.key).catch(() => null)));
    box.innerHTML = list.map((p, i) => urls[i] ? `<button class="ph" data-act="viewPhoto" data-id="${p.id}"><img src="${urls[i]}" alt=""><span>${fmtDate(p.date)}</span></button>` : '').join('');
    S.ui.photoUrls = Object.fromEntries(list.map((p, i) => [p.id, { url: urls[i], date: p.date }]));
  }
}

// ---------- profiil ----------
function profileForm(pr, first = false) {
  return `<div class="card"><h2>${first ? 'Seadistame sinu profiili' : 'Muuda profiili'}</h2>
    <p class="muted small">Nende põhjal arvutatakse sinu kalorid, valgu eesmärk ja portsjonid. Kõik on krüpteeritud, partnerile jõuavad ainult kalorite ja valgu eesmärgid (portsjonite arvutamiseks).</p>
    <form id="profile-form" class="form">
      <label>Sugu (kalorivalemi jaoks)<select name="sex"><option value="m" ${pr.sex === 'm' ? 'selected' : ''}>Mees</option><option value="n" ${pr.sex === 'n' ? 'selected' : ''}>Naine</option></select></label>
      <div class="row gap"><label>Sünniaasta<input type="number" name="birthYear" required value="${pr.birthYear || ''}" placeholder="1990"></label><label>Pikkus (cm)<input type="number" name="height" required value="${pr.height || ''}"></label></div>
      <div class="row gap"><label>Algkaal (kg)<input type="number" step="0.1" name="startWeight" required value="${pr.startWeight || ''}"></label><label>Eesmärk (kg)<input type="number" step="0.1" name="goalWeight" value="${pr.goalWeight || ''}"></label></div>
      <label>Alguse kuupäev<input type="date" name="startDate" value="${pr.startDate || today()}"></label>
      <label>Aktiivsus<select name="activity">${ACTIVITY.map(a => `<option value="${a.v}" ${Number(pr.activity || 1.375) === a.v ? 'selected' : ''}>${a.l}</option>`).join('')}</select></label>
      <label>Kaalukaotuse tempo<select name="rate">${[[0.25, '0,25 kg/nädalas (rahulik)'], [0.5, '0,5 kg/nädalas'], [0.75, '0,75 kg/nädalas (soovitatav)'], [1, '1 kg/nädalas (kiire)']].map(([v, l]) => `<option value="${v}" ${Number(pr.rate ?? 0.75) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Valgu eesmärk<select name="proteinFactor">${[[1.2, '1,2 g/kg (minimaalne)'], [1.5, '1,5 g/kg (soovitatav kaalulangetusel)'], [1.8, '1,8 g/kg (palju trenni)'], [2.0, '2,0 g/kg']].map(([v, l]) => `<option value="${v}" ${Number(pr.proteinFactor || 1.5) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn primary block">Salvesta</button></form></div>`;
}
async function onProfileSubmit(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  const u = priv();
  const p = u.data.profile;
  for (const k of ['birthYear', 'height', 'startWeight', 'goalWeight', 'activity', 'rate', 'proteinFactor']) p[k] = Number(fd.get(k)) || null;
  p.sex = fd.get('sex');
  p.startDate = fd.get('startDate') || today();
  await savePrivate();
  closeModal();
  toast('Profiil salvestatud, portsjonid uuendatud ✓');
  rerender();
}
on('editProfile', () => {
  const body = openModal(profileForm(priv().data.profile));
  body.querySelector('#profile-form').addEventListener('submit', onProfileSubmit);
});

on('editTargets', () => {
  const pr = priv().data.profile;
  const t = calcTargets(pr, latest(priv().data.weights)?.v || pr.startWeight);
  const body = openModal(`<h2>✍️ Oma eesmärgid</h2>
    <p class="muted small">Jäta väli tühjaks, et kasutada automaatset arvutust (${t.autoKcal} kcal / ${t.autoProtein} g). Rasv arvutatakse 30% kaloritest, süsivesikud ülejäänust. Portsjonid arvutatakse kohe ümber.</p>
    <form class="form" id="tg-form">
      <div class="row gap"><label>Kalorid päevas<input type="number" inputmode="numeric" name="k" value="${pr.manualKcal || ''}" placeholder="${t.autoKcal}"></label>
      <label>Valk g päevas<input type="number" inputmode="numeric" name="p" value="${pr.manualProtein || ''}" placeholder="${t.autoProtein}"></label></div>
      <button class="btn primary block">Salvesta</button>
      ${t.manual ? '<button type="button" class="btn ghost block" data-act="resetTargets">Tagasi automaatseks</button>' : ''}
    </form>`, { cls: 'small' });
  body.querySelector('#tg-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const k = Number(fd.get('k')) || null, p = Number(fd.get('p')) || null;
    if (k && (k < 1000 || k > 5000)) return toast('Kalorid peaksid olema 1000–5000 vahel');
    if (p && (p < 40 || p > 350)) return toast('Valk peaks olema 40–350 g vahel');
    pr.manualKcal = k; pr.manualProtein = p;
    await savePrivate();
    closeModal();
    toast('Eesmärgid salvestatud ✓');
    rerender();
  });
});
on('resetTargets', async () => {
  const pr = priv().data.profile;
  pr.manualKcal = null; pr.manualProtein = null;
  await savePrivate();
  closeModal();
  toast('Tagasi automaatsel arvutusel');
  rerender();
});

// ---------- mõõtmised ----------
on('addMeasure', el => {
  const k = el.dataset.k;
  const label = k === 'weights' ? 'Kaal (kg)' : 'Vööümbermõõt (cm)';
  const body = openModal(`<h2>${k === 'weights' ? '⚖️ Uus kaal' : '📏 Vööümbermõõt'}</h2>
    <form class="form" id="m-form"><label>${label}<input type="number" step="0.1" inputmode="decimal" name="v" required autofocus></label>
    <label>Kuupäev<input type="date" name="d" value="${today()}"></label><button class="btn primary block">Salvesta</button></form>
    ${k === 'weights' ? '<p class="muted small">Kaalu end sarnasel ajal, nt hommikul enne sööki. Kaal kõigub päevast päeva, oluline on trend.</p>' : ''}`, { cls: 'small' });
  body.querySelector('#m-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const arr = priv().data[k];
    const d = fd.get('d');
    const i = arr.findIndex(x => x.d === d);
    const entry = { d, v: Number(fd.get('v')) };
    if (i >= 0) arr[i] = entry; else arr.push(entry);
    await savePrivate();
    closeModal();
    toast('Salvestatud 💪');
    rerender();
  });
});

function logHtml() {
  const d = priv().data;
  const row = (k, x) => `<div class="prefrow"><span>${fmtDate(x.d)}</span><span>${num(x.v, 1)} ${k === 'weights' ? 'kg' : 'cm'} <button class="iconbtn" data-act="delMeasure" data-k="${k}" data-d="${x.d}">✕</button></span></div>`;
  const sort = a => [...a].sort((x, y) => y.d.localeCompare(x.d));
  return `<h2>Ajalugu</h2><h3>Kaal</h3>${sort(d.weights).map(x => row('weights', x)).join('') || '<div class="muted">—</div>'}
    <h3>Vöö</h3>${sort(d.waist).map(x => row('waist', x)).join('') || '<div class="muted">—</div>'}`;
}
on('showLog', () => openModal(logHtml()));
on('delMeasure', async el => {
  const arr = priv().data[el.dataset.k];
  arr.splice(arr.findIndex(x => x.d === el.dataset.d), 1);
  await savePrivate();
  updateModal(logHtml());
  rerender();
});

// ---------- trennikalender ----------
function calendarHtml(ws) {
  const base = S.ui.calMonth || today().slice(0, 7);
  const [y, m] = base.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const byDay = Object.fromEntries(ws.map(w => [w.d, w]));
  const t = today();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysIn; d++) {
    const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const w = byDay[ds];
    cells.push(`<button class="cday ${w ? 'on' : ''} ${ds === t ? 'today' : ''}" data-act="workoutDay" data-d="${ds}"><span>${d}</span>${w ? `<i>${(w.types || []).map(k => WICON[k] || '✓').join('') || '✓'}</i>` : ''}</button>`);
  }
  const mon = mondayOf(t);
  const week = ws.filter(w => w.d >= mon && w.d <= addDays(mon, 6)).length;
  const month = ws.filter(w => w.d.startsWith(base)).length;
  const monthName = first.toLocaleDateString('et-EE', { month: 'long', year: 'numeric' });
  // järjestikused nädalad vähemalt ühe trenniga
  const hasW = wk => ws.some(w => w.d >= wk && w.d <= addDays(wk, 6));
  let streak = 0;
  let wk = hasW(mon) ? mon : addDays(mon, -7);
  while (hasW(wk) && streak < 520) { streak++; wk = addDays(wk, -7); }
  return `<div class="calnav"><button class="iconbtn" data-act="calNav" data-d="-1">‹</button><b>${monthName}</b><button class="iconbtn" data-act="calNav" data-d="1">›</button></div>
    <div class="cal">${['E', 'T', 'K', 'N', 'R', 'L', 'P'].map(x => `<span class="cwd">${x}</span>`).join('')}${cells.join('')}</div>
    <div class="row gap wrap mt-s" style="justify-content:space-between;align-items:center"><span class="small">See nädal: <b>${week}</b> · see kuu: <b>${month}</b>${streak > 1 ? ` · 🔥 ${streak} nädalat järjest` : ''}</span>
    <button class="btn small primary" data-act="workoutDay" data-d="${t}">+ Täna trenn</button></div>`;
}
on('calNav', el => {
  const [y, m] = (S.ui.calMonth || today().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + Number(el.dataset.d), 1);
  S.ui.calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  rerender();
});
function workoutHtml(ds) {
  const w = (priv().data.workouts || []).find(x => x.d === ds) || { d: ds, types: [], min: null, note: '' };
  S.ui.wDraft ??= structuredClone(w);
  const dr = S.ui.wDraft;
  return `<h2>🏋️ ${fmtDate(ds)}</h2>
    <div class="chips">${WTYPES.map(([k, l]) => `<button class="chip ${dr.types.includes(k) ? 'on' : ''}" data-act="wType" data-k="${k}" data-d="${ds}">${l}</button>`).join('')}</div>
    <form class="form mt-s" id="w-form"><div class="row gap"><label>Kestus (min)<input type="number" name="min" inputmode="numeric" value="${dr.min || ''}"></label><label class="grow">Märkus<input name="note" value="${h(dr.note || '')}"></label></div>
    <button class="btn primary block">Salvesta</button>
    ${(priv().data.workouts || []).some(x => x.d === ds) ? `<button type="button" class="btn ghost block" data-act="wDel" data-d="${ds}">Eemalda trenn</button>` : ''}</form>`;
}
function mountWorkout(body, ds) {
  body.querySelector('#w-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const dr = { ...S.ui.wDraft, min: Number(fd.get('min')) || null, note: fd.get('note').trim() };
    if (!dr.types.length) dr.types = ['muu'];
    const arr = (priv().data.workouts ??= []);
    const i = arr.findIndex(x => x.d === ds);
    if (i >= 0) arr[i] = dr; else arr.push(dr);
    await savePrivate();
    S.ui.wDraft = null;
    closeModal();
    toast('Trenn märgitud 💪');
    rerender();
  });
}
on('workoutDay', el => {
  S.ui.wDraft = null;
  const body = openModal(workoutHtml(el.dataset.d), { cls: 'small', onClose: () => { S.ui.wDraft = null; } });
  mountWorkout(body, el.dataset.d);
});
on('wType', el => {
  const dr = S.ui.wDraft;
  const k = el.dataset.k;
  dr.types = dr.types.includes(k) ? dr.types.filter(x => x !== k) : [...dr.types, k];
  const form = document.getElementById('w-form');
  if (form) { dr.min = Number(form.min.value) || null; dr.note = form.note.value; }
  updateModal(workoutHtml(el.dataset.d));
  mountWorkout(document.querySelector('.modal-wrap:last-child .modal-body'), el.dataset.d);
});
on('wDel', async el => {
  priv().data.workouts = (priv().data.workouts || []).filter(x => x.d !== el.dataset.d);
  await savePrivate();
  S.ui.wDraft = null;
  closeModal();
  rerender();
});

// ---------- süstid ----------
on('addInjection', () => {
  const last = [...priv().data.injections].sort((a, b) => a.d.localeCompare(b.d)).at(-1);
  const body = openModal(`<h2>💉 Märgi süst</h2><form class="form" id="inj-form">
    <label>Kuupäev<input type="date" name="d" value="${today()}"></label>
    <label>Doos<input name="dose" list="doses" value="${h(last?.dose || '0,25 mg')}"><datalist id="doses">${DOSES.map(x => `<option value="${x}">`).join('')}</datalist></label>
    <label>Koht<select name="site">${SITES.map(s => `<option ${last && last.site !== s ? '' : ''}>${s}</option>`).join('')}</select></label>
    <label>Kõrvalmõjud / märkus<input name="note" placeholder="nt kerge iiveldus 2 päeva"></label>
    <button class="btn primary block">Salvesta</button></form>`, { cls: 'small' });
  body.querySelector('#inj-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    priv().data.injections.push({ d: fd.get('d'), dose: fd.get('dose'), site: fd.get('site'), note: fd.get('note') });
    await savePrivate();
    closeModal();
    toast('Süst märgitud ✓');
    rerender();
  });
});
function injHtml() {
  const list = [...priv().data.injections].sort((a, b) => b.d.localeCompare(a.d));
  return `<h2>Süstid</h2>${list.map((x, i) => `<div class="prefrow"><span>${fmtDate(x.d)} · ${h(x.dose)} · ${h(x.site || '')}${x.note ? `<br><small class="muted">${h(x.note)}</small>` : ''}</span><button class="iconbtn" data-act="delInj" data-d="${x.d}" data-dose="${h(x.dose)}">✕</button></div>`).join('') || '<div class="muted">—</div>'}`;
}
on('showInjections', () => openModal(injHtml()));
on('delInj', async el => {
  const arr = priv().data.injections;
  arr.splice(arr.findIndex(x => x.d === el.dataset.d && x.dose === el.dataset.dose), 1);
  await savePrivate();
  updateModal(injHtml());
  rerender();
});

// ---------- pildid ----------
on('addPhoto', async el => {
  const file = el.files?.[0];
  if (!file) return;
  toast('Salvestan pilti…');
  const dataUrl = await compressImage(file);
  const u = priv();
  await savePhoto(S.me, today(), dataUrl, u.key, u.salt);
  rerender();
});
on('viewPhoto', el => {
  const all = S.ui.photoUrls || {};
  const ids = Object.keys(all);
  const p = all[el.dataset.id];
  const first = all[ids[0]];
  openModal(`<h2>${fmtDate(p.date)}</h2>
    ${first && ids[0] !== el.dataset.id ? `<div class="compare"><figure><img src="${first.url}"><figcaption>${fmtDate(first.date)}</figcaption></figure><figure><img src="${p.url}"><figcaption>${fmtDate(p.date)}</figcaption></figure></div>` : `<img class="fullimg" src="${p.url}">`}
    <button class="btn danger small mt" data-act="delPhoto" data-id="${el.dataset.id}">Kustuta pilt</button>`);
});
on('delPhoto', async el => {
  if (!await confirmBox('Kustutada pilt?', 'Kustuta')) return;
  await deletePhoto(el.dataset.id);
  closeModal();
  rerender();
});

// ---------- PIN-i muutmine ----------
on('changePin', () => {
  const body = openModal(`<h2>Muuda PIN-i</h2><form class="form" id="cp-form">
    <input type="password" name="a" placeholder="Uus PIN" minlength="4" required><input type="password" name="b" placeholder="Korda" minlength="4" required>
    <button class="btn primary block">Salvesta</button></form>`, { cls: 'small' });
  body.querySelector('#cp-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get('a') !== fd.get('b')) return toast('PIN-id ei kattu');
    const u = priv();
    const oldKey = u.key;
    const salt = randomSalt();
    const key = await deriveKey(fd.get('a'), salt);
    // pildid ümber krüpteerida
    for (const p of await listPhotos(S.me)) {
      const url = await photoUrl(p, oldKey);
      await deletePhoto(p.id);
      await savePhoto(S.me, p.date, url, key, salt);
    }
    S.unlocked[S.me] = { key, salt, data: u.data };
    await savePrivate();
    closeModal();
    toast('PIN muudetud ✓');
  });
});

// ---------- söögikorrad ja meeldetuletused (avalik) ----------
function mealsCard() {
  const cfg = personCfg(S.me);
  const sum = cfg.meals.reduce((s, m) => s + Number(m.share), 0);
  return `<h3>⏰ Söögikorrad ja meeldetuletused</h3>
    <div class="card">
      <div class="muted small">Kalorid jagatakse söögikordade vahel protsentide järgi. Wegovyga sobivad hästi 4–5 väiksemat söögikorda.</div>
      ${[...cfg.meals].sort((a, b) => a.time.localeCompare(b.time)).map(m => `<div class="mealcfg">
        <input type="time" value="${m.time}" data-change="mealSet" data-id="${m.id}" data-f="time">
        <input value="${h(m.name)}" data-change="mealSet" data-id="${m.id}" data-f="name">
        <select data-change="mealSet" data-id="${m.id}" data-f="type">${Object.entries(MEAL_TYPES).map(([k, l]) => `<option value="${k}" ${m.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span class="pct"><input type="number" value="${m.share}" data-change="mealSet" data-id="${m.id}" data-f="share">%</span>
        <button class="iconbtn" data-act="mealDel" data-id="${m.id}">✕</button></div>`).join('')}
      <div class="${sum !== 100 ? 'warnc' : 'muted'} small">Kokku ${sum}%${sum !== 100 ? ' (peaks olema 100%)' : ''}</div>
      <div class="row gap wrap mt-s"><button class="btn small" data-act="mealAdd">+ Söögikord</button><button class="btn small primary" data-act="exportIcs">📅 Lisa meeldetuletused kalendrisse</button></div>
      <details class="mt-s"><summary class="small">Kuidas meeldetuletused töötavad?</summary><div class="small muted">
        Äpp teeb kalendrifaili, kus iga söögikord kordub iga päev koos teavitusega. iPhone'is vajuta <b>Jaga → Kalender</b> või ava fail ja vali <b>Lisa kõik</b>. Kui muudad kellaaegu, kustuta vanad sündmused ja lisa uuesti.
        ${(() => { const inj = store.get('injday_' + S.me); return `<br><br>Süstipäev: <select data-change="injDay"><option value="">—</option>${WD_LONG.map((w, i) => `<option value="${i}" ${inj?.weekday === i ? 'selected' : ''}>${w}</option>`).join('')}</select> (lisatakse samasse faili)`; })()}
      </div></details>
      ${(() => { const sw = swipeReminder(S.me); return `<div class="small mt-s">💞 Swipe'i meeldetuletus (päev enne prepi):
        <select data-change="swipeRemDay"><option value="">väljas</option>${WD_LONG.map((w, i) => `<option value="${i}" ${sw?.weekday === i ? 'selected' : ''}>${w}</option>`).join('')}</select>
        <input type="time" value="${sw?.time || '11:00'}" data-change="swipeRemTime" ${sw ? '' : 'disabled'}></div>
        <div class="muted small">Sel päeval näitab äpp ka meeldetuletust vaates „Täna". Kalendrisse jõuab see pärast kalendrifaili uuesti lisamist.</div>`; })()}
    </div>
    ${pushCard()}`;
}
const updMeals = fn => store.update('person_' + S.me, d => { d.meals ??= structuredClone(personCfg(S.me).meals); fn(d.meals); }, {});
on('mealSet', el => {
  updMeals(ms => { const m = ms.find(x => x.id === el.dataset.id); m[el.dataset.f] = el.dataset.f === 'share' ? Number(el.value) || 0 : el.value; });
  rerender();
});
on('mealDel', el => { updMeals(ms => { ms.splice(ms.findIndex(x => x.id === el.dataset.id), 1); }); rerender(); });
on('mealAdd', () => { updMeals(ms => { ms.push({ id: 'm' + Date.now().toString(36), type: 'snack', name: 'Vahepala', time: '20:30', share: 10 }); }); rerender(); });
on('injDay', el => store.set('injday_' + S.me, el.value === '' ? null : { weekday: Number(el.value), time: '09:00' }));
on('swipeRemDay', el => { store.update('person_' + S.me, d => { d.swipeRem = el.value === '' ? null : { weekday: Number(el.value), time: d.swipeRem?.time || '11:00' }; }, {}); rerender(); });
on('swipeRemTime', el => store.update('person_' + S.me, d => { d.swipeRem = { weekday: swipeReminder(S.me)?.weekday ?? 6, time: el.value || '11:00' }; }, {}));
on('exportIcs', () => {
  const url = location.origin + location.pathname + '#swipe';
  const ics = buildIcs({ meals: personCfg(S.me).meals, injection: store.get('injday_' + S.me), swipe: swipeReminder(S.me), name: S.me, url });
  shareOrDownload('toidupaar-meeldetuletused.ics', ics, 'text/calendar');
});
