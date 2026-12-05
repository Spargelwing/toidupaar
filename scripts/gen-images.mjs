// Genereerib sisseehitatud retseptidele AI-pildid (pollinations.ai) kausta img/r/.
// Käivita: node scripts/gen-images.mjs   (tasuta limiit: 1 pilt / 45 s)
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { RECIPES } from '../js/data/recipes.js';
import { EN, imagePrompt } from '../js/data/recipe_en.js';

mkdirSync('img/r', { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const seed = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;

for (const r of RECIPES) {
  const file = `img/r/${r.id}.jpg`;
  if (existsSync(file)) continue;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt(EN[r.id] || r.name))}?width=512&height=384&nologo=true&seed=${seed(r.id)}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) {
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        console.log('ok', r.id);
        break;
      }
      console.log('retry', r.id, res.status);
    } catch (e) { console.log('err', r.id, e.message); }
    await wait(50000);
  }
  await wait(47000);
}
console.log('DONE');
