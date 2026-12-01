import { get, AI_WORDS, normUrl, stripHtml } from '../util.js';

const API = 'https://hn.algolia.com/api/v1/search';
const hnLink = (id) => `https://news.ycombinator.com/item?id=${id}`;

function toItem(h, isShow) {
  const url = h.url || hnLink(h.objectID);
  return {
    id: normUrl(url),
    title: h.title.replace(/^Show HN:\s*/i, ''),
    url,
    discussUrl: hnLink(h.objectID),
    tryUrl: h.url || null,
    source: isShow ? 'Show HN' : 'Hacker News',
    author: h.author,
    description: stripHtml(h.story_text).slice(0, 400),
    score: h.points || 0,
    comments: h.num_comments || 0,
    createdAt: h.created_at_i * 1000,
    hint: isShow ? 'Someone launching a thing they built' : 'Popular AI discussion/news',
    weight: 1,
  };
}

async function query(tags, minPoints, since) {
  const sec = Math.floor(since / 1000);
  const url = `${API}?tags=${tags}&hitsPerPage=300&numericFilters=created_at_i>${sec},points>${minPoints}`;
  const data = await get(url, { json: true });
  // Title only: post bodies mention "AI" too casually to be a useful signal.
  return data.hits.filter((h) => h.title && AI_WORDS.test(h.title));
}

export async function fetchHN(since) {
  const [stories, shows] = await Promise.all([query('story', 80, since), query('show_hn', 15, since)]);
  const showIds = new Set(shows.map((h) => h.objectID));
  return [
    ...stories.filter((h) => !showIds.has(h.objectID)).slice(0, 40).map((h) => toItem(h, false)),
    ...shows.slice(0, 30).map((h) => toItem(h, true)),
  ];
}
