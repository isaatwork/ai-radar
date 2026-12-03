import { GoogleGenAI, Type } from '@google/genai';

export const TAGS = ['Tool', 'Startup', 'Model/Feature', 'Open-source', 'Discussion'];
export const BATCH = 20;

let client;
let modelList; // ordered candidates, best first
const getClient = () => (client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 45000 } }));
export const hasKey = () => Boolean(process.env.GEMINI_API_KEY?.trim());
/** Test hook: swap in a fake client. */
export function _setClient(fake) {
  client = fake;
  modelList = undefined;
}

/**
 * Order model names best-first for a free key: stable Flash-Lite (most free quota),
 * then stable Flash, then previews; newer versions first inside each group.
 */
export function rankModels(names) {
  const ok = names
    .map((n) => n.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/(image|tts|audio|live|thinking|exp|embedding|native)/.test(n));
  const version = (n) => parseFloat(n.match(/^gemini-([\d.]+)/)[1]);
  const group = (n) => (n.includes('preview') ? 2 : 0) + (n.includes('lite') ? 0 : 1);
  return [...new Set(ok)].sort((a, b) => group(a) - group(b) || version(b) - version(a) || a.length - b.length);
}

export async function candidates() {
  if (modelList) return modelList;
  const forced = process.env.GEMINI_MODEL?.trim();
  const names = [];
  const pager = await getClient().models.list();
  for await (const m of pager) {
    if (!m.supportedActions || m.supportedActions.includes('generateContent')) names.push(m.name);
  }
  modelList = [...(forced ? [forced] : []), ...rankModels(names)];
  if (!modelList.length) throw new Error('No Gemini Flash model available for this key');
  return modelList;
}

export let activeModel = null;

/** Errors worth another try: limits, overloads, missing models, dropped connections. */
export const isQuota = (msg) => /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg);
const isRetryable = (e) => {
  const msg = String(e?.message || e);
  return (
    e instanceof SyntaxError || // cut-off JSON
    isQuota(msg) ||
    /\b(404|500|502|503|504)\b|NOT_FOUND|not found|UNAVAILABLE|INTERNAL|high demand|overloaded|fetch failed|time(d )?out|abort/i.test(msg)
  );
};

/** Waits between rounds, and the most time one request may take in total. Tests shorten these. */
export const _timing = { backoff: [5000, 15000], budget: 150000 };

/**
 * Call Gemini with a JSON schema. An overload usually hits one model at a time, so each
 * round tries several models; if all fail, wait a little and go round again.
 */
async function generateJSON(prompt, schema) {
  const started = Date.now();
  for (let round = 0; ; round++) {
    let lastErr;
    try {
      for (const model of (await candidates()).slice(0, 4)) {
        try {
          const res = await getClient().models.generateContent({
            model,
            contents: prompt,
            // Schemas below use the SDK's Type enum (OpenAPI subset), so they go in responseSchema.
            config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.4 },
          });
          const data = JSON.parse(res.text);
          activeModel = model;
          return data;
        } catch (e) {
          if (!isRetryable(e)) throw e;
          lastErr = e;
          console.warn(`[ai] ${model}: ${String(e?.message || e).slice(0, 140)}`);
        }
        if (Date.now() - started > _timing.budget) break;
      }
    } catch (e) {
      if (!isRetryable(e)) throw e;
      lastErr = e;
    }
    if (round >= _timing.backoff.length || Date.now() - started > _timing.budget) throw lastErr;
    await new Promise((r) => setTimeout(r, _timing.backoff[round]));
  }
}

const CARD_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      i: { type: Type.INTEGER, description: 'index of the input item' },
      tag: { type: Type.STRING, enum: TAGS },
      problem: { type: Type.STRING, description: 'One plain sentence: what problem it solves / what it lets you do.' },
      who: { type: Type.STRING, description: 'Who made it: company, lab or person, plus a few words of context if known.' },
      idea: { type: Type.STRING, description: 'One or two sentences: a concrete project or startup a student builder could make on top of this.' },
      tryIt: { type: Type.STRING, description: 'Max 8 words: what you can do right now with the link (e.g. "Free demo in browser").' },
    },
    required: ['i', 'tag', 'problem', 'who', 'idea', 'tryIt'],
    propertyOrdering: ['i', 'tag', 'problem', 'who', 'idea', 'tryIt'],
  },
};

const CARD_PROMPT = `You write cards for "AI Radar", a daily feed for a student builder (electronics + web skills) who wants to
(1) find ideas for projects/startups, (2) find AI tools to try, (3) know new startups and features.
For EACH item below return one object. Rules:
- tag: Tool (usable app/product/demo), Startup (a new company/product launch), Model/Feature (any new AI model, including
  open-weights models, or a new feature from a company), Open-source (code repo/library/framework, not a model),
  Discussion (essay, opinion, news without a thing to try).
- tryIt: what the link lets you do; only mention a site if it is the item's own url.
- problem: plain English, no hype, max 25 words. If unclear from the data, say what it appears to be.
- who: from the author/source fields; never invent a company. "HN user xyz" is fine.
- idea: specific and buildable (mention who it's for). Embedded/hardware angles welcome when they fit.
- Keep "i" equal to the item's index.
Items:
`;

/** Returns Map<itemId, {tag, problem, who, idea, tryIt}> for the given items. */
export async function summarizeBatch(items) {
  const payload = items.map((it, i) => ({
    i,
    title: it.title,
    source: it.source,
    author: it.author,
    description: (it.description || '').slice(0, 300),
    context: it.hint,
    url: it.url,
  }));
  const out = await generateJSON(CARD_PROMPT + JSON.stringify(payload), CARD_SCHEMA);
  const map = new Map();
  for (const r of Array.isArray(out) ? out : []) {
    const it = items[r?.i];
    if (it && TAGS.includes(r.tag) && r.problem) map.set(it.id, { tag: r.tag, problem: r.problem, who: r.who, idea: r.idea, tryIt: r.tryIt });
  }
  return map;
}

const IDEAS_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: 'Catchy 2-5 word name for the idea' },
      pitch: { type: Type.STRING, description: 'Max 28 words: what you build and for whom.' },
      whyNow: { type: Type.STRING, description: "Max 20 words: what in today's feed makes this possible/timely." },
      firstStep: { type: Type.STRING, description: 'Max 20 words: one concrete thing to do this weekend to start.' },
      basedOn: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: 'indices of the items it builds on' },
    },
    required: ['title', 'pitch', 'whyNow', 'firstStep', 'basedOn'],
  },
};

/** Pick the 3 best build ideas from the summarised cards. Returns [{title, pitch, whyNow, firstStep, basedOn:[cardId]}]. */
export async function topIdeas(cards) {
  const list = cards.slice(0, 45).map((c, i) => ({ i, title: c.title, tag: c.tag, problem: c.problem, idea: c.idea }));
  const prompt = `From today's AI feed below, pick the 3 strongest ideas a solo student builder (electronics + web skills, little money)
could start a project or startup on. Mix them: ideally one software tool, one with a hardware/embedded angle, one business/startup.
Be specific and realistic. Feed:
${JSON.stringify(list)}`;
  const out = await generateJSON(prompt, IDEAS_SCHEMA);
  return (Array.isArray(out) ? out : []).slice(0, 3).map((x) => ({
    ...x,
    basedOn: (x.basedOn || []).map((i) => cards[i]?.id).filter(Boolean),
  }));
}
