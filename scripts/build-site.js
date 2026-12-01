// Builds the static site for GitHub Pages into ./site: the front-end plus a finished digest.json.
// Run: node --env-file-if-exists=.env scripts/build-site.js
import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStatic } from '../src/digest.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'site');

const t = Date.now();
const view = await buildStatic();
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(join(ROOT, 'public'), OUT, { recursive: true });
await writeFile(join(OUT, 'digest.json'), JSON.stringify({ ...view, static: true }));
await writeFile(join(OUT, '.nojekyll'), '');

const summarised = view.cards.filter((c) => c.summarized).length;
console.log(`Built site/ in ${((Date.now() - t) / 1000).toFixed(1)} s: ${view.cards.length} items, ${summarised} with AI cards, ${view.ideas.length} ideas.`);
console.log('Sources:', view.health.map((h) => `${h.source} ${h.ok ? h.count : 'DOWN'}`).join(', '));
if (view.cards.length === 0) process.exit(1);
