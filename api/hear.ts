/**
 * POST /api/hear — writes down a spoken question.
 *
 * Groq's Whisper does it first when GROQ_API_KEY is set (free tier: 2,000 a day, under a second each).
 * Gemini is the fallback (free tier: 20 a day). The browser records a short clip (stopped when the
 * speaker pauses) and sends it here; Gemini transcribes it, with the document's title as a spelling hint.
 *
 * gemini-3-flash-preview transcribes a sentence in about 2.5 s. The lite models handle text well but
 * stalled on audio when tested, so they only get a short turn as a fallback.
 */

const MODELS: { model: string; ms: number }[] = [
  { model: 'gemini-3-flash-preview', ms: 12_000 },
  { model: 'gemini-3.5-flash-lite', ms: 7_000 },
];
const MAX_B64 = 3_000_000; // ~2.2 MB of audio, far more than 30 seconds of Opus
const MIMES = /^audio\/(webm|ogg|mp4|m4a|mpeg|mp3|wav|aac|opus)$/;

/** Which free-tier limit a 429 hit (Google uses two error formats): per day or per minute, and when it resets. */
function quotaOf(detail: string) {
  const secs = (t?: string) => {
    if (!t) return undefined;
    const [, h, m, s] = /(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/.exec(t) ?? [];
    return Math.round(Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0)) || undefined;
  };
  const id = /"quotaId":\s*"([^"]+)"/.exec(detail)?.[1] ?? '';
  const per = /PerDay|per day/i.test(id || detail) ? 'day' : /PerMinute|per minute/i.test(id || detail) ? 'minute' : 'unknown';
  return {
    per,
    limit: Number(/"quotaValue":\s*"(\d+)"|limit: (\d+)/.exec(detail)?.slice(1).find(Boolean)) || undefined,
    model: /"model":\s*"([^"]+)"|model:? ([\w.-]+)/.exec(detail)?.slice(1).find(Boolean),
    retry: secs(/"retryDelay":\s*"([^"]+)"|(?:retry|try again) in ([\dhms.]+)/i.exec(detail)?.slice(1).find(Boolean)),
  };
}
/** Every model out for the day: say until when, so the browser stops asking. */
const quotaBody = (quotas: ReturnType<typeof quotaOf>[]) =>
  quotas.length && quotas.every((q) => q.per === 'day') ? { per: 'day', retry: Math.min(...quotas.map((q) => q.retry ?? 3600)) } : {};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const PROMPT = (title: string) => `Transcribe this clip. It is someone asking a question out loud about a document titled "${title || 'Untitled'}".
Write down exactly what they said, word for word, as one line of plain text with normal punctuation. Do not add, reword or answer anything.
The title is only a spelling hint for names and terms they actually say; never add words from it.
They may address the assistant by its name, Margin (as in "Hey Margin"); always spell that name "Margin". Leave out filler like "um" and false starts.
If nothing intelligible is said, reply with an empty line. Reply with the words only: no quotes, no labels, no commentary.`;

// Whisper invents these from silence or noise; a clip that only says this is treated as empty.
const PHANTOM = /^(?:thanks? (?:you )?for watching[.!]*|you|\.+|bye[.!]*|subtitles by.*)$/i;

/** Groq's Whisper: fast and accurate, with the title and Margin's name as a spelling prompt. */
async function whisper(key: string, audio: string, mime: string, title: string, lang: string) {
  const ext = /webm/.test(mime) ? 'webm' : /ogg|opus/.test(mime) ? 'ogg' : /mp4|m4a|aac/.test(mime) ? 'm4a' : /mpeg|mp3/.test(mime) ? 'mp3' : 'wav';
  const form = new FormData();
  form.append('file', new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type: mime }), `question.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (lang) form.append('language', lang);
  form.append('prompt', `Hey Margin, a question about "${title || 'this document'}".`);
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return { status: res.status, text: null, detail: await res.text().catch(() => '') };
  const data = (await res.json().catch(() => ({}))) as { text?: string };
  const text = (data.text ?? '').replace(/\s+/g, ' ').trim();
  // Whisper writes fillers down; the question reads better without them.
  const clean = text.replace(/(^|[\s,])(?:um+|uh+|erm+|er|hmm+)[,.]?(?=\s|$)/gi, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,]+/, '').trim();
  const q = clean.charAt(0).toUpperCase() + clean.slice(1);
  return { status: 200, text: PHANTOM.test(q) ? '' : q, detail: '' };
}

export async function POST(request: Request) {
  const groq = process.env.GROQ_API_KEY;
  const key = process.env.GEMINI_API_KEY;
  if (!key && !groq) return json({ error: 'no_key' }, 503);
  let input: { audio?: unknown; mime?: unknown; title?: unknown; lang?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const audio = typeof input.audio === 'string' ? input.audio : '';
  const mime = typeof input.mime === 'string' ? input.mime.split(';')[0].trim().toLowerCase() : '';
  const title = typeof input.title === 'string' ? input.title.slice(0, 200) : '';
  if (!audio || audio.length > MAX_B64 || !MIMES.test(mime)) return json({ error: 'bad_request' }, 400);
  const lang = typeof input.lang === 'string' && /^[a-z]{2}$/.test(input.lang) ? input.lang : '';

  let last = 'unavailable';
  const quotas: ReturnType<typeof quotaOf>[] = [];
  if (groq) {
    const r = await whisper(groq, audio, mime, title, lang).catch(() => ({ status: 0, text: null, detail: '' }));
    if (r.text !== null) return json({ text: r.text, model: 'whisper-large-v3-turbo' });
    if (r.status === 401) console.error('GROQ_API_KEY was refused');
    if (r.status === 429) {
      last = 'quota';
      quotas.push(quotaOf(r.detail));
    }
  }
  if (!key) return json({ error: last, ...(last === 'quota' ? quotaBody(quotas) : {}) }, last === 'quota' ? 429 : 502);

  const deadline = Date.now() + 22_000;
  for (const { model, ms } of MODELS) {
    const left = Math.min(ms, deadline - Date.now());
    if (left < 2500) break;
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: PROMPT(title) }, { inlineData: { mimeType: mime === 'audio/mp4' ? 'audio/m4a' : mime, data: audio } }] }],
          // Thinking tokens count against the output cap; a transcript needs none.
          generationConfig: { temperature: 0, maxOutputTokens: 600, thinkingConfig: { thinkingLevel: 'minimal' } },
        }),
        signal: AbortSignal.timeout(left),
      });
    } catch {
      continue;
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (res.status === 400 && /api key/i.test(detail)) return json({ error: 'bad_key' }, 502);
      last = res.status === 429 ? 'quota' : 'unavailable';
      if (res.status === 429) quotas.push(quotaOf(detail));
      continue;
    }
    const data = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] } | null;
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? '')
      .join('')
      .replace(/^["“]|["”]$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return json({ text, model });
  }
  // "Out for the day" only when every service tried (Groq's included) is out for the day.
  return json({ error: last, ...(last === 'quota' ? quotaBody(quotas) : {}) }, last === 'quota' ? 429 : 502);
}
