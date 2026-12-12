import { useSyncExternalStore } from 'react';
import { isLive } from './answer';
import { island } from './island';

/**
 * Voice. With the server's Gemini key on:
 *  - asking out loud records a short clip, stops by itself when you pause, and Gemini writes it down;
 *  - answers and documents are read by a Gemini voice, fetched a chunk ahead so playback doesn't stall.
 * Without the key, or when Gemini is busy, the browser's own recognition and voices take over.
 * One session at a time; starting anything stops whatever was running.
 */

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

export type VoiceState =
  | { mode: 'idle' }
  | { mode: 'listening'; heard: boolean }
  | { mode: 'transcribing' }
  | { mode: 'speaking'; key: string; at: number; total: number; loading: boolean };

type Item = { text: string; onStart?: () => void };
type ListenOpts = { onText: (text: string) => void; onFinal: (text: string) => void; hint?: string };

let state: VoiceState = { mode: 'idle' };
const subs = new Set<() => void>();
const emit = (next: VoiceState) => {
  state = next;
  subs.forEach((f) => f());
};
// Every session gets a token; callbacks from a session that has since been stopped are ignored.
let token = 0;
let rec: Recognition | null = null;
let current: SpeechSynthesisUtterance | null = null;
let recording: { finish: () => void; cancel: () => void } | null = null;
let player: HTMLAudioElement | null = null;
let ticking = 0;
// After Gemini refuses (quota, outage), use the browser for a while instead of asking again each time.
let serverSpeechUntil = 0;
let serverHearUntil = 0;
// One audio context for the meter, made inside the click: one made later can start suspended and hear nothing.
let meterCtx: AudioContext | null = null;
function wakeMeter() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  meterCtx ??= new Ctx();
  meterCtx.resume().catch(() => {});
  return meterCtx;
}

const Ctor = (): RecognitionCtor | undefined =>
  typeof window === 'undefined' ? undefined : ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
    (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition);
const canRecord = () => typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
const canPlay = () => typeof window !== 'undefined' && typeof Audio !== 'undefined';

const MIC_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone is blocked',
  'service-not-allowed': 'Microphone is blocked',
  NotAllowedError: 'Microphone is blocked',
  SecurityError: 'Microphone is blocked',
  'audio-capture': 'No microphone found',
  NotFoundError: 'No microphone found',
  NotReadableError: 'The microphone is busy',
  network: 'Voice needs a connection',
  'no-speech': 'Didn’t catch that',
};
const micError = (code: string) => island.set({ mode: 'error', label: MIC_ERRORS[code] ?? 'Didn’t catch that' }, 2600);

/* ───────────── Listening ───────────── */

const RECORD_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
const SILENCE_MS = 1300; // a pause this long after speaking ends the question
const WAIT_MS = 7000; // nothing said for this long: give up
const MAX_MS = 30000;

const setLevel = (n: number) => document.documentElement.style.setProperty('--mic-level', n.toFixed(3));

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Records until the speaker pauses, then has Gemini write it down. Resolves false if it couldn't start. */
async function listenWithGemini(mine: number, opts: ListenOpts): Promise<boolean> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (err) {
    if (mine !== token) return true;
    emit({ mode: 'idle' });
    micError((err as DOMException).name);
    return true;
  }
  if (mine !== token) {
    stream.getTracks().forEach((t) => t.stop());
    return true;
  }
  const type = RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    return false;
  }

  // Level meter and pause detection from the same analyser.
  const ctx = wakeMeter();
  if (!ctx) {
    stream.getTracks().forEach((t) => t.stop());
    return false;
  }
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  const source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const chunks: Blob[] = [];
  const started = performance.now();
  let noise = 0.006;
  let voiced = 0;
  let manual = false;
  let heard = false;
  let lastVoice = 0;
  let last = started;
  let cancelled = false;

  const done = () => {
    clearInterval(meter);
    setLevel(0);
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
  };
  const meter = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    const dt = now - last;
    last = now;
    // The threshold follows the room. The noise floor drops quickly and rises slowly, so a steady hum
    // (a fan, traffic) is learned within seconds while bursts of speech barely move it.
    noise = rms < noise ? noise * 0.8 + rms * 0.2 : noise * 0.99 + rms * 0.01;
    const speaking = rms > Math.max(0.01, noise * 2.4 + 0.004);
    if (speaking) {
      voiced += dt;
      lastVoice = now;
      if (!heard && voiced > 200) {
        heard = true;
        emit({ mode: 'listening', heard: true });
      }
    }
    setLevel(Math.min(1, rms / 0.1));
    const elapsed = now - started;
    if ((heard && now - lastVoice > SILENCE_MS) || (!heard && elapsed > WAIT_MS) || elapsed > MAX_MS) finish();
  }, 40);

  const finish = () => {
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const handle = {
    finish: () => {
      manual = true; // tapping the mic means "that's my question", so send it even if it was quiet
      finish();
    },
    cancel: () => {
      cancelled = true;
      finish();
    },
  };
  recording = handle;
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    done();
    if (recording === handle) recording = null;
    if (cancelled || mine !== token) return;
    // A quiet voice that never crossed the threshold still gets a try if there was some sound in it.
    if (!heard && !(manual && performance.now() - started > 600) && voiced < 120) {
      emit({ mode: 'idle' });
      return micError('no-speech');
    }
    emit({ mode: 'transcribing' });
    island.set({ mode: 'thinking', label: 'Writing it down' });
    let text = '';
    let failed = false;
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' });
      const res = await fetch('/api/hear', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ audio: await toBase64(blob), mime: blob.type, title: opts.hint ?? '' }),
        signal: AbortSignal.timeout(25000),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string };
      failed = !res.ok;
      text = data.text?.trim() ?? '';
    } catch {
      failed = true;
    }
    if (mine !== token) return;
    emit({ mode: 'idle' });
    if (failed) {
      serverHearUntil = Date.now() + 60_000;
      return island.set({ mode: 'error', label: Ctor() ? 'Try the mic again' : 'Couldn’t write that down' }, 2600);
    }
    if (!text) return micError('no-speech');
    island.set({ mode: 'idle' });
    opts.onText(text);
    opts.onFinal(text);
  };
  recorder.start(250);
  emit({ mode: 'listening', heard: false });
  island.set({ mode: 'voice', label: 'Listening' });
  return true;
}

/** The browser's own recognition: words appear as they're heard. */
function listenWithBrowser(mine: number, opts: ListenOpts) {
  const R = Ctor();
  if (!R) {
    emit({ mode: 'idle' });
    return island.set({ mode: 'error', label: 'Voice isn’t available here' }, 2600);
  }
  const r = new R();
  rec = r;
  r.lang = navigator.language || 'en-US';
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  let heard = '';
  let failed = '';
  r.onresult = (e) => {
    if (mine !== token) return;
    let final = '';
    let interim = '';
    for (let i = 0; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) final += res[0].transcript;
      else interim += res[0].transcript;
    }
    heard = final.trim();
    if (state.mode === 'listening' && !state.heard) emit({ mode: 'listening', heard: true });
    opts.onText((final + interim).trim());
  };
  r.onerror = (e) => {
    failed = e.error;
  };
  r.onend = () => {
    if (mine !== token) return;
    rec = null;
    emit({ mode: 'idle' });
    if (heard) {
      island.set({ mode: 'idle' });
      opts.onFinal(heard);
    } else if (failed !== 'aborted') micError(failed);
  };
  emit({ mode: 'listening', heard: false });
  island.set({ mode: 'voice', label: 'Listening' });
  try {
    r.start();
  } catch {
    emit({ mode: 'idle' });
    island.set({ mode: 'error', label: 'Voice isn’t available here' }, 2600);
  }
}

/* ───────────── Speaking ───────────── */

/** The best English voice on offer: natural or neural voices first (Edge, newer Windows and macOS), then Google's. */
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  const lang = (navigator.language || 'en-US').toLowerCase();
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural/i.test(v.name) ? 8 : 0) +
    (/google/i.test(v.name) ? 4 : 0) +
    (/samantha|ava|allison|serena|daniel|karen|moira|aria|jenny|sonia/i.test(v.name) ? 3 : 0) +
    (v.lang.toLowerCase() === lang ? 2 : 0) +
    (v.default ? 1 : 0);
  return english.sort((a, b) => score(b) - score(a))[0] ?? null;
}
// Chrome fills the voice list late; asking once early means it is ready by the first click.
if (typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices();

const clean = (t: string) => t.replace(/^•\s*/, '').replace(/\s+/g, ' ').trim();
const finished = () => {
  current = null;
  emit({ mode: 'idle' });
  island.set({ mode: 'done', label: 'Finished reading' }, 1800);
};

/** Reads items with the browser's voice from `from` on, one utterance each (Chrome cuts long ones off). */
function sayWithBrowser(mine: number, key: string, items: Item[], from: number) {
  if (!('speechSynthesis' in window)) return finished();
  island.set({ mode: 'voice', label: 'Reading aloud' });
  const v = pickVoice();
  const next = (i: number) => {
    if (mine !== token) return;
    if (i >= items.length) return finished();
    const u = new SpeechSynthesisUtterance(clean(items[i].text));
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.rate = 1.02;
    u.onstart = () => {
      if (mine !== token) return;
      emit({ mode: 'speaking', key, at: i, total: items.length, loading: false });
      items[i].onStart?.();
    };
    u.onend = () => next(i + 1);
    u.onerror = (e) => {
      if (mine !== token || e.error === 'interrupted' || e.error === 'canceled') return;
      next(i + 1);
    };
    current = u; // held so the browser doesn't collect it before `onend` fires
    speechSynthesis.speak(u);
  };
  next(from);
}

/**
 * Items grouped into requests. The first is short so sound starts quickly (Gemini takes ~5 s however short
 * the text); later ones grow, since each is fetched while the one before it plays.
 */
type Chunk = { text: string; parts: { item: number; at: number }[] };
const SIZES = [220, 420, 700];
const LIMIT = 850;
function chunk(items: Item[]): Chunk[] {
  const out: Chunk[] = [];
  let cur: Chunk = { text: '', parts: [] };
  items.forEach((it, i) => {
    let t = clean(it.text);
    const room = SIZES[Math.min(out.length, SIZES.length - 1)];
    if (cur.text && cur.text.length + t.length + 1 > room) {
      out.push(cur);
      cur = { text: '', parts: [] };
    }
    // A single sentence too long for one request is split at a space; only its first piece marks it.
    let first = true;
    while (t.length > LIMIT) {
      const cut = t.lastIndexOf(' ', LIMIT);
      const piece = t.slice(0, cut > 200 ? cut : LIMIT);
      if (cur.text) out.push(cur);
      out.push({ text: piece, parts: first ? [{ item: i, at: 0 }] : [] });
      cur = { text: '', parts: [] };
      t = t.slice(piece.length).trim();
      first = false;
    }
    if (first) cur.parts.push({ item: i, at: cur.text ? cur.text.length + 1 : 0 });
    cur.text = cur.text ? `${cur.text} ${t}` : t;
  });
  if (cur.text) out.push(cur);
  return out;
}

// Spoken audio is kept for the session, so hearing an answer again starts at once.
const clips = new Map<string, Promise<string>>();
function fetchClip(text: string): Promise<string> {
  const hit = clips.get(text);
  if (hit) return hit;
  const p = fetch('/api/speak', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(30000),
  }).then(async (res) => {
    if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) {
      if (res.status === 429 || res.status === 503) serverSpeechUntil = Date.now() + 5 * 60_000;
      throw new Error(String(res.status));
    }
    return URL.createObjectURL(await res.blob());
  });
  clips.set(text, p);
  p.catch(() => clips.delete(text));
  if (clips.size > 60) {
    const [oldest, url] = clips.entries().next().value!;
    clips.delete(oldest);
    url.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  }
  return p;
}

// A silent WAV, played inside the click so Safari lets the same element play the real audio later.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
function unlockPlayer() {
  player ??= new Audio();
  player.preload = 'auto';
  player.src = SILENCE;
  player.play().catch(() => {});
  return player;
}

async function sayWithGemini(mine: number, key: string, items: Item[], audio: HTMLAudioElement) {
  const chunks = chunk(items);
  const ready = new Set<number>();
  const load = (c: number) => {
    if (c >= chunks.length) return null;
    const p = fetchClip(chunks[c].text);
    p.then(() => ready.add(c)).catch(() => {});
    return p;
  };
  load(0);
  load(1);
  for (let c = 0; c < chunks.length; c++) {
    const ch = chunks[c];
    const firstItem = ch.parts[0]?.item ?? (state.mode === 'speaking' ? state.at : 0);
    let url: string;
    try {
      if (!ready.has(c) && state.mode === 'speaking' && !state.loading) {
        emit({ mode: 'speaking', key, at: firstItem, total: items.length, loading: true });
      }
      url = await load(c)!;
    } catch {
      if (mine !== token) return;
      // Gemini is out for now: the browser voice picks up exactly where this left off.
      return sayWithBrowser(mine, key, items, firstItem);
    }
    if (mine !== token) return;
    load(c + 1);
    load(c + 2);
    const ok = await playChunk(mine, key, items, ch, url, audio);
    if (!ok) {
      if (mine !== token) return;
      return sayWithBrowser(mine, key, items, firstItem);
    }
  }
  if (mine === token) finished();
}

/** Plays one clip, marking each item as playback reaches its share of the clip (by character position). */
function playChunk(mine: number, key: string, items: Item[], ch: Chunk, url: string, audio: HTMLAudioElement) {
  return new Promise<boolean>((resolve) => {
    let next = 0;
    const mark = () => {
      if (mine !== token) return;
      const d = audio.duration;
      if (!isFinite(d) || !d) return;
      // ~0.25 s of lead-in silence on every clip, then speech spread evenly over the characters.
      const speech = Math.max(0.1, d - 0.35);
      while (next < ch.parts.length && audio.currentTime >= 0.25 + (ch.parts[next].at / ch.text.length) * speech - 0.05) {
        const p = ch.parts[next++];
        emit({ mode: 'speaking', key, at: p.item, total: items.length, loading: false });
        items[p.item].onStart?.();
      }
    };
    const tick = () => {
      mark();
      if (mine === token && !audio.paused) ticking = requestAnimationFrame(tick);
    };
    const end = (ok: boolean) => {
      cancelAnimationFrame(ticking);
      audio.onplaying = audio.onended = audio.onerror = audio.ontimeupdate = null;
      resolve(ok);
    };
    audio.onplaying = () => {
      if (mine !== token) return end(true);
      island.set({ mode: 'voice', label: 'Reading aloud' });
      emit({ mode: 'speaking', key, at: ch.parts[0]?.item ?? (state.mode === 'speaking' ? state.at : 0), total: items.length, loading: false });
      mark();
      cancelAnimationFrame(ticking);
      ticking = requestAnimationFrame(tick);
    };
    audio.ontimeupdate = mark; // keeps marking when the tab is in the background and frames stop
    audio.onended = () => {
      mark();
      end(true);
    };
    audio.onerror = () => end(false);
    audio.src = url;
    audio.play().catch(() => end(false));
  });
}

/* ───────────── Public ───────────── */

export const voice = {
  get: () => state,
  canListen: () => canRecord() || Boolean(Ctor()),
  canSpeak: () => canPlay() || (typeof window !== 'undefined' && 'speechSynthesis' in window),

  /** Stops everything: recording (discarding it), recognition and reading aloud. */
  stop() {
    token++;
    recording?.cancel();
    recording = null;
    rec?.abort();
    rec = null;
    if (current) current.onend = null;
    current = null;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    cancelAnimationFrame(ticking);
    if (player) {
      player.onplaying = player.onended = player.onerror = player.ontimeupdate = null;
      player.pause();
    }
    if (state.mode !== 'idle') {
      emit({ mode: 'idle' });
      island.set({ mode: 'idle' });
    }
  },

  /** "I'm done talking": ends a recording and writes it down now rather than waiting for the pause. */
  finish() {
    if (recording) recording.finish();
    else if (rec) rec.stop();
    else voice.stop();
  },

  /** Ask out loud. `onText` shows what was heard; `onFinal` gets the whole question once it's written down. */
  listen(opts: ListenOpts) {
    voice.stop();
    const mine = ++token;
    if (canRecord()) wakeMeter();
    emit({ mode: 'listening', heard: false });
    island.set({ mode: 'voice', label: 'Listening' });
    void (async () => {
      const server = canRecord() && Date.now() > serverHearUntil && (await isLive());
      if (mine !== token) return;
      if (server && (await listenWithGemini(mine, opts))) return;
      if (mine === token) listenWithBrowser(mine, opts);
    })();
  },

  /**
   * Starts fetching the opening of something that's about to be read (the pointer is on its Listen
   * button), which takes a second or so off the ~5 s wait for Gemini's first words.
   */
  prepare(items: Item[]) {
    if (!items.length || !canPlay() || Date.now() < serverSpeechUntil) return;
    void isLive().then((live) => {
      if (live) fetchClip(chunk(items)[0].text).catch(() => {});
    });
  },

  /**
   * Reads items aloud (a sentence or an answer part each), calling `onStart` as each begins so the page
   * can follow along.
   */
  say(key: string, items: Item[]) {
    if (!items.length) return;
    voice.stop();
    const mine = ++token;
    const audio = canPlay() ? unlockPlayer() : null;
    emit({ mode: 'speaking', key, at: 0, total: items.length, loading: true });
    island.set({ mode: 'voice', label: 'Getting the voice ready' });
    void (async () => {
      const server = audio && Date.now() > serverSpeechUntil && (await isLive());
      if (mine !== token) return;
      if (server) sayWithGemini(mine, key, items, audio);
      else sayWithBrowser(mine, key, items, 0);
    })();
  },
};

export function useVoice() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );
}

// Leaving the page mid-sentence would otherwise keep talking in some browsers.
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => voice.stop());
