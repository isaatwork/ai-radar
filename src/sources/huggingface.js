import { get } from '../util.js';

// Trending lists mean "hot right now", so these items are stamped with the fetch time.
export async function fetchHuggingFace() {
  const now = Date.now();
  const [models, spaces] = await Promise.all([
    get('https://huggingface.co/api/models?sort=trendingScore&limit=12', { json: true }),
    get('https://huggingface.co/api/spaces?sort=trendingScore&limit=12&expand[]=cardData&expand[]=likes&expand[]=trendingScore', { json: true }),
  ]);
  return [
    ...models.map((m) => ({
      id: `huggingface.co/${m.id}`.toLowerCase(),
      title: m.id.split('/')[1],
      url: `https://huggingface.co/${m.id}`,
      discussUrl: `https://huggingface.co/${m.id}`,
      tryUrl: `https://huggingface.co/${m.id}`,
      source: 'HF Models',
      author: m.id.split('/')[0],
      description: [m.pipeline_tag, ...(m.tags || []).filter((t) => !/^(region|license|endpoints|eval)/.test(t)).slice(0, 6)]
        .filter(Boolean)
        .join(', '),
      score: m.trendingScore || m.likes || 0,
      createdAt: now,
      hint: 'Trending AI model',
      weight: 0.8,
    })),
    ...spaces.map((s) => ({
      id: `huggingface.co/spaces/${s.id}`.toLowerCase(),
      title: s.cardData?.title || s.id.split('/')[1],
      url: `https://huggingface.co/spaces/${s.id}`,
      discussUrl: `https://huggingface.co/spaces/${s.id}`,
      tryUrl: `https://huggingface.co/spaces/${s.id}`,
      source: 'HF Spaces',
      author: s.id.split('/')[0],
      description: s.cardData?.short_description || '',
      emoji: s.cardData?.emoji,
      score: s.trendingScore || s.likes || 0,
      createdAt: now,
      hint: 'Trending AI demo you can try in the browser',
      weight: 0.8,
    })),
  ];
}
