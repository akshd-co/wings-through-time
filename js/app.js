/* Wings Through Time: the slideshow, the Hangar and the settings.
   data/aircraft.json holds the words; data/media.json lists the reviewed photos and videos. */
{
const $ = id => document.getElementById(id);
const show = $('show'), layers = [...document.querySelectorAll('.layer')];

const ERAS = [
  ['all', 'All aircraft', 0, 9999],
  ['pioneers', 'First flyers', 0, 1918],
  ['golden', 'Golden age', 1919, 1934],
  ['props', 'Great propellers', 1935, 1949],
  ['jets', 'Jet age', 1950, 1969],
  ['modern', 'Modern', 1970, 1999],
  ['today', 'New century', 2000, 9999],
  ['stars', 'My favorites'],
];
const OPTIONS = {
  speed: [['6', '6 seconds'], ['10', '10 seconds'], ['20', '20 seconds']],
  media: [['both', 'Photos and videos'], ['photo', 'Photos only'], ['video', 'Videos only']],
  order: [['mix', 'Surprise me'], ['time', 'Oldest to newest']],
  facts: [['on', 'Show'], ['off', 'Hide']],
};
const DEFAULTS = {speed: '10', media: 'both', order: 'mix', facts: 'on', era: 'all'};
const LONGEST_VIDEO = 40; // seconds; a stalled video can never stop the show

const load = (k, d) => { try { return JSON.parse(localStorage.getItem('wings-' + k)) ?? d } catch { return d } };
const store = (k, v) => { try { localStorage.setItem('wings-' + k, JSON.stringify(v)) } catch {} };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n };
const icon = name => { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s };

const settings = {...DEFAULTS, ...load('settings', {})};
for (const k in OPTIONS) if (!OPTIONS[k].some(o => o[0] === settings[k])) settings[k] = DEFAULTS[k];
if (!ERAS.some(e => e[0] === settings.era)) settings.era = 'all';
const stars = new Set(load('stars', []));

let craft = [], byId = {}, media = [];
let queue = [], at = -1, front = 0, ticket = 0;
let paused = false, timer = 0, failures = 0, sleepTimer = 0, swapTimer = 0;

/* ---------- choosing what plays ---------- */

const inEra = (a, id) => id === 'stars' ? stars.has(a.id) : ERAS.some(e => e[0] === id && a.year >= e[2] && a.year <= e[3]);

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a;
}

function buildQueue() {
  let pool = media.filter(m => inEra(byId[m.aircraft], settings.era));
  const wanted = pool.filter(m => settings.media === 'both' || m.type === settings.media);
  if (wanted.length) pool = wanted;          // an era with no videos shows its photos instead
  if (!pool.length) { settings.era = 'all'; pool = media }
  const last = queue[at]?.aircraft;
  if (settings.order === 'time') pool = [...pool].sort((a, b) => byId[a.aircraft].year - byId[b.aircraft].year);
  else {
    pool = shuffled(pool);
    // keep the same aircraft from appearing twice in a row
    for (let i = 0; i < pool.length; i++) {
      const before = i ? pool[i - 1].aircraft : last;
      if (pool[i].aircraft !== before) continue;
      const j = pool.findIndex((m, n) => n > i && m.aircraft !== before);
      if (j > 0) [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }
  queue = pool; at = -1;
}

/* ---------- the show ---------- */

function step(by) {
  clearTimeout(timer);
  at += by;
  if (at >= queue.length) { buildQueue(); at = 0 }
  if (at < 0) at = queue.length - 1;
  play(queue[at]);
}

const stay = () => Number(settings.speed) * 1000;
function schedule(ms) { clearTimeout(timer); if (!paused) timer = setTimeout(() => step(1), ms) }

const needsFit = m => { const r = (m.w / m.h) / (innerWidth / innerHeight); return Math.min(r, 1 / r) < 0.8 };
addEventListener('resize', () => { if (queue[at]) layers[front].classList.toggle('fit', needsFit(queue[at])) }); // the iPad was turned

function play(m) {
  const mine = ++ticket, back = layers[1 - front], a = byId[m.aircraft];
  back.replaceChildren();
  // Photos close to the screen's shape fill it. Others are shown whole, so no wings get cut off.
  back.className = 'layer ' + m.type + (Math.random() < .5 ? ' alt' : '');
  back.classList.toggle('fit', needsFit(m));
  back.style.setProperty('--stay', stay() + 1500 + 'ms');
  back.append(el('img', {className: 'back', src: m.thumb, alt: ''}));

  const good = () => {
    if (mine !== ticket) return;
    failures = 0; $('message').textContent = '';
    const old = layers[front];
    back.classList.add('on'); old.classList.remove('on'); front = 1 - front;
    old.querySelector('video')?.pause();
    setTimeout(() => { if (!old.classList.contains('on')) old.replaceChildren() }, 1300);
    describe(a); preload();
  };
  const bad = () => {
    if (mine !== ticket) return;
    if (++failures > 6) {
      failures = 0;
      $('message').textContent = 'The pictures are not loading. Check the internet connection. Trying again soon.';
      return schedule(15000);
    }
    timer = setTimeout(() => step(1), 400);
  };

  if (m.type === 'photo') {
    const img = el('img', {className: 'main', alt: a.name, draggable: false});
    img.onload = () => { if (mine !== ticket) return; good(); schedule(stay()) };
    img.onerror = bad;
    img.src = m.src; back.append(img);
  } else {
    const v = el('video', {className: 'main', muted: true, playsInline: true, preload: 'auto', poster: m.poster});
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    let shown = false;
    const reveal = () => { if (!shown && mine === ticket) { shown = true; good() } };
    v.onended = () => mine === ticket && step(1);
    v.onerror = bad;
    v.onplaying = () => { reveal(); if (mine === ticket) schedule(LONGEST_VIDEO * 1000) };
    v.src = m.src; back.append(v);
    if (paused) { reveal() }
    else v.play().catch(() => { if (mine === ticket && !v.error) { reveal(); schedule(stay()) } }); // e.g. Low Power Mode: show the still
    timer = setTimeout(() => mine === ticket && !shown && bad(), 12000);
  }
}

function describe(a) {
  clearTimeout(swapTimer);
  $('caption').classList.add('swap');
  swapTimer = setTimeout(() => {
    $('name').textContent = a.name;
    $('meta').textContent = `${a.year} · ${a.country} · ${a.kind}`;
    $('fact').textContent = a.fact;
    $('star').setAttribute('aria-pressed', stars.has(a.id));
    $('star').setAttribute('aria-label', stars.has(a.id) ? 'Remove from favorites' : 'Add to favorites');
    $('marker').style.left = place(a.year) + '%';
    $('caption').classList.remove('swap');
  }, 350);
}

function preload() { const n = queue[at + 1]; if (n) new Image().src = n.type === 'photo' ? n.src : n.poster }

function setPaused(p) {
  paused = p; show.classList.toggle('paused', p);
  $('toggle').replaceChildren(icon(p ? 'play' : 'pause'));
  $('toggle').setAttribute('aria-label', p ? 'Play' : 'Pause');
  const v = layers[front].querySelector('video');
  if (p) { clearTimeout(timer); v?.pause() }
  else if (v && !v.ended) v.play().catch(() => schedule(stay()));
  else schedule(stay() / 2);
}

const place = y => Math.max(0, Math.min(100, (y - 1900) / 1.3));
$('ticks').replaceChildren(...[1900, 1920, 1940, 1960, 1980, 2000, 2020].map(y => { const s = el('span', {textContent: y}); s.style.left = place(y) + '%'; return s }));

/* ---------- touch and keys ---------- */

function wake(on = true) {
  clearTimeout(sleepTimer); show.classList.toggle('awake', on);
  if (on) sleepTimer = setTimeout(() => wake(false), 6000);
}
let down = null;
show.addEventListener('pointerdown', e => { down = e.target.closest('button') ? null : {x: e.clientX, y: e.clientY} });
show.addEventListener('pointerup', e => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  else if (Math.hypot(dx, dy) < 20) wake(!show.classList.contains('awake'));
});
show.addEventListener('pointercancel', () => down = null);
const tap = (id, fn) => $(id).addEventListener('click', () => { if (queue.length) fn(); wake() });
tap('prev', () => step(-1)); tap('next', () => step(1)); tap('toggle', () => setPaused(!paused));
tap('star', () => {
  const a = byId[queue[at].aircraft];
  stars.has(a.id) ? stars.delete(a.id) : stars.add(a.id);
  store('stars', [...stars]);
  $('star').setAttribute('aria-pressed', stars.has(a.id));
  $('star').setAttribute('aria-label', stars.has(a.id) ? 'Remove from favorites' : 'Add to favorites');
});
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || !queue.length) return;
  if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); setPaused(!paused); wake() }
  else wake();
});

/* ---------- Hangar and settings ---------- */

let resume = false, jumped = false;
function openPanel(d) { if (!queue.length) return; resume = !paused; jumped = false; setPaused(true); d.showModal(); d.scrollTop = 0 }
for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('.close').onclick = () => d.close();
  d.addEventListener('close', () => { if (jumped) return; if (resume) setPaused(false); wake(false) });
}

function drawHangar() {
  $('eras').replaceChildren(...ERAS.map(([id, label]) => {
    const b = el('button', {className: 'chip', textContent: label});
    b.setAttribute('aria-pressed', settings.era === id);
    b.onclick = () => { settings.era = id; store('settings', settings); drawHangar(); if (id !== 'stars' || stars.size) buildQueue() };
    return b;
  }));
  const list = craft.filter(a => inEra(a, settings.era));
  $('hangarNote').textContent = list.length
    ? `The show is playing ${list.length === 1 ? 'this 1' : `these ${list.length}`} aircraft. Tap one to see it now.`
    : 'No favorites yet. Tap the star while an aircraft is on screen to park it here.';
  $('grid').replaceChildren(...list.map(a => {
    const first = media.find(m => m.aircraft === a.id);
    const c = el('button', {className: 'card'}, el('img', {src: first.thumb, alt: '', loading: 'lazy'}), el('b', {textContent: a.name}), el('span', {textContent: a.year}));
    if (stars.has(a.id)) c.append(icon('star'));
    c.onclick = () => {
      buildQueue();
      const own = media.filter(m => m.aircraft === a.id);
      queue = [...own, ...queue.filter(m => m.aircraft !== a.id)]; at = -1;
      jumped = true; $('hangar').close(); setPaused(false); wake(false); step(1);
    };
    return c;
  }));
}
$('openHangar').onclick = () => { drawHangar(); openPanel($('hangar')) };
$('openSettings').onclick = () => openPanel($('settings'));

const applyFacts = () => show.classList.toggle('plain', settings.facts === 'off');
for (const f of document.querySelectorAll('fieldset')) {
  const key = f.dataset.key, box = el('div', {className: 'opts'});
  const draw = () => box.replaceChildren(...OPTIONS[key].map(([v, label]) => {
    const b = el('button', {className: 'chip', textContent: label});
    b.setAttribute('aria-pressed', settings[key] === v);
    b.onclick = () => { settings[key] = v; store('settings', settings); draw(); applyFacts(); if (key === 'media' || key === 'order') buildQueue() };
    return b;
  }));
  draw(); f.append(box);
}
applyFacts();

function drawCredits() {
  $('credits').replaceChildren(...media.map(m => {
    const a = el('a', {href: m.source, textContent: m.title, target: '_blank', rel: 'noopener'});
    const li = el('li', {}, byId[m.aircraft].name + (m.type === 'video' ? ' (video): ' : ': '), a, `, by ${m.credit}. `);
    li.append(m.licenseUrl ? el('a', {href: m.licenseUrl, textContent: m.license, target: '_blank', rel: 'noopener'}) : m.license);
    li.append(m.type === 'video' ? '. Shortened, resized and silenced.' : '. Resized.');
    return li;
  }));
}

/* ---------- staying awake, and working offline ---------- */

let lock = null;
async function stayAwake() { try { if (!lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null) } } catch {} }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  stayAwake();
  const v = layers[front].querySelector('video');
  if (!paused && queue.length) v && !v.ended ? v.play().catch(() => schedule(stay())) : schedule(stay());
});
addEventListener('pointerup', stayAwake);

async function offline() {
  if (!('serviceWorker' in navigator) || !('caches' in window) || !location.protocol.startsWith('http')) return;
  try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready } catch { return }
  const files = [...new Set(media.flatMap(m => [m.src, m.thumb, m.poster].filter(Boolean)))];
  const cache = await caches.open('wings-media');
  const missing = async () => { const have = new Set((await cache.keys()).map(r => r.url)); return files.filter(f => !have.has(new URL(f, location).href)) };
  const done = () => { $('offlineText').textContent = 'Everything is saved. The show works without the internet.'; $('save').hidden = $('saveBar').hidden = true };
  $('offline').hidden = false;
  if (!(await missing()).length) return done();
  const mb = Math.round(media.reduce((s, m) => s + (m.bytes || 0), 0) / 1e6);
  $('offlineText').textContent = `Save every photo and video on this device. It uses about ${mb} MB, so use Wi-Fi.`;
  $('save').onclick = async () => {
    $('save').disabled = true; $('save').textContent = 'Saving…'; $('saveBar').hidden = false;
    navigator.storage?.persist?.().catch(() => {});
    const todo = await missing(); let n = files.length - todo.length, lost = 0;
    const work = async () => { for (let f; (f = todo.shift());) { try { await cache.add(f); n++ } catch { lost++ } $('saveBar').value = n / files.length } };
    await Promise.all([work(), work(), work(), work()]);
    if (!lost) return done();
    $('save').disabled = false; $('save').textContent = 'Try again';
    $('offlineText').textContent = `${lost} files did not save. Check the Wi-Fi and the free space on this device.`;
  };
}

(async () => {
  try {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f); return r.json() };
    const [a, m] = await Promise.all([get('data/aircraft.json'), get('data/media.json')]);
    byId = Object.fromEntries(a.map(x => [x.id, x]));
    media = m.filter(x => byId[x.aircraft]);
    craft = a.filter(x => media.some(y => y.aircraft === x.id)).sort((x, y) => x.year - y.year);
  } catch { $('message').textContent = 'The show could not start. Check the internet connection, then open it again.'; return }
  if (!media.length) { $('message').textContent = 'There are no photos in the show yet.'; return }
  buildQueue(); step(1); drawCredits(); stayAwake(); offline();
})();
}
