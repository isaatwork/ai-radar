import { get, normUrl } from '../util.js';

const TOPICS = ['llm', 'ai-agents', 'generative-ai', 'mcp'];

/**
 * Keyword-stuffed descriptions ("Foo Webui, Foo Webui Windows, Foo Webui, ...")
 * are a common sign of fake "download" repos that ship malware. Skip them.
 */
export function looksLikeSpam(desc = '') {
  const counts = {};
  for (const w of String(desc).toLowerCase().match(/[a-z0-9]{4,}/g) || []) counts[w] = (counts[w] || 0) + 1;
  return Object.values(counts).some((n) => n >= 3);
}

/** GitHub has no "trending" API, so: AI repos created in the window, sorted by stars. */
export async function fetchGitHub(since) {
  const day = new Date(since).toISOString().slice(0, 10);
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  // One at a time: GitHub blocks bursts of parallel anonymous searches.
  const results = [];
  let lastErr;
  for (const t of TOPICS) {
    try {
      const d = await get(
        `https://api.github.com/search/repositories?q=topic:${t}+created:>${day}+stars:>20&sort=stars&order=desc&per_page=15`,
        { json: true, headers },
      );
      results.push(d.items || []);
    } catch (e) {
      lastErr = e;
    }
  }
  if (!results.length) throw lastErr;
  const seen = new Set();
  return results
    .flat()
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .filter((r) => !r.fork && !looksLikeSpam(r.description))
    .map((r) => ({
      id: normUrl(r.html_url),
      title: r.name,
      url: r.html_url,
      discussUrl: r.html_url,
      tryUrl: r.homepage || r.html_url,
      source: 'GitHub',
      author: r.owner?.login,
      description: [r.description, r.language && `(${r.language})`].filter(Boolean).join(' ').slice(0, 400),
      score: r.stargazers_count,
      createdAt: Date.parse(r.created_at),
      hint: 'New open-source repo',
      weight: 0.9,
    }));
}
