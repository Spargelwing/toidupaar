// Valikuline AI retseptisoovitus (Claude API). Võti hoitakse ainult selles seadmes.
import { allIngredients, allRecipes, names, PEOPLE } from './nutrition.js';
import { prefs } from './planner.js';

export const MODEL = 'claude-opus-5-5';

export async function getClient(apiKey) {
  const { default: Anthropic } = await import('https://esm.sh/@anthropic-ai/sdk@latest');
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

export function recipeSchema(ingIds) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'name_en', 'emoji', 'cat', 'eq', 't', 'a', 's', 'main', 'ing', 'steps', 'tags'],
    properties: {
      name: { type: 'string' },
      name_en: { type: 'string', description: 'short English description of the dish for a food photo' },
      emoji: { type: 'string' },
      cat: { type: 'array', items: { type: 'string', enum: ['prep', 'hommik', 'snack'] } },
      eq: { type: 'array', items: { type: 'string', enum: ['af', 'ahi', 'pliit', 'mikro'] } },
      t: { type: 'integer' },
      a: { type: 'integer' },
      s: { type: 'integer' },
      main: { type: 'string', enum: ['kana', 'kala', 'veis', 'kalkun', 'siga', 'taimne', 'muna', 'piim'] },
      ing: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['id', 'g'],
          properties: { id: { type: 'string', enum: ingIds }, g: { type: 'number' } },
        },
      },
      steps: { type: 'array', items: { type: 'string' } },
      tags: { type: 'array', items: { type: 'string' } },
    },
  };
}

function buildPrompt(wish, cat) {
  const ings = allIngredients();
  const nm = Object.fromEntries(ings.map(i => [i.id, i.name]));
  const recipes = allRecipes();
  const liked = recipes.filter(r => PEOPLE.every(p => prefs(p).recipe[r.id] > 0)).map(r => r.name);
  const disliked = recipes.filter(r => PEOPLE.some(p => prefs(p).recipe[r.id] === -1)).map(r => r.name);
  const noIng = [], lessIng = [], likeIng = [];
  for (const p of PEOPLE) {
    for (const [id, v] of Object.entries(prefs(p).ing)) {
      if (v === 'x') noIng.push(nm[id]);
      else if (v === -1) lessIng.push(nm[id]);
      else if (v === 1) likeIng.push(nm[id]);
    }
  }
  const nmz = names();
  return `Sa oled toitumisteadlik kokk, kes koostab retsepte eesti paarile (${nmz.a} ja ${nmz.b}), kes mõlemad kaotavad kaalu.
Üks neist kasutab Wegovy't: isu on väike, kõht saab kiiresti täis ja rasvane toit võib tekitada iiveldust. Seetõttu:
- valgurikas (eesmärk vähemalt ~35% kaloritest valgust), mõõdukalt rasva, palju köögivilju ja kiudaineid;
- maitsev ka väiksemas koguses, ei liiga raske ega õline.
Köök: kahe korviga airfryer (af), ahi, pliit, mikrouun. Ühe prep-sessiooni aeg on kuni 1,5 h.
Toiduained peavad olema saadaval Maximas, Rimis või Prismas.

Kategooria: ${cat === 'prep' ? 'meal prep lõuna/õhtusöök, mis säilib 3–5 päeva külmkapis ja sobib soojendamiseks (s = 4 portsjonit)' : cat === 'hommik' ? 'hommikusöök (s = 1 või ette valmistatav)' : 'vahepala/snäkk (s = 1)'}.
${wish ? `Soov: ${wish}` : ''}
Mõlemale meeldivad näiteks: ${liked.slice(0, 15).join(', ') || 'pole veel teada'}.
Ei meeldi: ${disliked.slice(0, 15).join(', ') || '—'}.
Ära kasuta kunagi: ${[...new Set(noIng)].join(', ') || '—'}. Väldi: ${[...new Set(lessIng)].join(', ') || '—'}. Meeldivad koostisosad: ${[...new Set(likeIng)].join(', ') || '—'}.
Ära korda olemasolevaid retsepte: ${recipes.map(r => r.name).join('; ')}.

Kasuta ainult neid koostisosade id-sid (grammides toorkaalus, kogu partii s portsjoni kohta):
${ings.map(i => `${i.id} = ${i.name}`).join('\n')}

Kirjuta nimi, sammud ja sildid eesti keeles. Sammud lühidalt ja konkreetselt, airfryeri puhul temperatuur ja aeg.
t = kogu aeg minutites, a = aktiivne aeg minutites.`;
}

export async function suggestRecipe({ apiKey, wish = '', cat = 'prep' }) {
  const client = await getClient(apiKey);
  const ingIds = allIngredients().map(i => i.id);
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: recipeSchema(ingIds) } },
    messages: [{ role: 'user', content: buildPrompt(wish, cat) }],
  });
  if (response.stop_reason === 'refusal') throw new Error('AI keeldus sellele soovile vastamast. Proovi teisiti sõnastada.');
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const r = JSON.parse(text);
  const valid = new Set(ingIds);
  r.ing = r.ing.filter(x => valid.has(x.id) && x.g > 0).map(x => [x.id, Math.round(x.g)]);
  if (!r.ing.length) throw new Error('AI vastus oli vigane, proovi uuesti.');
  r.cat = r.cat.length ? r.cat : [cat];
  r.s = Math.max(1, r.s || 1);
  r.en = r.name_en; delete r.name_en;
  r.id = 'ai-' + Date.now().toString(36);
  r.custom = true;
  r.ai = true;
  return r;
}
