import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normUrl, dedupe, rankItems, parseFeed, stripHtml } from '../src/util.js';
import { fetchAll } from '../src/sources/index.js';

test('normUrl ignores www, trailing slash, hash and utm params', () => {
  assert.equal(
    normUrl('https://www.example.com/tool/?utm_source=x&id=3#top'),
    normUrl('http://example.com/tool?id=3'),
  );
});

test('dedupe merges the same link from two sources and adds scores', () => {
  const out = dedupe([
    { url: 'https://a.dev/x', source: 'Hacker News', score: 100, description: 'short', createdAt: 1 },
    { url: 'https://www.a.dev/x/', source: 'Product Hunt', score: 60, description: 'a longer description', createdAt: 2 },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].score, 160);
  assert.deepEqual(out[0].sources, ['Hacker News', 'Product Hunt']);
  assert.equal(out[0].description, 'a longer description');
});

test('rankItems puts a top post above a weak one from the same source', () => {
  const now = Date.now();
  const ranked = rankItems(
    [
      { id: 'a', source: 'S', score: 5, createdAt: now, weight: 1 },
      { id: 'b', source: 'S', score: 900, createdAt: now, weight: 1 },
    ],
    now,
  );
  assert.equal(ranked[0].id, 'b');
});

test('parseFeed reads RSS and Atom', () => {
  const rss = '<rss><channel><item><title>Hi</title><link>https://x.io/a</link><pubDate>Tue, 01 Dec 2026 09:00:00 GMT</pubDate><description>&lt;p&gt;Body&lt;/p&gt;</description></item></channel></rss>';
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Yo</title><link rel="alternate" href="https://y.io/b"/><published>2026-12-01T00:00:00Z</published><author><name>Ann</name></author></entry></feed>';
  assert.deepEqual(parseFeed(rss).map((e) => [e.title, e.link, e.summary]), [['Hi', 'https://x.io/a', 'Body']]);
  assert.deepEqual(parseFeed(atom).map((e) => [e.title, e.link, e.author]), [['Yo', 'https://y.io/b', 'Ann']]);
});

test('looksLikeSpam flags keyword-stuffed repo descriptions', async () => {
  const { looksLikeSpam } = await import('../src/sources/github.js');
  assert.equal(looksLikeSpam('Oobabooga Webui, Oobabooga Webui Windows, Oobabooga Webui, Oobabooga'), true);
  assert.equal(looksLikeSpam('Qwen3-0.6B inference in 12 KB, bare-metal bootable OS'), false);
});

test('stripHtml decodes numeric entities', () => {
  assert.equal(stripHtml('I&#x27;m <b>here</b> &amp; 5&#39;s'), "I'm here & 5's");
});

test('fetchAll keeps going when one source throws', async () => {
  const { items, health } = await fetchAll(0, {
    Good: async () => [{ id: '1' }],
    Bad: async () => {
      throw new Error('HTTP 403');
    },
  });
  assert.equal(items.length, 1);
  assert.deepEqual(health.map((h) => [h.source, h.ok]), [['Good', true], ['Bad', false]]);
  assert.equal(health[1].error, 'HTTP 403');
});
