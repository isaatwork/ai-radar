import { fetchHN } from './hn.js';
import { fetchProductHunt } from './producthunt.js';
import { fetchGitHub } from './github.js';
import { fetchHuggingFace } from './huggingface.js';
import { fetchBlogs } from './blogs.js';

export const SOURCES = {
  'Hacker News': fetchHN,
  'Product Hunt': fetchProductHunt,
  GitHub: fetchGitHub,
  'Hugging Face': fetchHuggingFace,
  'Lab blogs': fetchBlogs,
};

/** Run every source in parallel; a failing source is reported in `health`, never thrown. */
export async function fetchAll(since, sources = SOURCES) {
  const names = Object.keys(sources);
  const results = await Promise.allSettled(names.map((n) => sources[n](since)));
  const items = [];
  const health = results.map((r, i) => {
    if (r.status === 'fulfilled') {
      items.push(...r.value);
      return { source: names[i], ok: true, count: r.value.length };
    }
    return { source: names[i], ok: false, count: 0, error: String(r.reason?.message || r.reason) };
  });
  return { items, health };
}
