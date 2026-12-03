import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fallbackCard, mergeCards, needsSummary, summarizeAll } from '../src/digest.js';
import { rankModels } from '../src/ai.js';

const item = (id, source = 'GitHub') => ({ id, title: id, source, author: 'ann', description: 'desc ' + id, hint: 'h', url: 'https://x/' + id });

test('fallbackCard uses the source blurb and a source-based tag', () => {
  const c = fallbackCard(item('a', 'Product Hunt'));
  assert.equal(c.problem, 'desc a');
  assert.equal(c.tag, 'Startup');
  assert.equal(c.summarized, false);
  assert.equal(c.idea, null);
});

test('mergeCards: summarised items get AI fields, missing ones keep fallback', () => {
  const out = mergeCards([item('a'), item('b')], { a: { tag: 'Tool', problem: 'P', who: 'W', idea: 'I', tryIt: 'T' } });
  assert.deepEqual([out[0].summarized, out[0].problem, out[0].tag], [true, 'P', 'Tool']);
  assert.deepEqual([out[1].summarized, out[1].problem, out[1].tag], [false, 'desc b', 'Open-source']);
});

test('needsSummary skips items already cached', () => {
  assert.deepEqual(needsSummary([item('a'), item('b')], { a: {} }).map((i) => i.id), ['b']);
});

test('rankModels prefers stable flash-lite, newest first, drops non-text models', () => {
  const r = rankModels([
    'models/gemini-2.5-flash',
    'models/gemini-2.5-flash-lite',
    'models/gemini-3-flash-preview',
    'models/gemini-3.1-flash-lite',
    'models/gemini-2.5-flash-image',
    'models/gemini-2.5-pro',
  ]);
  assert.deepEqual(r, ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash-preview']);
});

const many = Array.from({ length: 60 }, (_, i) => item(`n${i}`)); // 3 batches of 20
const okBatch = (batch) => new Map(batch.map((i) => [i.id, { tag: 'Tool' }]));

test('summarizeAll skips a failed batch and keeps the others', async () => {
  let n = 0;
  const saved = [];
  const res = await summarizeAll(many, {
    pause: 0,
    summarize: async (b) => {
      if (++n === 2) throw new Error('503 UNAVAILABLE');
      return okBatch(b);
    },
    onBatch: async (map) => saved.push(...map.keys()),
  });
  assert.equal(res.added, 40);
  assert.equal(saved.length, 40);
  assert.equal(res.stopped, false);
  assert.match(res.error, /503/);
});

test('summarizeAll stops when the free limit is reached', async () => {
  let n = 0;
  const res = await summarizeAll(many, {
    pause: 0,
    summarize: async () => {
      n++;
      throw new Error('429 RESOURCE_EXHAUSTED');
    },
  });
  assert.equal(n, 1);
  assert.equal(res.stopped, true);
});
