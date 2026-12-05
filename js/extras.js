// Kalendri meeldetuletused (.ics), krüpteeritud pildid (IndexedDB) ja graafik.
import { encryptJSON, decryptJSON } from './crypto.js';

// ---------- .ics ----------
const icsEsc = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function buildIcs({ meals, injection, swipe, name, url }) {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const ev = [];
  for (const m of meals) {
    const [hh, mm] = m.time.split(':');
    ev.push([
      'BEGIN:VEVENT',
      `UID:toidupaar-${name}-${m.id}@toidupaar`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${ymd}T${hh}${mm}00`,
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${icsEsc('🍽 ' + m.name + ' – aeg süüa!')}`,
      `DESCRIPTION:${icsEsc('Ka siis, kui kõht pole tühi: söö vähemalt väike osa, valk esimesena. Ava Toidupaar, et näha portsjonit.')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${icsEsc(m.name)}`, 'END:VALARM',
      'END:VEVENT',
    ].join('\r\n'));
  }
  if (injection) {
    const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const d = new Date(now);
    while (d.getDay() !== injection.weekday) d.setDate(d.getDate() + 1);
    const y = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const [hh, mm] = (injection.time || '09:00').split(':');
    ev.push([
      'BEGIN:VEVENT',
      `UID:toidupaar-${name}-inj@toidupaar`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${y}T${hh}${mm}00`,
      'DURATION:PT10M',
      `RRULE:FREQ=WEEKLY;BYDAY=${days[injection.weekday]}`,
      `SUMMARY:${icsEsc('💉 Süstipäev')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:Süstipäev', 'END:VALARM',
      'END:VEVENT',
    ].join('\r\n'));
  }
  if (swipe) {
    const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const d = new Date(now);
    while (d.getDay() !== swipe.weekday) d.setDate(d.getDate() + 1);
    const y = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const [hh, mm] = (swipe.time || '11:00').split(':');
    ev.push([
      'BEGIN:VEVENT',
      `UID:toidupaar-${name}-swipe@toidupaar`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${y}T${hh}${mm}00`,
      'DURATION:PT10M',
      `RRULE:FREQ=WEEKLY;BYDAY=${days[swipe.weekday]}`,
      `SUMMARY:${icsEsc('💞 Homme on prep: tee swipe\'id!')}`,
      `DESCRIPTION:${icsEsc('Ava Toidupaar → Swipe ja hinda uusi retsepte, siis koosta järgmise nädala plaan ja vaata ostunimekirja.' + (url ? '\n' + url : ''))}`,
      ...(url ? [`URL:${url}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:Tee swipe\'id', 'END:VALARM',
      'END:VEVENT',
    ].join('\r\n'));
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Toidupaar//ET', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}

export async function shareOrDownload(filename, text, mime) {
  const file = new File([text], filename, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- pildid ----------
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('toidupaar-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('photos', mode);
    const out = fn(t.objectStore('photos'));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

export async function compressImage(file, max = 1000, q = 0.8) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}

export async function savePhoto(person, date, dataUrl, key, salt) {
  const blob = await encryptJSON(key, salt, { dataUrl });
  const id = `${person}-${Date.now()}`;
  await tx('readwrite', s => s.put({ id, person, date, blob }));
  return id;
}

export async function listPhotos(person) {
  const all = await tx('readonly', s => s.getAll());
  return (all || []).filter(p => p.person === person).sort((a, b) => a.date.localeCompare(b.date));
}

export async function photoUrl(photo, key) {
  return (await decryptJSON(key, photo.blob)).dataUrl;
}

export async function deletePhoto(id) {
  await tx('readwrite', s => s.delete(id));
}

export async function deleteAllPhotos(person) {
  const ps = await listPhotos(person);
  for (const p of ps) await deletePhoto(p.id);
}

// ---------- graafik ----------
export function lineChart(points, { goal = null, unit = 'kg', height = 180 } = {}) {
  if (points.length < 1) return '<div class="muted small">Lisa vähemalt kaks mõõtmist, et näha graafikut.</div>';
  const W = 340, H = height, P = { l: 34, r: 10, t: 12, b: 22 };
  const xs = points.map(p => new Date(p.d).getTime());
  const vs = points.map(p => p.v);
  if (goal != null) vs.push(goal);
  let min = Math.min(...vs), max = Math.max(...vs);
  if (max - min < 2) { min -= 1; max += 1; }
  const pad = (max - min) * 0.1; min -= pad; max += pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1;
  const X = t => P.l + (x1 === x0 ? (W - P.l - P.r) / 2 : ((t - x0) / (x1 - x0)) * (W - P.l - P.r));
  const Y = v => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const ticks = [min + pad, (min + max) / 2, max - pad].map(v => `<text x="${P.l - 4}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v.toFixed(0)}</text><line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>`).join('');
  const goalLine = goal != null ? `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(goal)}" y2="${Y(goal)}" class="goal"/><text x="${W - P.r}" y="${Y(goal) - 4}" text-anchor="end" class="ax goaltxt">eesmärk ${goal} ${unit}</text>` : '';
  const fd = t => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1}`; };
  const dots = points.map((p, i) => `<circle cx="${X(xs[i])}" cy="${Y(p.v)}" r="3.5" class="dot"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Graafik">
    ${ticks}${goalLine}
    <path d="${path}" class="line"/>${dots}
    <text x="${P.l}" y="${H - 4}" class="ax">${fd(x0)}</text>
    <text x="${W - P.r}" y="${H - 4}" text-anchor="end" class="ax">${fd(x1)}</text>
  </svg>`;
}
