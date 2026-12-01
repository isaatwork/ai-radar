import { get, parseFeed, AI_WORDS, normUrl } from '../util.js';

export async function fetchProductHunt(since) {
  const entries = parseFeed(await get('https://www.producthunt.com/feed'));
  return entries
    .filter((e) => e.date >= since && AI_WORDS.test(`${e.title} ${e.summary}`))
    .map((e) => {
      const html = String(e.raw.content?.['#text'] ?? e.raw.content ?? '');
      const direct = html.match(/https:\/\/www\.producthunt\.com\/r\/p\/\d+/)?.[0] || null;
      return {
        id: normUrl(e.link),
        title: e.title,
        url: e.link,
        discussUrl: e.link,
        tryUrl: direct || e.link,
        source: 'Product Hunt',
        author: e.author,
        description: e.summary.replace(/\s*Discussion \| Link\s*$/, '').trim(),
        score: 60,
        createdAt: e.date,
        hint: 'New product / startup launch',
        weight: 0.85,
      };
    });
}
