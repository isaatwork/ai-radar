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

const state = { data: null, window: localStorage.getItem('window') || 'day', tag: 'all', q: '' };

// "New" = not seen on a previous visit. The snapshot is taken once per page load.
const seenBefore = new Set(JSON.parse(localStorage.getItem('seenIds') || '[]'));
const firstVisit = seenBefore.size === 0;

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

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

function visibleCards() {
  const cutoff = Date.now() - (state.window === 'day' ? DAY : 7 * DAY);
  const q = state.q.trim().toLowerCase();
  return (state.data?.cards || []).filter(
    (c) =>
      c.createdAt >= cutoff &&
      (state.tag === 'all' || c.tag === state.tag) &&
      (!q || [c.title, c.who, c.problem, c.idea, c.author].join(' ').toLowerCase().includes(q)),
  );
}

function renderFilters() {
  const cutoff = Date.now() - (state.window === 'day' ? DAY : 7 * DAY);
  const inWindow = (state.data?.cards || []).filter((c) => c.createdAt >= cutoff);
  $('#filters').replaceChildren(
    ...TAGS.map(([tag, label]) => {
      const b = document.createElement('button');
      b.dataset.tag = tag;
      b.setAttribute('aria-pressed', String(state.tag === tag));
      const n = tag === 'all' ? inWindow.length : inWindow.filter((c) => c.tag === tag).length;
      b.innerHTML = `${tag === 'all' ? '' : '<span class="dot"></span>'}<span></span><span class="n">${n}</span>`;
      b.children[tag === 'all' ? 0 : 1].textContent = label;
      b.onclick = () => {
        state.tag = tag;
        render();
      };
      return b;
    }),
  );
}

function renderList() {
  const cards = visibleCards();
  const tpl = $('#row');
  const rows = cards.map((c) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    li.dataset.tag = c.tag;
    li.id = `item-${encodeURIComponent(c.id)}`;
    li.querySelector('.tag').textContent = c.tag;
    li.querySelector('.src').textContent = c.lab ? `${c.lab} blog` : c.sources?.length > 1 ? c.sources.join(' + ') : c.source;
    li.querySelector('.when').textContent = c.source?.startsWith('HF') ? '' : ago(c.createdAt);
    li.querySelector('.score').textContent = scoreLabel(c);
    const a = li.querySelector('.title');
    a.textContent = `${c.emoji ? c.emoji + ' ' : ''}${c.title}`;
    a.href = safeUrl(c.url) || '#';
    if (!firstVisit && !seenBefore.has(c.id)) li.querySelector('.new').hidden = false;
    li.querySelector('.problem').textContent = c.problem || 'No description from the source.';
    li.querySelector('.who dd').textContent = c.who || 'Unknown';
    if (c.idea) li.querySelector('.idea dd').textContent = c.idea;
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
          ? 'Nothing new in the last 24 hours yet. Switch to "Last 7 days" to see the week.'
          : 'No items yet. Press Refresh to fetch the sources.';
  }
}

function renderIdeas() {
  const box = $('#ideas');
  const { ideas = [], ai = {}, cards = [] } = state.data || {};
  if (!ideas.length) {
    const msg = document.createElement('p');
    msg.className = 'ideas-empty';
    if (!ai.hasKey) {
      msg.innerHTML =
        'Ideas appear here once Gemini is connected. Get a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>, open the <code>.env</code> file in the AI Radar folder with Notepad, paste the key right after <code>GEMINI_API_KEY=</code>, save, and restart AI Radar.';
    } else if (ai.state === 'working') {
      msg.textContent = `Reading today's feed to pick ideas: ${ai.done} of ${ai.total} items summarised.`;
    } else {
      msg.textContent = ai.message || 'Ideas will appear after the next refresh.';
    }
    box.replaceChildren(msg);
    return;
  }
  const byId = new Map(cards.map((c) => [c.id, c]));
  box.replaceChildren(
    ...ideas.map((idea) => {
      const art = document.createElement('article');
      art.className = 'idea-card';
      art.innerHTML = '<h3></h3><p class="pitch"></p><dl><div><dt>Why now</dt><dd class="why"></dd></div><div><dt>Start this weekend</dt><dd class="first"></dd></div></dl><p class="based"></p>';
      art.querySelector('h3').textContent = idea.title;
      art.querySelector('.pitch').textContent = idea.pitch;
      art.querySelector('.why').textContent = idea.whyNow;
      art.querySelector('.first').textContent = idea.firstStep;
      const based = art.querySelector('.based');
      const refs = (idea.basedOn || []).map((id) => byId.get(id)).filter(Boolean);
      if (refs.length) {
        based.append('Built on: ');
        refs.forEach((c, i) => {
          const a = document.createElement('a');
          a.textContent = c.title;
          a.href = `#item-${encodeURIComponent(c.id)}`;
          a.onclick = (e) => {
            e.preventDefault();
            state.tag = 'all';
            state.window = 'week';
            state.q = '';
            $('#search').value = '';
            render();
            document.getElementById(`item-${encodeURIComponent(c.id)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          };
          based.append(a, i < refs.length - 1 ? ', ' : '');
        });
      } else based.remove();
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
  if (d.ai.state === 'working') parts.push(`Gemini is writing cards (${d.ai.done}/${d.ai.total})`);
  if (d.ai.model && d.ai.state !== 'working') parts.push(`cards by ${d.ai.model}`);
  if (d.ai.state === 'error' || (!d.ai.hasKey && d.ai.message)) {
    s.classList.add('warn');
    parts.push(d.ai.message);
  }
  s.textContent = parts.map((p) => p.replace(/\.$/, '')).join('. ') + '.';
}

function renderHealth() {
  $('#health').replaceChildren(
    ...(state.data?.health || []).map((h) => {
      const span = document.createElement('span');
      if (!h.ok) span.className = 'down';
      span.innerHTML = '<i></i>';
      span.append(h.ok ? `${h.source}: ${h.count}` : `${h.source}: unavailable (${h.error})`);
      return span;
    }),
  );
}

function render() {
  document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.window === state.window)));
  $('#refresh').disabled = Boolean(state.data?.refreshing);
  renderStatus();
  renderIdeas();
  renderFilters();
  renderList();
  renderHealth();
}

let pollTimer;
async function load(refresh = false) {
  clearTimeout(pollTimer);
  try {
    const res = await fetch(`/api/digest${refresh ? '?refresh=1' : ''}`);
    if (!res.ok) throw new Error(`Server answered ${res.status}`);
    state.data = await res.json();
  } catch (e) {
    $('#status').textContent = `Could not reach the AI Radar server (${e.message}). Is "npm start" still running?`;
    $('#status').classList.add('warn');
    return;
  }
  // Remember everything we've now shown, for next visit's "new" badges.
  const ids = new Set([...seenBefore, ...state.data.cards.map((c) => c.id)]);
  localStorage.setItem('seenIds', JSON.stringify([...ids].slice(-1500)));
  render();
  if (state.data.refreshing || state.data.ai.state === 'working') pollTimer = setTimeout(() => load(), 4000);
}

// ---- wire up ----
$('#date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
document.querySelectorAll('.seg button').forEach((b) =>
  b.addEventListener('click', () => {
    state.window = b.dataset.window;
    localStorage.setItem('window', state.window);
    render();
  }),
);
$('#search').addEventListener('input', (e) => {
  state.q = e.target.value;
  renderList();
});
$('#refresh').addEventListener('click', () => {
  $('#refresh').disabled = true;
  load(true);
});
$('#list').innerHTML = '<li class="skel"></li>'.repeat(5);
renderStatus();
load();
