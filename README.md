# AI Radar

A daily feed of what's new in AI: tools to try, new startups, new models and features, and open-source projects, plus 3 ideas you could build on.

Sources: Hacker News + Show HN, Product Hunt, GitHub (new AI repos), Hugging Face trending models & Spaces, and the OpenAI, Google AI, DeepMind and Hugging Face blogs.

## Run it
Double-click **`Start AI Radar.cmd`**, or run `npm start` and open http://localhost:5173.

## Turn on the AI cards (free)
1. Get a free key at https://aistudio.google.com/apikey
2. Copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`
3. Restart the app

Without a key the app still works, showing each source's own description.
On the free tier Google may use what you send to improve its products. Only public post titles/descriptions are sent.

## Dev
- `npm test`: unit tests
- `node scripts/probe.js`: fetch every source once and print a sample
- Cache lives in `data/cache.json` (gitignored). Delete it to start fresh.
