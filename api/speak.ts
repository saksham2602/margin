/**
 * POST /api/speak — turns a short passage into speech with a Gemini voice and returns it as audio/wav.
 *
 * The newest speech models use the Interactions API; older ones speak through generateContent. Both are
 * tried in order, and whatever comes back (a WAV, or raw 16-bit PCM) is returned as a playable WAV.
 * The client sends at most ~1,200 characters at a time and falls back to the browser's voice on any error.
 */

const VOICE = process.env.GEMINI_VOICE || 'Sulafat'; // "Warm", in Google's own voice list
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
    retry: secs(/"retryDelay":\s*"([^"]+)"|retry in ([\dhms.]+)/i.exec(detail)?.slice(1).find(Boolean)),
  };
}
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

export async function POST(request: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'no_key' }, 503);
  let input: { text?: unknown };
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const text = typeof input.text === 'string' ? input.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > MAX_CHARS) return json({ error: 'bad_request' }, 400);

  const deadline = Date.now() + 25_000;
  let last = 'unavailable';
  const quotas: ReturnType<typeof quotaOf>[] = [];
  for (const route of ROUTES) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    const url = route.via === 'interactions' ? `${BASE}/interactions` : `${BASE}/models/${route.model}:generateContent`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body(route, text)),
        signal: AbortSignal.timeout(left),
      });
    } catch {
      last = 'unavailable';
      continue;
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (res.status === 400 && /api key/i.test(detail)) return json({ error: 'bad_key' }, 502);
      last = res.status === 429 ? 'quota' : 'unavailable';
      if (res.status === 429) quotas.push(quotaOf(detail));
      continue;
    }
    const audio = findAudio(await res.json().catch(() => null));
    if (!audio) continue;
    const bytes = Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0));
    const out = isWav(bytes) ? bytes : wav(bytes, rateOf(audio.mime));
    return new Response(out, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-margin-model': route.model } });
  }
  return json({ error: last, ...(last === 'quota' ? quotaBody(quotas) : {}) }, last === 'quota' ? 429 : 502);
}
