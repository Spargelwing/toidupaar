import * as store from './store.js';
import { allRecipes, recipeById, nutr, personCfg, PEOPLE, ingMap, proteinRatio, emptyN, addN } from './nutrition.js';

export const STORES = ['Maxima', 'Rimi', 'Prisma'];

// ---------- kuupäevad ----------
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const today = () => iso(new Date());
export const WD = ['P', 'E', 'T', 'K', 'N', 'R', 'L'];
export const WD_LONG = ['pühapäev', 'esmaspäev', 'teisipäev', 'kolmapäev', 'neljapäev', 'reede', 'laupäev'];
export const fmtDate = s => { const d = parseIso(s); return `${WD[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`; };
export const fmtDateLong = s => { const d = parseIso(s); return `${WD_LONG[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`; };
export function mondayOf(s) { const d = parseIso(s); const wd = (d.getDay() + 6) % 7; return addDays(s, -wd); }

// ---------- seaded ja eelistused ----------
export function planSettings() {
  return { lengths: [4, 3], recipesPerPrep: 2, maxPrep: 90, mode: 'tavaline', budget: null, ...store.get('plan_settings', {}) };
}

export const MODES = {
  lihtne: { l: '😌 Väga lihtne', d: 'Vähe koostisosi ja lühike aktiivne aeg' },
  tavaline: { l: '🍽 Tavaline', d: 'Tasakaalus: lemmikud + vaheldus' },
  huvitav: { l: '✨ Huvitavam', d: 'Uued ja põnevamad retseptid, mida pole veel teinud' },
  valk: { l: '💪 Max valk', d: 'Kõige valgurikkamad valikud' },
};

// Isud ja kodus olev kraam (ühised)
export const cravings = () => store.get('cravings', []);
export const homeStock = () => store.get('home', []);

// Ühe portsjoni hind odavaimas poes (ilma kodus tavaliselt olemas asjadeta)
export function costPerServing(r) {
  const m = ingMap();
  let best = Infinity;
  for (let i = 0; i < STORES.length; i++) {
    let c = 0;
    for (const [id, g] of r.ing) { const x = m[id]; if (x && !x.pantry) c += ((x.pr?.[i] || 0) * g) / 1000; }
    best = Math.min(best, c);
  }
  return best / (r.s || 1);
}

export function planCtx(over = {}) {
  const st = planSettings();
  const ctx = { mode: st.mode, budget: st.budget, ...over };
  ctx.crave = new Set(cravings().flatMap(c => c.ings || []));
  ctx.home = new Set(homeStock().map(x => x.ing).filter(Boolean));
  return ctx;
}

export function prefs(p) {
  return { recipe: {}, ing: {}, ...store.get('prefs_' + p, {}) };
}

// Väärtused: retseptil 2 = väga hea, 1 = jah, -1 = ei. Toiduainel 1 = meeldib, -1 = pigem ei, 'x' = ei söö / allergia
export function recipeVerdict(id) {
  const a = prefs('a').recipe[id], b = prefs('b').recipe[id];
  return { a, b, match: a > 0 && b > 0, veto: a === -1 || b === -1 };
}

export function blockedBy(recipe) {
  const out = [];
  for (const p of PEOPLE) {
    const pi = prefs(p).ing;
    for (const [id] of recipe.ing) if (pi[id] === 'x') out.push({ p, id });
  }
  return out;
}

export function score(r, history = [], ctx = null) {
  ctx ??= planCtx();
  let sc = 0;
  const m = ingMap();
  for (const p of PEOPLE) {
    const pr = prefs(p);
    const v = pr.recipe[r.id];
    if (v === -1) return -Infinity;
    if (v === 1) sc += 6;
    if (v === 2) sc += 9;
    for (const [id] of r.ing) {
      if (m[id]?.pantry) continue;
      const iv = pr.ing[id];
      if (iv === 'x') return -Infinity;
      if (iv === -1) sc -= 5;
      if (iv === 1) sc += 1;
    }
  }
  const pr = proteinRatio(r);
  sc += pr * (ctx.mode === 'valk' ? 16 : 4); // valgurikkad eelistatud
  const recent = history.slice(-12).filter(h => h === r.id).length;
  sc -= recent * 4;
  const nIng = r.ing.filter(([id]) => !m[id]?.pantry).length;
  if (ctx.mode === 'lihtne') sc -= r.a * 0.25 + Math.max(0, nIng - 5) * 1.2 + Math.max(0, r.t - 40) * 0.05;
  if (ctx.mode === 'huvitav') sc += (history.includes(r.id) ? 0 : 5) + nIng * 0.3 + (r.ai || r.custom ? 2 : 0);
  // isud ja kodus olemas
  for (const [id] of r.ing) {
    if (ctx.crave?.has(id)) sc += 4;
    if (ctx.home?.has(id)) sc += 2.5;
  }
  if (ctx.budget) sc -= costPerServing(r) * 2;
  return sc;
}

function weightedPick(list) {
  if (!list.length) return null;
  const w = [1, 0.75, 0.55, 0.4, 0.3, 0.22, 0.16, 0.12];
  const top = list.slice(0, w.length);
  const total = top.reduce((s, _, i) => s + w[i], 0);
  let r = Math.random() * total;
  for (let i = 0; i < top.length; i++) { r -= w[i]; if (r <= 0) return top[i]; }
  return top[0];
}

export function ranked(cat, history = store.get('history', []), ctx = planCtx()) {
  return allRecipes()
    .filter(r => r.cat.includes(cat))
    .map(r => ({ r, sc: score(r, history, ctx) + Math.random() * 2 }))
    .filter(x => x.sc > -Infinity)
    .sort((a, b) => b.sc - a.sc)
    .map(x => x.r);
}

export function prepEstimate(ids) {
  const rs = [...new Set(ids)].map(recipeById).filter(Boolean);
  if (!rs.length) return 0;
  return rs.reduce((s, r) => s + r.a, 0) + Math.max(...rs.map(r => r.t - r.a));
}

function pickSession(used, history, st, ctx) {
  const pool = ranked('prep', history, ctx).filter(r => !used.has(r.id));
  const louna = weightedPick(pool) || ranked('prep', history, ctx)[0];
  let ohtu = louna;
  if (st.recipesPerPrep > 1 && louna) {
    const rest = pool.filter(r => r.id !== louna.id);
    const maxPrep = ctx.mode === 'lihtne' ? Math.min(st.maxPrep, 60) : st.maxPrep;
    const good = rest.filter(r => r.main !== louna.main && prepEstimate([louna.id, r.id]) <= maxPrep);
    ohtu = weightedPick(good.length ? good : rest) || louna;
  }
  const hommik = weightedPick(ranked('hommik', history, ctx).filter(r => !used.has(r.id))) || ranked('hommik', history, ctx)[0];
  const snack = weightedPick(ranked('snack', history, ctx).filter(r => !used.has(r.id) && r.id !== hommik?.id)) || ranked('snack', history, ctx)[0];
  [louna, ohtu, hommik, snack].forEach(r => r && used.add(r.id));
  return { louna: louna?.id, ohtu: ohtu?.id, hommik: hommik?.id, snack: snack?.id };
}

function candidate(weekStart, st, history, ctx) {
  const used = new Set();
  const sessions = [];
  let day = weekStart;
  st.lengths.forEach((L, i) => {
    const days = Array.from({ length: L }, (_, k) => addDays(day, k));
    sessions.push({ id: 's' + i, prepDate: addDays(days[0], -1), days, recipes: pickSession(used, history, st, ctx), cooked: {} });
    day = addDays(day, L);
  });
  return { weekStart, sessions, mode: ctx.mode, created: Date.now() };
}

// Hinnanguline ostukorv (€): iga poe kogusumma ja odavaim, arvestamata kodus olemas kraami
export function planCost(plan, sessionIds = null) {
  const items = shoppingItems(plan, sessionIds).filter(x => !x.ing.pantry);
  const byStore = STORES.map((_, i) => items.reduce((s, x) => s + cost(x.ing, x.g, i), 0));
  return { byStore, min: Math.min(...byStore) };
}

export function generatePlan(weekStart, opts = {}) {
  const st = { ...planSettings(), ...opts };
  const history = store.get('history', []);
  const ctx = planCtx({ mode: st.mode, budget: st.budget });
  let best = null;
  const tries = st.budget ? 40 : 1;
  for (let i = 0; i < tries; i++) {
    const c = candidate(weekStart, st, history, ctx);
    c.cost = planCost(c).min;
    if (!st.budget) { best = c; break; }
    const ids = c.sessions.flatMap(s => Object.values(s.recipes));
    c.q = ids.reduce((a, id) => { const r = recipeById(id); const v = r ? score(r, history, { ...ctx, budget: null }) : 0; return a + (isFinite(v) ? v : 0); }, 0);
    const ok = c.cost <= st.budget;
    if (!best || (ok && (!best.ok || c.q > best.q)) || (!ok && !best.ok && c.cost < best.cost)) { best = c; best.ok = ok; }
  }
  delete best.q; delete best.ok;
  best.budget = st.budget || null;
  const newHist = [...history, ...best.sessions.flatMap(s => [s.recipes.louna, s.recipes.ohtu])].slice(-30);
  store.set('history', newHist);
  return best;
}

// ---------- portsjonid ----------
export function slotFactor(p, meal, recipe) {
  const cfg = personCfg(p);
  const target = cfg.kcal * (meal.share / 100);
  const k = nutr(recipe, 1).k || 1;
  const f = Math.min(3, Math.max(0.4, target / k));
  return Math.round(f * 20) / 20;
}

export function getPlan() { return store.get('plan'); }

export function sessionForDate(date, plan = getPlan()) {
  return plan?.sessions.find(s => s.days.includes(date)) || null;
}

export function sortedMeals(p) {
  return [...personCfg(p).meals].sort((a, b) => a.time.localeCompare(b.time));
}

export function dayMeals(p, date) {
  const s = sessionForDate(date);
  if (!s) return [];
  return sortedMeals(p).map(meal => {
    const recipe = recipeById(s.recipes[meal.type]);
    if (!recipe) return { meal, recipe: null, factor: 0, n: emptyN() };
    const factor = slotFactor(p, meal, recipe);
    return { meal, recipe, factor, n: nutr(recipe, factor) };
  });
}

export function dayTotals(p, date) {
  return dayMeals(p, date).reduce((t, m) => addN(t, m.n), emptyN());
}

// Iga retsepti kogus sessioonis + karpide jaotus inimeste vahel
export function sessionBatches(session) {
  const acc = {};
  for (const date of session.days) {
    for (const p of PEOPLE) {
      for (const meal of personCfg(p).meals) {
        const rid = session.recipes[meal.type];
        const r = recipeById(rid);
        if (!r) continue;
        const f = slotFactor(p, meal, r);
        acc[rid] ??= { recipe: r, servings: 0, types: new Set(), pp: { a: { boxes: 0, sum: 0 }, b: { boxes: 0, sum: 0 } } };
        acc[rid].servings += f;
        acc[rid].types.add(meal.type);
        acc[rid].pp[p].boxes += 1;
        acc[rid].pp[p].sum += f;
      }
    }
  }
  return Object.values(acc);
}

export function scaledIngredients(recipe, servings) {
  const m = ingMap();
  return recipe.ing.map(([id, g]) => ({ id, ing: m[id] || { id, name: id, sec: 'muu', pr: [0, 0, 0] }, g: g * servings / recipe.s }));
}

// ---------- ostunimekiri ----------
export function shoppingItems(plan, sessionIds = null) {
  if (!plan) return [];
  const tot = {};
  for (const s of plan.sessions) {
    if (sessionIds && !sessionIds.includes(s.id)) continue;
    for (const b of sessionBatches(s)) {
      for (const x of scaledIngredients(b.recipe, b.servings)) {
        tot[x.id] ??= { id: x.id, ing: x.ing, g: 0 };
        tot[x.id].g += x.g;
      }
    }
  }
  return Object.values(tot);
}

export function fmtAmount(ing, g) {
  if (ing.unit && ing.ug) {
    const n = Math.max(1, Math.ceil(g / ing.ug - 0.15));
    return `${n} ${ing.unit}`;
  }
  if (g >= 1000) return `${(Math.round(g / 100) / 10).toString().replace('.', ',')} kg`;
  if (g >= 50) return `${Math.round(g / 10) * 10} g`;
  return `${Math.max(1, Math.round(g))} g`;
}

export function cost(ing, g, storeIdx) {
  return ((ing.pr?.[storeIdx] || 0) * g) / 1000;
}
