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
  return { lengths: [4, 3], recipesPerPrep: 2, maxPrep: 90, ...store.get('plan_settings', {}) };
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

export function score(r, history = []) {
  let sc = 0;
  for (const p of PEOPLE) {
    const pr = prefs(p);
    const v = pr.recipe[r.id];
    if (v === -1) return -Infinity;
    if (v === 1) sc += 6;
    if (v === 2) sc += 9;
    const m = ingMap();
    for (const [id] of r.ing) {
      if (m[id]?.pantry) continue;
      const iv = pr.ing[id];
      if (iv === 'x') return -Infinity;
      if (iv === -1) sc -= 5;
      if (iv === 1) sc += 1;
    }
  }
  sc += proteinRatio(r) * 4; // valgurikkad eelistatud
  const recent = history.slice(-12).filter(h => h === r.id).length;
  sc -= recent * 4;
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

export function ranked(cat, history = store.get('history', [])) {
  return allRecipes()
    .filter(r => r.cat.includes(cat))
    .map(r => ({ r, sc: score(r, history) + Math.random() * 2 }))
    .filter(x => x.sc > -Infinity)
    .sort((a, b) => b.sc - a.sc)
    .map(x => x.r);
}

export function prepEstimate(ids) {
  const rs = [...new Set(ids)].map(recipeById).filter(Boolean);
  if (!rs.length) return 0;
  return rs.reduce((s, r) => s + r.a, 0) + Math.max(...rs.map(r => r.t - r.a));
}

function pickSession(used, history, st) {
  const pool = ranked('prep', history).filter(r => !used.has(r.id));
  const louna = weightedPick(pool) || ranked('prep', history)[0];
  let ohtu = louna;
  if (st.recipesPerPrep > 1 && louna) {
    const rest = pool.filter(r => r.id !== louna.id);
    const good = rest.filter(r => r.main !== louna.main && prepEstimate([louna.id, r.id]) <= st.maxPrep);
    ohtu = weightedPick(good.length ? good : rest) || louna;
  }
  const hommik = weightedPick(ranked('hommik', history).filter(r => !used.has(r.id))) || ranked('hommik', history)[0];
  const snack = weightedPick(ranked('snack', history).filter(r => !used.has(r.id))) || ranked('snack', history)[0];
  [louna, ohtu, hommik, snack].forEach(r => r && used.add(r.id));
  return { louna: louna?.id, ohtu: ohtu?.id, hommik: hommik?.id, snack: snack?.id };
}

export function generatePlan(weekStart) {
  const st = planSettings();
  const history = store.get('history', []);
  const used = new Set();
  const sessions = [];
  let day = weekStart;
  st.lengths.forEach((L, i) => {
    const days = Array.from({ length: L }, (_, k) => addDays(day, k));
    sessions.push({ id: 's' + i, prepDate: addDays(days[0], -1), days, recipes: pickSession(used, history, st), cooked: {} });
    day = addDays(day, L);
  });
  const newHist = [...history, ...sessions.flatMap(s => [s.recipes.louna, s.recipes.ohtu])].slice(-30);
  store.set('history', newHist);
  return { weekStart, sessions, created: Date.now() };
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
