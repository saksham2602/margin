import { allSentences, type Doc } from './doc';

export type Segment = { text: string; cites: string[] };
/** `general`: answered from general knowledge, because the document doesn't cover the question. */
export type Answer = { segments: Segment[]; followups: string[]; saved?: boolean; model?: string; general?: boolean };
export type AskError = 'no_key' | 'quota' | 'bad_key' | 'offline' | 'unavailable' | 'bad_request';
export type Turn = { q: string; a: string };

export const ERROR_COPY: Record<AskError, string> = {
  no_key: 'Live answers are switched off on this copy of Margin.',
  quota: 'Margin is getting a lot of questions right now. Give it a little while and ask again.',
  bad_key: 'The Gemini key on this server was refused. The owner needs to replace it.',
  offline: 'Margin can’t reach the server. Check your connection and ask again.',
  unavailable: 'Gemini didn’t answer this time. Ask again in a moment.',
  bad_request: 'That question couldn’t be sent. Try a shorter one.',
};

let liveCache: Promise<boolean> | null = null;
export function isLive(): Promise<boolean> {
  liveCache ??= fetch('/api/ask')
    .then((r) => (r.ok ? r.json() : { live: false }))
    .then((d: { live?: boolean }) => Boolean(d.live))
    .catch(() => false)
    // A failed check (server restarting, offline) is asked again next time instead of sticking.
    .then((live) => (live ? true : ((liveCache = null), false)));
  return liveCache;
}

export async function askLive(doc: Doc, question: string, history: Turn[], stop?: AbortSignal): Promise<Answer> {
  const timeout = AbortSignal.timeout(35_000);
  const signal = stop ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([stop, timeout]) : stop) : timeout;
  let res: Response;
  try {
    res = await fetch('/api/ask', {
      signal,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: doc.title, question, history, sentences: allSentences(doc) }),
    });
  } catch {
    throw 'offline' satisfies AskError;
  }
  const data = (await res.json().catch(() => ({}))) as { error?: AskError; answer?: Segment[]; followups?: string[]; model?: string; from?: string };
  if (!res.ok || !data.answer) throw (data.error ?? 'unavailable') satisfies AskError;
  return { segments: data.answer, followups: data.followups ?? [], model: data.model, general: data.from === 'general' };
}

export const answerText = (a: Answer) => a.segments.map((s) => s.text).join(' ');
