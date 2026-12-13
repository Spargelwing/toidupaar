// Barbora abiline: käib ostunimekirja asjad ükshaaval läbi ja avab toote (teie salvestatud, valmis lingi või otsingu).
// Barboral pole avalikku liidest, seega korvi paneb inimene ise. Ühine dokument barbora: { id: { url, g } }
import * as store from '../store.js';
import { S, on, h, openModal, updateModal, closeModal, rerender, toast } from '../ui.js';
import { BARBORA_LINKS } from '../data/barbora-links.js';

let list = []; // [{ key, id, name, amount, g }]
let toggle = null; // (key, checked) => void
let isDone = null;

const saved = () => store.get('barbora', {});

// teie salvestatud toode > valmis link; valmis lingi paki suurus arvutatakse lingist, kui pole kirjas
export function productFor(id) {
  const own = id ? saved()[id] : null;
  if (own) return { ...own, own: true };
  const d = id ? BARBORA_LINKS[id] : null;
  return d ? { ...d, g: d.g || packFromUrl(d.url) } : null;
}

// „Veisehakkliha (10%)" → „Veisehakkliha"
export const searchTerm = name => String(name).split(/[(/,]/)[0].trim();
export const searchUrl = name => 'https://barbora.ee/search?q=' + encodeURIComponent(searchTerm(name).toLowerCase());

// pakendi suurus grammides toote lingi lõpust: .../kanafilee-500-g, .../piim-1-l, .../riis-1-5-kg
export function packFromUrl(url) {
  const slug = String(url).split('?')[0].replace(/\/$/, '');
  const m = slug.match(/-(\d+)-?(kg|g|ml|l)$/i);
  if (!m) return null;
  let v = Number(m[1]);
  // „riis-1-5-kg" = 1,5 kg, aga „piim-2-5-1-l" = 2,5% ja 1 l
  if (/^(kg|l)$/i.test(m[2])) {
    const dec = slug.match(/(?<!\d)(?<!\d-)(\d)-(\d{1,2})-?(?:kg|l)$/i);
    if (dec) v = Number(`${dec[1]}.${dec[2]}`);
  }
  const g = /^(kg|l)$/i.test(m[2]) ? v * 1000 : v;
  return g > 0 ? g : null;
}

export function cleanBarboraUrl(raw) {
  const m = String(raw || '').match(/https?:\/\/(?:www\.)?barbora\.ee\/p\/[^\s?#]+/i);
  return m ? m[0] : null;
}

function rowHtml(x) {
  const s = productFor(x.id);
  const done = isDone(x.key);
  const packs = s?.g && x.g ? Math.ceil(x.g / s.g - 0.05) || 1 : null;
  return `<div class="bbrow ${done ? 'done' : ''}">
    <input type="checkbox" ${done ? 'checked' : ''} data-change="bbCheck" data-key="${h(x.key)}" aria-label="Korvis">
    <div class="bbname"><b>${h(x.name)}</b><div class="muted small">${h(x.amount || '')}${packs ? ` → <b>${packs} ${packs === 1 ? 'pakk' : 'pakki'}</b> (${h(s.label || (s.g >= 1000 ? s.g / 1000 + ' kg' : s.g + ' g'))})` : ''}</div></div>
    <a class="btn small ${s ? 'primary' : ''}" href="${h(s?.url || searchUrl(x.name))}" target="_blank" rel="noopener">${s ? (s.own ? '📌 Ava' : 'Ava') : '🔎 Otsi'}</a>
    ${x.id ? `<button class="iconbtn" data-act="bbPin" data-id="${h(x.id)}" aria-label="Salvesta minu toode">${s?.own ? '✎' : '📌'}</button>` : '<span></span>'}
  </div>`;
}

function html() {
  const left = list.filter(x => !isDone(x.key));
  const next = left[0];
  return `<h2>🛒 Telli Barborast</h2>
    <div class="bar-track"><div class="bar-fill" style="width:${list.length ? (1 - left.length / list.length) * 100 : 0}%"></div></div>
    <div class="muted small mt-s">${list.length - left.length} / ${list.length} korvis. Ava toode, lisa Barboras korvi ja tee siin linnuke. Sobib mõni muu toode paremini? Salvesta see 📌 nupuga.</div>
    ${next ? `<a class="btn primary block mt-s" href="${h(productFor(next.id)?.url || searchUrl(next.name))}" target="_blank" rel="noopener">Järgmine: ${h(searchTerm(next.name))} →</a>` : '<div class="card info center">🎉 Kõik korvis! Vali Barboras tarneaeg ja maksa.</div>'}
    <div class="mt-s">${list.map(rowHtml).join('')}</div>
    <button class="btn block ghost mt-s" data-act="bbCopy">📋 Kopeeri nimekiri tekstina</button>`;
}

const refresh = () => {
  const body = document.querySelector('.modal-wrap:last-child .modal');
  const top = body?.scrollTop;
  updateModal(html());
  if (body) body.scrollTop = top;
};

export function openBarbora(items, check, checked) {
  list = items; toggle = check; isDone = checked;
  openModal(html(), { onClose: rerender });
}

on('bbCheck', el => { toggle(el.dataset.key, el.checked); refresh(); });
on('bbCopy', async () => {
  const txt = list.filter(x => !isDone(x.key)).map(x => `• ${x.name}${x.amount ? ' – ' + x.amount : ''}`).join('\n');
  try { await navigator.clipboard.writeText(txt); toast('Kopeeritud ✓'); } catch { toast('Kopeerimine ei õnnestunud'); }
});
on('bbPin', el => {
  const id = el.dataset.id;
  const x = list.find(i => i.id === id);
  const s = saved()[id] || {};
  const body = openModal(`<h2>📌 ${h(x.name)}</h2>
    <p class="muted small">Ava Barboras see toode, mida tavaliselt ostate, kopeeri lehe link ja kleebi siia.</p>
    <a class="btn small" href="${h(searchUrl(x.name))}" target="_blank" rel="noopener">🔎 Otsi Barboras</a>
    <form class="form mt-s" id="bb-form"><label>Toote link<input name="url" inputmode="url" autocapitalize="off" autocorrect="off" value="${h(s.url || '')}" placeholder="https://barbora.ee/p/…"></label>
      <label>Paki suurus (g või ml, kui lingist ei selgu)<input type="number" inputmode="numeric" name="g" value="${s.g || ''}"></label>
      <button class="btn primary block">Salvesta</button></form>`, { cls: 'small' });
  body.querySelector('#bb-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const raw = ev.target.url.value.trim();
    const url = cleanBarboraUrl(raw);
    if (raw && !url) return toast('See ei ole Barbora toote link (barbora.ee/p/…)', 3500);
    const g = Number(ev.target.g.value) || (url ? packFromUrl(url) : null);
    store.update('barbora', d => { if (url) d[id] = { url, g: g || null }; else delete d[id]; }, {});
    closeModal();
    refresh();
    toast(url ? 'Toode salvestatud ✓' : 'Toode eemaldatud');
  });
});
