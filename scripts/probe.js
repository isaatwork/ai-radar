// Dev helper: fetch every source once and print a sample. Run: node scripts/probe.js
import { fetchAll } from '../src/sources/index.js';

const t = Date.now();
const r = await fetchAll(Date.now() - 7 * 864e5);
console.log(r.health, `${Date.now() - t}ms`);
const by = {};
for (const i of r.items) (by[i.source] ??= []).push(i);
for (const k in by) {
  console.log(`\n## ${k} (${by[k].length})`);
  for (const i of by[k].slice(0, 3)) console.log(' -', i.title, '|', i.author, '|', i.score, '|', (i.description || '').slice(0, 70));
}
