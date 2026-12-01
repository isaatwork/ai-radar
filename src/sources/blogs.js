import { get, parseFeed, normUrl } from '../util.js';

export const FEEDS = [
  { name: 'OpenAI', url: 'https://openai.com/news/rss.xml' },
  { name: 'Google AI', url: 'https://blog.google/technology/ai/rss/' },
  { name: 'DeepMind', url: 'https://deepmind.google/blog/rss.xml' },
  { name: 'Hugging Face', url: 'https://huggingface.co/blog/feed.xml' },
];

export async function fetchBlogs(since) {
  const lists = await Promise.allSettled(FEEDS.map(async (f) => ({ f, entries: parseFeed(await get(f.url)) })));
  if (lists.every((r) => r.status === 'rejected')) throw new Error('all lab feeds failed');
  return lists
    .filter((r) => r.status === 'fulfilled')
    .flatMap(({ value: { f, entries } }) =>
      entries
        .filter((e) => e.date >= since)
        .map((e) => ({
          id: normUrl(e.link),
          title: e.title,
          url: e.link,
          discussUrl: e.link,
          tryUrl: e.link,
          source: 'Lab blogs',
          lab: f.name,
          author: f.name,
          description: e.summary,
          score: 100,
          createdAt: e.date,
          hint: `Official announcement from ${f.name}`,
          weight: 1.1,
        })),
    );
}
