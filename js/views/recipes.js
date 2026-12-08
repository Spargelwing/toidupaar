import * as store from '../store.js';
import { S, on, h, num, EQ, CAT, openModal, updateModal, closeModal, toast, confirmBox, nutrTable, macroPills, rerender, partner } from '../ui.js';
import { allRecipes, recipeById, nutr, ingMap, allIngredients, names, PEOPLE, MEAL_TYPES, invalidateIngCache, personCfg, isBuiltin } from '../nutrition.js';
import { prefs, recipeVerdict, slotFactor, getPlan, fmtDate, scaledIngredients, fmtAmount, blockedBy, ranked } from '../planner.js';
import { SECTIONS } from '../data/ingredients.js';
import { suggestRecipe } from '../ai.js';
import { importWebRecipes, importRecipeFrom, cleanUrl } from '../webrecipes.js';
import { openCook } from './cook.js';
import { recipeImg, imageDoc, setOwnPhoto, regenerate, removeImage, pending } from '../images.js';

const FILTERS = [['all', 'Kõik'], ['prep', 'Meal prep'], ['hommik', 'Hommik'], ['snack', 'Snäkid'], ['match', '💞 Matchid'], ['web', '🌐 Internetist'], ['mine', 'Minu omad']];

function filtered() {
  const q = (S.ui.rq || '').toLowerCase();
  const f = S.ui.rf || 'all';
  return allRecipes().filter(r => {
    if (q && !(r.name.toLowerCase().includes(q) || r.tags?.some(t => t.includes(q)) || r.ing.some(([id]) => (ingMap()[id]?.name || '').toLowerCase().includes(q)))) return false;
    if (f === 'match') return recipeVerdict(r.id).match;
    if (f === 'mine') return r.custom && !r.web;
    if (f === 'web') return !!r.web;
    if (f !== 'all') return r.cat.includes(f);
    return true;
  });
}

export function recipeCard(r, extra = '') {
  const n = nutr(r, 1);
  const v = recipeVerdict(r.id);
  const mine = prefs(S.me).recipe[r.id];
  const badge = v.match ? '<span class="badge match">💞 match</span>' : mine > 0 ? '<span class="badge">♥</span>' : mine === -1 ? '<span class="badge no">✕</span>' : '';
  const blocked = blockedBy(r).length ? '<span class="badge no">🚫</span>' : '';
  return `<button class="rcard" data-act="showRecipe" data-id="${h(r.id)}">
    ${recipeImg(r, 'remoji rimg')}
    <span class="rbody"><span class="rname">${h(r.name)} ${badge}${blocked}</span>
    <span class="rmeta">${num(n.k)} kcal · ${num(n.p)} g valku · ${r.t} min ${r.eq.map(e => EQ[e]?.split(' ')[0] || '').join('')}</span>${extra}</span>
  </button>`;
}

function listHtml() {
  const list = filtered();
  if (!list.length) return '<div class="empty">Midagi ei leitud.</div>';
  return list.map(r => recipeCard(r)).join('');
}

export function renderRecipes() {
  const f = S.ui.rf || 'all';
  return `<header class="vh"><h1>Retseptid</h1>
    <div class="row gap"><button class="btn small" data-act="newRecipe">+ Uus</button><button class="btn small accent" data-act="aiRecipe">✨ AI</button></div></header>
    <button class="btn block primary" data-act="webImport">🌐 Leia retsepte internetist</button>
    <button class="btn block mt-s" data-act="linkImport">🔗 Lisa retsept lingilt</button>
    <input class="search" type="search" placeholder="Otsi retsepti või toiduainet…" value="${h(S.ui.rq || '')}" data-input="recipeSearch">
    <div class="chips">${FILTERS.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="recipeFilter" data-f="${k}">${l}</button>`).join('')}</div>
    <div class="list" id="rlist">${listHtml()}</div>`;
}

on('recipeSearch', el => { S.ui.rq = el.value; document.getElementById('rlist').innerHTML = listHtml(); });
on('recipeFilter', el => { S.ui.rf = el.dataset.f; rerender(); });

// ---------- retsepti detailvaade ----------
function portionInfo(r) {
  const nm = names();
  const type = r.cat.includes('prep') ? 'louna' : r.cat.includes('hommik') ? 'hommik' : 'snack';
  return PEOPLE.map(p => {
    const meal = personCfg(p).meals.find(m => m.type === type) || { share: 30 };
    const f = slotFactor(p, meal, r);
    const n = nutr(r, f);
    return `<div class="portion"><b>${h(nm[p])}</b>: ${num(f, 2)} portsjonit → ${num(n.k)} kcal, ${num(n.p)} g valku</div>`;
  }).join('');
}

function detailHtml(r, { preview = false } = {}) {
  const serv = S.ui.detailServ ?? r.s;
  const n = nutr(r, 1);
  const v = recipeVerdict(r.id);
  const mine = prefs(S.me).recipe[r.id];
  const blocked = blockedBy(r);
  const nm = names();
  const rate = preview ? '' : `<div class="rate">
      <button class="rbtn no ${mine === -1 ? 'on' : ''}" data-act="rateRecipe" data-id="${h(r.id)}" data-v="-1">✕ Ei</button>
      <button class="rbtn yes ${mine === 1 ? 'on' : ''}" data-act="rateRecipe" data-id="${h(r.id)}" data-v="1">♥ Jah</button>
      <button class="rbtn star ${mine === 2 ? 'on' : ''}" data-act="rateRecipe" data-id="${h(r.id)}" data-v="2">⭐ Väga hea</button></div>
      ${v.match ? '<div class="matchline">💞 Mõlemale meeldib!</div>' : ''}`;
  const imd = preview ? null : imageDoc(r.id);
  return `<div class="dhead">${preview ? `<div class="demoji">${r.emoji || '🍽'}</div>` : recipeImg(r, 'dimg rimg')}
    ${preview ? '' : `<div class="imgbtns"><label class="linkbtn small">📷 Oma pilt<input type="file" accept="image/*" hidden data-change="recipePhoto" data-id="${h(r.id)}"></label> · <button class="linkbtn small" data-act="recipeRegen" data-id="${h(r.id)}">🎨 Uus AI-pilt</button>${imd?.d ? ` · <button class="linkbtn small" data-act="recipeImgDel" data-id="${h(r.id)}">eemalda</button>` : ''}${imd?.own ? '' : ' <span class="muted small">(AI-pilt, võib erineda)</span>'}</div>`}
    <h2>${h(r.name)}</h2>
    <div class="dmeta">${r.cat.map(c => CAT[c]).join(' · ')} · ${r.t} min (aktiivselt ${r.a}) · ${r.eq.map(e => EQ[e]).join(', ') || 'ei vaja kuumutamist'}</div>
    ${r.src ? `<div class="small mt-s">🌐 Allikas: <a href="${h(r.src.url)}" target="_blank" rel="noopener noreferrer">${h(r.src.name)}</a> <span class="muted">(kohandatud)</span></div>` : ''}
    ${r.tags?.length ? `<div class="tags">${r.tags.map(t => `<span class="tag">${h(t)}</span>`).join('')}</div>` : ''}</div>
    ${blocked.length ? `<div class="warn">🚫 Sisaldab koostisosa, mida ${blocked.map(b => h(nm[b.p])).join(' / ')} ei söö: ${[...new Set(blocked.map(b => h(ingMap()[b.id]?.name)))].join(', ')}</div>` : ''}
    ${rate}
    <div class="macros">${macroPills(n)}</div>
    <h3>Teie portsjonid</h3>${portionInfo(r)}
    <h3>Koostisosad ${preview ? `(${r.s} portsj.)` : `<span class="stepper"><button data-act="servStep" data-id="${h(r.id)}" data-d="-1">−</button><b>${num(serv, serv % 1 ? 1 : 0)}</b> portsj.<button data-act="servStep" data-id="${h(r.id)}" data-d="1">+</button></span>`}</h3>
    <ul class="ings">${scaledIngredients(r, serv).map(x => `<li><span>${h(x.ing.name)}</span><span class="muted">${fmtAmount(x.ing, x.g)}${preview ? '' : ` <button class="iconbtn ingx" data-act="ingRemove" data-id="${h(r.id)}" data-ing="${h(x.id)}" aria-label="Eemalda">✕</button>`}</span></li>`).join('')}</ul>
    ${preview ? '' : `<form class="row gap addingrow" data-submit="ingAdd" data-recipe="${h(r.id)}"><input name="n" list="ing-dl2" placeholder="+ Lisa koostisosa" class="grow"><input name="g" type="number" inputmode="numeric" placeholder="g/${r.s} portsj." style="width:95px"><button class="btn small" data-act="ingAdd" data-id="${h(r.id)}">Lisa</button></form>
      <datalist id="ing-dl2">${allIngredients().map(i => `<option value="${h(i.name)}">`).join('')}</datalist>
      <div class="muted small">✕ eemaldab koostisosa sellest retseptist. Toitained, portsjonid ja ostunimekiri arvutatakse kohe ümber.${r.override ? ' <button class="linkbtn" data-act="restoreRecipe" data-id="' + h(r.id) + '">↩️ Taasta algne retsept</button>' : ''}</div>`}
    <h3>Valmistamine</h3><ol class="steps">${r.steps.map(s => `<li>${h(s)}</li>`).join('')}</ol>
    <h3>Toitained (1 portsjon)</h3>${nutrTable(n)}
    ${preview ? '' : `<button class="btn primary block mt" data-act="cookRecipe" data-id="${h(r.id)}">👩‍🍳 Küpsetusrežiim (${num(serv, serv % 1 ? 1 : 0)} portsj.)</button>
      <div class="row gap wrap mt">
      ${getPlan() ? `<button class="btn" data-act="addToPlan" data-id="${h(r.id)}">📅 Pane plaani</button>` : ''}
      ${r.custom ? `<button class="btn" data-act="editRecipe" data-id="${h(r.id)}">✏️ Muuda</button>${r.override ? '' : `<button class="btn danger" data-act="deleteRecipe" data-id="${h(r.id)}">Kustuta</button>`}`
    : `<button class="btn ghost" data-act="copyRecipe" data-id="${h(r.id)}">Kopeeri ja muuda</button>`}</div>`}`;
}

export function showRecipe(id) {
  const r = recipeById(id);
  if (!r) return toast('Retsepti ei leitud');
  S.ui.detailServ = r.s;
  S.ui.detailId = id;
  openModal(detailHtml(r), { onClose: () => { S.ui.detailId = null; } });
}
on('showRecipe', el => showRecipe(el.dataset.id));
on('servStep', el => {
  const r = recipeById(el.dataset.id);
  const step = r.s >= 4 ? 1 : 0.5;
  S.ui.detailServ = Math.max(step, (S.ui.detailServ ?? r.s) + Number(el.dataset.d) * step);
  updateModal(detailHtml(r));
});

export function setRecipeRating(p, id, v) {
  store.update('prefs_' + p, d => {
    d.recipe ??= {}; d.ing ??= {};
    if (d.recipe[id] === v) delete d.recipe[id]; else d.recipe[id] = v;
  }, { recipe: {}, ing: {} });
}
// Kui retsept lükati tagasi, asenda see plaanis järgmise parima valikuga
export function replaceInPlan(id) {
  const plan = getPlan();
  if (!plan) return [];
  const changed = [];
  const used = new Set(plan.sessions.flatMap(s => Object.values(s.recipes)));
  store.update('plan', p => {
    for (const s of p.sessions) {
      for (const [t, rid] of Object.entries(s.recipes)) {
        if (rid !== id) continue;
        const cat = t === 'louna' || t === 'ohtu' ? 'prep' : t;
        const alt = ranked(cat).find(r => r.id !== id && !used.has(r.id)) || ranked(cat).find(r => r.id !== id);
        if (alt) { s.recipes[t] = alt.id; used.add(alt.id); changed.push(alt.name); s.cooked = {}; }
      }
    }
  });
  return changed;
}

on('rateRecipe', el => {
  const id = el.dataset.id;
  const before = recipeVerdict(id).match;
  setRecipeRating(S.me, id, Number(el.dataset.v));
  if (!before && recipeVerdict(id).match) toast('💞 Match! Mõlemale meeldib');
  if (prefs(S.me).recipe[id] === -1) {
    const ch = replaceInPlan(id);
    if (ch.length) toast('Asendasin plaanis: ' + ch.join(', '), 3500);
  }
  updateModal(detailHtml(recipeById(id)));
  rerender();
});

// ---------- kiire muutmine (koostisosad) ----------
export function modifyRecipe(id, fn) {
  const r = structuredClone(recipeById(id));
  if (!r) return null;
  if (!r.custom) { r.custom = true; r.override = true; }
  fn(r);
  store.update('recipes_custom', l => { const i = l.findIndex(x => x.id === r.id); if (i >= 0) l[i] = r; else l.push(r); }, []);
  return r;
}
on('ingRemove', el => {
  const r0 = recipeById(el.dataset.id);
  if (r0.ing.length <= 1) return toast('Retseptis peab jääma vähemalt üks koostisosa');
  const name = ingMap()[el.dataset.ing]?.name || '';
  const r = modifyRecipe(el.dataset.id, r => { r.ing = r.ing.filter(([id]) => id !== el.dataset.ing); });
  toast(`Eemaldatud: ${name}`);
  updateModal(detailHtml(r));
  rerender();
});
on('ingAdd', el => {
  const form = el.closest('form');
  const name = form.n.value.trim().toLowerCase();
  const g = Number(form.g.value);
  const ing = allIngredients().find(i => i.name.toLowerCase() === name);
  if (!ing) return toast('Vali toiduaine nimekirjast (või lisa uus Retseptid → + Uus → + Uus toiduaine)', 3500);
  if (!(g > 0)) return toast('Sisesta kogus grammides');
  const r = modifyRecipe(el.dataset.id, r => { const x = r.ing.find(([id]) => id === ing.id); if (x) x[1] += g; else r.ing.push([ing.id, g]); });
  toast(`Lisatud: ${ing.name}`);
  updateModal(detailHtml(r));
  rerender();
});
on('restoreRecipe', async el => {
  if (!isBuiltin(el.dataset.id)) return;
  if (!await confirmBox('Taastada algne retsept? Sinu muudatused selles retseptis kaovad.', 'Taasta')) return;
  store.update('recipes_custom', l => l.filter(r => r.id !== el.dataset.id), []);
  updateModal(detailHtml(recipeById(el.dataset.id)));
  rerender();
});

on('addToPlan', el => {
  const plan = getPlan();
  const r = recipeById(el.dataset.id);
  const types = r.cat.includes('prep') ? ['louna', 'ohtu'] : r.cat.includes('hommik') ? ['hommik'] : ['snack'];
  openModal(`<h2>Pane plaani: ${h(r.name)}</h2>
    ${plan.sessions.map(s => `<div class="card"><b>${fmtDate(s.days[0])} – ${fmtDate(s.days[s.days.length - 1])}</b>
      <div class="row gap wrap mt-s">${types.map(t => `<button class="btn small" data-act="doAddToPlan" data-s="${s.id}" data-t="${t}" data-id="${h(r.id)}">${MEAL_TYPES[t]}</button>`).join('')}</div></div>`).join('')}`, { cls: 'small' });
});
on('doAddToPlan', el => {
  store.update('plan', p => { p.sessions.find(s => s.id === el.dataset.s).recipes[el.dataset.t] = el.dataset.id; });
  closeModal();
  toast('Lisatud plaani ✓');
  rerender();
});

on('deleteRecipe', async el => {
  if (!await confirmBox('Kas kustutada see retsept?', 'Kustuta')) return;
  store.update('recipes_custom', l => l.filter(r => r.id !== el.dataset.id), []);
  closeModal();
  rerender();
});

// ---------- retsepti redaktor ----------
function editorHtml(r) {
  const m = ingMap();
  const rows = (r.ing.length ? r.ing : [['', 0]]).map(([id, g], i) => `<div class="ingrow" data-row="${i}">
      <input list="ing-dl" class="ing-name" placeholder="Toiduaine" value="${h(m[id]?.name || '')}">
      <input type="number" class="ing-g" inputmode="decimal" placeholder="g" value="${g || ''}">
      <button class="iconbtn" data-act="ingRowDel" aria-label="Eemalda">✕</button></div>`).join('');
  return `<h2>${r.id ? 'Muuda retsepti' : 'Uus retsept'}</h2>
    <form id="recipe-form" class="form">
      <div class="row gap"><label class="grow">Nimi<input name="name" required value="${h(r.name)}"></label>
      <label style="width:70px">Emoji<input name="emoji" value="${h(r.emoji || '🍽')}"></label></div>
      <fieldset><legend>Kategooria</legend>${Object.entries(CAT).map(([k, l]) => `<label class="ck"><input type="checkbox" name="cat" value="${k}" ${r.cat.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>
      <fieldset><legend>Vahendid</legend>${Object.entries(EQ).map(([k, l]) => `<label class="ck"><input type="checkbox" name="eq" value="${k}" ${r.eq.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>
      <div class="row gap"><label>Aeg kokku (min)<input type="number" name="t" value="${r.t}"></label><label>Aktiivne (min)<input type="number" name="a" value="${r.a}"></label><label>Portsjoneid<input type="number" name="s" min="1" value="${r.s}"></label></div>
      <label>Põhivalk<select name="main">${['kana', 'kala', 'veis', 'kalkun', 'siga', 'taimne', 'muna', 'piim'].map(x => `<option ${r.main === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <h3>Koostisosad (toorkaal grammides, kogu partii)</h3>
      <datalist id="ing-dl">${allIngredients().map(i => `<option value="${h(i.name)}">`).join('')}</datalist>
      <div id="ingrows">${rows}</div>
      <div class="row gap"><button type="button" class="btn small" data-act="ingRowAdd">+ Rida</button><button type="button" class="btn small ghost" data-act="newIngredient">+ Uus toiduaine</button></div>
      <label>Sammud (iga samm eraldi real)<textarea name="steps" rows="6">${h(r.steps.join('\n'))}</textarea></label>
      <label>Sildid (komaga eraldatud)<input name="tags" value="${h((r.tags || []).join(', '))}"></label>
      <button class="btn primary block" type="submit">Salvesta</button>
    </form>`;
}

function openEditor(r) {
  const body = openModal(editorHtml(r));
  body.querySelector('#recipe-form').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const byName = Object.fromEntries(allIngredients().map(i => [i.name.toLowerCase(), i.id]));
    const ing = [];
    const missing = [];
    body.querySelectorAll('.ingrow').forEach(row => {
      const name = row.querySelector('.ing-name').value.trim();
      const g = Number(row.querySelector('.ing-g').value);
      if (!name) return;
      const id = byName[name.toLowerCase()];
      if (!id) missing.push(name); else if (g > 0) ing.push([id, g]);
    });
    if (missing.length) return toast('Tundmatu toiduaine: ' + missing.join(', ') + '. Lisa see „+ Uus toiduaine" kaudu.', 4000);
    if (!ing.length) return toast('Lisa vähemalt üks koostisosa');
    const out = {
      ...r,
      id: r.id || 'my-' + Date.now().toString(36),
      name: fd.get('name').trim(), emoji: fd.get('emoji').trim() || '🍽',
      cat: fd.getAll('cat').length ? fd.getAll('cat') : ['prep'], eq: fd.getAll('eq'),
      t: Number(fd.get('t')) || 30, a: Number(fd.get('a')) || 15, s: Math.max(1, Number(fd.get('s')) || 1),
      main: fd.get('main'), ing,
      steps: fd.get('steps').split('\n').map(s => s.trim()).filter(Boolean),
      tags: fd.get('tags').split(',').map(s => s.trim()).filter(Boolean),
      custom: true,
    };
    store.update('recipes_custom', l => { const i = l.findIndex(x => x.id === out.id); if (i >= 0) l[i] = out; else l.push(out); }, []);
    closeModal();
    toast('Retsept salvestatud ✓');
    rerender();
  });
}

on('newRecipe', () => openEditor({ name: '', emoji: '🍽', cat: ['prep'], eq: [], t: 30, a: 15, s: 4, main: 'kana', ing: [], steps: [], tags: [] }));
on('editRecipe', el => { closeModal(); openEditor(structuredClone(recipeById(el.dataset.id))); });
on('copyRecipe', el => {
  const r = structuredClone(recipeById(el.dataset.id));
  closeModal();
  openEditor({ ...r, id: null, name: r.name + ' (minu)' });
});
on('ingRowAdd', () => {
  const box = document.getElementById('ingrows');
  const div = document.createElement('div');
  div.className = 'ingrow';
  div.innerHTML = `<input list="ing-dl" class="ing-name" placeholder="Toiduaine"><input type="number" class="ing-g" inputmode="decimal" placeholder="g"><button type="button" class="iconbtn" data-act="ingRowDel">✕</button>`;
  box.appendChild(div);
  div.querySelector('input').focus();
});
on('ingRowDel', el => el.closest('.ingrow').remove());

// ---------- uus toiduaine ----------
on('newIngredient', () => {
  const body = openModal(`<h2>Uus toiduaine</h2>
    <p class="muted small">Toitained 100 g kohta (vaata pakendilt).</p>
    <form class="form" id="ing-form">
      <label>Nimi<input name="name" required></label>
      <label>Osakond<select name="sec">${Object.entries(SECTIONS).map(([k, v]) => `<option value="${k}">${v.emoji} ${v.name}</option>`).join('')}</select></label>
      <div class="grid3">
        <label>kcal<input type="number" step="any" name="k" required></label>
        <label>Valk g<input type="number" step="any" name="p" required></label>
        <label>Süsivesikud g<input type="number" step="any" name="c" required></label>
        <label>Rasv g<input type="number" step="any" name="f" required></label>
        <label>Kiudained g<input type="number" step="any" name="fi" value="0"></label>
        <label>Suhkrud g<input type="number" step="any" name="s" value="0"></label>
        <label>Sool g<input type="number" step="any" name="na" value="0"></label>
      </div>
      <h3>Hind €/kg</h3>
      <div class="grid3"><label>Maxima<input type="number" step="any" name="p0" value="0"></label><label>Rimi<input type="number" step="any" name="p1" value="0"></label><label>Prisma<input type="number" step="any" name="p2" value="0"></label></div>
      <label class="ck"><input type="checkbox" name="pantry"> Tavaliselt kodus olemas (maitseaine, õli)</label>
      <button class="btn primary block">Lisa</button></form>`, { cls: 'small' });
  body.querySelector('#ing-form').addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const n = k => Number(fd.get(k)) || 0;
    const ing = { id: 'c-' + Date.now().toString(36), name: fd.get('name').trim(), sec: fd.get('sec'), k: n('k'), p: n('p'), c: n('c'), f: n('f'), fi: n('fi'), s: n('s'), na: n('na'), pr: [n('p0'), n('p1'), n('p2')], pantry: !!fd.get('pantry') };
    store.update('ing_custom', l => { l.push(ing); }, []);
    invalidateIngCache();
    closeModal();
    const dl = document.getElementById('ing-dl');
    if (dl) dl.insertAdjacentHTML('beforeend', `<option value="${h(ing.name)}">`);
    toast('Toiduaine lisatud ✓');
  });
});

// ---------- AI ----------
on('aiRecipe', () => {
  const key = store.local.get('aikey');
  if (!key) {
    openModal(`<h2>✨ AI retseptiideed</h2>
      <p>AI koostab uue retsepti teie maitse-eelistuste põhjal, kasutades äpi toiduaineid, nii et toitained arvutatakse automaatselt.</p>
      <p>Selleks on vaja Anthropicu API-võtit (maksab ~2–5 senti soovituse kohta). Võtme saab lisada <b>Seaded → AI</b> all. Võti salvestatakse ainult selles telefonis.</p>
      <button class="btn primary" data-act="openSettings">Ava seaded</button>`, { cls: 'small' });
    return;
  }
  const body = openModal(`<h2>✨ AI retseptiidee</h2>
    <form class="form" id="ai-form">
      <label>Mis tüüpi?<select name="cat"><option value="prep">Meal prep (lõuna/õhtu)</option><option value="hommik">Hommikusöök</option><option value="snack">Snäkk</option></select></label>
      <label>Soov (valikuline)<textarea name="wish" rows="3" placeholder="nt midagi vürtsikat lõhega, alla 30 min"></textarea></label>
      <button class="btn primary block">Mõtle välja</button></form><div id="ai-out"></div>`);
  body.querySelector('#ai-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const out = body.querySelector('#ai-out');
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Mõtlen… (10–40 s)';
    out.innerHTML = '';
    try {
      const r = await suggestRecipe({ apiKey: key, wish: fd.get('wish'), cat: fd.get('cat') });
      S.ui.aiDraft = r;
      S.ui.detailServ = r.s;
      out.innerHTML = `<div class="card">${detailHtml(r, { preview: true })}
        <div class="row gap mt"><button class="btn primary" data-act="aiSave">Salvesta retseptidesse</button></div></div>`;
    } catch (err) {
      out.innerHTML = `<div class="warn">Viga: ${h(err.message || err)}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Proovi uuesti';
    }
  });
});
on('aiSave', () => {
  const r = S.ui.aiDraft;
  store.update('recipes_custom', l => { l.push(r); }, []);
  closeModal();
  toast('Salvestatud! Swipe\'i seda ka 🙂');
  rerender();
});

// ---------- import internetist ----------
const WEB_Q = ['odavad ja toitvad', 'kana airfryeris', 'hakkliha', 'kala ja lõhe', 'taimne valgurikas', 'supid ja hautised', 'vürtsikas / aasia', 'kiire alla 30 min'];
function webHtml() {
  return `<h2>🌐 Retseptid internetist</h2>
    <p class="muted small">AI otsib päris retseptilehtedelt (nami-nami.ee, toidutare.ee, Rimi, BBC Good Food jt), kohandab need teie eesmärkide ja köögi järgi ning lisab allika lingi. Puuduvad toiduained lisatakse koos toitainetega. Uued retseptid ootavad teid Swipe'is.</p>
    <form class="form" id="web-form">
      <label>Mida otsida?<input name="q" placeholder="nt odavad kanaretseptid, läätsesupp…"></label>
      <div class="chips">${WEB_Q.map(q => `<button type="button" class="chip" data-act="webQ" data-q="${h(q)}">${h(q)}</button>`).join('')}</div>
      <div class="row gap"><label>Tüüp<select name="cat"><option value="prep">Meal prep</option><option value="hommik">Hommik</option><option value="snack">Snäkk</option></select></label>
      <label>Mitu<select name="n"><option>3</option><option selected>5</option><option>8</option></select></label></div>
      <button class="btn primary block">Otsi ja lisa</button>
      <div class="muted small">Maksab ~10–40 senti ja võtab 1–3 minutit. Võid vahepeal äpis edasi toimetada, aga ära seda akent sulge.</div>
    </form><div id="web-out"></div>`;
}
on('webQ', el => { const i = document.querySelector('#web-form input[name="q"]'); if (i) i.value = el.dataset.q; });
on('webImport', () => {
  const key = store.local.get('aikey');
  if (!key) return openModal(`<h2>🌐 Retseptid internetist</h2><p>Selleks on vaja Anthropicu API võtit (⚙️ Seaded → AI).</p><button class="btn primary" data-act="openSettings">Ava seaded</button>`, { cls: 'small' });
  const body = openModal(webHtml());
  body.querySelector('#web-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button.primary');
    const out = body.querySelector('#web-out');
    btn.disabled = true; btn.textContent = 'Otsin…';
    const log = [];
    const show = t => { if (log.at(-1) !== t) log.push(t); out.innerHTML = `<div class="card small">${log.slice(-6).map(h).join('<br>')}</div>`; };
    show('🤖 Alustan…');
    try {
      const r = await importWebRecipes({ apiKey: key, query: fd.get('q').trim(), cat: fd.get('cat'), count: Number(fd.get('n')), onProgress: show });
      out.innerHTML = r.saved.length ? `<div class="card info">✅ Lisatud ${r.saved.length} retsepti${r.newIngs.length ? ` ja ${r.newIngs.length} uut toiduainet (${r.newIngs.map(h).join(', ')})` : ''}. Need ootavad teid Swipe'is!</div>
        <div class="list">${r.saved.map(x => recipeCard(x)).join('')}</div>
        <button class="btn block mt" data-act="goSwipe">💞 Mine swipe'ima</button>`
        : `<div class="warn">Ühtegi uut retsepti ei lisatud. ${h(r.summary || '')}</div>`;
      rerender();
    } catch (err) {
      const st = err?.status;
      out.innerHTML = `<div class="warn">Viga: ${h(st === 401 ? 'API võti on vale (Seaded → AI).' : st === 429 ? 'Liiga palju päringuid või kululimiit täis.' : err.message || err)}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Otsi veel';
    }
  });
});
on('linkImport', () => {
  const key = store.local.get('aikey');
  if (!key) return openModal(`<h2>🔗 Retsept lingilt</h2><p>Selleks on vaja Anthropicu API võtit (⚙️ Seaded → AI).</p><button class="btn primary" data-act="openSettings">Ava seaded</button>`, { cls: 'small' });
  const body = openModal(`<h2>🔗 Retsept lingilt</h2>
    <p class="muted small">Kleebi retseptilehe link. AI loeb sealt koostisosad ja valmistamise juhised, tõlgib vajadusel eesti keelde ning arvutab kalorid ja valgu.</p>
    <form class="form" id="link-form">
      <label>Link<input name="url" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="https://…"></label>
      <details><summary class="small">Leht ei avane? (nt Instagram, TikTok) Kleebi tekst</summary>
        <label>Retsepti tekst<textarea name="text" rows="6" placeholder="Koostisosad ja valmistamine…"></textarea></label></details>
      <button class="btn primary block">Lisa retsept</button>
      <div class="muted small">Võtab umbes minuti ja maksab mõned sendid.</div>
    </form><div id="link-out"></div>`);
  body.querySelector('#link-form').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target;
    const url = cleanUrl(form.url.value);
    const text = form.text.value.trim();
    if (!url && !text) return toast(form.url.value.trim() ? 'See ei näe välja nagu link' : 'Kleebi link või retsepti tekst');
    const btn = form.querySelector('button.primary');
    const out = body.querySelector('#link-out');
    const show = t => { out.innerHTML = `<div class="card small">${h(t)}</div>`; };
    btn.disabled = true; btn.textContent = 'Loen…';
    show('🤖 Alustan…');
    try {
      const r = await importRecipeFrom({ apiKey: key, url, text, onProgress: show });
      if (r.saved.length) {
        form.reset();
        out.innerHTML = `<div class="card info">✅ Lisatud${r.newIngs.length ? ` (uued toiduained: ${r.newIngs.map(h).join(', ')})` : ''}. Puuduta, et vaadata:</div>
          <div class="list">${r.saved.map(x => recipeCard(x)).join('')}</div>`;
        rerender();
      } else {
        out.innerHTML = `<div class="warn">Retsepti ei õnnestunud lisada. ${h(r.summary || '')}${text ? '' : ' Proovi kleepida retsepti tekst (ava ülal „Leht ei avane?").'}</div>`;
      }
    } catch (err) {
      const st = err?.status;
      out.innerHTML = `<div class="warn">Viga: ${h(st === 401 ? 'API võti on vale (Seaded → AI).' : st === 429 ? 'Liiga palju päringuid või kululimiit täis.' : err.message || err)}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'Lisa retsept';
    }
  });
});
on('goSwipe', () => { closeModal(); S.ui.swipeMode = 'recipe'; S.tab = 'swipe'; location.hash = 'swipe'; rerender(); });

// ---------- pildid ----------
on('recipePhoto', async el => {
  const f = el.files?.[0];
  if (!f) return;
  const r = recipeById(el.dataset.id);
  toast('Salvestan pilti…');
  await setOwnPhoto(r, f);
  updateModal(detailHtml(r));
  rerender();
});
on('recipeRegen', el => {
  const r = recipeById(el.dataset.id);
  if (pending(r.id)) return toast('Pilt on juba järjekorras…');
  regenerate(r);
  toast('Teen uue pildi. Tasuta generaator lubab 1 pildi ~45 s kohta, seega võib minna kuni minut.', 4500);
});
on('recipeImgDel', el => {
  const r = recipeById(el.dataset.id);
  removeImage(r);
  updateModal(detailHtml(r));
  rerender();
});
on('cookRecipe', el => { const r = recipeById(el.dataset.id); openCook([{ recipe: r, servings: S.ui.detailServ ?? r.s }], r.name); });
