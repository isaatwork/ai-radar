# AI Radar

A daily feed of what's new in AI: tools to try, new startups, new models and features, and open-source projects, plus 3 ideas you could build on.

Sources: Hacker News + Show HN, Product Hunt, GitHub (new AI repos), Hugging Face trending models & Spaces, and the OpenAI, Google AI, DeepMind and Hugging Face blogs.

## Run it
Double-click **`Start AI Radar.cmd`**. It opens http://localhost:4317 when it's ready. Keep the black window open while you use it.
(Or run `npm start` in this folder.)

## Turn on the AI cards (free)
1. Get a free key at https://aistudio.google.com/apikey
2. Open the `.env` file in this folder with Notepad and paste the key right after `GEMINI_API_KEY=`. Save.
   (If `.env` is missing, copy `.env.example` and name the copy `.env`. Make sure it doesn't end up as `.env.txt`.)
3. Close the AI Radar window and start it again

Without a key the app still works, showing each source's own description.
On the free tier Google may use what you send to improve its products. Only public post titles and descriptions are sent.

## On your phone (anywhere)
A free GitHub Actions job (`.github/workflows/daily.yml`) rebuilds the feed about every 3 hours and publishes it to GitHub Pages.
It needs GitHub and your free Gemini key only: no Claude plan, and your PC can be off.
GitHub sometimes starts scheduled jobs late or skips one; the next one catches up.
If Gemini is busy, the job tries other models, and anything still missing is written in the next update.
The phone app checks for a newer feed whenever you reopen it, and keeps the last one for when you have no signal.
The Gemini key lives in the repo's secrets (`GEMINI_API_KEY`), never in code.
On iPhone: open the Pages link in Safari → Share → **Add to Home Screen**.
To rebuild right now: `gh workflow run daily.yml`.

## Dev
- `npm test`: unit tests
- `node scripts/probe.js`: fetch every source once and print a sample
- Cache lives in `data/cache.json` (gitignored). Delete it to start fresh.
- Different port: add `PORT=4318` to `.env`.
