/* Wings Through Time: the slideshow, the Hangar and the settings.
   data/aircraft.json holds the words; data/media.json lists the reviewed photos and videos. */
{
const $ = id => document.getElementById(id);
const show = $('show'), stage = $('stage');

const ERAS = [
  ['all', 'All aircraft', 0, 9999],
  ['pioneers', 'First flyers', 0, 1918],
  ['golden', 'Golden age', 1919, 1934],
  ['props', 'Great propellers', 1935, 1949],
  ['jets', 'Jet age', 1950, 1969],
  ['modern', 'Modern', 1970, 1999],
  ['today', 'New century', 2000, 9999],
  ['sound', 'With sound'],
  ['stars', 'My favorites'],
];
const OPTIONS = {
  speed: [['6', '6 seconds'], ['10', '10 seconds'], ['20', '20 seconds']],
  media: [['both', 'Photos and videos'], ['photo', 'Photos only'], ['video', 'Videos only']],
  order: [['mix', 'Surprise me'], ['time', 'Oldest to newest']],
  sound: [['on', 'On'], ['off', 'Off']],
  facts: [['on', 'Show'], ['off', 'Hide']],
};
const DEFAULTS = {speed: '10', media: 'both', order: 'mix', sound: 'on', facts: 'on', era: 'all'};
const FADE = 1.4; // seconds for one picture to melt into the next; css/app.css uses the same time
const LONGEST_VIDEO = 40; // seconds; a stalled video can never stop the show

const load = (k, d) => { try { return JSON.parse(localStorage.getItem('wings-' + k)) ?? d } catch { return d } };
const store = (k, v) => { try { localStorage.setItem('wings-' + k, JSON.stringify(v)) } catch {} };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n };
const icon = name => { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s };

const settings = {...DEFAULTS, ...load('settings', {})};
for (const k in OPTIONS) if (!OPTIONS[k].some(o => o[0] === settings[k])) settings[k] = DEFAULTS[k];
if (!ERAS.some(e => e[0] === settings.era)) settings.era = 'all';
const stars = new Set(load('stars', []));

let craft = [], byId = {}, media = [], loud = new Set(), deck = [];
let queue = [], at = -1, current = null, ticket = 0, tickets = 0; // current: the layer on screen, and what it shows
let paused = false, timer = 0, failures = 0, sleepTimer = 0, swapTimer = 0;

/* ---------- choosing what plays ---------- */

const inEra = (a, id) => id === 'stars' ? stars.has(a.id) : id === 'sound' ? loud.has(a.id) : ERAS.some(e => e[0] === id && a.year >= e[2] && a.year <= e[3]);

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a;
}

function buildQueue() {
  let pool = media.filter(m => inEra(byId[m.aircraft], settings.era) && (settings.era !== 'sound' || m.audio));
  const wanted = pool.filter(m => settings.media === 'both' || m.type === settings.media);
  if (wanted.length) pool = wanted;          // an era with no videos shows its photos instead
  if (!pool.length) { settings.era = 'all'; pool = media }
  const last = queue[at]?.aircraft;
  if (settings.order === 'time') pool = [...pool].sort((a, b) => byId[a.aircraft].year - byId[b.aircraft].year);
  else {
    // Photos outnumber videos, so each round takes every video and deals two photos for each from a deck.
    const videos = shuffled(pool.filter(m => m.type === 'video')), photos = pool.filter(m => m.type === 'photo');
    if (videos.length > 5 && photos.length > videos.length * 2) {
      const allowed = new Set(photos), deal = [];
      deck = deck.filter(m => allowed.has(m));
      while (deal.length < videos.length * 2) { if (!deck.length) deck = shuffled(photos.filter(m => !deal.includes(m))); deal.push(deck.pop()) }
      pool = videos.flatMap((v, i) => shuffled([v, deal[i * 2], deal[i * 2 + 1]]));
    } else pool = shuffled(pool);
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
  if (by === 1 && goodTimeToUpdate()) return update();
  at += by;
  if (at >= queue.length) { buildQueue(); at = 0 }
  if (at < 0) at = queue.length - 1;
  play(queue[at]);
}

/* ---------- aircraft sounds ---------- */

// Sounds are separate files played over the silent videos. That way the show can always start by itself:
// browsers block sound until the first touch, but never block a silent video.
let ctx = null, playing = null, wanted = null;
const decoded = new Map(); // the last few sounds, ready to play

function unlock() {
  if (settings.sound !== 'on') return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPad: play even in silent mode
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    ctx.onstatechange = hint;
    const go = () => { hint(); if (wanted && !playing) soundOn(wanted.m, wanted.v) };
    if (ctx.state === 'running') go(); else ctx.resume().then(go).catch(() => {});
  } catch {}
  hint();
}
for (const e of ['touchend', 'click', 'keydown']) addEventListener(e, unlock, true);

function hint() { $('hint').hidden = settings.sound !== 'on' || ctx?.state === 'running' || !loud.size }

function fetchSound(m) {
  if (!decoded.has(m.audio)) {
    decoded.set(m.audio, fetch(m.audio).then(r => { if (!r.ok) throw Error(m.audio); return r.arrayBuffer() })
      .then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).catch(() => { decoded.delete(m.audio); return null }));
    if (decoded.size > 3) decoded.delete(decoded.keys().next().value);
  }
  return decoded.get(m.audio);
}

async function soundOn(m, v) {
  if (!m.audio) return;
  wanted = {m, v};
  if (settings.sound !== 'on' || ctx?.state !== 'running') return;
  const mine = wanted, buffer = await fetchSound(m);
  if (!buffer || wanted !== mine || v.paused || v.ended || v.currentTime >= buffer.duration) return;
  soundOff(.1); wanted = mine;
  const node = ctx.createBufferSource(), gain = ctx.createGain(), now = ctx.currentTime;
  node.buffer = buffer; node.connect(gain).connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, now); gain.gain.linearRampToValueAtTime(1, now + (v.currentTime < 1 ? FADE : .3));
  node.start(now, v.currentTime);
  playing = {node, gain};
}

function soundOff(fade = .5) {
  wanted = null;
  if (!playing) return;
  const {node, gain} = playing, now = ctx.currentTime; playing = null;
  gain.gain.cancelScheduledValues(now); gain.gain.setValueAtTime(gain.gain.value, now); gain.gain.linearRampToValueAtTime(0, now + fade);
  node.stop(now + fade);
}

function drawMute() {
  const on = settings.sound === 'on';
  $('mute').replaceChildren(icon(on ? 'sound' : 'mute'));
  $('mute').setAttribute('aria-label', on ? 'Turn sounds off' : 'Turn sounds on');
}
function applySound() {
  drawMute();
  if (settings.sound === 'on') { unlock(); const v = film(); if (v && !v.paused && !v.ended) soundOn(current.m, v) }
  else { soundOff(.2); hint() }
}

/* ---------- moving along ---------- */

const stay = () => Number(settings.speed) * 1000;
function schedule(ms) { clearTimeout(timer); if (!paused) timer = setTimeout(() => step(1), ms) }

const needsFit = m => { const r = (m.w / m.h) / (stage.clientWidth / stage.clientHeight); return Math.min(r, 1 / r) < 0.8 };
new ResizeObserver(() => { if (current) current.layer.classList.toggle('fit', needsFit(current.m)) }).observe(stage); // the iPad was turned

// Every picture gets its own layer. It gets ready unseen, then fades in on top of the old one, which stays
// solid (and keeps moving, if it is a video) until it is fully covered. So nothing goes dark in between.
function drop(layer) {
  const v = layer.querySelector('video');
  layer.remove();
  if (v) { v.pause(); v.removeAttribute('src'); v.load() } // iPads can only hold a few videos at once
}
const dropWaiting = () => stage.querySelectorAll('.layer:not(.on)').forEach(drop);

// Someone paused, or took hold of the slider, just before a change: stay with the current picture.
function stayHere() {
  if (!current || current.ticket === ticket) return;
  clearTimeout(timer); dropWaiting(); ticket = current.ticket; at = queue.indexOf(current.m);
}

function play(m) {
  dropWaiting(); soundOff(FADE);
  const mine = ticket = ++tickets, a = byId[m.aircraft], thumb = el('img', {className: 'back', src: m.thumb, alt: ''});
  // Photos close to the screen's shape fill it. Others are shown whole, so no wings get cut off.
  const layer = el('div', {className: 'layer ' + m.type + (Math.random() < .5 ? ' alt' : '')}, thumb);
  layer.classList.toggle('fit', needsFit(m));
  layer.style.setProperty('--stay', stay() + FADE * 2000 + 'ms');
  document.querySelector('.shade').before(layer);

  const ready = img => img.decode().catch(() => { if (!img.naturalWidth) throw Error(img.src) });
  const backdrop = ready(thumb).catch(() => {});

  const good = () => {
    if (mine !== ticket) return;
    failures = 0; $('message').textContent = '';
    current = {layer, m, ticket: mine};
    layer.offsetWidth; layer.classList.add('on'); // reading the size first makes the fade start from clear
    setTimeout(() => { while (layer.isConnected && layer.previousElementSibling?.classList.contains('layer')) drop(layer.previousElementSibling) }, FADE * 1000 + 100);
    const pile = stage.querySelectorAll('.layer.on'); if (pile.length > 4) drop(pile[0]); // quick swiping
    describe(a); preload(); seekRest = performance.now() + FADE * 500; drawSeek();
  };
  const bad = () => {
    if (mine !== ticket) return;
    if (++failures > 6) {
      failures = 0;
      $('message').textContent = 'The pictures are not loading. Check the internet connection. Trying again soon.';
      return schedule(15000);
    }
    clearTimeout(timer); timer = setTimeout(() => step(1), 400);
  };

  if (m.type === 'photo') {
    const img = el('img', {className: 'main', alt: a.name, draggable: false, src: m.src});
    layer.append(img);
    Promise.all([ready(img), backdrop]).then(() => { if (mine !== ticket) return; good(); schedule(stay() + FADE * 1000) }, bad);
  } else {
    const v = el('video', {className: 'main', muted: true, playsInline: true, preload: 'auto', poster: m.poster});
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    let shown = false;
    const reveal = () => { if (!shown && mine === ticket) { shown = true; good() } };
    // Move on shortly before the end, so the video is still moving while it fades.
    v.ontimeupdate = () => { if (mine === ticket && shown && !paused && !held && !v.paused && v.duration - v.currentTime < FADE + .3) step(1) };
    v.onended = () => mine === ticket && step(1);
    v.onwaiting = () => mine === ticket && soundOff(.2);
    v.onerror = bad;
    v.onplaying = () => {
      if (mine !== ticket) return;
      schedule(LONGEST_VIDEO * 1000); soundOn(m, v);
      if (shown) return;
      v.requestVideoFrameCallback?.(() => backdrop.then(reveal)); // wait for a real moving picture
      setTimeout(reveal, v.requestVideoFrameCallback ? 400 : 60);
    };
    v.src = m.src; layer.append(v);
    if (paused) { const still = el('img', {src: m.poster}); Promise.all([ready(still), backdrop]).then(reveal, reveal) }
    else v.play().catch(() => { if (mine === ticket && !v.error) { reveal(); schedule(stay()) } }); // e.g. Low Power Mode: show the still
    timer = setTimeout(() => mine === ticket && !shown && bad(), 12000);
  }
}

function describe(a) {
  clearTimeout(swapTimer);
  $('caption').classList.add('swap');
  swapTimer = setTimeout(() => {
    $('name').replaceChildren(...a.name.split(/( )/).map(w => w.includes('-') ? el('span', {textContent: w}) : w)); // keeps U-2 on one line
    $('meta').textContent = `${a.year} · ${a.country} · ${a.kind}`;
    $('fact').textContent = a.fact;
    $('star').setAttribute('aria-pressed', stars.has(a.id));
    $('star').setAttribute('aria-label', stars.has(a.id) ? 'Remove from favorites' : 'Add to favorites');
    $('marker').style.left = place(a.year) + '%';
    $('caption').classList.remove('swap');
  }, FADE * 500);
}

function preload() {
  const n = queue[at + 1]; if (!n) return;
  new Image().src = n.thumb; new Image().src = n.type === 'photo' ? n.src : n.poster;
  if (n.type === 'video') fetch(n.src).then(r => r.blob()).catch(() => {}); // iPads don't load videos early by themselves
  if (n.audio && ctx?.state === 'running' && settings.sound === 'on') fetchSound(n);
}

/* ---------- the video slider ---------- */

const film = () => current?.layer.querySelector('video');
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
let held = null, seekFrame = 0, seekRest = 0; // held: the video under the finger, and the spot it should show

function drawSeek() {
  cancelAnimationFrame(seekFrame);
  const v = film(), long = v?.duration;
  show.classList.toggle('video', !!v);
  const off = !(long > 0 && isFinite(long)) || performance.now() < seekRest; // fades away while the picture changes
  $('seek').classList.toggle('off', off);
  if (!v) return;
  if (!off) {
    const t = held?.v === v ? held.t : v.currentTime, share = Math.min(1, t / long) * 100 + '%';
    $('played').style.width = $('knob').style.left = share;
    $('now').textContent = clock(t); $('length').textContent = clock(long);
    $('seek').setAttribute('aria-valuemax', Math.round(long)); $('seek').setAttribute('aria-valuenow', Math.round(t));
    $('seek').setAttribute('aria-valuetext', `${Math.round(t)} of ${Math.round(long)} seconds`);
  }
  seekFrame = requestAnimationFrame(drawSeek);
}

function moveTo(v, t) {
  held.t = Math.max(0, Math.min(v.duration - .1, t)); // just short of the end, so the show doesn't jump ahead mid-drag
  if (!v.seeking) v.currentTime = held.t;             // one jump at a time keeps the picture following the finger
}
function hold() {
  stayHere();
  const v = film(); if (!v || !(v.duration > 0)) return false;
  held = {v, t: v.currentTime}; clearTimeout(timer); v.pause(); soundOff(.1);
  v.onseeked = () => { if (held?.v === v && Math.abs(v.currentTime - held.t) > .05) v.currentTime = held.t };
  $('seek').classList.add('held'); return true;
}
function letGo() {
  if (!held) return;
  const {v, t} = held; held = null; $('seek').classList.remove('held');
  if (v !== film()) return;
  v.currentTime = t;
  if (!paused) v.play().catch(() => schedule(stay())); // playing brings the sound back at the same spot
  if (show.classList.contains('awake')) wake();
}
const underFinger = e => { const b = $('track').getBoundingClientRect(); moveTo(held.v, (e.clientX - b.left) / b.width * held.v.duration) };
$('seek').addEventListener('pointerdown', e => { if (held || !hold()) return; clearTimeout(sleepTimer); $('seek').setPointerCapture(e.pointerId); underFinger(e) });
$('seek').addEventListener('pointermove', e => { if (held) underFinger(e) });
for (const e of ['pointerup', 'pointercancel', 'lostpointercapture']) $('seek').addEventListener(e, letGo);
$('seek').addEventListener('keydown', e => {
  const by = {ArrowRight: 2, ArrowUp: 2, ArrowLeft: -2, ArrowDown: -2}[e.key];
  if (!by) return;
  e.preventDefault(); e.stopPropagation();
  if (hold()) { moveTo(held.v, held.t + by); letGo() }
});

function setPaused(p) {
  paused = p; show.classList.toggle('paused', p);
  $('toggle').replaceChildren(icon(p ? 'play' : 'pause'));
  $('toggle').setAttribute('aria-label', p ? 'Play' : 'Pause');
  if (p) stayHere();
  const v = film();
  if (p) { clearTimeout(timer); stage.querySelectorAll('video').forEach(x => x.pause()); soundOff(.2) }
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
show.addEventListener('pointerdown', e => { down = e.target.closest('button, #seek') ? null : {x: e.clientX, y: e.clientY} });
show.addEventListener('pointerup', e => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  else if (Math.hypot(dx, dy) < 20) wake(!show.classList.contains('awake'));
});
show.addEventListener('pointercancel', () => down = null);
const tap = (id, fn) => $(id).addEventListener('click', () => { if (queue.length) fn(); wake() });
tap('prev', () => step(-1)); tap('next', () => step(1)); tap('toggle', () => setPaused(!paused));
tap('mute', () => { settings.sound = settings.sound === 'on' ? 'off' : 'on'; store('settings', settings); applySound(); drawSettings() });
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
    ? settings.era === 'sound' ? `The show is playing the ${list.length} aircraft you can hear. Tap one to see it now.` : `The show is playing ${list.length === 1 ? 'this 1' : `these ${list.length}`} aircraft. Tap one to see it now.`
    : 'No favorites yet. Tap the star while an aircraft is on screen to park it here.';
  $('grid').replaceChildren(...list.map(a => {
    const first = media.find(m => m.aircraft === a.id);
    const c = el('button', {className: 'card'}, el('img', {src: first.thumb, alt: '', loading: 'lazy'}), el('b', {textContent: a.name}), el('span', {textContent: a.year}));
    if (stars.has(a.id)) c.append(icon('star'));
    if (loud.has(a.id)) { const i = icon('sound'); i.classList.add('ear'); c.append(i) }
    c.onclick = () => {
      buildQueue();
      const own = media.filter(m => m.aircraft === a.id).sort((x, y) => !!y.audio - !!x.audio); // the ones you can hear come first
      queue = [...own, ...queue.filter(m => m.aircraft !== a.id)]; at = -1;
      jumped = true; $('hangar').close(); setPaused(false); wake(false); step(1);
    };
    return c;
  }));
}
$('openHangar').onclick = () => { drawHangar(); openPanel($('hangar')) };
$('openSettings').onclick = () => openPanel($('settings'));

const applyFacts = () => show.classList.toggle('plain', settings.facts === 'off');
const redraw = {}, drawSettings = () => Object.values(redraw).forEach(f => f());
for (const f of document.querySelectorAll('fieldset')) {
  const key = f.dataset.key, box = el('div', {className: 'opts'});
  const draw = redraw[key] = () => box.replaceChildren(...OPTIONS[key].map(([v, label]) => {
    const b = el('button', {className: 'chip', textContent: label});
    b.setAttribute('aria-pressed', settings[key] === v);
    b.onclick = () => { settings[key] = v; store('settings', settings); draw(); applyFacts(); if (key === 'sound') applySound(); if (key === 'media' || key === 'order') buildQueue() };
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
    li.append(m.audio ? '. Shortened and resized, with its sound evened out.' : m.type === 'video' ? '. Shortened, resized and silenced.' : '. Resized.');
    return li;
  }));
}

/* ---------- staying awake, and working offline ---------- */

let lock = null;
async function stayAwake() { try { if (!lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null) } } catch {} }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return soundOff(.1);
  returned = Date.now(); lookForUpdate();
  stayAwake(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); hint();
  const v = film();
  if (!paused && !held && queue.length) v && !v.ended ? v.play().catch(() => schedule(stay())) : schedule(stay());
});
addEventListener('pointerup', stayAwake);

async function offline() {
  if (!('serviceWorker' in navigator) || !('caches' in window) || !location.protocol.startsWith('http')) return;
  try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready } catch { return }
  const files = [...new Set(media.flatMap(m => [m.src, m.thumb, m.poster, m.audio].filter(Boolean)))];
  const cache = await caches.open('wings-media');
  const missing = async () => { const have = new Set((await cache.keys()).map(r => r.url)); return files.filter(f => !have.has(new URL(f, location).href)) };
  const done = () => { store('saved', true); $('offlineText').textContent = 'Everything is saved. The show works without the internet.'; $('save').hidden = $('saveBar').hidden = true };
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
  if (load('saved', false)) $('save').onclick(); // this device keeps everything, so fetch what an update added
}

/* ---------- updates ---------- */

// The app looks for a new version now and then, and reloads itself between two pictures.
// Sound needs a new tap after a reload, so while sound is on it waits for a quiet moment.
let running = '', newest = '', touched = 0, returned = 0, looking = false;
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => touched = Date.now(), true);
const PARTS = [location.pathname, 'css/app.css', 'js/app.js', 'data/aircraft.json', 'data/media.json'];

async function fingerprint(get) {
  const texts = await Promise.all(PARTS.map(async f => { const r = await get(f); if (!r?.ok) throw Error(f); return r.text() }));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texts.join('\0')));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const online = () => fingerprint(f => fetch(f, {cache: 'no-store'}));

async function lookForUpdate() {
  if (!running || looking || newest) return;
  looking = true;
  try {
    const found = await online();
    if (found !== running && found !== sessionStorage.getItem('wings-tried')) {
      // Look twice, in case the new version is still being put online.
      await new Promise(ok => setTimeout(ok, 20000));
      if (await online() === found) newest = found;
    }
  } catch {} // no internet: try again later
  looking = false;
}

function goodTimeToUpdate() {
  if (!newest || paused || Date.now() - touched < 30000) return false;
  const hour = new Date().getHours();
  return ctx?.state !== 'running' || settings.sound !== 'on' || (hour >= 2 && hour < 5)
    || (returned > touched && Date.now() - returned < 120000);
}

function update() {
  if (show.classList.contains('leaving')) return;
  try {
    sessionStorage.setItem('wings-tried', newest); // never reload twice for the same version
    sessionStorage.setItem('wings-next', queue[at + 1]?.src || '');
  } catch { newest = ''; return step(1) }
  soundOff(); show.classList.add('leaving');
  setTimeout(() => location.reload(), 700);
}

function carryOn() { // after an update, go on with the picture that was next
  let src; try { src = sessionStorage.getItem('wings-next'); sessionStorage.removeItem('wings-next') } catch {}
  const i = src ? queue.findIndex(m => m.src === src) : -1;
  if (i < 0) return;
  if (settings.order === 'time') at = i - 1; else queue.unshift(...queue.splice(i, 1));
}

async function watchForUpdates() {
  if (!('serviceWorker' in navigator) || !('caches' in window) || !crypto.subtle) return;
  const worker = await navigator.serviceWorker.ready, shell = await caches.open('wings-shell');
  await new Promise(ok => setTimeout(ok, 5000)); // let the saved copy of this version settle
  running = await fingerprint(f => shell.match(f)).catch(online).catch(() => '');
  const date = Date.parse((await shell.match('js/app.js'))?.headers.get('last-modified'));
  if (date) $('version').textContent = `The app updates itself when it is online. This version is from ${new Date(date).toLocaleDateString(undefined, {day: 'numeric', month: 'long', year: 'numeric'})}.`;
  lookForUpdate();
  setInterval(() => { lookForUpdate(); worker.update().catch(() => {}) }, 10 * 60000);
}
addEventListener('online', lookForUpdate);

(async () => {
  try {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f); return r.json() };
    const [a, m] = await Promise.all([get('data/aircraft.json'), get('data/media.json')]);
    byId = Object.fromEntries(a.map(x => [x.id, x]));
    media = m.filter(x => byId[x.aircraft]);
    loud = new Set(media.filter(x => x.audio).map(x => x.aircraft));
    craft = a.filter(x => media.some(y => y.aircraft === x.id)).sort((x, y) => x.year - y.year);
  } catch { $('message').textContent = 'The show could not start. Check the internet connection, then open it again.'; return }
  if (!media.length) { $('message').textContent = 'There are no photos in the show yet.'; return }
  buildQueue(); carryOn(); step(1); drawMute(); hint(); drawCredits(); stayAwake(); offline(); watchForUpdates();
})();
}
