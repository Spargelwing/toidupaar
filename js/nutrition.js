import { INGREDIENTS } from './data/ingredients.js';
import { RECIPES } from './data/recipes.js';
import * as store from './store.js';

export const PEOPLE = ['a', 'b'];

export const ACTIVITY = [
  { v: 1.2, l: 'Istuv (vähe liikumist)' },
  { v: 1.375, l: 'Kergelt aktiivne (1–3 trenni nädalas)' },
  { v: 1.55, l: 'Mõõdukalt aktiivne (3–5 trenni nädalas)' },
  { v: 1.725, l: 'Väga aktiivne (füüsiline töö / igapäevane trenn)' },
];

export const MEAL_TYPES = {
  hommik: 'Hommikusöök',
  louna: 'Lõuna (prep)',
  ohtu: 'Õhtusöök (prep)',
  snack: 'Vahepala',
};

export const DEFAULT_MEALS = [
  { id: 'm1', type: 'hommik', name: 'Hommikusöök', time: '08:00', share: 25 },
  { id: 'm2', type: 'louna', name: 'Lõuna', time: '12:30', share: 30 },
  { id: 'm3', type: 'snack', name: 'Vahepala', time: '15:30', share: 15 },
  { id: 'm4', type: 'ohtu', name: 'Õhtusöök', time: '18:30', share: 30 },
];

export function allIngredients() {
  return [...INGREDIENTS, ...store.get('ing_custom', [])];
}

let ingCache = null, ingCacheKey = null;
export function ingMap() {
  const custom = store.get('ing_custom', []);
  const prices = store.get('prices', {});
  const key = JSON.stringify([custom.length, Object.keys(prices).length, custom.map(c => c.id).join()]);
  if (ingCache && ingCacheKey === key) return ingCache;
  ingCache = {};
  for (const i of allIngredients()) ingCache[i.id] = prices[i.id] ? { ...i, pr: prices[i.id] } : i;
  ingCacheKey = key;
  return ingCache;
}
export function invalidateIngCache() { ingCache = null; }

export function allRecipes() {
  const hidden = store.get('recipes_hidden', []);
  const custom = store.get('recipes_custom', []);
  const ids = new Set(custom.map(r => r.id));
  return [...RECIPES.filter(r => !hidden.includes(r.id) && !ids.has(r.id)), ...custom];
}

export const isBuiltin = id => RECIPES.some(r => r.id === id);
export function recipeById(id) {
  return store.get('recipes_custom', []).find(r => r.id === id) || RECIPES.find(r => r.id === id) || null;
}

const ZERO = () => ({ k: 0, p: 0, c: 0, f: 0, fi: 0, s: 0, na: 0, g: 0 });

// Toitained `servings` portsjoni kohta
export function nutr(recipe, servings = 1) {
  const m = ingMap();
  const t = ZERO();
  for (const [id, g] of recipe.ing) {
    const i = m[id];
    t.g += g;
    if (!i) continue;
    for (const k of ['k', 'p', 'c', 'f', 'fi', 's', 'na']) t[k] += (i[k] || 0) * g / 100;
  }
  const f = servings / (recipe.s || 1);
  for (const k in t) t[k] *= f;
  return t;
}

export function addN(a, b, f = 1) {
  for (const k of ['k', 'p', 'c', 'f', 'fi', 's', 'na']) a[k] = (a[k] || 0) + (b[k] || 0) * f;
  return a;
}
export const emptyN = ZERO;

export function proteinRatio(recipe) {
  const n = nutr(recipe);
  return n.k ? (n.p * 4) / n.k : 0;
}

export function calcTargets(pr, weight) {
  const w = weight || pr.startWeight || 90;
  const h = pr.height || 175;
  const age = new Date().getFullYear() - (pr.birthYear || 1990);
  const male = pr.sex === 'm';
  const bmr = 10 * w + 6.25 * h - 5 * age + (male ? 5 : -161);
  const tdee = bmr * (pr.activity || 1.375);
  const deficit = Math.min((pr.rate ?? 0.75) * 1100, tdee * 0.25);
  const autoKcal = Math.round(Math.max(tdee - deficit, male ? 1500 : 1200) / 10) * 10;
  const ibw = (male ? 50 : 45.5) + 0.91 * (h - 152.4);
  const adj = w > 1.2 * ibw ? ibw + 0.4 * (w - ibw) : w;
  const autoProtein = Math.round((pr.proteinFactor || 1.5) * adj);
  // käsitsi määratud eesmärgid on ülimuslikud
  const kcal = pr.manualKcal || autoKcal;
  const protein = pr.manualProtein || autoProtein;
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = male ? 30 : 25;
  const bmi = w / ((h / 100) ** 2);
  return { kcal, protein, carbs, fat, fiber, bmr: Math.round(bmr), tdee: Math.round(tdee), bmi, adj: Math.round(adj), autoKcal, autoProtein, manual: !!(pr.manualKcal || pr.manualProtein) };
}

export function personCfg(p) {
  const d = store.get('person_' + p);
  return {
    kcal: p === 'a' ? 2400 : 1800,
    protein: p === 'a' ? 160 : 120,
    carbs: p === 'a' ? 230 : 170,
    fat: p === 'a' ? 80 : 60,
    fiber: p === 'a' ? 30 : 25,
    meals: DEFAULT_MEALS,
    configured: false,
    ...(d || {}),
  };
}

// Swipe'i meeldetuletus: vaikimisi laupäev (päev enne pühapäevast prepi). null = välja lülitatud
export function swipeReminder(p) {
  const d = store.get('person_' + p);
  if (d && 'swipeRem' in d) return d.swipeRem;
  return { weekday: 6, time: '11:00' };
}

export function names() {
  const hh = store.get('household', {});
  return { a: hh.a || 'Mina', b: hh.b || 'Partner' };
}
