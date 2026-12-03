const $ = (s) => document.querySelector(s);
const TAGS = [
  ['all', 'Everything'],
  ['Tool', 'Tools to try'],
  ['Startup', 'Startups'],
  ['Model/Feature', 'Models & features'],
  ['Open-source', 'Open source'],
  ['Discussion', 'Discussions'],
];
const DAY = 864e5;
// On localhost the Node server is live; on GitHub Pages we read the digest built every few hours.
const STATIC = !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);

const state = {
  data: null,
  window: localStorage.getItem('window') || 'day',
  view: localStorage.getItem('view') || (matchMedia('(min-width: 1000px)').matches ? 'list' : 'swipe'),
  tag: 'all',
  q: '',
};

// "New" = not seen on a previous visit. The snapshot is taken once per page load.
const seenBefore = new Set(JSON.parse(localStorage.getItem('seenIds') || '[]'));
let firstVisit = seenBefore.size === 0;
const isNew = (c) => !firstVisit && !seenBefore.has(c.id);

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function ago(ts) {
  const h = Math.round((Date.now() - ts) / 36e5);
  if (h < 1) return 'just now';
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function scoreLabel(c) {
  if (c.source === 'GitHub') return `${c.score.toLocaleString()} stars`;
  if (c.source === 'Hacker News' || c.source === 'Show HN') return `${c.score} points${c.comments ? `, ${c.comments} comments` : ''}`;
  if (c.source?.startsWith('HF')) return 'trending now';
  return '';
}
const srcLabel = (c) => (c.lab ? `${c.lab} blog` : c.sources?.length > 1 ? c.sources.join(' + ') : c.source);
const whenLabel = (c) => (c.source?.startsWith('HF') ? '' : ago(c.createdAt));

function inWindow() {
  const cutoff = Date.now() - (state.window === 'day' ? DAY : 7 * DAY);
  return (state.data?.cards || []).filter((c) => c.createdAt >= cutoff);
}

function visibleCards() {
  const q = state.q.trim().toLowerCase();
  return inWindow().filter(
    (c) =>
      (state.tag === 'all' || c.tag === state.tag) &&
      (!q || [c.title, c.who, c.problem, c.idea, c.author].join(' ').toLowerCase().includes(q)),
  );
}

function keyNotice() {
  const d = state.data;
  if (!d || STATIC || d.ai?.hasKey) return null;
  const p = el('p', 'notice');
  p.innerHTML =
    'AI cards are off. Get a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, paste it after <code>GEMINI_API_KEY=</code> in the <code>.env</code> file, and restart AI Radar.';
  return p;
}

// ---------------------------------------------------------------- filters
function renderFilters() {
  const pool = inWindow();
  $('#filters').replaceChildren(
    ...TAGS.map(([tag, label]) => {
      const b = el('button');
      b.dataset.tag = tag;
      b.setAttribute('aria-pressed', String(state.tag === tag));
      if (tag !== 'all') b.append(el('span', 'dot'));
      b.append(el('span', null, label), el('span', 'n', String(tag === 'all' ? pool.length : pool.filter((c) => c.tag === tag).length)));
      b.onclick = () => {
        state.tag = tag;
        render(true);
      };
      return b;
    }),
  );
}

// ---------------------------------------------------------------- swipe reel
function coverSlide(cards) {
  const s = el('section', 'slide cover');
  const sheet = el('article', 'sheet');
  sheet.append(
    el('p', 'kicker', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })),
    el('h2', null, state.window === 'day' ? 'Today in AI' : 'This week in AI'),
  );
  const notice = keyNotice();
  if (notice) sheet.append(notice);
  const ul = el('ul');
  for (const [tag, label] of TAGS.slice(1)) {
    const n = cards.filter((c) => c.tag === tag).length;
    if (!n) continue;
    const li = el('li');
    li.dataset.tag = tag;
    li.append(el('b', null, String(n)), el('i'), el('span', null, label));
    ul.append(li);
  }
  const newCount = cards.filter(isNew).length;
  sheet.append(ul);
  if (state.data?.generatedAt) sheet.append(el('p', 'updated', `Updated ${ago(state.data.generatedAt)}${newCount ? `, ${newCount} new since your last visit` : ''}.`));
  if (STATIC && Date.now() - state.data.generatedAt > 9 * 36e5) {
    sheet.append(el('p', 'notice late', 'Updates are running late, or you are offline. This is the last feed that came through.'));
  }
  const hint = el('div', 'hint');
  hint.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6"/></svg>';
  hint.append(state.data?.ideas?.length ? 'Swipe up for 3 ideas you could build' : 'Swipe up to start');
  sheet.append(hint);
  s.append(sheet);
  return s;
}

function ideaSlide(idea, i, total, byId) {
  const s = el('section', 'slide idea-s');
  const sheet = el('article', 'sheet');
  const h = el('h2');
  h.append(el('span', null, idea.title));
  const dl = el('dl');
  for (const [k, v] of [['Why now', idea.whyNow], ['Start this weekend', idea.firstStep]]) {
    const d = el('div');
    d.append(el('dt', null, k), el('dd', null, v));
    dl.append(d);
  }
  sheet.append(el('p', 'count', `Idea ${i + 1} of ${total}`), h, el('p', 'pitch', idea.pitch), dl);
  const refs = (idea.basedOn || []).map((id) => byId.get(id)).filter(Boolean);
  if (refs.length) {
    const based = el('div', 'based', 'Built on');
    for (const c of refs) {
      const b = el('button', null, c.title);
      b.onclick = () => jumpTo(c.id);
      based.append(b);
    }
    sheet.append(based);
  }
  s.append(sheet);
  return s;
}

function itemSlide(c, tpl) {
  const s = tpl.content.firstElementChild.cloneNode(true);
  s.dataset.tag = c.tag;
  s.dataset.id = c.id;
  s.querySelector('.tag').textContent = c.tag;
  s.querySelector('.src').textContent = srcLabel(c);
  s.querySelector('.when').textContent = whenLabel(c);
  if (isNew(c)) s.querySelector('.new').hidden = false;
  const a = el('a', null, `${c.emoji ? c.emoji + ' ' : ''}${c.title}`);
  a.href = safeUrl(c.url) || '#';
  a.target = '_blank';
  a.rel = 'noopener';
  s.querySelector('.s-title').append(a);
  s.querySelector('.s-problem').textContent = c.problem || 'No description from the source.';
  s.querySelector('.who dd').textContent = c.who || 'Unknown';
  if (c.idea) s.querySelector('.idea dd').append(el('span', null, c.idea));
  else s.querySelector('.s-facts .idea').remove();
  const tryA = s.querySelector('.try');
  const tryUrl = safeUrl(c.tryUrl);
  if (tryUrl && c.tag !== 'Discussion') {
    tryA.href = tryUrl;
    if (c.tryIt) tryA.append(el('small', null, c.tryIt));
  } else if (safeUrl(c.url)) {
    tryA.href = c.url;
    tryA.firstChild.textContent = 'Read it';
  } else tryA.remove();
  const d = s.querySelector('.discuss');
  const du = safeUrl(c.discussUrl);
  if (du && du !== tryA.href && du !== a.href) d.href = du;
  else d.remove();
  s.querySelector('.score').textContent = scoreLabel(c);
  return s;
}

function endSlide(count) {
  const s = el('section', 'slide end');
  const sheet = el('article', 'sheet');
  sheet.append(el('h2', null, "You're caught up"), el('p', null, `That's all ${count} from ${state.window === 'day' ? 'the last 24 hours' : 'the last 7 days'}.`));
  if (state.window === 'day') {
    const b = el('button', 'btn', 'See the whole week');
    b.onclick = () => setWindow('week');
    sheet.append(b);
  } else {
    const b = el('button', 'btn', 'Back to the top');
    b.onclick = () => $('#reel').scrollTo({ top: 0, behavior: 'smooth' });
    sheet.append(b);
  }
  s.append(sheet);
  return s;
}

let observer;
function renderReel(resetScroll) {
  const reel = $('#reel');
  const cards = visibleCards();
  const all = inWindow();
  const byId = new Map((state.data?.cards || []).map((c) => [c.id, c]));
  const slides = [coverSlide(all)];
  const ideas = state.data?.ideas || [];
  if (state.tag === 'all') ideas.forEach((idea, i) => slides.push(ideaSlide(idea, i, ideas.length, byId)));
  const tpl = $('#slide');
  for (const c of cards) slides.push(itemSlide(c, tpl));
  slides.push(endSlide(cards.length));
  const prevTop = reel.scrollTop;
  reel.replaceChildren(...slides);
  reel.scrollTop = resetScroll ? 0 : prevTop;

  fitSheets();
  observer?.disconnect();
  const total = slides.length;
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('seen');
        $('#progress').textContent = `${slides.indexOf(e.target) + 1} / ${total}`;
      }
    },
    { root: reel, threshold: 0.6 },
  );
  slides.forEach((sl) => observer.observe(sl));
}

/** Shrink text on any card that still doesn't fit the screen (short phones, long titles). */
function fitSheets() {
  document.querySelectorAll('#reel .sheet').forEach((s) => {
    s.classList.remove('tight', 'tighter');
    if (s.scrollHeight > s.clientHeight + 1) s.classList.add('tight');
    if (s.scrollHeight > s.clientHeight + 1) s.classList.add('tighter');
  });
}

function jumpTo(id) {
  let target = $(`#reel .slide[data-id="${CSS.escape(id)}"]`);
  if (!target) {
    state.tag = 'all';
    state.window = 'week';
    render(false);
    target = $(`#reel .slide[data-id="${CSS.escape(id)}"]`);
  }
  target?.scrollIntoView({ behavior: 'smooth' });
}

// ---------------------------------------------------------------- list view
function renderList() {
  const cards = visibleCards();
  const tpl = $('#row');
  const rows = cards.map((c) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.dataset.tag = c.tag;
    li.id = `item-${encodeURIComponent(c.id)}`;
    li.querySelector('.tag').textContent = c.tag;
    li.querySelector('.src').textContent = srcLabel(c);
    li.querySelector('.when').textContent = whenLabel(c);
    li.querySelector('.score').textContent = scoreLabel(c);
    const a = li.querySelector('.title');
    a.textContent = `${c.emoji ? c.emoji + ' ' : ''}${c.title}`;
    a.href = safeUrl(c.url) || '#';
    if (isNew(c)) li.querySelector('.new').hidden = false;
    li.querySelector('.problem').textContent = c.problem || 'No description from the source.';
    li.querySelector('.who dd').textContent = c.who || 'Unknown';
    if (c.idea) li.querySelector('.idea dd').append(el('span', null, c.idea));
    else li.querySelector('.facts .idea').remove();
    const tryA = li.querySelector('.try');
    const tryUrl = safeUrl(c.tryUrl);
    if (tryUrl && c.tag !== 'Discussion') tryA.href = tryUrl;
    else tryA.remove();
    li.querySelector('.try-note').textContent = c.tryIt || '';
    const d = li.querySelector('.discuss');
    const du = safeUrl(c.discussUrl);
    if (du && du !== tryUrl && du !== a.href) d.href = du;
    else d.remove();
    return li;
  });
  $('#list').replaceChildren(...rows);
  $('#list').hidden = rows.length === 0;
  const empty = $('#empty');
  empty.hidden = rows.length > 0 || !state.data;
  if (!rows.length && state.data) {
    empty.textContent =
      state.q || state.tag !== 'all'
        ? 'Nothing matches this filter. Try "Everything" or clear the search.'
        : state.window === 'day'
          ? 'Nothing new in the last 24 hours yet. Switch to "7 days" to see the week.'
          : 'No items yet. Press Refresh to fetch the sources.';
  }
}

function renderIdeas() {
  const box = $('#ideas');
  const { ideas = [], ai = {}, cards = [] } = state.data || {};
  if (!ideas.length) {
    const msg = keyNotice() || el('p', null, ai.state === 'working' ? `Reading the feed to pick ideas: ${ai.done} of ${ai.total} items done.` : ai.message || 'Ideas will appear after the next refresh.');
    msg.classList.add('ideas-empty');
    box.replaceChildren(msg);
    return;
  }
  const byId = new Map(cards.map((c) => [c.id, c]));
  box.replaceChildren(
    ...ideas.map((idea) => {
      const art = el('article', 'idea-card');
      const dl = el('dl');
      for (const [k, v] of [['Why now', idea.whyNow], ['Start this weekend', idea.firstStep]]) {
        const d = el('div');
        d.append(el('dt', null, k), el('dd', null, v));
        dl.append(d);
      }
      art.append(el('h3', null, idea.title), el('p', 'pitch', idea.pitch), dl);
      const refs = (idea.basedOn || []).map((id) => byId.get(id)).filter(Boolean);
      if (refs.length) {
        const based = el('div', 'based', 'Built on');
        for (const c of refs) {
          const b = el('button', null, c.title);
          b.onclick = () => {
            state.tag = 'all';
            state.window = 'week';
            state.q = '';
            $('#search').value = '';
            render(false);
            document.getElementById(`item-${encodeURIComponent(c.id)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          };
          based.append(b);
        }
        art.append(based);
      }
      return art;
    }),
  );
}

function renderStatus() {
  const s = $('#status');
  const d = state.data;
  s.classList.remove('warn');
  if (!d) return (s.textContent = 'Scanning sources…');
  const parts = [];
  if (d.generatedAt) parts.push(`Updated ${ago(d.generatedAt)}`);
  if (d.refreshing) parts.push('fetching fresh items');
  if (d.ai?.state === 'working') parts.push(`Gemini is writing cards (${d.ai.done}/${d.ai.total})`);
  if (d.ai?.state === 'error' || d.ai?.state === 'partial') {
    s.classList.add('warn');
    parts.push(d.ai.message);
  }
  s.textContent = parts.length ? parts.map((p) => p.replace(/\.$/, '')).join('. ') + '.' : '';
}

function renderHealth() {
  $('#health').replaceChildren(
    ...(state.data?.health || []).map((h) => {
      const span = el('span', h.ok ? '' : 'down');
      span.append(el('i'), h.ok ? `${h.source}: ${h.count}` : `${h.source}: unavailable (${h.error})`);
      return span;
    }),
  );
}

// ---------------------------------------------------------------- shell
function measureBar() {
  document.documentElement.style.setProperty('--bar-h', `${$('#bar').offsetHeight}px`);
}

function render(resetScroll = false) {
  document.body.dataset.view = state.view;
  $('#reel').hidden = state.view !== 'swipe';
  $('#ledger').hidden = state.view !== 'list';
  $('#viewToggle').textContent = state.view === 'swipe' ? 'List' : 'Swipe';
  $('#viewToggle').setAttribute('aria-label', state.view === 'swipe' ? 'Switch to list view' : 'Switch to swipe view');
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.window === state.window)));
  $('#refresh').disabled = Boolean(state.data?.refreshing);
  renderFilters();
  measureBar();
  if (!state.data) return; // skeleton stays until the feed arrives
  if (state.view === 'swipe') renderReel(resetScroll);
  else {
    renderStatus();
    renderIdeas();
    renderList();
    renderHealth();
  }
}

function setWindow(w) {
  state.window = w;
  localStorage.setItem('window', w);
  render(true);
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), 4500);
}

let pollTimer;
let lastLoad = 0;
/** refresh: the person pressed Refresh. quiet: the app was reopened, so only redraw if there is a newer feed. */
async function load({ refresh = false, quiet = false } = {}) {
  clearTimeout(pollTimer);
  lastLoad = Date.now();
  const url = STATIC ? `digest.json?t=${Date.now()}` : `api/digest${refresh ? '?refresh=1' : ''}`;
  const old = state.data;
  let next;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    next = await res.json();
  } catch (e) {
    $('#refresh').disabled = false;
    if (old) {
      // Keep what is on screen; a failed update should never take the feed away.
      if (!quiet) toast('No connection. Showing the feed you already have.');
      lastLoad = 0; // try again the next time the app is opened
      return;
    }
    const msg = STATIC ? `Could not load the feed (${e.message}). Check your connection and press Refresh.` : `Could not reach the AI Radar server (${e.message}). Is it still running?`;
    const p = el('p', 'notice', msg);
    if (state.view === 'swipe') {
      const s = el('section', 'slide');
      const sheet = el('article', 'sheet');
      sheet.append(p);
      s.append(sheet);
      $('#reel').replaceChildren(s);
    } else $('#status').replaceChildren(p);
    return;
  }
  const newer = Boolean(old) && next.generatedAt > old.generatedAt;
  if (STATIC && old && !newer) {
    $('#refresh').disabled = false;
    if (refresh) toast(`You have the latest feed, updated ${ago(old.generatedAt)}. A new one comes about every 3 hours.`);
    return;
  }
  if (newer) {
    // Everything from the previous feed now counts as seen, so "new" marks only what just arrived.
    old.cards.forEach((c) => seenBefore.add(c.id));
    firstVisit = false;
    state.window = localStorage.getItem('window') || 'day'; // undo the automatic switch to the week below
    $('#toast').hidden = true;
  }
  state.data = next;
  const ids = new Set([...seenBefore, ...next.cards.map((c) => c.id)]);
  localStorage.setItem('seenIds', JSON.stringify([...ids].slice(-1500)));
  // Never open on an empty day: show the week instead (the saved choice stays as it was).
  if (state.window === 'day' && !inWindow().length) state.window = 'week';
  render(refresh || newer);
  if (!STATIC && (next.refreshing || next.ai?.state === 'working')) pollTimer = setTimeout(() => load(), 4000);
}

// iPhones bring a home-screen app back from memory without reloading it, so check for a newer feed on return.
function onReturn() {
  if (document.visibilityState === 'visible' && Date.now() - lastLoad > 10 * 60e3) load({ quiet: true });
}

// ---------------------------------------------------------------- wire up
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => setWindow(b.dataset.window)));
$('#viewToggle').addEventListener('click', () => {
  state.view = state.view === 'swipe' ? 'list' : 'swipe';
  localStorage.setItem('view', state.view);
  render(true);
});
$('#search').addEventListener('input', (e) => {
  state.q = e.target.value;
  renderList();
});
$('#refresh').addEventListener('click', () => {
  $('#refresh').disabled = true;
  load({ refresh: true });
});
// Keyboard on desktop: arrows / j k / space move one card.
document.addEventListener('keydown', (e) => {
  if (state.view !== 'swipe' || e.target.closest('input, textarea')) return;
  const dir = { ArrowDown: 1, j: 1, PageDown: 1, ' ': 1, ArrowUp: -1, k: -1, PageUp: -1 }[e.key];
  if (!dir) return;
  e.preventDefault();
  const reel = $('#reel');
  reel.scrollBy({ top: dir * reel.clientHeight, behavior: 'smooth' });
});
let resizeT;
addEventListener('resize', () => {
  measureBar();
  clearTimeout(resizeT);
  resizeT = setTimeout(fitSheets, 150);
});
document.fonts?.ready.then(fitSheets);
document.fonts?.addEventListener?.('loadingdone', () => {
  measureBar();
  fitSheets();
});
document.addEventListener('visibilitychange', onReturn);
addEventListener('pageshow', (e) => e.persisted && onReturn());
if (STATIC && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const skel = el('section', 'slide');
skel.append(el('div', 'skel-sheet'));
$('#reel').replaceChildren(skel);
render(true);
load();
