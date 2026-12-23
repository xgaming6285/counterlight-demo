// Small progressive enhancements. The site works without JavaScript.
const d = document;
d.documentElement.classList.replace('no-js', 'js');

// mobile navigation
const toggle = d.querySelector('.nav-toggle');
const setNav = open => { d.body.classList.toggle('nav-open', open); toggle?.setAttribute('aria-expanded', String(open)); };
toggle?.addEventListener('click', () => setNav(!d.body.classList.contains('nav-open')));
d.addEventListener('keydown', e => {
  if (e.key === 'Escape' && d.body.classList.contains('nav-open')) { setNav(false); toggle?.focus(); }
});

// fade in on scroll
const reveals = d.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }));
  reveals.forEach(el => { if (el.getBoundingClientRect().top < innerHeight) el.classList.add('is-in'); else io.observe(el); });
} else reveals.forEach(el => el.classList.add('is-in'));

// menu category filter
const filter = d.querySelector('[data-filter]');
filter?.addEventListener('click', e => {
  const btn = e.target.closest('button[data-cat]'); if (!btn) return;
  filter.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
  d.querySelectorAll('[data-group]').forEach(s => { s.hidden = btn.dataset.cat !== 'all' && s.dataset.group !== btn.dataset.cat; });
  d.querySelector('[data-filter-status]').textContent = `Showing ${btn.textContent}`;
});

// size picker
d.querySelector('.sizes')?.addEventListener('change', e => { d.querySelector('[data-price]').textContent = e.target.value; });

// opening hours: highlight today and show an "open now" badge, using the café's time zone
const table = d.querySelector('[data-hours]');
if (table) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: d.body.dataset.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map(p => [p.type, p.value]));
    const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
    const now = `${parts.hour}:${parts.minute}`;
    const days = table.dataset.hours.split(',');
    d.querySelectorAll('[data-hours]').forEach(t => t.querySelectorAll('tr')[day]?.classList.add('today'));
    const [from, to] = days[day] === 'closed' ? [] : days[day].split('-');
    // hours that run past midnight (e.g. 18:00-02:00) belong to the day they started
    const prev = days[(day + 6) % 7].split('-');
    const late = prev.length === 2 && prev[1] < prev[0] && now < prev[1];
    const open = late || (from !== undefined && now >= from && (now < to || to < from));
    const badge = d.querySelector('[data-open]');
    if (badge) { badge.textContent = open ? 'Open now' : 'Closed now'; badge.hidden = false; }
  } catch { /* unknown time zone: leave the table as it is */ }
}

// 3D models: nothing 3D is loaded or drawn until the visitor asks for it. Drawing a model keeps a slow
// phone busy, so the page shows the still picture first and offers a button.
d.querySelectorAll('[data-viewer3d]').forEach(box => {
  const btn = d.createElement('button');
  btn.type = 'button'; btn.className = 'viewer3d__start'; btn.textContent = 'View in 3D';
  btn.addEventListener('click', async () => {
    btn.textContent = 'Loading 3D…'; btn.setAttribute('aria-busy', 'true');
    await new Promise(r => setTimeout(r, 50)); // let the label paint before the graphics work starts
    try { (await import('./viewer3d.js')).mount(box); } catch { /* handled below */ }
    const canvas = box.querySelector('canvas');
    if (!canvas) { btn.textContent = '3D is not available on this device'; btn.removeAttribute('aria-busy'); btn.disabled = true; return; }
    btn.remove();
    const hint = d.createElement('span');
    hint.className = 'viewer3d__hint'; hint.textContent = 'Drag to rotate';
    box.appendChild(hint); canvas.focus({ preventScroll: true });
  }, { once: true });
  box.appendChild(btn);
});
