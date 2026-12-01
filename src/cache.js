import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE_FILE = process.env.AI_RADAR_CACHE || join(ROOT, 'data', 'cache.json');
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/** Shape: { cards: { [itemId]: {tag, problem, who, idea, tryIt, at} }, digest: {...}|null, ideas: {at, list}|null } */
export async function loadCache(file = CACHE_FILE) {
  try {
    const c = JSON.parse(await readFile(file, 'utf8'));
    return { cards: c.cards || {}, digest: c.digest || null, ideas: c.ideas || null };
  } catch {
    return { cards: {}, digest: null, ideas: null };
  }
}

/** Write atomically (temp file + rename) and drop summaries older than 14 days. */
export async function saveCache(cache, file = CACHE_FILE) {
  const now = Date.now();
  for (const [id, c] of Object.entries(cache.cards)) if (now - (c.at || 0) > KEEP_MS) delete cache.cards[id];
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(cache));
  await rename(tmp, file);
}
