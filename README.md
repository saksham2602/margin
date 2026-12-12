# Margin

Answers that show their work.

Margin reads a PDF, a web page or one of three sample documents, and answers your questions with numbered citations. Click a number and the document scrolls to the exact sentence and highlights it.

Built by [Saksham Bhatia](https://iamsaksham.vercel.app).

## What's inside

- **Landing page:** a scroll story.
  - Pinned "it reads the whole thing first" scene.
  - Pinned "ask, then check it yourself" scene, where a red thread runs from a citation to its sentence.
  - Stacking sample cards, an FAQ and the wordmark.
- **`/read`:** the app.
  - Drop a PDF, which is read in the browser with pdf.js, up to 80 pages.
  - Paste a link, or open a sample.
  - Ask questions; answers cite sentence ids that scroll the document.
  - ⌘K command palette.
  - Library saved in `localStorage`.
  - Bottom-sheet chat on phones.
- **`api/ask.ts`:** one serverless function that holds the Gemini key. It works through a list of free-tier models in order, and moves to the next one if a model is missing or out of quota.
- **`api/fetch.ts`:** fetches a public page and keeps the article text. It refuses private and local addresses.
- **Saved answers:** the samples ship with them, so the demo still works with no key or an exhausted quota. They are marked "Saved answer".

Stack:
- Vite, React 19 and TypeScript, with plain CSS
- `motion` for animation and Lenis for smooth scrolling
- `pdfjs-dist` for PDFs
- Fonts: Sentient and Switzer, from [Fontshare](https://www.fontshare.com), self-hosted in `public/fonts` under the ITF Free Font License

## The Gemini key (free)

1. Go to <https://aistudio.google.com/apikey>, sign in with a Google account and click **Create API key**.
2. **Local:** put it in a file named `.env.local` (or `.env`) in this folder:
   ```
   GEMINI_API_KEY=your-key-here
   ```
   Both file names are gitignored. Restart `npm run dev` after adding it.
3. **Vercel:** Project → Settings → Environment Variables → add `GEMINI_API_KEY` for Production (and Preview if you like) → redeploy.

Optional: set `GEMINI_MODEL` to pin a model. Otherwise `api/ask.ts` tries `gemini-3.5-flash-lite` first, then the other free models in its list.

Free-tier requests may be used by Google to improve its models, so don't upload anything confidential.

## Run it

```
npm install
npm run dev      # http://localhost:5190, /api/* served by a small Vite middleware
npm run build
```

`vercel.json` rewrites every non-API path to the SPA. `/api/*.ts` deploy as Vercel functions with no extra configuration.

## Samples

The services agreement and the Tidewater Bicycle Company letter are fictional, written for this project. The essay is an abridged excerpt from Henry David Thoreau's *Walden* (1854), which is in the public domain.
