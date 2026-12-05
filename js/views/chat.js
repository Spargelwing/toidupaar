import * as store from '../store.js';
import { S, on, h, rerender, toast, confirmBox } from '../ui.js';
import { recipeById } from '../nutrition.js';
import { history, send, clearHistory } from '../chat.js';
import { recipeCard } from './recipes.js';

const QUICK = [
  ['😋 Isu', 'Mul on isu '],
  ['🛒 Ostsime', 'Ostsime täna '],
  ['🏠 Mida kodus olevast teha?', 'Mida saaks teha sellest, mis meil kodus olemas on?'],
  ['🌐 Leia retsepte', 'Leia internetist 3 odavat ja valgurikast meal prep retsepti, mis meile võiksid meeldida, ja lisa need äppi.'],
  ['📅 Järgmine nädal', 'Koosta järgmiseks nädalaks plaan. '],
  ['💶 Odavamaks', 'Kuidas selle nädala ostukorvi odavamaks saada?'],
];

// lihtne ja turvaline markdown: kõigepealt escape, siis **paks** ja loetelud
function md(t) {
  return h(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n/g, '<br>');
}

function bubble(m) {
  if (m.role === 'user') return `<div class="msg me">${md(m.text)}</div>`;
  return `<div class="msg ai">${m.text ? md(m.text) : (m.busy ? '<span class="typing"><i></i><i></i><i></i></span>' : '')}
    ${m.busy && m.status ? `<div class="muted small">${h(m.status)}</div>` : ''}
    ${m.notes?.length ? `<div class="notes">${m.notes.map(n => `<span class="note">${h(n)}</span>`).join('')}</div>` : ''}
    ${(m.recipes || []).map(id => recipeById(id)).filter(Boolean).map(r => recipeCard(r)).join('')}</div>`;
}

function listHtml() {
  const hist = history();
  const live = S.ui.chatLive;
  const msgs = hist.map(bubble).join('') + (live ? bubble({ role: 'assistant', ...live }) : '');
  return msgs || `<div class="card empty small">Kirjuta, mida tahaksid süüa, mis isu on, mida ostsite või mis kodus olemas on.<br>AI näeb teie plaani, eelistusi ja ostunimekirja ning saab neid muuta.<br><span class="muted">Kaalu, süste ega trenne AI ei näe.</span></div>`;
}

export function renderChat() {
  const key = store.local.get('aikey');
  const head = `<header class="vh"><h1>💬 AI abiline</h1>${key && history().length ? '<button class="btn small ghost" data-act="chatClear">Tühjenda</button>' : ''}</header>`;
  if (!key) {
    return head + `<div class="card">
      <p>Siin saad AI-ga vabalt rääkida: kirjelda retseptisoove ja isusid, ütle, mida ostsite või mis kodus on. AI oskab ise ostunimekirja, isud, kodus olevad asjad ja plaani ära muuta.</p>
      <p class="small">Selleks on vaja Anthropicu API võtit:</p>
      <ol class="small"><li>Mine <b>console.anthropic.com</b>, loo konto ja lisa krediiti (nt 5 €).</li><li>Pane <b>Limits</b> all kuulimiit, nt 5 €.</li><li><b>API Keys → Create Key</b>, kopeeri võti.</li><li>Kleebi see siin äpis: ⚙️ Seaded → AI.</li></ol>
      <p class="muted small">Üks sõnum maksab umbes 1–4 senti. Võti on ainult selles telefonis. Kui partner tahab ka chatti kasutada, lisab ta sama võtme oma telefoni.</p>
      <button class="btn primary" data-act="openSettings">Ava seaded</button></div>`;
  }
  const busy = !!S.ui.chatLive;
  return head + `<div class="chat" id="chatlist">${listHtml()}</div>
    <div class="chips">${QUICK.map(([l, t], i) => `<button class="chip" data-act="chatQuick" data-i="${i}">${l}</button>`).join('')}</div>
    <form class="chatform" data-submit="chatSend"><textarea id="chat-in" rows="2" placeholder="nt: ostsime 1 kg kanakintsu ja tahaks midagi vürtsikat" ${busy ? 'disabled' : ''}>${h(S.ui.chatDraft || '')}</textarea>
      <button class="btn primary" data-act="chatSend" ${busy ? 'disabled' : ''}>${busy ? '…' : 'Saada'}</button></form>`;
}

export function mountChat() {
  const list = document.getElementById('chatlist');
  if (list) list.lastElementChild?.scrollIntoView({ block: 'end' });
  const ta = document.getElementById('chat-in');
  if (ta) {
    ta.addEventListener('input', () => { S.ui.chatDraft = ta.value; });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); doSend(); } });
  }
}

function paintLive() {
  const list = document.getElementById('chatlist');
  if (!list) return;
  list.innerHTML = listHtml();
  list.lastElementChild?.scrollIntoView({ block: 'end' });
}

async function doSend() {
  const ta = document.getElementById('chat-in');
  const text = (ta?.value || '').trim();
  if (!text || S.ui.chatLive) return;
  S.ui.chatDraft = '';
  S.ui.chatLive = { text: '', notes: [], recipes: [], busy: true };
  rerender();
  try {
    const p = send(text, upd => { S.ui.chatLive = upd; paintLive(); });
    paintLive(); // kasutaja sõnum on nüüd ajaloos
    await p;
  } catch (e) {
    S.ui.chatDraft = text;
    toast(e.message || 'Viga', 4500);
  }
  S.ui.chatLive = null;
  rerender();
}

on('chatSend', () => doSend());
on('chatQuick', el => {
  const [, t] = QUICK[Number(el.dataset.i)];
  const ta = document.getElementById('chat-in');
  if (!ta) return;
  ta.value = t;
  S.ui.chatDraft = t;
  ta.focus();
  ta.setSelectionRange(t.length, t.length);
});
on('chatClear', async () => {
  if (!await confirmBox('Kustutada vestluse ajalugu selles telefonis?', 'Kustuta')) return;
  clearHistory();
  rerender();
});
