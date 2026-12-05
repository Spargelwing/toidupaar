// Nutikad teavitused: telefon registreerib end Supabase'is, server saadab teavituse ainult siis, kui söögikord on märkimata.
import * as store from './store.js';
import { S, on, toast, rerender } from './ui.js';
import { VAPID_PUBLIC_KEY } from './config.js';

const PREFS = [
  ['meals', '🍽 Söögikorra ajal (kui märkimata)'],
  ['follow', '⏰ Uuesti 45 min hiljem, kui ikka märkimata'],
  ['swipe', '💞 Swipe\'i meeldetuletus'],
  ['inj', '💉 Süstipäev'],
  ['cheers', '👏 Partneri plaksud'],
];
const prefs = () => ({ meals: true, follow: true, swipe: true, inj: true, cheers: true, ...store.local.get('pushPrefs', {}) });

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64) {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}

async function currentSub() {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function register(sub) {
  const cfg = store.syncConfig();
  await store.rpc('mp_push_sub', { p_household: cfg.code, p_person: S.me, p_endpoint: sub.endpoint, p_sub: sub.toJSON(), p_prefs: prefs() });
}

let state = null; // 'on' | 'off' | null (teadmata)
export async function refreshPushState() {
  const s = (await currentSub().catch(() => null)) && store.local.get('pushOn', false) ? 'on' : 'off';
  if (s !== state) { state = s; rerender(); }
}

export function pushCard() {
  let body;
  if (!store.syncConfig()?.code) body = '<div class="muted small">Teavitused vajavad sünki (⚙️ Seaded → Sünk).</div>';
  else if (isIos() && !standalone()) body = '<div class="small">iPhone\'is töötavad teavitused ainult avaekraanilt avatud äpis: Safari <b>Jaga → Lisa avaekraanile</b>, siis ava Toidupaar sealt ja tule siia tagasi.</div>';
  else if (!supported()) body = '<div class="muted small">See brauser ei toeta teavitusi.</div>';
  else if (Notification.permission === 'denied') body = '<div class="small warnc">Teavitused on keelatud. Luba need: iPhone Seaded → Teavitused → Toidupaar.</div>';
  else if (state !== 'on') body = `<div class="small muted">Telefon annab märku <b>ainult siis, kui söögikord on märkimata</b>. Kui oled juba söönud ja märkinud, ei sega äpp sind.</div>
    <button class="btn primary block mt-s" data-act="pushOn">🔔 Lülita teavitused sisse</button>`;
  else {
    const p = prefs();
    body = `${PREFS.map(([k, l]) => `<label class="ck"><input type="checkbox" data-change="pushPref" data-k="${k}" ${p[k] ? 'checked' : ''}> ${l}</label>`).join('')}
      <div class="row gap wrap mt-s"><button class="btn small" data-act="pushTest">Saada proovi-teavitus</button><button class="btn small ghost" data-act="pushOff">Lülita välja</button></div>`;
  }
  if (state === null) refreshPushState();
  return `<div class="card pushcard"><b>🔔 Teavitused telefoni</b>${body}</div>`;
}

on('pushOn', async () => {
  try {
    if (await Notification.requestPermission() !== 'granted') return toast('Teavitusi ei lubatud');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
    await register(sub);
    store.local.set('pushOn', true);
    state = 'on';
    toast('Teavitused sees ✓');
    rerender();
  } catch (e) {
    console.warn(e);
    toast(/invalid|404|function/i.test(e.message) ? 'Server pole veel seadistatud (vt JUHEND.md)' : 'Ei õnnestunud: ' + e.message, 4500);
  }
});

on('pushOff', async () => {
  const sub = await currentSub();
  if (sub) {
    await store.rpc('mp_push_unsub', { p_household: store.syncConfig().code, p_endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  store.local.set('pushOn', false);
  state = 'off';
  rerender();
});

on('pushPref', async el => {
  store.local.set('pushPrefs', { ...prefs(), [el.dataset.k]: el.checked });
  const sub = await currentSub();
  if (sub) await register(sub).catch(e => toast('Ei salvestunud: ' + e.message));
});

on('pushTest', async () => {
  const sub = await currentSub();
  if (!sub) return toast('Telefon pole registreeritud');
  const cfg = store.syncConfig();
  try {
    const res = await fetch(`${cfg.url.replace(/\/$/, '')}/functions/v1/push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: sub.endpoint }) });
    const j = await res.json().catch(() => ({}));
    toast(j.ok ? "Saadetud – vaata telefoni 🔔" : res.status === 404 && j.code === "NOT_FOUND" ? "Funktsiooni nimega push ei leitud Supabase'is" : "Server vastas: " + (j.error || j.message || res.status), 4500);
  } catch (e) { toast('Ei õnnestunud: ' + e.message); }
});
