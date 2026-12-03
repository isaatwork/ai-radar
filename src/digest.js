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

/**
 * Summarise items batch by batch. A failed batch is skipped so the others still get cards;
 * we stop early only when the free limit is used up or two batches in a row fail.
 */
export async function summarizeAll(todo, { summarize = ai.summarizeBatch, onBatch = async () => {}, pause = 2500 } = {}) {
  const out = { added: 0, error: null, stopped: false };
  let failsInARow = 0;
  for (let i = 0; i < todo.length; i += ai.BATCH) {
    const batch = todo.slice(i, i + ai.BATCH);
    try {
      const map = await summarize(batch);
      out.added += map.size;
      failsInARow = 0;
      await onBatch(map, Math.min(todo.length, i + batch.length));
    } catch (e) {
      out.error = String(e?.message || e);
      console.error('[ai] batch skipped:', out.error.slice(0, 200));
      if (ai.isQuota(out.error) || ++failsInARow >= 2) {
        out.stopped = true;
        break;
      }
    }
    // Small gap between calls keeps us under the free tier's per-minute limit.
    if (i + ai.BATCH < todo.length) await new Promise((r) => setTimeout(r, pause));
  }
  return out;
}

/** Summarise new items in the background, then pick the day's Top 3 ideas. */
function startSummaries() {
  if (summarizing) return;
  if (!ai.hasKey()) {
    Object.assign(ai_, { state: 'off', message: 'No GEMINI_API_KEY in .env: showing source descriptions.' });
    return;
  }
  summarizing = (async () => {
    const todo = needsSummary(cache.digest.items, cache.cards);
    Object.assign(ai_, { state: 'working', done: 0, total: todo.length, message: '' });
    try {
      const res = await summarizeAll(todo, {
        onBatch: async (map, done) => {
          for (const [id, fields] of map) cache.cards[id] = { ...fields, at: Date.now() };
          ai_.done = done;
          await saveCache(cache);
        },
      });
      let error = res.error;
      // New ideas once a day, so "today's 3 ideas" don't change with every update.
      const today = cache.ideas?.list?.length && new Date(cache.ideas.at).toDateString() === new Date().toDateString();
      if (!today && !res.stopped) {
        const cards = mergeCards(cache.digest.items, cache.cards).filter((c) => c.summarized);
        if (cards.length) {
          try {
            const list = await ai.topIdeas(cards);
            if (list.length) cache.ideas = { at: Date.now(), list };
            await saveCache(cache);
          } catch (e) {
            error = String(e?.message || e);
          }
        }
      }
      const left = needsSummary(cache.digest.items, cache.cards).length;
      if (!error) Object.assign(ai_, { state: 'done', message: '' });
      else {
        const why = ai.isQuota(error) ? 'Gemini free limit reached for now' : 'Gemini was busy';
        Object.assign(ai_, {
          state: 'partial',
          message: `${why}: ${left} items still show their source text. The next update tries again.`,
        });
        console.error('[ai]', error.slice(0, 300));
      }
    } catch (e) {
      const msg = String(e?.message || e);
      Object.assign(ai_, { state: 'error', message: `Could not write AI cards: ${msg.slice(0, 200)}` });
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
  if (ai_.state !== 'done') console.warn(`::warning::AI cards ${ai_.state}: ${ai_.message}`);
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
  else if (cache.digest && !summarizing && ai.hasKey() && ai_.state === 'off' && needsSummary(cache.digest.items, cache.cards).length) startSummaries();
  return view();
}
