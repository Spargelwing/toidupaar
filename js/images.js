// Retseptide pildid.
// 1) oma pilt või varem genereeritud pilt: ühine dokument img_<id> (sünkib partneriga)
// 2) sisseehitatud retseptid: äpiga kaasas olevad AI-pildid img/r/<id>.jpg
// 3) uued retseptid: genereeritakse pollinations.ai kaudu (tasuta, ~1 pilt / 45 s), tehakse väiksemaks ja salvestatakse img_<id> alla
import * as store from './store.js';
import { h } from './ui.js';
import { EN, imagePrompt } from './data/recipe_en.js';
import { compressImage } from './extras.js';
import { ingMap } from './nutrition.js';

const GAP = 47000;
const queue = [];
const queued = new Set();
let running = false;

export function imageDoc(id) { return store.get('img_' + id); }

function bundled(r) { return EN[r.id] ? `img/r/${r.id}.jpg` : null; }

export function imgSrc(r, { generate = true } = {}) {
  const d = imageDoc(r.id);
  if (d?.d) return d.d;
  const b = bundled(r);
  if (b) return b;
  if (generate) enqueue(r);
  return null;
}

// HTML: pilt (kui on) emoji kohal; kui pilti veel pole, näeb emojit ja pilt ilmub, kui valmis saab
export function recipeImg(r, cls = 'rimg') {
  const src = imgSrc(r);
  return `<span class="${cls}" data-rimg="${h(r.id)}"><span class="ph">${r.emoji || '🍽'}</span>${src ? `<img src="${h(src)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`;
}

function describe(r) {
  if (r.en) return r.en;
  const m = ingMap();
  const ings = r.ing.filter(([id]) => !m[id]?.pantry).slice(0, 5).map(([id]) => m[id]?.name || id).join(', ');
  return `${r.name} (Estonian dish with ${ings})`;
}

function enqueue(r, force = false) {
  if (queued.has(r.id) && !force) return;
  queued.add(r.id);
  queue.push({ r, force });
  run();
}

export function regenerate(r) { enqueue(r, true); }
export const pending = id => queued.has(id);

async function run() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const { r, force } = queue[0];
      if (!force && imageDoc(r.id)?.d) { queue.shift(); queued.delete(r.id); continue; }
      const last = store.local.get('imgLast', 0);
      const waitMs = last + GAP - Date.now();
      if (waitMs > 0) await new Promise(res => setTimeout(res, waitMs));
      if (document.visibilityState === 'hidden') { await new Promise(res => setTimeout(res, 5000)); continue; }
      store.local.set('imgLast', Date.now());
      const seed = force ? Math.floor(Math.random() * 99999) : [...r.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(imagePrompt(describe(r)))}?width=512&height=384&nologo=true&seed=${seed}`;
      try {
        const res = await fetch(url);
        if (res.status === 402 || res.status === 429) { store.local.set('imgLast', Date.now()); continue; }
        if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) throw new Error('HTTP ' + res.status);
        const d = await compressImage(await res.blob(), 480, 0.72);
        store.set('img_' + r.id, { d, ai: true, t: Date.now() });
        paint(r.id, d);
      } catch (e) {
        console.warn('Pildi genereerimine ebaõnnestus', r.id, e);
      }
      queue.shift();
      queued.delete(r.id);
    }
  } finally {
    running = false;
  }
}

function paint(id, src) {
  document.querySelectorAll(`[data-rimg="${CSS.escape(id)}"]`).forEach(el => {
    el.querySelector('img')?.remove();
    el.insertAdjacentHTML('beforeend', `<img src="${h(src)}" alt="">`);
  });
}

export async function setOwnPhoto(r, file) {
  const d = await compressImage(file, 640, 0.75);
  store.set('img_' + r.id, { d, own: true, t: Date.now() });
  paint(r.id, d);
}

export function removeImage(r) {
  store.set('img_' + r.id, null);
}
