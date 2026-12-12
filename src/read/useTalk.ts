import { useEffect, useRef, useState } from 'react';
import { island } from '../lib/island';
import type { Exchange } from '../lib/library';
import { voice } from '../lib/voice';

/**
 * Talk: a hands-free conversation with Margin about the open document.
 *
 *   tap Talk → (chime) you ask → Margin answers aloud, sources following along → she offers two
 *   follow-ups the document answers → (chime) you reply straight away: "the second one", "yes",
 *   a new question, or "that's all".
 *
 * If you say nothing for a few seconds she goes quiet and waits for "Hey Margin…". After 90 s without
 * being addressed, Talk ends by itself. Anything else that takes the voice over (Escape, another
 * Listen button, opening a document) ends it too.
 */

export type TalkPhase = 'off' | 'listening' | 'waiting' | 'thinking' | 'speaking';
type Item = { text: string; onStart?: () => void };

type Deps = {
  title: string;
  /** Asks a question the normal way; resolves with the exchange, or undefined if it was stopped. */
  ask: (q: string) => Promise<Exchange | undefined>;
  /** The answer's parts, each turning the document to its source as it is spoken. */
  parts: (ex: Exchange) => Item[];
  /** Follow-up questions worth offering after this answer (ones the document answers). */
  offers: (ex?: Exchange) => string[];
  /** Shows what was heard in the question box. */
  onHeard: (text: string) => void;
};

const OPEN_WAIT = 8000; // after Margin speaks: reply without her name for this long
const WAKE_WAIT = 20000; // one listening window while waiting for "Hey Margin"
const IDLE = 90_000; // not addressed for this long: Talk ends

// "Hey Margin", "OK Margin", "Margin," near the start of what was said.
const WAKE = /\b(?:(?:hey|hi|hello|okay|ok|yo)[\s,]+)?margin\b[\s,.!?:;-]*/i;
// Ways of saying "that's all". An utterance made only of these (with at least one real closer, so a bare
// "okay" still means yes) ends the conversation: "No thanks, I'm good", "Okay cool, thank you Margin".
const CLOSERS = [
  "that's all", "that's it", "that's everything", "that is all", "i'm good", "i'm fine", "i'm done", "i'm all set",
  "all good", "we're done", "we're good", "nothing else", "nothing more", "no more", "never mind", "nevermind",
  'good night', 'goodnight', 'goodbye', 'bye', 'see you', 'stop talking', 'stop', 'thank you', 'thanks', 'cheers',
  'no', 'nope', 'nah', 'enough',
];
const FILLER = ['okay', 'ok', 'cool', 'great', 'perfect', 'alright', 'all right', 'right', 'so', 'margin', 'hey', 'very much', 'much', 'for now', 'for that', 'that', 'then', 'really', 'yeah', 'and', 'but', 'i think', 'actually', 'for today'];
function isGoodbye(text: string) {
  let t = ` ${text.toLowerCase().replace(/’/g, "'").replace(/\bim\b/g, "i'm").replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  let closed = false;
  for (const p of CLOSERS) {
    const re = new RegExp(` ${p.replace(/'/g, "'?")} `, 'g');
    if (re.test(t)) {
      closed = true;
      t = t.replace(re, ' ');
    }
  }
  for (const p of FILLER) t = t.replace(new RegExp(` ${p} `, 'g'), ' ').replace(new RegExp(` ${p} `, 'g'), ' ');
  return closed && !t.trim();
}
// Checked second and third first: "the second one" also contains "one".
const ORDINALS: [number, RegExp][] = [
  [1, /\b(?:second|2nd|two)\b/i],
  [2, /\b(?:third|3rd|three)\b/i],
  [0, /\b(?:first|1st|one)\b/i],
];
const YES = /^(?:yes|yeah|yep|yup|sure|ok|okay|go on|go ahead|please|tell me|do it|that one)\b[^?]{0,16}$/i;

/** "The second one", "yes", "the last one": which offered follow-up was picked, if any. */
function choose(text: string, offered: string[]) {
  if (!offered.length) return null;
  const t = text.trim();
  if (t.split(/\s+/).length > 6) return null; // a real question that happens to contain "one"
  if (/\b(?:last|other|latter)(?: one)?\b/i.test(t)) return offered[offered.length - 1];
  const n = ORDINALS.find(([, re]) => re.test(t))?.[0];
  if (n !== undefined && n < offered.length) return offered[n];
  if (YES.test(t)) return offered[0];
  return null;
}

const QUESTION = /^(What|Who|Whom|Whose|When|Where|Why|How|Which|Is|Are|Was|Were|Does|Do|Did|Can|Could|Will|Would|Should|Has|Have)\b/;
const isQuestion = (q: string) => QUESTION.test(q.trim()) || q.trim().endsWith('?');

/**
 * A follow-up as it's said mid-sentence: "What is the cap?" becomes "what's the cap?", and a request
 * like "Summarise the key dates" becomes "I could summarise the key dates for you."
 */
function spoken(q: string) {
  let t = q.trim().replace(/[.!?]+$/, '');
  if (!isQuestion(q)) return `I could ${t.charAt(0).toLowerCase()}${t.slice(1)} for you.`;
  t = t.replace(/^(What|Who|Where|How|That) is\b/, (_, w: string) => `${w}'s`);
  // Lower-case a leading question word only, so names ("Lumen…") keep their capital.
  return `${QUESTION.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t}?`;
}

// How Margin hands the conversation back, varied so it doesn't sound like a menu read out each time.
const OFFER_TWO = [
  (a: string, b: string) => `Want to keep going? Maybe ${a} Or ${b}`,
  (a: string, b: string) => `There's more in here if you're curious, like ${a} Or ${b}`,
  (a: string, b: string) => `Anything else? A good one next might be ${a} Or ${b}`,
  (a: string, b: string) => `What next? Perhaps ${a} Or ${b}`,
];
const OFFER_ONE = [
  (a: string) => `Want to keep going? Maybe ${a}`,
  (a: string) => `Anything else? A good one next might be ${a}`,
  (a: string) => `There's more in here too, like ${a}`,
];
// When nothing to offer is a question, the offer itself is the sentence.
const OFFER_DO = (a: string, b?: string) => `Want to keep going? ${a}${b ? ` Or ${b.replace(/^I could/, 'I could also')}` : ''}`;
const tidy = (t: string) => {
  const s = t.trim().replace(/^[,.\s]+/, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function useTalk(deps: Deps) {
  const [phase, setPhase] = useState<TalkPhase>('off');
  const d = useRef(deps);
  d.current = deps;
  const active = useRef(false);
  const run = useRef(0);
  const offered = useRef<string[]>([]);
  const since = useRef(0);
  const fails = useRef(0);
  const turn = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = (id: number) => active.current && run.current === id;

  // Any voice session Talk starts carries this: if something else takes the voice over, Talk ends.
  const owned = () => ({ owner: 'talk', onStop: (next?: string) => next !== 'talk' && end('taken') });

  function end(why: 'user' | 'timeout' | 'error' | 'taken') {
    if (!active.current) return;
    active.current = false;
    run.current++;
    clearTimeout(timer.current);
    offered.current = [];
    setPhase('off');
    if (why !== 'taken') voice.stop('talk-end');
    voice.release();
    if (why === 'user' || why === 'timeout') {
      voice.chime('close');
      island.set({ mode: 'idle', label: why === 'timeout' ? 'Talk ended · it went quiet' : 'Talk ended' }, 2400);
    }
  }

  function listen(id: number, mode: 'open' | 'wake') {
    if (!alive(id)) return;
    setPhase(mode === 'open' ? 'listening' : 'waiting');
    const go = () => {
      if (!alive(id)) return;
      voice.listen({
        ...owned(),
        hold: true,
        hint: d.current.title,
        wait: mode === 'open' ? OPEN_WAIT : WAKE_WAIT,
        label: mode === 'open' ? 'Listening' : 'Say “Hey Margin”',
        // Waiting for the wake word hears everything said in the room; the browser's own recognition does
        // that for free, so Gemini's quota goes only on questions meant for Margin.
        prefer: mode === 'wake' ? 'browser' : undefined,
        onText: (t) => mode === 'open' && d.current.onHeard(t),
        onFinal: (t) => {
          fails.current = 0;
          void heard(id, t, mode);
        },
        onNothing: () => {
          if (!alive(id)) return;
          fails.current = 0;
          if (mode === 'wake' && Date.now() - since.current > IDLE) return end('timeout');
          listen(id, 'wake');
        },
        // One failure (Gemini busy, say) is retried: the next turn falls back to the browser's recognition.
        onFail: () => (++fails.current > 1 ? end('error') : listen(id, mode)),
      });
    };
    clearTimeout(timer.current);
    // The chime says "your turn"; listening starts after it so it isn't mistaken for speech.
    if (mode === 'open') timer.current = setTimeout(go, voice.chime('open'));
    else go();
  }

  async function heard(id: number, raw: string, mode: 'open' | 'wake') {
    if (!alive(id)) return;
    let text = raw.trim();
    const m = WAKE.exec(text);
    const named = m !== null && m.index <= 24;
    if (mode === 'wake') {
      // Talk in the room that isn't addressed to Margin is ignored.
      if (!named) return listen(id, 'wake');
      text = text.slice(m!.index + m![0].length);
      since.current = Date.now();
      if (!text.trim()) return listen(id, 'open'); // just "Hey Margin": chime, then listen
    } else if (named) {
      text = text.slice(m!.index + m![0].length) || text;
    }
    since.current = Date.now();
    if (isGoodbye(text)) return end('user');
    const q = choose(text, offered.current) ?? tidy(text);
    d.current.onHeard(q);
    setPhase('thinking');
    const ex = await d.current.ask(q);
    if (!alive(id)) return;
    if (!ex) return end('user'); // stopped from the island
    speak(id, ex);
  }

  function speak(id: number, ex: Exchange) {
    // Questions first: "like what's the cap?" reads well; "like I could summarise…" doesn't.
    const offers = ex.answer ? [...d.current.offers(ex).slice(0, 2)].sort((x, y) => Number(isQuestion(y)) - Number(isQuestion(x))) : [];
    offered.current = offers;
    const items: Item[] = ex.answer ? d.current.parts(ex) : [{ text: 'Sorry, I couldn’t get an answer just now. Try asking again in a moment.' }];
    const n = turn.current++;
    const [a, b] = offers.map(spoken);
    if (offers.length && !isQuestion(offers[0])) items.push({ text: OFFER_DO(a, b) });
    else if (offers.length === 1) items.push({ text: OFFER_ONE[n % OFFER_ONE.length](a) });
    else if (offers.length > 1) items.push({ text: OFFER_TWO[n % OFFER_TWO.length](a, b) });
    setPhase('speaking');
    voice.say(ex.answer ? `ex:${ex.id}` : 'talk', items, { ...owned(), onDone: () => listen(id, 'open') });
  }

  const start = () => {
    if (active.current) return;
    active.current = true;
    fails.current = 0;
    const id = ++run.current;
    since.current = Date.now();
    offered.current = d.current.offers().slice(0, 3); // "the first one" works from the very start
    listen(id, 'open');
  };

  /** Cuts Margin off (or wakes her) and listens now. */
  const interrupt = () => {
    if (!active.current) return start();
    since.current = Date.now();
    listen(run.current, 'open');
  };

  useEffect(
    () => () => {
      if (active.current) end('taken');
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return { phase, on: phase !== 'off', start, interrupt, end: () => end('user') };
}
