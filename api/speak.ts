/**
 * POST /api/speak — turns a short passage into speech and returns it as a WAV.
 *
 * Two services, one after the other (SPEAK_FIRST picks which leads; Groq for now):
 * - Groq's Orpheus (free tier: 100 requests a day, 200 characters each, so a passage is split and its
 *   pieces voiced in parallel);
 * - Gemini's voices (free tier: about 10 requests a day per model). A Gemini model that ran out is
 *   skipped until its limit resets, so falling past it costs no time.
 *
 * The newest speech models use the Interactions API; older ones speak through generateContent. Both are
 * tried in order, and whatever comes back (a WAV, or raw 16-bit PCM) is returned as a playable WAV.
 * The client sends at most ~1,200 characters at a time and falls back to the browser's voice on any error.
 */

const VOICE = process.env.GEMINI_VOICE || 'Sulafat'; // "Warm", in Google's own voice list (Gemini fallback)
const STYLE = 'Read clearly and warmly, at an easy, unhurried pace, like a thoughtful narrator reading to one person.';
const MAX_CHARS = 900; // ~60 s of 24 kHz WAV, inside Vercel's 4.5 MB response limit
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

type Route = { model: string; via: 'interactions' | 'generate' };
const ROUTES: Route[] = [
  { model: 'gemini-3.8-flash-tts', via: 'interactions' },
  { model: 'gemini-3.8-flash-lite-tts', via: 'interactions' },
  { model: 'gemini-3.1-flash-tts-preview', via: 'generate' },
  { model: 'gemini-2.5-flash-preview-tts', via: 'generate' },
];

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
/** Gemini models that are out of quota, and when to try them again. Kept per server instance. */
const resting = new Map<string, number>();
const rest = (model: string, q: ReturnType<typeof quotaOf>) =>
  resting.set(model, Date.now() + Math.max(q.retry ?? (q.per === 'day' ? 3600 : 60), 30) * 1000);

/** Every model out for the day: say until when, so the browser stops asking. */
const quotaBody = (quotas: ReturnType<typeof quotaOf>[]) =>
  quotas.length && quotas.every((q) => q.per === 'day') ? { per: 'day', retry: Math.min(...quotas.map((q) => q.retry ?? 3600)) } : {};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Wraps raw 16-bit mono PCM in a WAV header so any browser can play it. */
function wav(pcm: Uint8Array, rate = 24000) {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

const isWav = (b: Uint8Array) => b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF';
const rateOf = (mime?: string) => Number(/rate=(\d+)/.exec(mime ?? '')?.[1]) || 24000;

/** Finds the first base64 audio payload anywhere in a response, whichever API shape it came in. */
function findAudio(node: unknown): { data: string; mime?: string } | null {
  if (!node || typeof node !== 'object') return null;
  const o = node as Record<string, unknown>;
  const inline = (o.inlineData ?? o.inline_data) as { data?: string; mimeType?: string; mime_type?: string } | undefined;
  if (inline?.data) return { data: inline.data, mime: inline.mimeType ?? inline.mime_type };
  if (typeof o.data === 'string' && o.data.length > 200 && (o.type === 'audio' || /audio/.test(String(o.mime_type ?? o.mimeType ?? '')))) {
    return { data: o.data, mime: String(o.mime_type ?? o.mimeType ?? '') };
  }
  for (const v of Object.values(o)) {
    const hit = Array.isArray(v) ? v.map(findAudio).find(Boolean) : findAudio(v);
    if (hit) return hit;
  }
  return null;
}

function body(route: Route, text: string) {
  if (route.via === 'interactions') {
    return {
      model: route.model,
      input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: VOICE }] },
    };
  }
  return {
    contents: [{ parts: [{ text: `${STYLE}\n\n${text}` }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
  };
}

/** Which service reads aloud first; the other takes over when it is out of quota or down. */
const SPEAK_FIRST = (process.env.SPEAK_FIRST || 'groq').toLowerCase() === 'gemini' ? 'gemini' : 'groq';
const GROQ_VOICE = process.env.GROQ_VOICE || 'diana';
/**
 * Orpheus has no style prompt; it takes a one- or two-word "vocal direction" in brackets inside the text.
 * Without one it falls into a soft, breathy, casual delivery. GROQ_STYLE=none turns it off.
 */
const GROQ_STYLE = (process.env.GROQ_STYLE ?? 'professionally').trim().replace(/^\[|\]$/g, '');
const CUE = GROQ_STYLE && GROQ_STYLE !== 'none' ? `[${GROQ_STYLE}] ` : '';
const PIECE = 195 - CUE.length; // Orpheus takes at most 200 characters a request, the direction included

/**
 * Splits a passage into as few pieces as Orpheus allows: whole sentences packed together, a long sentence
 * cut at a comma or semicolon, a very long clause at a space.
 */
function pieces(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  const sentences = (text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text]).map((x) => x.trim()).filter(Boolean);
  for (let sentence of sentences) {
    while (sentence.length > PIECE) {
      const head = sentence.slice(0, PIECE);
      let cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '), head.lastIndexOf(' – '), head.lastIndexOf(' — '));
      if (cut < 60) cut = head.lastIndexOf(' ');
      if (cut < 1) cut = PIECE - 1;
      if (cur) out.push(cur);
      cur = '';
      out.push(sentence.slice(0, cut + 1).trim());
      sentence = sentence.slice(cut + 1).trim();
    }
    if (cur && cur.length + 1 + sentence.length > PIECE) {
      out.push(cur);
      cur = sentence;
    } else cur = cur ? `${cur} ${sentence}` : sentence;
  }
  if (cur) out.push(cur);
  return out;
}

/** The format and samples of a WAV file (tolerating the "unknown length" headers streamed audio uses). */
function samplesOf(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fmt: Uint8Array | null = null;
  for (let o = 12; o + 8 <= b.length; ) {
    const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    let size = v.getUint32(o + 4, true);
    const start = o + 8;
    if (id === 'data') {
      if (!size || size === 0xffffffff || start + size > b.length) size = b.length - start;
      return fmt ? { fmt, data: b.subarray(start, start + size) } : null;
    }
    if (id === 'fmt ') fmt = b.subarray(start, start + size);
    o = start + size + (size % 2);
  }
  return null;
}

/** Joins WAV clips of the same format into one. */
function joinWav(clips: Uint8Array[]) {
  const parts = clips.map(samplesOf);
  if (parts.some((p) => !p)) return null;
  const { fmt } = parts[0]!;
  const total = parts.reduce((n, p) => n + p!.data.length, 0);
  const out = new Uint8Array(20 + fmt.length + 8 + total);
  const v = new DataView(out.buffer);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, out.length - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, fmt.length, true);
  out.set(fmt, 20);
  str(20 + fmt.length, 'data');
  v.setUint32(24 + fmt.length, total, true);
  let o = 28 + fmt.length;
  for (const p of parts) {
    out.set(p!.data, o);
    o += p!.data.length;
  }
  return out;
}

/** Groq's Orpheus: every piece voiced in parallel, joined into one clip. */
async function orpheus(key: string, text: string) {
  const results = await Promise.all(
    pieces(text).map(async (input) => {
      const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'canopylabs/orpheus-v1-english', input: CUE + input, voice: GROQ_VOICE, response_format: 'wav' }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { status: res.status, detail: await res.text().catch(() => ''), audio: null };
      return { status: 200, detail: '', audio: new Uint8Array(await res.arrayBuffer()), left: res.headers.get('x-ratelimit-remaining-requests') };
    }),
  );
  const failed = results.find((r) => !r.audio);
  if (failed) {
    if (failed.status === 400 || failed.status === 403) console.error('Groq text-to-speech refused:', failed.detail.slice(0, 300));
    return { status: failed.status, detail: failed.detail, audio: null, left: null };
  }
  return { status: 200, detail: '', audio: joinWav(results.map((r) => r.audio!)), left: results.at(-1)?.left ?? null };
}

/** GET /api/speak: whether this server can speak and transcribe (any voice key set). */
export async function GET() {
  return json({ live: Boolean(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY) });
}

export async function POST(request: Request) {
  const groq = process.env.GROQ_API_KEY;
  const key = process.env.GEMINI_API_KEY;
  if (!key && !groq) return json({ error: 'no_key' }, 503);
  let input: { text?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const text = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > MAX_CHARS) return json({ error: 'bad_request' }, 400);

  let last = 'unavailable';
  const quotas: ReturnType<typeof quotaOf>[] = [];
  const started = Date.now();

  const viaGemini = async (budget: number): Promise<Response | null> => {
    const deadline = started + budget;
    for (const route of key ? ROUTES : []) {
      if ((resting.get(route.model) ?? 0) > Date.now()) {
        last = 'quota';
        continue;
      }
      const left = deadline - Date.now();
      if (left < 3000) break;
      const url = route.via === 'interactions' ? `${BASE}/interactions` : `${BASE}/models/${route.model}:generateContent`;
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key! },
          body: JSON.stringify(body(route, text)),
          signal: AbortSignal.timeout(left),
        });
      } catch {
        if (last !== 'quota') last = 'unavailable';
        continue;
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        if (res.status === 400 && /api key/i.test(detail)) {
          if (!groq) return json({ error: 'bad_key' }, 502);
          console.error('Gemini key refused for speech.');
          break;
        }
        if (res.status === 429) {
          last = 'quota';
          const q = quotaOf(detail);
          quotas.push(q);
          rest(route.model, q);
        } else if (last !== 'quota') last = 'unavailable';
        continue;
      }
      const audio = findAudio(await res.json().catch(() => null));
      if (!audio) continue;
      const bytes = Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0));
      const out = isWav(bytes) ? bytes : wav(bytes, rateOf(audio.mime));
      return new Response(out, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-margin-model': route.model } });
    }
    return null;
  };

  const viaGroq = async (): Promise<Response | null> => {
    if (!groq) return null;
    const r = await orpheus(groq, text).catch(() => ({ status: 0, detail: '', audio: null, left: null }));
    if (r.audio) {
      return new Response(r.audio, {
        headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-margin-model': 'orpheus', ...(r.left ? { 'x-margin-left-today': r.left } : {}) },
      });
    }
    if (r.status === 429) {
      last = 'quota';
      quotas.push(quotaOf(r.detail));
    } else if (last !== 'quota') last = 'unavailable';
    return null;
  };

  // Whichever goes first, the whole request stays inside the browser's 30 s wait.
  const done =
    SPEAK_FIRST === 'groq'
      ? ((await viaGroq()) ?? (await viaGemini(25_000)))
      : ((await viaGemini(groq ? 20_000 : 25_000)) ?? (await viaGroq()));
  if (done) return done;
  // "Out for the day" only when every voice tried (Groq's included) is out for the day.
  return json({ error: last, ...(last === 'quota' ? quotaBody(quotas) : {}) }, last === 'quota' ? 429 : 502);
}
