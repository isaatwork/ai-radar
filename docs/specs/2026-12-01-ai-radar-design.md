# AI Radar: design

## Why
A daily feed you open each morning to stay on top of AI. You should come away with three things:
1. **Ideas you could build** a startup or project on
2. **Tools to try** yourself right now
3. **New startups and features** (who made them and what problem they solve)

## Goals
- Every card answers: **Problem it solves · Who made it · Try it now (link) · Build-on-this idea**
- Tags: `Tool` · `Startup` · `Model/Feature` · `Open-source`, with filters
- A **"Top 3 ideas you could build"** box at the top each day
- **Today (24h) / This week (7d)** toggle, plus **NEW** badges for things you haven't seen yet
- Costs nothing: free sources + the free Gemini API tier

## Non-goals (v1)
- X/Twitter (paid API) and Reddit (now blocks apps without an account login, tested 403)
- Hosting it online. It runs on your PC only.
- Accounts, a mobile app, notifications

## Anti-goals (it fails if...)
- One broken source leaves the page blank → every source loads on its own and the failure is shown
- The API key ends up in code or git → `.env` is gitignored before the first commit
- It's slow every time you open it → results are cached and only new items get summarised

## Approaches considered
- **A. Sources only, no AI:** free, but there's no "problem / startup angle" text.
- **B. Sources + AI-written cards (picked):** Claude Pro doesn't include API access (that's billed separately), so the AI part uses **Gemini's free tier** with your own key.
- **C. A daily scheduled Claude session writes the digest:** only runs while the desktop app is open, and results are inconsistent.

## How it works
- **Stack:** a Node.js server (fetches the sources, calls Gemini, caches results) plus a hand-built HTML/CSS/JS front-end. Start it with `npm start` and open `http://localhost:5173`.
- **Sources** (all tested on 2026-12-01 and working):
  - Hacker News, via the Algolia API: AI stories with 50+ points, plus *Show HN* (people launching what they made)
  - Product Hunt RSS feed: new startups and products
  - GitHub search: AI/LLM repos created in the last 7 days, sorted by stars
  - Hugging Face trending models and Spaces (Spaces are apps you can try in the browser)
  - Lab blogs (RSS): OpenAI, Google AI, Google DeepMind, Hugging Face
- **AI layer:** items are sent to Gemini in batches of about 20 and come back as structured JSON card fields. Summaries are cached by URL in `data/cache.json`. The model is picked automatically from those your key can use (you can override it with `GEMINI_MODEL` in `.env`). If there's no key or the daily limit is hit, cards show the source's own description instead.
- **Freshness:** results refresh when you open the app if they're more than 3 hours old. There's also a Refresh button.
- **Look:** a distinctive dark "radar / signal" style, not a default template.

## Left to the builder
How items are ranked across sources, the exact layout, and how the "Top 3 ideas" prompt is worded.

## Possible later
A "Save idea" button that feeds your existing project-ideas list, and Reddit via a free Reddit app login.
