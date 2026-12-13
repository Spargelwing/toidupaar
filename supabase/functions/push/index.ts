// Toidupaar – nutikad teavitused (Supabase Edge Function "push").
// Käivitatakse iga 5 min (pg_cron). Saadab teavituse ainult siis, kui söögikord on märkimata.
// Saladus: VAPID_PRIVATE_KEY (Edge Functions → Secrets). "Verify JWT" peab olema VÄLJAS.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const VAPID_PUBLIC = 'BDtyq6tNK636f85hjNqndsSENoGO8_O9Tk7Dgz4pFrKJTXK6COFUSMxq-CEJ3Qq2qyLoHLNKbCQDIm82NfKccJs';
const APP = 'https://spargelwing.github.io/toidupaar/';
const TZ = 'Europe/Tallinn';
const WINDOW = 15; // min: kui mõni käivitus jääb vahele, saadetakse ikkagi (dedupe hoiab ära topelt)
const DEFAULT_MEALS = [
  { id: 'm1', type: 'hommik', name: 'Hommikusöök', time: '08:00' },
  { id: 'm2', type: 'louna', name: 'Lõuna', time: '12:30' },
  { id: 'm3', type: 'snack', name: 'Vahepala', time: '15:30' },
  { id: 'm4', type: 'ohtu', name: 'Õhtusöök', time: '18:30' },
];

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails(APP, VAPID_PUBLIC, Deno.env.get('VAPID_PRIVATE_KEY')!);

let recipeNames: Record<string, string> | null = null;
async function names(): Promise<Record<string, string>> {
  if (recipeNames) return recipeNames;
  recipeNames = {};
  try {
    const txt = await (await fetch(APP + 'js/data/recipes.js')).text();
    for (const m of txt.matchAll(/R\('([^']+)', '([^']+)'/g)) recipeNames[m[1]] = m[2];
  } catch (_) { /* nimedeta */ }
  return recipeNames;
}

function nowTallinn() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, min: Number(parts.hour) * 60 + Number(parts.minute), wd };
}
const toMin = (hm: string) => { const [a, b] = hm.split(':').map(Number); return a * 60 + b; };

async function once(key: string) {
  const { data } = await db.from('mp_push_log').upsert({ k: key }, { onConflict: 'k', ignoreDuplicates: true }).select();
  return !!data?.length;
}

async function send(row: any, key: string, msg: { title: string; body: string; tag: string; url?: string }): Promise<number> {
  if (!(await once(row.endpoint.slice(-40) + '|' + key))) return 0;
  try {
    await webpush.sendNotification(row.sub, JSON.stringify({ ...msg, url: msg.url || APP }), { TTL: 3600, urgency: 'high' });
    return 1;
  } catch (e: any) {
    if (e.statusCode === 404 || e.statusCode === 410) await db.from('mp_push').delete().eq('endpoint', row.endpoint);
    else console.error('push', e.statusCode, e.body);
    return 0;
  }
}

async function docsFor(hh: string) {
  const { data } = await db.from('mp_docs').select('key, value').eq('household', hh);
  return Object.fromEntries((data || []).map(r => [r.key, r.value]));
}

async function handle(row: any, d: Record<string, any>, now: ReturnType<typeof nowTallinn>) {
  const p = row.person, other = p === 'a' ? 'b' : 'a';
  const pr = { meals: true, follow: true, swipe: true, inj: true, cheers: true, ...(row.prefs || {}) };
  const hh = d.household || {};
  const person = d['person_' + p] || {};
  const eaten = (d['eaten_' + p] || {})[now.date] || {};
  const session = d.plan?.sessions?.find((s: any) => s.days?.includes(now.date));
  const rn = await names();
  for (const r of d.recipes_custom || []) if (r?.id && r?.name) rn[r.id] = r.name;
  let n = 0;

  for (const m of person.meals || DEFAULT_MEALS) {
    if (eaten[m.id] || d.away?.[now.date]?.[p]?.includes(m.id)) continue; // söödud, vahele jäetud või sööb mujal
    const late = now.min - toMin(m.time);
    const rec = session ? rn[session.recipes?.[m.type]] : null;
    if (pr.meals && late >= 0 && late < WINDOW)
      n += await send(row, `${now.date}|${m.id}|0`, { title: `🍽 ${m.name}`, body: rec ? `Täna: ${rec}. Söö kasvõi pool portsjonit 💚` : 'Aeg süüa! Kasvõi midagi väikest ja valgurikast.', tag: 'meal-' + m.id, url: APP + '#tana' });
    if (pr.follow && late >= 45 && late < 45 + WINDOW)
      n += await send(row, `${now.date}|${m.id}|1`, { title: `⏰ ${m.name} on märkimata`, body: 'Kas sõid juba? Kui isu pole, võta proteiinijook või skyr – pearinglust on lihtsam ennetada.', tag: 'meal-' + m.id, url: APP + '#tana' });
  }

  const sw = 'swipeRem' in person ? person.swipeRem : { weekday: 6, time: '11:00' };
  if (pr.swipe && sw && sw.weekday === now.wd) {
    const late = now.min - toMin(sw.time);
    if (late >= 0 && late < WINDOW) n += await send(row, `${now.date}|swipe`, { title: '💞 Homme on prep!', body: 'Tee oma swipe\'id, et järgmise nädala plaan tuleks teile meelt mööda.', tag: 'swipe', url: APP + '#swipe' });
  }

  const inj = d['injday_' + p];
  if (pr.inj && inj && inj.weekday === now.wd) {
    const late = now.min - toMin(inj.time || '09:00');
    if (late >= 0 && late < WINDOW) n += await send(row, `${now.date}|inj`, { title: '💉 Täna on süstipäev', body: 'Ära unusta Wegovyt. Märgi süst äpis vahekaardil Mina.', tag: 'inj', url: APP + '#mina' });
  }

  if (pr.cheers) {
    for (const c of d.cheers || []) {
      if (c.to !== p || Date.now() - c.t > 30 * 60000) continue;
      n += await send(row, `cheer|${c.t}`, { title: `${c.e} ${hh[other] || 'Partner'} saatis sulle plaksu!`, body: 'Hästi teed! 💚', tag: 'cheer' });
    }
  }
  return n;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info' };
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: CORS });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* tühi */ }
  // test: üks teavitus kohe ühele telefonile
  if (body.test) {
    const { data: row } = await db.from('mp_push').select('*').eq('endpoint', body.test).maybeSingle();
    if (!row) return json({ ok: false, error: 'not subscribed' }, 404);
    const ok = await send(row, 'test|' + Date.now(), { title: '🔔 Teavitused töötavad!', body: 'Nii annab Toidupaar märku, kui söögikord on märkimata.', tag: 'test' });
    return json({ ok: ok === 1 });
  }
  const now = nowTallinn();
  const { data: subs } = await db.from('mp_push').select('*');
  const byHh: Record<string, any[]> = {};
  for (const s of subs || []) (byHh[s.household] ??= []).push(s);
  let sent = 0;
  for (const [hh, rows] of Object.entries(byHh)) {
    const d = await docsFor(hh);
    for (const row of rows) sent += await handle(row, d, now);
  }
  // vana logi minema
  if (now.min % 60 < 5) await db.from('mp_push_log').delete().lt('t', new Date(Date.now() - 3 * 86400000).toISOString());
  return json({ ok: true, subs: subs?.length || 0, sent, now });
});
