/**
 * POST /api/ask — answers a question about a document with sentence citations.
 * GET  /api/ask — tells the client whether live answers are switched on.
 *
 * The key lives only here (GEMINI_API_KEY). Free-tier Gemini models are tried
 * in order; a model that is missing or out of quota hands over to the next.
 */

type Sentence = { id: string; text: string };
type Turn = { q: string; a: string };
type AskBody = { title?: string; sentences?: Sentence[]; question?: string; history?: Turn[] };

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
const MAX_DOC_CHARS = 180_000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function GET() {
  return json({ live: Boolean(process.env.GEMINI_API_KEY) });
}

const SYSTEM = `You are Margin, a careful reading assistant. You answer questions about ONE document, using only that document.

The document is given as numbered sentences, one per line, like "[p3s2] text".

Reply with JSON only, in exactly this shape:
{"answer":[{"text":"...","cites":["p3s2"]}],"from":"document","followups":[{"q":"...","cites":["p7s1"]}]}

Rules:
- "answer" is a list of segments, each one sentence or clause, that read as continuous prose when joined with spaces.
- Answer fully, like a knowledgeable colleague who has just read the document: the direct answer first, then the details the document gives that matter to it (conditions, numbers, dates, exceptions, reasons, who is responsible). Usually 80–200 words. When the question asks for a summary, list, comparison or explanation, cover every relevant point, up to about 350 words. Even a simple factual question gets the fact plus the closely related detail around it.
- Don't pad: no restating the question, no filler, no repeating a point.
- Every segment that states something from the document cites 1–3 sentence ids that directly support it. Use only ids that appear in the document.
- Questions about the document are answered only from the document, with citations. Never mix outside knowledge into them. "from" is "document".
- If the question isn't covered by the document (a general-knowledge question, or something the document never mentions), start with a segment saying so plainly (e.g. "The document doesn't cover this, but in general…") and then answer briefly from general knowledge, under 80 words, every segment with "cites": []. Don't invent specifics; if you aren't sure, say so. "from" is "general".
- Small talk (a greeting, thanks, "who are you", "no thanks"): reply in one short, friendly sentence as Margin, a reading assistant for this document, with "cites": [] and "from": "general".
- For lists, make each item its own segment, starting with "• ".
- Plain text only: no markdown, no headings, no ids inside "text".
- "followups" are three short questions a reader is likely to ask next, related to this answer, each under 9 words. The document must answer each one: "cites" lists the 1–3 sentences that answer it. Each must ask about something new: not a rewording of the question or of one another. Never suggest a question the document can't answer, and never repeat a question already asked.`;

function buildPrompt(body: Required<Pick<AskBody, 'sentences' | 'question'>> & AskBody) {
  let doc = '';
  for (const s of body.sentences) {
    const line = `[${s.id}] ${s.text.replace(/\s+/g, ' ').trim()}\n`;
    if (doc.length + line.length > MAX_DOC_CHARS) break;
    doc += line;
  }
  const history = (body.history ?? [])
    .slice(-3)
    .map((t) => `Q: ${t.q}\nA: ${t.a}`)
    .join('\n\n');
  return [
    `Document title: ${body.title || 'Untitled'}`,
    `Document:\n${doc}`,
    history && `Earlier in this conversation:\n${history}`,
    `Question: ${body.question}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

type Parsed = { answer: { text: string; cites: string[] }[]; followups: string[]; from: 'document' | 'general' };

/** "What time does it open?" after "When does it open?" is the same question; offering it again is noise. */
function sameQuestion(a: string, b: string) {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9£$%]+/g)?.filter((w) => w.length > 2 && !/^(the|and|does|did|what|when|who|how|why|which|this|that|for|are|its|get|got|many|much|can|you|your|there|any)$/.test(w)));
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return a.trim().toLowerCase() === b.trim().toLowerCase();
  let shared = 0;
  x.forEach((w) => y.has(w) && shared++);
  return shared / Math.min(x.size, y.size) >= 0.75;
}

function parse(raw: string, ids: Set<string>, question: string): Parsed | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const d = data as { answer?: unknown; followups?: unknown; from?: unknown };
  if (!Array.isArray(d.answer)) return null;
  const answer = d.answer
    .map((seg) => {
      const s = seg as { text?: unknown; cites?: unknown };
      const text = typeof s.text === 'string' ? s.text.trim() : '';
      const cites = Array.isArray(s.cites) ? s.cites.filter((c): c is string => typeof c === 'string' && ids.has(c)).slice(0, 3) : [];
      return { text, cites };
    })
    .filter((s) => s.text);
  if (!answer.length) return null;
  // A follow-up is kept only if it points at real sentences that answer it, so Margin never offers a
  // question she can't answer.
  const followups = Array.isArray(d.followups)
    ? d.followups
        .map((f) => f as { q?: unknown; cites?: unknown })
        .filter((f) => typeof f?.q === 'string' && f.q.trim() && Array.isArray(f.cites) && f.cites.some((c) => typeof c === 'string' && ids.has(c)))
        .map((f) => (f.q as string).trim())
        .filter((q) => !sameQuestion(q, question))
        .slice(0, 3)
    : [];
  // "general" is trusted only when nothing in the answer cites the document.
  const from = d.from === 'general' && answer.every((s) => !s.cites.length) ? 'general' : 'document';
  return { answer, followups, from };
}

export async function POST(request: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'no_key' }, 503);

  let body: AskBody;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const question = body.question?.trim();
  const sentences = Array.isArray(body.sentences) ? body.sentences.filter((s) => s && typeof s.id === 'string' && typeof s.text === 'string') : [];
  if (!question || question.length > 600 || !sentences.length) return json({ error: 'bad_request' }, 400);

  const ids = new Set(sentences.map((s) => s.id));
  const prompt = buildPrompt({ ...body, question, sentences });
  const models = [...new Set([process.env.GEMINI_MODEL, ...MODELS].filter((m): m is string => Boolean(m)))];

  let lastStatus = 0;
  const deadline = Date.now() + 24_000;
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 3_000) break;
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 2400 },
      }),
      signal: AbortSignal.timeout(left),
    }).catch(() => null);

    if (!res) {
      lastStatus = 504;
      continue;
    }
    lastStatus = res.status;
    if (res.status === 400) {
      const detail = await res.text().catch(() => '');
      if (/api.key/i.test(detail)) return json({ error: 'bad_key' }, 502);
      continue;
    }
    // Missing model, unsupported config or exhausted quota: try the next free model.
    if (res.status === 404 || res.status === 429 || res.status === 400 || res.status >= 500) continue;
    if (res.status === 401 || res.status === 403) return json({ error: 'bad_key' }, 502);
    if (!res.ok) continue;

    const data = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    const parsed = parse(text, ids, question);
    if (parsed) return json({ ...parsed, model });
    lastStatus = 422;
  }

  return json({ error: lastStatus === 429 ? 'quota' : 'unavailable' }, lastStatus === 429 ? 429 : 502);
}
