# CBU Gold Assistant

Multilingual assistant for Central Bank of Uzbekistan gold-bar information.

## Data sources

- Live CBU gold-bar prices
- Live CBU official sale and buyback offices
- Live CBU published branch balances
- Local PDF/XLSX files in this repository
- Official Lex.uz fallback for Cabinet decision 412, because the local PDF is scanned

## Local development

```bash
npm install
npm run ingest
npm run dev
```

Open `http://localhost:5173`.

## Environment

Create `.env` locally or set these in Vercel:

```bash
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-2.5-flash
PORT=8787
```

## Vercel

The project is configured for Vercel:

- Vite frontend builds to `dist`
- Express API is exported through `api/[...path].ts`
- `data/generated/knowledge.json` is included for serverless runtime

Set `GEMINI_API_KEY` in Vercel project settings before production use.
