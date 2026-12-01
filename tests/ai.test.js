import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ai from '../src/ai.js';

function fakeClient(responder) {
  const calls = [];
  return {
    calls,
    models: {
      list: async () =>
        (async function* () {
          yield { name: 'models/gemini-2.5-flash', supportedActions: ['generateContent'] };
          yield { name: 'models/gemini-2.5-flash-lite', supportedActions: ['generateContent'] };
          yield { name: 'models/text-embedding-004', supportedActions: ['embedContent'] };
        })(),
      generateContent: async (req) => {
        calls.push(req);
        return responder(req, calls.length);
      },
    },
  };
}

const items = [
  { id: 'a', title: 'Tool A', source: 'Show HN', author: 'ann', description: 'does a', url: 'https://a' },
  { id: 'b', title: 'Repo B', source: 'GitHub', author: 'bob', description: 'does b', url: 'https://b' },
];

test('summarizeBatch maps answers back by index and drops bad tags', async () => {
  const c = fakeClient(() => ({
    text: JSON.stringify([
      { i: 1, tag: 'Open-source', problem: 'P-b', who: 'bob', idea: 'I-b', tryIt: 'clone it' },
      { i: 0, tag: 'Nonsense', problem: 'P-a', who: 'ann', idea: 'I-a', tryIt: 'x' },
    ]),
  }));
  ai._setClient(c);
  const map = await ai.summarizeBatch(items);
  assert.deepEqual([...map.keys()], ['b']);
  assert.equal(map.get('b').problem, 'P-b');
  assert.equal(c.calls[0].model, 'gemini-2.5-flash-lite');
  assert.equal(c.calls[0].config.responseMimeType, 'application/json');
});

test('on a 429 it retries with the next model', async () => {
  const c = fakeClient((req, n) => {
    if (n === 1) throw new Error('got status: 429 RESOURCE_EXHAUSTED');
    return { text: JSON.stringify([{ i: 0, tag: 'Tool', problem: 'P', who: 'W', idea: 'I', tryIt: 'T' }]) };
  });
  ai._setClient(c);
  const map = await ai.summarizeBatch(items.slice(0, 1));
  assert.equal(map.get('a').tag, 'Tool');
  assert.deepEqual(c.calls.map((x) => x.model), ['gemini-2.5-flash-lite', 'gemini-2.5-flash']);
});

test('topIdeas turns basedOn indices into card ids', async () => {
  ai._setClient(fakeClient(() => ({ text: JSON.stringify([{ title: 'T', pitch: 'p', whyNow: 'w', firstStep: 'f', basedOn: [1, 9] }]) })));
  const ideas = await ai.topIdeas(items);
  assert.deepEqual(ideas[0].basedOn, ['b']);
});
