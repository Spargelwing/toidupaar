// AI-vestlus: Claude saab lugeda plaani/eelistusi ja tööriistadega muuta ostunimekirja, isusid, kodus olevat kraami ja plaani.
// Kaal, süstid jm privaatne info AI-le EI lähe. Vestluse ajalugu on ainult selles telefonis.
import * as store from './store.js';
import { S } from './ui.js';
import { allIngredients, allRecipes, recipeById, names, personCfg, nutr, PEOPLE, MEAL_TYPES } from './nutrition.js';
import {
  prefs, getPlan, generatePlan, planSettings, planCost, cravings, homeStock, MODES, today, mondayOf, addDays, fmtDateLong, WD_LONG, parseIso, costPerServing,
} from './planner.js';
import { MODEL, getClient } from './ai.js';
import { WEB_TOOLS, saveRecipesTool, saveRecipes } from './webrecipes.js';
import { addHome, addSpend } from './views/shop.js';
import { setRecipeRating, replaceInPlan } from './views/recipes.js';

const HIST = () => 'chat_' + S.me;
export const history = () => store.local.get(HIST(), []);
const saveHistory = h => store.local.set(HIST(), h.slice(-60));
export const clearHistory = () => store.local.set(HIST(), null);

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- kontekst ----------
function staticPrompt() {
  const ings = allIngredients();
  const recipes = allRecipes();
  return `Sa oled Toidupaari köögiabiline: sõbralik, lühisõnaline toitumisteadlik kokk ja planeerija eesti paarile, kes mõlemad kaotavad kaalu.
Vasta alati eesti keeles, lühidalt (tavaliselt 2–6 lauset või lühike loetelu). Kasuta **paksu kirja** säästlikult.

Taust:
- Üks neist kasutab Wegovy't: isu on väike, söömine ununeb kergesti, tühja kõhuga tekib pearinglus. Rasvane toit võib tekitada iiveldust. Seepärast: valk esikohal, väiksemad portsjonid, mitte liiga rasvane.
- Köök: kahe korviga airfryer, ahi, pliit, mikrouun. Meal prep 3–5 päevaks, üks sessioon kuni 1,5 h.
- Poed: Maxima, Rimi, Prisma. Eelarve mõistlik.
- Mõlemad söövad samu toite, aga erinevates kogustes (äpp arvutab portsjonid ise kummagi kalorieesmärgi järgi).

Mida sa teha saad (tööriistadega):
- lisada asju ostunimekirja; märkida, mis kodus olemas on või mis osteti (need arvatakse ostunimekirjast maha ja plaan eelistab neid ära kasutavaid retsepte); märkida kulutusi;
- salvestada isusid (craving), mida järgmise plaani koostamisel arvestatakse;
- märkida meeldib/ei meeldi retseptidele ja toiduainetele (selle inimese nimel, kes vestleb);
- otsida internetist päris retsepte (web_search, web_fetch), eelistatult eestikeelsetelt lehtedelt (nami-nami.ee, toidutare.ee, rimi.ee/retseptid jt) ja salvestada need (save_recipes) koos allika lingiga; sammud kirjuta omas sõnastuses;
- luua uusi retsepte ja toiduaineid (save_recipes: olemasolevad toiduained id järgi, puuduvad new_ingredients alla koos toitainete ja hinnaga) ning panna neid plaani; vahetada plaanis toite; koostada uus nädalaplaan.
Kui kasutaja tahab uusi retsepte või ideid, otsi neid internetist, mitte ainult ära mõtle välja. Ole kiire: paar otsingut ja üks leht retsepti kohta.
Kui kasutaja ütleb „ostsime X" või „meil on kodus X", lisa see kodus olevate asjade alla (ja kui ta ütleb summa, märgi ka kulutus).
Kui kasutaja ütleb „mul on isu X järele", salvesta isu ja paku 1–2 konkreetset tervislikumat ja valgurikast viisi seda rahuldada (olemasolev retsept või uus).
Tee muudatusi julgelt, kui kasutaja palve on selge; kui pole selge, küsi enne. Ära muuda plaani ega eelistusi ilma, et kasutaja seda palunud oleks.
Pärast tööriista kasutamist ütle lühidalt, mida tegid.
Sa ei näe kasutajate kaalu ega terviseandmeid ning ei anna meditsiinilist nõu: terviseküsimustes soovita pöörduda arsti poole.

Toiduainete id-d (toitained 100 g kohta: kcal / valk g):
${ings.map(i => `${i.id} = ${i.name} (${Math.round(i.k)} / ${Math.round(i.p)})${i.pantry ? ' [tavaliselt kodus]' : ''}`).join('\n')}

Retseptid (id: nimi | kategooria | 1 portsjon kcal / valk g | aeg min | ~€ portsjon):
${recipes.map(r => { const n = nutr(r, 1); return `${r.id}: ${r.name} | ${r.cat.join(',')} | ${Math.round(n.k)} / ${Math.round(n.p)} | ${r.t} | ${costPerServing(r).toFixed(2)}`; }).join('\n')}`;
}

function contextPrompt() {
  const nm = names();
  const t = today();
  const plan = getPlan();
  const st = planSettings();
  const ingName = Object.fromEntries(allIngredients().map(i => [i.id, i.name]));
  const pref = p => {
    const pr = prefs(p);
    const r = Object.entries(pr.recipe).map(([id, v]) => `${recipeById(id)?.name || id}: ${v === 2 ? 'väga hea' : v === 1 ? 'jah' : 'ei'}`);
    const i = Object.entries(pr.ing).map(([id, v]) => `${ingName[id] || id}: ${v === 'x' ? 'EI SÖÖ KUNAGI' : v === 1 ? 'meeldib' : 'pigem ei'}`);
    return `${nm[p]}: retseptid [${r.join('; ') || '—'}]; toiduained [${i.join('; ') || '—'}]`;
  };
  const planTxt = plan ? plan.sessions.map(s => `- sessioon ${s.id}: prep ${fmtDateLong(s.prepDate)} (${s.prepDate}), söögid ${s.days[0]}…${s.days.at(-1)}: ${Object.entries(s.recipes).map(([k, id]) => `${MEAL_TYPES[k]} = ${recipeById(id)?.name || '—'} [${id}]`).join('; ')}`).join('\n')
    + `\nHinnanguline ostukorv ~${planCost(plan).min.toFixed(0)} €. Režiim: ${MODES[plan.mode]?.l || 'tavaline'}.` : 'Plaani pole veel.';
  const shop = store.get('shopping', {}).manual || [];
  return `Täna on ${WD_LONG[parseIso(t).getDay()]} ${t}. Selle nädala esmaspäev: ${mondayOf(t)}, järgmise nädala esmaspäev: ${addDays(mondayOf(t), 7)}.
Vestleb: ${nm[S.me]} (teine inimene: ${nm[S.me === 'a' ? 'b' : 'a']}).
Päevaeesmärgid: ${PEOPLE.map(p => `${nm[p]} ${personCfg(p).kcal} kcal / ${personCfg(p).protein} g valku`).join('; ')}.
Nädala eelarve: ${st.budget ? st.budget + ' €' : 'määramata'}.

Praegune plaan:
${planTxt}

Isud: ${cravings().map(c => `${c.text} (${nm[c.by] || ''})`).join('; ') || '—'}
Kodus olemas: ${homeStock().map(x => `${x.name}${x.g ? ' ' + x.g + ' g' : ''}`).join('; ') || '—'}
Ostunimekirja lisatud muud asjad: ${shop.filter(m => !m.done).map(m => m.name).join('; ') || '—'}

Eelistused:
${PEOPLE.map(pref).join('\n')}`;
}

// ---------- tööriistad ----------
export function tools() {
  const ingIds = allIngredients().map(i => i.id);
  const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, required, properties });
  const T = (name, description, input_schema) => ({ name, description, strict: true, input_schema });
  return [
    T('add_to_shopping_list', 'Lisa vabatekstilised asjad ostunimekirja „Muud asjad" alla (nt snäkid, majapidamistarbed, isu rahuldamiseks ostetav).',
      obj({ items: { type: 'array', items: { type: 'string' } } })),
    T('add_home_items', 'Märgi asjad kodus olemas olevaks / ostetuks. ingredient_id = sobiv toiduaine id või "" kui sobivat pole. grams = kogus grammides või 0 kui teadmata.',
      obj({ items: { type: 'array', items: obj({ ingredient_id: { type: 'string', enum: ['', ...ingIds] }, name: { type: 'string' }, grams: { type: 'number' } }) } })),
    T('remove_home_items', 'Eemalda asjad kodus olemas nimekirjast (nt kui need said otsa). Nimed nagu nimekirjas.',
      obj({ names: { type: 'array', items: { type: 'string' } } })),
    T('log_spending', 'Märgi poekulutus eurodes (nädala eelarve jälgimiseks).',
      obj({ eur: { type: 'number' }, note: { type: 'string' } })),
    T('add_craving', 'Salvesta isu (craving). ingredient_ids = seotud toiduainete id-d (võib olla tühi), et plaan eelistaks neid sisaldavaid retsepte.',
      obj({ text: { type: 'string' }, ingredient_ids: { type: 'array', items: { type: 'string', enum: ingIds } } })),
    T('remove_craving', 'Eemalda isud, mis on rahuldatud või pole enam aktuaalsed.',
      obj({ texts: { type: 'array', items: { type: 'string' } } })),
    T('set_preference', 'Märgi vestleja eelistus retseptile või toiduainele. target: recipe või ingredient. value: love (ainult retseptile), like, dislike, never (ainult toiduainele: ei söö kunagi/allergia) või clear.',
      obj({ target: { type: 'string', enum: ['recipe', 'ingredient'] }, id: { type: 'string' }, value: { type: 'string', enum: ['love', 'like', 'dislike', 'never', 'clear'] } })),
    T('swap_plan_meal', 'Vaheta praeguses plaanis ühe sessiooni ühe söögikorra retsept. meal_type: hommik, louna, ohtu või snack. Prep-retsepti saab panna lõunaks/õhtuks.',
      obj({ session_id: { type: 'string' }, meal_type: { type: 'string', enum: ['hommik', 'louna', 'ohtu', 'snack'] }, recipe_id: { type: 'string' } })),
    T('generate_plan', 'Koosta uus nädalaplaan (kirjutab praeguse üle). mode: lihtne, tavaline, huvitav või valk. budget_eur = 0 tähendab piiranguta.',
      obj({ week: { type: 'string', enum: ['this', 'next'] }, mode: { type: 'string', enum: Object.keys(MODES) }, budget_eur: { type: 'number' } })),
    saveRecipesTool(),
    ...WEB_TOOLS(4, 6),
  ];
}

const VAL = { love: 2, like: 1, dislike: -1, never: 'x' };

export function runTool(name, input) {
  const nm = names();
  switch (name) {
    case 'add_to_shopping_list': {
      const items = (input.items || []).map(s => String(s).trim()).filter(Boolean).slice(0, 30);
      store.update('shopping', d => { d.manual ??= []; for (const n of items) d.manual.push({ name: n, done: false }); }, { checked: {}, manual: [] });
      return { ok: `Lisatud ostunimekirja: ${items.join(', ')}`, note: `🛒 Ostunimekirja: ${items.join(', ')}` };
    }
    case 'add_home_items': {
      const items = (input.items || []).slice(0, 30);
      for (const x of items) addHome(x.name, x.grams > 0 ? Math.round(x.grams) : null, x.ingredient_id || null);
      return { ok: `Kodus olemas: ${items.map(x => x.name).join(', ')}`, note: `🏠 Kodus olemas: ${items.map(x => x.name).join(', ')}` };
    }
    case 'remove_home_items': {
      const ns = (input.names || []).map(s => s.toLowerCase());
      const before = homeStock();
      const keep = before.filter(x => !ns.some(n => x.name.toLowerCase().includes(n) || n.includes(x.name.toLowerCase())));
      store.set('home', keep);
      const gone = before.filter(x => !keep.includes(x)).map(x => x.name);
      return { ok: gone.length ? `Eemaldatud: ${gone.join(', ')}` : 'Ühtegi ei leitud', note: gone.length ? `🏠 Eemaldatud: ${gone.join(', ')}` : null };
    }
    case 'log_spending': {
      const v = Math.round(Number(input.eur) * 100) / 100;
      if (!(v > 0) || v > 2000) return { error: 'Vigane summa' };
      addSpend(v, input.note || '');
      return { ok: `Kulutus ${v} € märgitud`, note: `💶 Kulutus ${v.toFixed(2).replace('.', ',')} € ${input.note || ''}` };
    }
    case 'add_craving': {
      const c = { id: uid(), text: String(input.text).slice(0, 80), by: S.me, t: Date.now(), ings: input.ingredient_ids || [] };
      store.update('cravings', l => { l.push(c); while (l.length > 20) l.shift(); }, []);
      return { ok: 'Isu salvestatud', note: `😋 Isu: ${c.text}` };
    }
    case 'remove_craving': {
      const ts = (input.texts || []).map(s => s.toLowerCase());
      const before = cravings();
      const keep = before.filter(c => !ts.some(x => c.text.toLowerCase().includes(x) || x.includes(c.text.toLowerCase())));
      store.set('cravings', keep);
      return { ok: `Eemaldatud ${before.length - keep.length}`, note: before.length - keep.length ? '😋 Isu eemaldatud' : null };
    }
    case 'set_preference': {
      const v = input.value;
      if (input.target === 'recipe') {
        const r = recipeById(input.id);
        if (!r) return { error: 'Tundmatu retsepti id' };
        if (v === 'never') return { error: 'never sobib ainult toiduainele' };
        store.update('prefs_' + S.me, d => { d.recipe ??= {}; d.ing ??= {}; if (v === 'clear') delete d.recipe[r.id]; else d.recipe[r.id] = VAL[v]; }, { recipe: {}, ing: {} });
        const ch = v === 'dislike' ? replaceInPlan(r.id) : [];
        return { ok: `${r.name}: ${v}${ch.length ? `; plaanis asendatud: ${ch.join(', ')}` : ''}`, note: `${v === 'dislike' ? '👎' : v === 'clear' ? '↩️' : '❤️'} ${r.name}${ch.length ? ` → ${ch.join(', ')}` : ''}` };
      }
      const ing = allIngredients().find(i => i.id === input.id);
      if (!ing) return { error: 'Tundmatu toiduaine id' };
      if (v === 'love') return { error: 'love sobib ainult retseptile' };
      store.update('prefs_' + S.me, d => { d.recipe ??= {}; d.ing ??= {}; if (v === 'clear') delete d.ing[ing.id]; else d.ing[ing.id] = VAL[v]; }, { recipe: {}, ing: {} });
      let ch = [];
      if (v === 'never') {
        const plan = getPlan();
        const ids = plan ? [...new Set(plan.sessions.flatMap(s => Object.values(s.recipes)))] : [];
        ch = ids.filter(id => recipeById(id)?.ing.some(([i]) => i === ing.id)).flatMap(id => replaceInPlan(id));
      }
      return { ok: `${ing.name}: ${v}${ch.length ? `; plaanis asendatud: ${ch.join(', ')}` : ''}`, note: `${v === 'never' ? '🚫' : v === 'dislike' ? '👎' : v === 'clear' ? '↩️' : '❤️'} ${ing.name}${ch.length ? ` → ${ch.join(', ')}` : ''}` };
    }
    case 'swap_plan_meal': {
      const plan = getPlan();
      if (!plan) return { error: 'Plaani pole. Kasuta generate_plan.' };
      const s = plan.sessions.find(x => x.id === input.session_id);
      const r = recipeById(input.recipe_id);
      if (!s) return { error: 'Tundmatu session_id' };
      if (!r) return { error: 'Tundmatu recipe_id' };
      store.update('plan', p => { const ss = p.sessions.find(x => x.id === input.session_id); ss.recipes[input.meal_type] = r.id; ss.cooked = {}; });
      return { ok: `Plaanis ${MEAL_TYPES[input.meal_type]} = ${r.name}`, note: `📅 ${fmtDateLong(s.prepDate)} prep: ${MEAL_TYPES[input.meal_type]} → ${r.name}` };
    }
    case 'generate_plan': {
      const base = mondayOf(today());
      const ws = input.week === 'next' ? addDays(base, 7) : base;
      const budget = input.budget_eur > 0 ? input.budget_eur : null;
      store.update('plan_settings', s => { s.mode = input.mode; s.budget = budget; }, {});
      const plan = generatePlan(ws, { mode: input.mode, budget });
      store.set('plan', plan);
      const list = plan.sessions.map(s => `${s.id}: ${Object.entries(s.recipes).map(([k, id]) => `${MEAL_TYPES[k]} ${recipeById(id)?.name}`).join(', ')}`).join(' | ');
      return { ok: `Uus plaan (${ws}), ostukorv ~${plan.cost.toFixed(0)} €. ${list}`, note: `📅 Uus plaan: ${MODES[input.mode]?.l}, ~${plan.cost.toFixed(0)} €` };
    }
    case 'save_recipes': {
      const r = saveRecipes(input, { tag: null });
      if (!r.saved.length) return { error: `Ühtegi retsepti ei salvestatud${r.skipped.length ? ` (duplikaat või vigane: ${r.skipped.join(', ')})` : ''}` };
      return {
        ok: `Salvestatud: ${r.saved.map(x => { const n = nutr(x, 1); return `${x.name} id=${x.id} (${Math.round(n.k)} kcal, ${Math.round(n.p)} g valku portsjonis)`; }).join('; ')}${r.newIngs.length ? `. Uued toiduained: ${r.newIngs.join(', ')}` : ''}`,
        note: `📖 Uus: ${r.saved.map(x => x.name).join(', ')}`,
        recipes: r.saved.map(x => x.id),
      };
    }
    default: return { error: 'Tundmatu tööriist' };
  }
}

// ---------- vestlus ----------
function apiMessages(hist) {
  const out = [];
  for (const m of hist.slice(-16)) {
    let text = m.text || '';
    if (m.role === 'assistant' && m.notes?.length) text += `\n\n[Tehtud: ${m.notes.join('; ')}]`;
    if (!text.trim()) text = '(ok)';
    if (!out.length && m.role !== 'user') continue;
    if (out.length && out.at(-1).role === m.role) out.at(-1).content += '\n\n' + text;
    else out.push({ role: m.role, content: text });
  }
  return out;
}

// onUpdate({ text, notes, busy }) kutsutakse voogedastuse ajal
export async function send(userText, onUpdate) {
  const apiKey = store.local.get('aikey');
  if (!apiKey) throw new Error('API võti puudub');
  const hist = history();
  hist.push({ role: 'user', text: userText, t: Date.now() });
  saveHistory(hist);
  const client = await getClient(apiKey);
  const messages = apiMessages(hist);
  const system = [
    { type: 'text', text: staticPrompt(), cache_control: { type: 'ephemeral' } },
    { type: 'text', text: contextPrompt() },
  ];
  const toolDefs = tools();
  const reply = { role: 'assistant', text: '', notes: [], recipes: [], t: Date.now() };
  let turnText = '';
  try {
    for (let i = 0; i < 10; i++) {
      turnText = '';
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 12000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system,
        tools: toolDefs,
        messages,
      });
      stream.on('streamEvent', ev => {
        if (ev.type === 'content_block_start' && ev.content_block?.type === 'server_tool_use') {
          const n = ev.content_block.name === 'web_search' ? '🔎 otsin internetist…' : '📄 loen lehte…';
          onUpdate({ text: (reply.text ? reply.text + '\n\n' : '') + turnText, notes: reply.notes, recipes: reply.recipes, busy: true, status: n });
        }
      });
      stream.on('text', d => { turnText += d; onUpdate({ text: (reply.text ? reply.text + '\n\n' : '') + turnText, notes: reply.notes, recipes: reply.recipes, busy: true }); });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') {
        reply.text = (reply.text ? reply.text + '\n\n' : '') + 'Sellele ma vastata ei saa. Proovi küsida teisiti.';
        break;
      }
      const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
      if (text) reply.text = (reply.text ? reply.text + '\n\n' : '') + text;
      if (msg.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
      const uses = msg.content.filter(b => b.type === 'tool_use');
      if (!uses.length || msg.stop_reason !== 'tool_use') break;
      messages.push({ role: 'assistant', content: msg.content });
      const results = uses.map(u => {
        let res;
        try { res = runTool(u.name, u.input || {}); } catch (e) { res = { error: String(e.message || e) }; }
        if (res.note) reply.notes.push(res.note);
        if (res.recipes) reply.recipes.push(...res.recipes);
        return { type: 'tool_result', tool_use_id: u.id, content: res.error ? 'Viga: ' + res.error : res.ok, ...(res.error ? { is_error: true } : {}) };
      });
      messages.push({ role: 'user', content: results });
      onUpdate({ text: reply.text, notes: reply.notes, recipes: reply.recipes, busy: true });
    }
  } catch (e) {
    // ebaõnnestunud küsimus eemaldatakse ajaloost, et järgmine saaks puhtalt alata
    if (!reply.text && !reply.notes.length) { hist.pop(); saveHistory(hist); }
    const st = e?.status;
    const msg = st === 401 ? 'API võti on vale või aegunud (Seaded → AI).' : st === 429 ? 'Liiga palju päringuid või kululimiit täis. Proovi hiljem.' : st === 529 || st >= 500 ? 'AI on hetkel ülekoormatud, proovi minuti pärast uuesti.' : (e?.message || String(e));
    throw new Error(msg);
  }
  if (!reply.text && !reply.notes.length) reply.text = '(tühi vastus)';
  hist.push(reply);
  saveHistory(hist);
  return reply;
}
