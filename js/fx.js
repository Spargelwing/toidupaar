// Väikesed animatsioonid. Kui telefonis on „Vähenda liikumist" sees, ei tee midagi.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function particle(emoji, x, y, dx, dy, ms, rot = 0) {
  const s = document.createElement('span');
  s.className = 'fx';
  s.textContent = emoji;
  s.style.left = x + 'px';
  s.style.top = y + 'px';
  document.body.appendChild(s);
  s.animate([
    { transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 },
    { transform: `translate(calc(-50% + ${dx * .8}px), calc(-50% + ${dy}px)) scale(1.2) rotate(${rot / 2}deg)`, opacity: 1, offset: .6 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 40}px)) scale(.9) rotate(${rot}deg)`, opacity: 0 },
  ], { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
}

// väike pahvak puudutuse kohast
export function burst(el, emojis = ['✨', '💚'], n = 7) {
  if (calm() || !el) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * .5;
    particle(emojis[i % emojis.length], r.left + r.width / 2, r.top + r.height / 2, Math.cos(a) * 60, Math.sin(a) * 60 - 20, 700);
  }
}

// emoji lendab üles (plaksud)
export function floatUp(el, emoji) {
  if (calm() || !el) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < 6; i++) particle(emoji, r.left + r.width / 2, r.top, (Math.random() - .5) * 120, -140 - Math.random() * 160, 1100 + Math.random() * 500, (Math.random() - .5) * 60);
}

// suur pidu: päeva valgu-eesmärk täis
export function confetti(emojis = ['🎉', '💪', '🥗', '⭐', '💚', '🥚']) {
  if (calm()) return;
  for (let i = 0; i < 28; i++) {
    setTimeout(() => particle(emojis[i % emojis.length], Math.random() * innerWidth, -20, (Math.random() - .5) * 120, innerHeight * (.5 + Math.random() * .4), 1700 + Math.random() * 900, (Math.random() - .5) * 360), i * 35);
  }
}

// avaekraan: näita vähemalt hetke, siis sulata ära ja käivita vaate sissetulek
export function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  const wait = calm() ? 0 : Math.max(0, 1300 - performance.now());
  setTimeout(() => {
    const view = document.getElementById('view');
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
    s.classList.add('out');
    setTimeout(() => s.remove(), 500);
  }, wait);
}
