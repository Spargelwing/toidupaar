import { hideSplash } from './fx.js';
import * as store from './store.js';
import { S, actions, setRenderer, rerender, modalOpen, h, on } from './ui.js';
import { renderToday } from './views/today.js';
import { renderPlan } from './views/plan.js';
import { renderSwipe, mountSwipe } from './views/swipe.js';
import { renderShop, mountShop } from './views/shop.js';
import { renderRecipes } from './views/recipes.js';
import { renderMe, mountMe } from './views/me.js';
import { renderChat, mountChat } from './views/chat.js';
import { renderOnboarding, mountOnboarding, parseJoin, joinWith, openSettings } from './views/settings.js';

const TABS = [
  { id: 'tana', label: 'Täna', icon: '☀️', render: renderToday },
  { id: 'plaan', label: 'Plaan', icon: '📅', render: renderPlan },
  { id: 'swipe', label: 'Swipe', icon: '💞', render: renderSwipe, mount: mountSwipe },
  { id: 'ostud', label: 'Ostud', icon: '🛒', render: renderShop, mount: mountShop },
  { id: 'retseptid', label: 'Retseptid', icon: '📖', render: renderRecipes },
  { id: 'ai', label: 'AI', icon: '💬', render: renderChat, mount: mountChat },
  { id: 'mina', label: 'Mina', icon: '🔒', render: renderMe, mount: mountMe },
];

function render() {
  const view = document.getElementById('view');
  const bar = document.getElementById('tabbar');
  const needsOnb = !store.get('household') || !S.me;
  document.body.classList.toggle('onboarding', needsOnb);
  if (needsOnb) {
    view.innerHTML = renderOnboarding();
    bar.innerHTML = '';
    mountOnboarding();
    return;
  }
  const tab = TABS.find(t => t.id === S.tab) || TABS[0];
  const scroll = view.scrollTop;
  view.classList.toggle('enter', !S.keepScroll); // sissetuleku animatsioon ainult vaate vahetamisel
  try {
    view.innerHTML = tab.render();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card warn">Midagi läks valesti: ${h(e.message)}</div>`;
  }
  tab.mount?.();
  if (S.keepScroll) view.scrollTop = scroll; else view.scrollTop = 0;
  S.keepScroll = true;
  bar.innerHTML = TABS.map(t => `<button class="tab ${t.id === tab.id ? 'on' : ''}" data-act="goTab" data-tab="${t.id}"><span>${t.icon}</span>${t.label}</button>`).join('');
  const sync = store.getSyncState();
  document.getElementById('syncdot').className = 'syncdot ' + (store.syncConfig() ? sync.status : 'off');
}
setRenderer(render);

on('goTab', el => {
  S.tab = el.dataset.tab;
  S.keepScroll = false;
  if (S.tab !== 'tana') S.ui.todayDate = null;
  location.hash = S.tab;
  view.scrollTop = 0;
  render();
});

// ---------- sündmuste delegeerimine ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && actions[el.dataset.change]) actions[el.dataset.change](el, e);
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]');
  if (el && actions[el.dataset.input]) actions[el.dataset.input](el, e);
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.dataset?.submit && actions[f.dataset.submit]) { e.preventDefault(); actions[f.dataset.submit](f.querySelector('[data-act]') || f, e); }
});
document.getElementById('settings-btn').addEventListener('click', openSettings);

// Teise telefoni muudatused: joonista uuesti, kui kasutaja parasjagu ei kirjuta
store.onChange((keys, source) => {
  if (source === 'local') return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (!typing && !modalOpen()) render();
  else document.getElementById('syncdot').className = 'syncdot ' + store.getSyncState().status;
});

// Automaatne lukustus: kui äpp on taustal üle 2 minuti
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 120000 && Object.keys(S.unlocked).length) {
    S.unlocked = {};
    render();
  }
});

// ---------- käivitus ----------
async function boot() {
  store.loadAll();
  const hash = location.hash.slice(1);
  if (hash.startsWith('join=')) {
    const cfg = parseJoin(hash);
    history.replaceState(null, '', location.pathname);
    if (cfg && !store.syncConfig()) {
      document.getElementById('view').innerHTML = '<div class="onb"><div class="big">🔄</div><p>Ühendan partneri andmetega…</p></div>';
      await joinWith(cfg);
    }
  } else if (TABS.some(t => t.id === hash)) {
    S.tab = hash;
  }
  store.startSync();
  render();
  hideSplash();
  // värskenda „Täna" vaadet iga minut (järgmine söögikord, hilinemised)
  setInterval(() => { if (S.tab === 'tana' && !modalOpen() && document.visibilityState === 'visible') render(); }, 60000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
boot();
