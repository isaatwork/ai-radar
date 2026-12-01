import { XMLParser } from 'fast-xml-parser';

export const UA = 'ai-radar/0.1 (personal news reader)';
export const DAY = 24 * 60 * 60 * 1000;

/** Words that mark a post as AI-related (used for general feeds like Product Hunt / HN). */
export const AI_WORDS = /\b(ai|a\.i\.|llm|llms|gpt|chatgpt|claude|gemini|llama|mistral|qwen|deepseek|agent|agents|agentic|model|models|neural|diffusion|copilot|openai|anthropic|transformer|rag|embedding|embeddings|mcp|vibe.?cod\w*|prompt|machine learning|ml|genai|text-to-\w+|speech|voice|vision)\b/i;

/** Strip tracking params, trailing slashes and protocol differences so the same link from two sources matches. */
export function normUrl(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|ref_|source$|app_id$)/i.test(k)) url.searchParams.delete(k);
    }
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    const path = url.pathname.replace(/\/+$/, '');
    const q = url.searchParams.toString();
    return `${host}${path}${q ? '?' + q : ''}`;
  } catch {
    return String(u || '').trim().toLowerCase();
  }
}

/** Merge items that point at the same link; keep the richest description and add the scores. */
export function dedupe(items) {
  const byId = new Map();
  for (const it of items) {
    const id = it.id || normUrl(it.url);
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, { ...it, id, sources: [it.source] });
      continue;
    }
    prev.score = (prev.score || 0) + (it.score || 0);
    prev.weight = Math.max(prev.weight || 0, it.weight || 0);
    if ((it.description || '').length > (prev.description || '').length) prev.description = it.description;
    if (!prev.sources.includes(it.source)) prev.sources.push(it.source);
    prev.createdAt = Math.max(prev.createdAt, it.createdAt);
  }
  return [...byId.values()];
}

/**
 * Rank across sources: each item's own score (log scale, relative to the best in
 * its source) times a source weight, plus a freshness boost. Items found on
 * several sources get a bonus.
 */
export function rankItems(items, now = Date.now()) {
  const maxBySource = {};
  for (const it of items) maxBySource[it.source] = Math.max(maxBySource[it.source] || 1, it.score || 0);
  return items
    .map((it) => {
      const rel = Math.log10(1 + (it.score || 0)) / Math.log10(1 + maxBySource[it.source]);
      const ageDays = Math.max(0, (now - it.createdAt) / DAY);
      const fresh = Math.max(0, 1 - ageDays / 7) * 0.35;
      const multi = ((it.sources?.length || 1) - 1) * 0.25;
      return { ...it, rank: +(rel * (it.weight ?? 1) + fresh + multi).toFixed(4) };
    })
    .sort((a, b) => b.rank - a.rank);
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text' });

const text = (v) => (v == null ? '' : typeof v === 'object' ? (v['#text'] ?? '') : String(v));

/** Remove HTML tags and squash whitespace. */
export function stripHtml(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parse RSS 2.0 or Atom into [{ title, link, date, author, summary, raw }]. */
export function parseFeed(xmlText) {
  const doc = xml.parse(xmlText);
  const asArr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  if (doc.rss) {
    return asArr(doc.rss.channel?.item).map((i) => ({
      title: stripHtml(text(i.title)),
      link: text(i.link),
      date: Date.parse(text(i.pubDate)) || Date.now(),
      author: stripHtml(text(i['dc:creator']) || text(i.author)),
      summary: stripHtml(text(i.description)).slice(0, 400),
      raw: i,
    }));
  }
  if (doc.feed) {
    return asArr(doc.feed.entry).map((e) => {
      const links = asArr(e.link);
      const alt = links.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || links[0] || {};
      return {
        title: stripHtml(text(e.title)),
        link: alt['@_href'] || text(alt),
        date: Date.parse(text(e.published) || text(e.updated)) || Date.now(),
        author: stripHtml(text(e.author?.name)),
        summary: stripHtml(text(e.summary) || text(e.content)).slice(0, 400),
        raw: e,
      };
    });
  }
  return [];
}

/** fetch with a timeout and our generic User-Agent. Throws on non-2xx. */
export async function get(url, { json = false, timeout = 12000, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: json ? 'application/json' : '*/*', ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return json ? res.json() : res.text();
}
