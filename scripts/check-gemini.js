// Dev helper: check the Gemini key/model with a few real items. Run: node --env-file=.env scripts/check-gemini.js
import { fetchHN } from '../src/sources/hn.js';
import * as ai from '../src/ai.js';

if (!ai.hasKey()) {
  console.log('No GEMINI_API_KEY found in .env');
  process.exit(1);
}
console.log('Candidate models:', (await ai.candidates()).slice(0, 5));
const items = (await fetchHN(Date.now() - 2 * 864e5)).slice(0, 3);
const t = Date.now();
const map = await ai.summarizeBatch(items);
console.log(`Model used: ${ai.activeModel} (${Date.now() - t} ms), ${map.size}/${items.length} cards`);
for (const it of items) console.log('\n#', it.title, '\n', map.get(it.id));
