import * as store from '../store.js';
import { S, on, h, num, EQ, CAT, openModal, updateModal, rerender, toast, partner } from '../ui.js';
import { allRecipes, allIngredients, nutr, ingMap, names, recipeById } from '../nutrition.js';
import { prefs, recipeVerdict, score, blockedBy, getPlan } from '../planner.js';
import { SECTIONS } from '../data/ingredients.js';
import { setRecipeRating, recipeCard, replaceInPlan } from './recipes.js';
import { recipeImg } from '../images.js';

const mode = () => S.ui.swipeMode || 'recipe';

function recipeDeck() {
  const me = prefs(S.me).recipe;
  const pt = prefs(partner()).recipe;
  return allRecipes()
    .filter(r => me[r.id] === undefined && !blockedBy(r).some(b => b.p === S.me))
    .map(r => ({ r, sc: (pt[r.id] > 0 ? 100 : 0) + (r.web || r.ai ? 25 : 0) + score(r) }))
    .sort((a, b) => b.sc - a.sc)
    .map(x => x.r);
}

function ingDeck() {
  const me = prefs(S.me).ing;
  return allIngredients().filter(i => !i.pantry && me[i.id] === undefined);
}

function recipeFace(r) {
  const n = nutr(r, 1);
  const m = ingMap();
  return `${recipeImg(r, 'simg rimg')}
    <div class="sname">${h(r.name)}</div>
    <div class="smeta">${r.cat.map(c => CAT[c]).join(' · ')} · ${r.t} min</div>
    <div class="smacros"><span class="pill kcal">${num(n.k)} kcal</span><span class="pill prot">${num(n.p)} g valku</span></div>
    <div class="sings">${r.ing.filter(([id]) => !m[id]?.pantry).map(([id]) => h(m[id]?.name || id)).join(' · ')}</div>
    <button class="sinfo" data-act="showRecipe" data-id="${h(r.id)}">ℹ️ Vaata retsepti</button>`;
}

function ingFace(i) {
  return `<div class="sem">${SECTIONS[i.sec]?.emoji || '🛒'}</div>
    <div class="sname">${h(i.name)}</div>
    <div class="smeta">${SECTIONS[i.sec]?.name || ''}</div>
    <div class="smacros"><span class="pill kcal">${num(i.k)} kcal</span><span class="pill prot">${num(i.p)} g valku</span><span class="muted small">/100 g</span></div>
    <div class="muted small mt">Kas see sobib sulle?</div>`;
}

export function renderSwipe() {
  const m = mode();
  const deck = m === 'recipe' ? recipeDeck() : ingDeck();
  const top = deck[0], next = deck[1];
  const matches = allRecipes().filter(r => recipeVerdict(r.id).match);
  const waiting = allRecipes().filter(r => prefs(S.me).recipe[r.id] > 0 && prefs(partner()).recipe[r.id] === undefined).length;
  const face = x => m === 'recipe' ? recipeFace(x) : ingFace(x);
  const btns = m === 'recipe'
    ? `<button class="sbtn no" data-act="swipeBtn" data-v="-1" aria-label="Ei">✕</button><button class="sbtn star" data-act="swipeBtn" data-v="2" aria-label="Väga hea">⭐</button><button class="sbtn yes" data-act="swipeBtn" data-v="1" aria-label="Jah">♥</button>`
    : `<button class="sbtn block" data-act="swipeBtn" data-v="x" aria-label="Ei söö üldse">🚫</button><button class="sbtn no" data-act="swipeBtn" data-v="-1" aria-label="Pigem ei">✕</button><button class="sbtn yes" data-act="swipeBtn" data-v="1" aria-label="Meeldib">♥</button>`;
  return `<header class="vh"><h1>Swipe</h1><button class="btn small" data-act="editPrefs">Minu hinnangud</button></header>
    <div class="seg"><button class="${m === 'recipe' ? 'on' : ''}" data-act="swipeMode" data-m="recipe">Retseptid</button><button class="${m === 'ing' ? 'on' : ''}" data-act="swipeMode" data-m="ing">Toiduained</button></div>
    <div class="deck">
      ${next ? `<div class="scard behind">${face(next)}</div>` : ''}
      ${top ? `<div class="scard" id="scard" data-id="${h(top.id)}">${face(top)}<div class="stamp like">JAH</div><div class="stamp nope">EI</div></div>`
    : `<div class="scard done"><div class="sem">🎉</div><div class="sname">Kõik ${m === 'recipe' ? 'retseptid' : 'toiduained'} hinnatud!</div><div class="muted">Lisa uusi retsepte või küsi AI-lt ideid.</div></div>`}
    </div>
    ${top ? `<div class="sbtns">${btns}</div>
      <div class="muted small center">${m === 'recipe' ? '← ei · ⭐ väga hea · jah →' : '🚫 = ei söö üldse / allergia (ei tule kunagi plaani)'} · jäänud ${deck.length}</div>` : ''}
    <h3 class="mt">💞 Matchid (${matches.length})</h3>
    <div class="muted small">Retseptid, mis meeldivad mõlemale, tulevad plaani esimesena.${waiting ? ` ${waiting} sinu lemmikut ootab, et ${h(names()[partner()])} neid hindaks.` : ''}</div>
    <div class="list">${matches.slice(0, 30).map(r => recipeCard(r)).join('') || '<div class="empty">Veel pole matche. Swipe\'ige mõlemad!</div>'}</div>`;
}

on('swipeMode', el => { S.ui.swipeMode = el.dataset.m; rerender(); });

function applySwipe(id, v) {
  if (mode() === 'recipe') {
    const before = recipeVerdict(id).match;
    setRecipeRating(S.me, id, v);
    if (!before && recipeVerdict(id).match) toast('💞 Match! Mõlemale meeldib');
    if (v === -1) { const ch = replaceInPlan(id); if (ch.length) toast('Asendasin plaanis: ' + ch.join(', '), 3500); }
  } else {
    store.update('prefs_' + S.me, d => { d.ing ??= {}; d.recipe ??= {}; d.ing[id] = v; }, { recipe: {}, ing: {} });
    if (v === 'x') {
      const plan = getPlan();
      const ids = plan ? [...new Set(plan.sessions.flatMap(s => Object.values(s.recipes)))] : [];
      const ch = ids.filter(rid => recipeById(rid)?.ing.some(([i]) => i === id)).flatMap(rid => replaceInPlan(rid));
      if (ch.length) toast('Asendasin plaanis: ' + ch.join(', '), 3500);
    }
  }
}

function flyOut(card, dir, then) {
  card.style.transition = 'transform .3s ease, opacity .3s';
  card.style.transform = `translate(${dir * 500}px, -40px) rotate(${dir * 25}deg)`;
  card.style.opacity = '0';
  setTimeout(then, 220);
}

on('swipeBtn', el => {
  const card = document.getElementById('scard');
  if (!card) return;
  const raw = el.dataset.v;
  const v = raw === 'x' ? 'x' : Number(raw);
  const dir = v === -1 || v === 'x' ? -1 : 1;
  flyOut(card, dir, () => { applySwipe(card.dataset.id, v); rerender(); });
});

export function mountSwipe() {
  const card = document.getElementById('scard');
  if (!card) return;
  let sx = 0, sy = 0, dx = 0, dragging = false;
  const like = card.querySelector('.stamp.like'), nope = card.querySelector('.stamp.nope');
  card.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    dragging = true; sx = e.clientX; sy = e.clientY; dx = 0;
    card.setPointerCapture(e.pointerId);
    card.style.transition = 'none';
  });
  card.addEventListener('pointermove', e => {
    if (!dragging) return;
    dx = e.clientX - sx;
    const dy = (e.clientY - sy) * 0.3;
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 15}deg)`;
    like.style.opacity = Math.max(0, Math.min(1, dx / 100));
    nope.style.opacity = Math.max(0, Math.min(1, -dx / 100));
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (Math.abs(dx) > 100) {
      const dir = Math.sign(dx);
      flyOut(card, dir, () => { applySwipe(card.dataset.id, dir > 0 ? 1 : -1); rerender(); });
    } else {
      card.style.transition = 'transform .25s';
      card.style.transform = '';
      like.style.opacity = 0; nope.style.opacity = 0;
    }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

// ---------- hinnangute muutmine ----------
function prefsHtml() {
  const tab = S.ui.prefTab || 'ing';
  const pr = prefs(S.me);
  let body;
  if (tab === 'ing') {
    const bySec = {};
    for (const i of allIngredients()) (bySec[i.sec] ??= []).push(i);
    body = Object.entries(SECTIONS).filter(([k]) => bySec[k]).map(([k, s]) => `<h3>${s.emoji} ${s.name}</h3>` + bySec[k].map(i => {
      const v = pr.ing[i.id];
      return `<div class="prefrow"><span>${h(i.name)}</span><span class="tri">
        ${[[1, '♥'], [undefined, '–'], [-1, '✕'], ['x', '🚫']].map(([val, l]) => `<button class="${v === val ? 'on' : ''} v${String(val)}" data-act="setIngPref" data-id="${i.id}" data-v="${String(val)}">${l}</button>`).join('')}
      </span></div>`;
    }).join('')).join('');
  } else {
    body = allRecipes().map(r => {
      const v = pr.recipe[r.id];
      return `<div class="prefrow"><span>${r.emoji} ${h(r.name)}</span><span class="tri">
        ${[[2, '⭐'], [1, '♥'], [undefined, '–'], [-1, '✕']].map(([val, l]) => `<button class="${v === val ? 'on' : ''}" data-act="setRecPref" data-id="${r.id}" data-v="${String(val)}">${l}</button>`).join('')}
      </span></div>`;
    }).join('');
  }
  return `<h2>Minu hinnangud</h2>
    <p class="muted small">♥ meeldib · – pole vahet · ✕ pigem ei · 🚫 ei söö üldse / allergia. Äpp näitab partnerile ainult matche, mitte sinu üksikuid hindeid.</p>
    <div class="seg"><button class="${tab === 'ing' ? 'on' : ''}" data-act="prefTab" data-t="ing">Toiduained</button><button class="${tab === 'rec' ? 'on' : ''}" data-act="prefTab" data-t="rec">Retseptid</button></div>
    <div class="prefs">${body}</div>`;
}
on('editPrefs', () => openModal(prefsHtml(), { onClose: rerender }));
on('prefTab', el => { S.ui.prefTab = el.dataset.t; updateModal(prefsHtml()); });
const parseV = s => s === 'undefined' ? undefined : s === 'x' ? 'x' : Number(s);
on('setIngPref', el => {
  const v = parseV(el.dataset.v);
  store.update('prefs_' + S.me, d => { d.ing ??= {}; d.recipe ??= {}; if (v === undefined) delete d.ing[el.dataset.id]; else d.ing[el.dataset.id] = v; }, { recipe: {}, ing: {} });
  updateModal(prefsHtml());
});
on('setRecPref', el => {
  const v = parseV(el.dataset.v);
  store.update('prefs_' + S.me, d => { d.ing ??= {}; d.recipe ??= {}; if (v === undefined) delete d.recipe[el.dataset.id]; else d.recipe[el.dataset.id] = v; }, { recipe: {}, ing: {} });
  updateModal(prefsHtml());
});
