// Andmehoidla: dokumendid (key -> {v, t}) localStorage'is + valikuline Supabase sünk.
// Sünkitavad dokumendid on ühised mõlema telefoni vahel. `local` on ainult selle seadme oma.

const DOC = 'toidupaar:doc:';
const LOC = 'toidupaar:local:';
const docs = {};
const listeners = new Set();
let dirty = new Set(JSON.parse(localStorage.getItem(LOC + '__dirty') || '[]'));
let pushTimer = null;
let syncState = { status: 'off', last: null, error: null };

export const local = {
  get(k, d = null) {
    const raw = localStorage.getItem(LOC + k);
    if (raw == null) return d;
    try { return JSON.parse(raw); } catch { return d; }
  },
  set(k, v) {
    if (v === undefined || v === null) localStorage.removeItem(LOC + k);
    else localStorage.setItem(LOC + k, JSON.stringify(v));
  },
};

export function loadAll() {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(DOC)) {
      try { docs[k.slice(DOC.length)] = JSON.parse(localStorage.getItem(k)); } catch { /* vigane kirje */ }
    }
  }
}

export function get(key, def = null) {
  return key in docs ? docs[key].v : def;
}

export function has(key) { return key in docs; }

export function set(key, value) {
  docs[key] = { v: value, t: Date.now() };
  localStorage.setItem(DOC + key, JSON.stringify(docs[key]));
  dirty.add(key);
  saveDirty();
  schedulePush();
  emit([key], 'local');
}

// Muuda dokumenti funktsiooniga (koopia peal)
export function update(key, fn, def = {}) {
  const cur = structuredClone(get(key, def));
  const res = fn(cur);
  set(key, res === undefined ? cur : res);
}

export function allDocs() {
  return Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.v]));
}

export function importDocs(obj) {
  for (const [k, v] of Object.entries(obj)) set(k, v);
}

export function wipeAll() {
  Object.keys(localStorage).filter(k => k.startsWith('toidupaar:')).forEach(k => localStorage.removeItem(k));
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(keys, source) { listeners.forEach(fn => fn(keys, source)); }
function saveDirty() { localStorage.setItem(LOC + '__dirty', JSON.stringify([...dirty])); }

// ---------------- Sünk (Supabase RPC) ----------------
export function syncConfig() { return local.get('sync'); }
export function getSyncState() { return syncState; }

export function setSyncConfig(cfg) {
  local.set('sync', cfg);
  if (cfg) {
    // kõik kohalikud dokumendid tuleb serverisse saata
    Object.keys(docs).forEach(k => dirty.add(k));
    saveDirty();
  }
}

export async function rpc(fn, body) {
  const cfg = syncConfig();
  const headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`;
  const res = await fetch(`${cfg.url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

export async function pull() {
  const cfg = syncConfig();
  if (!cfg) return [];
  syncState = { ...syncState, status: 'syncing' };
  try {
    const rows = await rpc('mp_get', { p_household: cfg.code });
    const changed = [];
    for (const row of rows || []) {
      const cur = docs[row.key];
      if (!cur || row.t > cur.t) {
        // kui meil on salvestamata muudatus, mis on uuem, jäta see alles
        if (cur && dirty.has(row.key) && cur.t > row.t) continue;
        docs[row.key] = { v: row.value, t: Number(row.t) };
        localStorage.setItem(DOC + row.key, JSON.stringify(docs[row.key]));
        dirty.delete(row.key);
        changed.push(row.key);
      }
    }
    saveDirty();
    syncState = { status: 'ok', last: new Date(), error: null };
    if (changed.length) emit(changed, 'remote');
    return changed;
  } catch (e) {
    syncState = { status: 'error', last: syncState.last, error: String(e.message || e) };
    emit([], 'sync');
    return [];
  }
}

function schedulePush() {
  if (!syncConfig()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 700);
}

export async function push() {
  const cfg = syncConfig();
  if (!cfg || !dirty.size) return;
  for (const key of [...dirty]) {
    const d = docs[key];
    if (!d) { dirty.delete(key); continue; }
    try {
      await rpc('mp_put', { p_household: cfg.code, p_key: key, p_value: d.v, p_t: d.t });
      if (docs[key] === d) dirty.delete(key);
    } catch (e) {
      syncState = { ...syncState, status: 'error', error: String(e.message || e) };
      emit([], 'sync');
      break;
    }
  }
  saveDirty();
}

export async function syncNow() {
  await push();
  await pull();
  await push();
}

let pollTimer = null;
export function startSync() {
  if (!syncConfig()) { syncState = { status: 'off', last: null, error: null }; return; }
  syncNow();
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', syncNow);
}

export function randomCode(len = 32) {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map(b => abc[b % abc.length]).join('');
}
