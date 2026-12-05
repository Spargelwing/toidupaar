import * as store from '../store.js';
import { S, on, h, openModal, updateModal, closeModal, closeAllModals, rerender, toast, confirmBox } from '../ui.js';
import { names } from '../nutrition.js';
import { shareOrDownload } from '../extras.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

const b64url = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function joinLink() {
  const c = store.syncConfig();
  if (!c) return null;
  return `${location.origin}${location.pathname}#join=${b64url(JSON.stringify({ u: c.url, k: c.key, c: c.code }))}`;
}

export function parseJoin(text) {
  const m = String(text).match(/join=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const o = JSON.parse(unb64url(m[1]));
    return o.u && o.k && o.c ? { url: o.u, key: o.k, code: o.c } : null;
  } catch { return null; }
}

export async function joinWith(cfg) {
  store.setSyncConfig(cfg);
  store.startSync();
  await store.pull();
}

// ---------- tervitus / esmane seadistus ----------
export function renderOnboarding() {
  const hh = store.get('household');
  if (hh) {
    const nm = names();
    return `<div class="onb"><div class="big">🥗</div><h1>Toidupaar</h1><p>Kes sina oled?</p>
      <div class="col gap"><button class="btn primary big" data-act="pickMe" data-p="a">${h(nm.a)}</button><button class="btn primary big" data-act="pickMe" data-p="b">${h(nm.b)}</button></div></div>`;
  }
  return `<div class="onb"><div class="big">🥗</div><h1>Toidupaar</h1>
    <p>Teie ühine nädala toiduplaan, meal prep ja ostunimekiri. Kummalgi on oma portsjonid ja oma privaatne progress.</p>
    <form id="onb-form" class="form card">
      <label>Sinu nimi<input name="me" required placeholder="nt Ander"></label>
      <label>Elukaaslase nimi<input name="partner" required placeholder="nt Mari"></label>
      <button class="btn primary block">Alusta</button>
    </form>
    <details class="card"><summary>Partner on juba alustanud? Liitu lingiga</summary>
      <form id="join-form" class="form mt-s"><textarea name="link" rows="3" placeholder="Kleebi siia partneri saadetud link"></textarea><button class="btn block">Liitu</button></form>
    </details></div>`;
}

export function mountOnboarding() {
  document.getElementById('onb-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.set('household', { a: fd.get('me').trim(), b: fd.get('partner').trim(), created: Date.now() });
    S.me = 'a';
    store.local.set('me', 'a');
    rerender();
  });
  document.getElementById('join-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const cfg = parseJoin(new FormData(e.target).get('link'));
    if (!cfg) return toast('Link ei tundu õige');
    toast('Ühendan…');
    await joinWith(cfg);
    if (!store.get('household')) toast('Ühendus loodud, aga andmeid veel pole. Kas partner on sünkimise seadistanud?', 4000);
    rerender();
  });
}
on('pickMe', el => { S.me = el.dataset.p; store.local.set('me', S.me); rerender(); });

// ---------- seaded ----------
function settingsHtml() {
  const nm = names();
  const cfg = store.syncConfig();
  const st = store.getSyncState();
  const ai = store.local.get('aikey');
  const status = !cfg ? '⚪ Sünk pole seadistatud (andmed on ainult selles telefonis)'
    : st.status === 'error' ? `🔴 Viga: ${h(st.error)}` : st.status === 'ok' ? `🟢 Sünkis ${st.last ? st.last.toLocaleTimeString('et-EE', { hour: '2-digit', minute: '2-digit' }) : ''}` : '🟡 Sünkin…';
  return `<h2>⚙️ Seaded</h2>
    <h3>👫 Leibkond</h3>
    <div class="card form">
      <div class="row gap"><label>Inimene 1<input value="${h(nm.a)}" data-change="setName" data-p="a"></label><label>Inimene 2<input value="${h(nm.b)}" data-change="setName" data-p="b"></label></div>
      <div>See telefon kuulub: <b>${h(nm[S.me])}</b> <button class="linkbtn" data-act="switchMe">vaheta</button></div>
    </div>

    <h3>🔄 Sünkimine kahe telefoni vahel</h3>
    <div class="card form">
      <div>${status}</div>
      ${cfg ? `<button class="btn primary" data-act="shareJoin">📤 Saada liitumislink partnerile</button>
        <div class="muted small">Link sisaldab teie leibkonna salajast koodi. Saada see ainult partnerile.</div>
        <div class="row gap wrap"><button class="btn small" data-act="syncNow">Sünkroniseeri nüüd</button><button class="btn small ghost" data-act="syncOff">Lõpeta sünk selles telefonis</button></div>`
    : `<p class="muted small">Teie Supabase'i andmed on juba sisse pandud: vajuta lihtsalt <b>Loo ühendus</b> ja saada siis link partnerile.</p>
        <label>Supabase Project URL<input id="sb-url" placeholder="https://xxxx.supabase.co" value="${h(SUPABASE_URL)}"></label>
        <label>Publishable (anon) key<input id="sb-key" placeholder="sb_publishable_… või eyJ…" value="${h(SUPABASE_KEY)}"></label>
        <button class="btn primary" data-act="syncCreate">Loo ühendus</button>
        <details><summary class="small">Või liitu partneri lingiga</summary><textarea id="join-link" rows="3" placeholder="Kleebi link"></textarea><button class="btn small mt-s" data-act="syncJoin">Liitu</button></details>`}
    </div>

    <h3>✨ AI abiline ja retseptiideed (valikuline)</h3>
    <div class="card form">
      <label>Anthropic API võti<input type="password" id="ai-key" value="${h(ai || '')}" placeholder="sk-ant-…"></label>
      <div class="muted small">Võti on ainult selles telefonis ega sünki. Võtme saab console.anthropic.com → API Keys. Pane sinna kindlasti kululimiit (nt 5 €/kuus). Üks chati sõnum maksab ~1–4 senti, retseptiidee ~2–5 senti. AI näeb plaani, eelistusi ja ostunimekirja, aga mitte kaalu ega terviseandmeid.</div>
      <button class="btn small" data-act="saveAiKey">Salvesta võti</button>
    </div>

    <h3>💾 Varukoopia</h3>
    <div class="card row gap wrap">
      <button class="btn small" data-act="exportData">Ekspordi (JSON)</button>
      <label class="btn small">Impordi<input type="file" accept="application/json" hidden data-change="importData"></label>
      <button class="btn small danger" data-act="resetDevice">Lähtesta see telefon</button>
    </div>
    <p class="muted small center">Toidupaar · toitained on hinnangulised (Fineli/USDA põhjal) ega asenda arsti nõuannet.</p>`;
}

export function openSettings() { closeAllModals(); openModal(settingsHtml(), { onClose: rerender }); }
on('openSettings', openSettings);

on('setName', el => store.update('household', d => { d[el.dataset.p] = el.value.trim() || d[el.dataset.p]; }, {}));
on('switchMe', async () => {
  const nm = names();
  const other = S.me === 'a' ? 'b' : 'a';
  if (!await confirmBox(`Kas see telefon kuulub hoopis inimesele ${nm[other]}?`, 'Jah, vaheta')) return;
  S.me = other;
  store.local.set('me', other);
  S.unlocked = {};
  closeAllModals();
  rerender();
});

on('syncCreate', async () => {
  const url = document.getElementById('sb-url').value.trim();
  const key = document.getElementById('sb-key').value.trim();
  if (!/^https:\/\/.+/.test(url) || key.length < 20) return toast('Kontrolli URL-i ja võtit');
  store.setSyncConfig({ url, key, code: store.randomCode() });
  store.startSync();
  await store.syncNow();
  const st = store.getSyncState();
  if (st.status === 'error') toast('Ühendus ebaõnnestus. Kas SQL on Supabase\'is käivitatud?', 4500);
  else toast('Sünk töötab ✓ Nüüd saada link partnerile.');
  updateModal(settingsHtml());
});
on('syncJoin', async () => {
  const cfg = parseJoin(document.getElementById('join-link').value);
  if (!cfg) return toast('Link ei tundu õige');
  if (!await confirmBox('Liitudes asendatakse selle telefoni ühised andmed (plaan, ostunimekiri) partneri omadega, kui need on uuemad. Jätkata?', 'Liitu')) return;
  await joinWith(cfg);
  toast('Liitunud ✓');
  updateModal(settingsHtml());
});
on('shareJoin', async () => {
  const link = joinLink();
  if (navigator.share) {
    try { await navigator.share({ title: 'Toidupaar', text: 'Liitu meie toiduplaaniga:', url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  await navigator.clipboard.writeText(link);
  toast('Link kopeeritud');
});
on('syncNow', async () => { await store.syncNow(); updateModal(settingsHtml()); rerender(); });
on('syncOff', async () => {
  if (!await confirmBox('Lõpetada sünk selles telefonis? Andmed jäävad telefoni alles.', 'Lõpeta')) return;
  store.setSyncConfig(null);
  updateModal(settingsHtml());
});
on('saveAiKey', () => { store.local.set('aikey', document.getElementById('ai-key').value.trim() || null); toast('Salvestatud'); });

on('exportData', () => {
  const data = store.allDocs();
  shareOrDownload(`toidupaar-varukoopia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), 'application/json');
});
on('importData', async el => {
  const file = el.files?.[0];
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    if (!await confirmBox('Importida varukoopia? Olemasolevad andmed asendatakse.', 'Impordi')) return;
    store.importDocs(obj);
    toast('Imporditud ✓');
    location.reload();
  } catch { toast('Vigane fail'); }
});
on('resetDevice', async () => {
  if (!await confirmBox('Kustutada KÕIK selle telefoni andmed? Kui sünk on seadistatud, jäävad ühised andmed serverisse alles.', 'Kustuta kõik')) return;
  store.wipeAll();
  indexedDB.deleteDatabase('toidupaar-photos');
  location.href = location.pathname;
});
