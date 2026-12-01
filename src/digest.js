import { fetchAll } from './sources/index.js';
import { dedupe, rankItems, DAY } from './util.js';
import { loadCache, saveCache } from './cache.js';
import * as ai from './ai.js';

export const STALE_MS = 3 * 60 * 60 * 1000;
const MAX_ITEMS = 150;

const SOURCE_TAG = {
  GitHub: 'Open-source',
  'HF Models': 'Model/Feature',
  'Lab blogs': 'Model/Feature',
  'Product Hunt': 'Startup',
  'HF Spaces': 'Tool',
  'Show HN': 'Tool',
  'Hacker News': 'Discussion',
};

/** Card built only from the source's own data, used until (or instead of) Gemini. */
export function fallbackCard(item) {
  return {
    ...item,
    tag: SOURCE_TAG[item.source] || 'Discussion',
    problem: item.description || item.hint || '',
    who: item.author ? `${item.author}` : item.source,
    idea: null,
    tryIt: null,
    summarized: false,
  };
}

/** Attach cached Gemini fields to items; items without a summary keep the fallback. */
export function mergeCards(items, cards) {
  return items.map((it) => {
    const c = cards[it.id] ?? (cards instanceof Map ? cards.get(it.id) : undefined);
    return c ? { ...it, tag: c.tag, problem: c.problem, who: c.who, idea: c.idea, tryIt: c.tryIt, summarized: true } : fallbackCard(it);
  });
}

/** Items that have no cached summary yet. */
export function needsSummary(items, cards) {
  return items.filter((it) => !cards[it.id]);
}

// ---- runtime state ---------------------------------------------------------
let cache = null;
let building = null;
const ai_ = { state: 'off', done: 0, total: 0, message: '' };
let summarizing = null;

async function ensureCache() {
  cache ??= await loadCache();
  return cache;
}

async function build() {
  const now = Date.now();
  const { items, health } = await fetchAll(now - 7 * DAY);
  const ranked = rankItems(dedupe(items), now).slice(0, MAX_ITEMS);
  cache.digest = { generatedAt: now, health, items: ranked };
  await saveCache(cache);
  startSummaries();
}

/** Summarise new items in the background (batches, one call at a time), then refresh Top 3 ideas. */
function startSummaries() {
  if (summarizing) return;
  if (!ai.hasKey()) {
    Object.assign(ai_, { state: 'off', message: 'No GEMINI_API_KEY in .env: showing source descriptions.' });
    return;
  }
  summarizing = (async () => {
    const todo = needsSummary(cache.digest.items, cache.cards);
    Object.assign(ai_, { state: 'working', done: 0, total: todo.length, message: '' });
    let added = 0;
    try {
      for (let i = 0; i < todo.length; i += ai.BATCH) {
        const batch = todo.slice(i, i + ai.BATCH);
        const map = await ai.summarizeBatch(batch);
        for (const [id, fields] of map) cache.cards[id] = { ...fields, at: Date.now() };
        added += map.size;
        ai_.done = Math.min(todo.length, i + batch.length);
        await saveCache(cache);
        // Small gap between calls keeps us under the free tier's per-minute limit.
        if (i + ai.BATCH < todo.length) await new Promise((r) => setTimeout(r, 2500));
      }
      const day = new Date().toDateString();
      const ideasStale = !cache.ideas || added > 0 || new Date(cache.ideas.at).toDateString() !== day;
      if (ideasStale) {
        const cards = mergeCards(cache.digest.items, cache.cards).filter((c) => c.summarized);
        if (cards.length) {
          cache.ideas = { at: Date.now(), list: await ai.topIdeas(cards) };
          await saveCache(cache);
        }
      }
      Object.assign(ai_, { state: 'done', message: '' });
    } catch (e) {
      const msg = String(e?.message || e);
      const quota = /(429|RESOURCE_EXHAUSTED|quota)/i.test(msg);
      Object.assign(ai_, {
        state: 'error',
        message: quota ? 'Gemini free limit reached for now; the rest will be summarised on the next refresh.' : `Gemini error: ${msg.slice(0, 200)}`,
      });
      console.error('[ai]', msg);
    } finally {
      summarizing = null;
    }
  })();
}

function view() {
  const d = cache.digest;
  return {
    generatedAt: d?.generatedAt || null,
    health: d?.health || [],
    cards: d ? mergeCards(d.items, cache.cards) : [],
    ideas: cache.ideas?.list || [],
    ai: { ...ai_, model: ai.activeModel, hasKey: ai.hasKey() },
    refreshing: Boolean(building),
  };
}

/** For the static site build: fetch, summarise everything, pick ideas, then return the finished view. */
export async function buildStatic() {
  await ensureCache();
  await build();
  if (summarizing) await summarizing;
  if (ai_.state === 'error') console.warn('[ai]', ai_.message);
  return view();
}

/** Main entry for the server. Waits for sources only on the very first load; AI runs in the background. */
export async function getDigest({ refresh = false } = {}) {
  await ensureCache();
  const stale = !cache.digest || Date.now() - cache.digest.generatedAt > STALE_MS;
  if ((refresh || stale) && !building) {
    building = build()
      .catch((e) => console.error('[build]', e))
      .finally(() => (building = null));
  }
  if (!cache.digest && building) await building;
  else if (cache.digest && !summarizing && ai.hasKey() && needsSummary(cache.digest.items, cache.cards).length && ai_.state !== 'error') startSummaries();
  return view();
}
