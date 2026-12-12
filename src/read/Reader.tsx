import { motion, useDragControls, type PanInfo } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AskBar, type AskBarHandle } from '../components/AskBar';
import { Bar } from '../components/Bar';
import { Palette, type Command } from '../components/Palette';
import { answerText, askLive, ERROR_COPY, isLive, type Answer, type AskError } from '../lib/answer';
import { buildDoc, paraOf, readPasted, type Doc } from '../lib/doc';
import { island, useIslandDeck } from '../lib/island';
import { library, type Exchange } from '../lib/library';
import { EASE, reducedMotion } from '../lib/motion';
import { navigate, useRoute } from '../lib/router';
import { useVoice, voice } from '../lib/voice';
import { sampleDoc, SAMPLES, savedAnswer, savedQuestions } from '../samples';
import { Chat, numberCites } from './Chat';
import { DocPane, type DocPaneHandle } from './DocPane';
import { Start } from './Start';
import { useTalk } from './useTalk';

const QUICK = ['Summarise this in five points', 'List the key dates and numbers', 'What is the main point?', 'What questions does this leave open?'];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

export function Reader() {
  const { params } = useRoute();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [chat, setChat] = useState<Exchange[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [marked, setMarked] = useState<{ sid: string; key: number } | null>(null);
  const [activeCite, setActiveCite] = useState<{ exchangeId: string; n: number } | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A link that came through but reads badly, held until the visitor chooses to open it anyway.
  const [rough, setRough] = useState<Doc | null>(null);
  const [q, setQ] = useState('');
  const [palette, setPalette] = useState(false);
  const [recent, setRecent] = useState(() => library.list());
  const [sheet, setSheet] = useState<'peek' | 'open'>('peek');
  const [vh, setVh] = useState(() => window.innerHeight);
  const pane = useRef<DocPaneHandle>(null);
  const askBox = useRef<AskBarHandle>(null);
  const pendingQ = useRef<string | null>(null);
  // The question being answered right now, so it can be stopped from the island.
  const asking = useRef<AbortController | null>(null);
  // The open document's id, and every timer that belongs to it, so nothing from one document leaks into the next.
  const docId = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => void timers.current.push(setTimeout(fn, ms));
  const clearTimers = () => {
    timers.current.forEach((t) => (clearTimeout(t), clearInterval(t)));
    timers.current = [];
  };
  const narrow = useMedia('(max-width: 899px)');
  const v = useVoice();
  const readingDoc = v.mode === 'speaking' && v.key === 'doc';
  // The sentence being read aloud right now (document read-aloud only).
  const [spoken, setSpoken] = useState<string | null>(null);
  const drag = useDragControls();

  useEffect(() => {
    isLive().then(setLive);
    const r = () => setVh(window.innerHeight);
    window.addEventListener('resize', r);
    return () => {
      window.removeEventListener('resize', r);
      clearTimers();
      asking.current?.abort();
      voice.stop();
    };
  }, []);

  /** Shows a document, "reading" it in paragraph by paragraph while the island counts. */
  const open = useCallback((d: Doc, history: Exchange[] = [], question?: string) => {
    clearTimers();
    asking.current?.abort();
    voice.stop();
    docId.current = d.id;
    setPending(null);
    setPeek(null);
    setDoc(d);
    setChat(history);
    setFreshId(null);
    setMarked(null);
    setActiveCite(null);
    setError(null);
    setRough(null);
    setSheet('peek');
    library.save(d, history);
    setRecent(library.list());
    document.title = `${d.title} · Margin`;
    const total = d.paras.length;
    const body = d.paras.filter((p) => !p.heading).length;
    if (reducedMotion()) {
      setRevealed(total);
      island.set({ mode: 'done', label: `Ready · ${body} paragraphs` }, 2400);
      pendingQ.current = question ?? null;
      return;
    }
    setRevealed(0);
    pendingQ.current = question ?? null;
    const step = Math.max(1, Math.ceil(total / 22));
    let shown = 0;
    const t: ReturnType<typeof setInterval> = setInterval(() => {
      shown = Math.min(total, shown + step);
      setRevealed(shown);
      const k = d.paras.slice(0, shown).filter((p) => !p.heading).length;
      island.set({ mode: 'reading', label: `Reading ¶ ${Math.max(1, k)} / ${body}`, progress: k / body });
      if (shown >= total) {
        clearInterval(t);
        later(() => island.set({ mode: 'done', label: `Ready · ${body} paragraphs` }, 2400), 220);
      }
    }, 45);
    timers.current.push(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Route → document. ?sample=id, ?doc=id (library), optional &q= asks straight away.
  const key = params.toString();
  useEffect(() => {
    const sample = params.get('sample');
    const id = params.get('doc');
    const question = params.get('q') ?? undefined;
    if (sample) {
      const d = sampleDoc(sample);
      if (!d) return navigate('/read', { replace: true });
      const prior = library.get(d.id);
      if (doc?.id !== d.id) open(d, prior?.chat ?? [], question);
      else if (question) pendingQ.current = question;
      if (question) navigate(`/read?sample=${sample}`, { replace: true });
    } else if (id) {
      const entry = library.get(id);
      if (!entry) return navigate('/read', { replace: true });
      if (doc?.id !== id) open(entry.doc, entry.chat);
    } else {
      clearTimers();
      voice.stop();
      docId.current = null;
      setPending(null);
      setDoc(null);
      setChat([]);
      document.title = 'Margin · Read';
      island.set({ mode: 'idle' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const ask = useCallback(
    async (question: string): Promise<Exchange | undefined> => {
      if (!doc || pending) return;
      const askedOn = doc.id;
      const ctrl = new AbortController();
      asking.current = ctrl;
      if (voice.get().mode === 'speaking') voice.stop();
      setQ('');
      setPending(question);
      setSheet('open');
      island.set({ mode: 'thinking', label: 'Checking the page' });
      const history = chat.filter((c) => c.answer).slice(-3).map((c) => ({ q: c.q, a: answerText(c.answer!) }));
      let answer: Answer | undefined;
      let err: string | undefined;
      const saved = savedAnswer(doc, question);
      const sampleHint = doc.sampleId ? ' The suggested questions below have saved answers and still work.' : '';
      if (saved) {
        await wait(300); // a beat, so a saved answer doesn't feel canned
        if (!ctrl.signal.aborted) answer = saved;
      } else if ((live ?? (await isLive())) === false) {
        err = ERROR_COPY.no_key + sampleHint;
      } else {
        try {
          answer = await askLive(doc, question, history, ctrl.signal);
        } catch (code) {
          err = (ERROR_COPY[code as AskError] ?? ERROR_COPY.unavailable) + sampleHint;
        }
      }
      // Stopped, or the visitor opened another document while this one was answering: drop the result.
      if (ctrl.signal.aborted || docId.current !== askedOn) return;
      asking.current = null;
      const ex: Exchange = { id: `x${Date.now().toString(36)}`, q: question, answer, error: err, at: Date.now() };
      const next = [...chat, ex];
      setChat(next);
      setPending(null);
      setFreshId(ex.id);
      if (answer) {
        const n = numberCites(answer).length;
        island.set({ mode: 'done', label: `${answer.saved ? 'Saved' : 'Answer'} · ${n} ${n === 1 ? 'source' : 'sources'}` }, 3200);
        library.save(doc, next);
        setRecent(library.list());
        const first = numberCites(answer)[0];
        // While the answer is being read aloud (Talk), the jump is quiet: no focus taken, the island keeps talking.
        if (first && !narrow) later(() => cite(first, 1, ex.id, voice.get().mode === 'speaking'), Math.min(1400, answerText(answer).split(' ').length * 18 + 300));
      } else {
        island.set({ mode: 'error', label: 'No answer this time' }, 3200);
      }
      return ex;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, pending, chat, live, narrow],
  );

  // Ask the question carried in the URL once the document has finished reading in.
  useEffect(() => {
    if (doc && revealed >= doc.paras.length && pendingQ.current && !pending) {
      const question = pendingQ.current;
      pendingQ.current = null;
      later(() => ask(question), 350);
    }
  }, [doc, revealed, pending, ask]);

  const stop = () => {
    asking.current?.abort();
    asking.current = null;
    setPending(null);
    island.set({ mode: 'idle', label: 'Stopped' }, 1800);
  };

  const cite = (sid: string, n: number, exchangeId: string, quiet?: boolean) => {
    setActiveCite({ exchangeId, n });
    setMarked({ sid, key: Date.now() });
    if (narrow) setSheet('peek');
    // While an answer is read aloud the document follows along without taking keyboard focus,
    // and the island keeps saying "Reading aloud".
    if (quiet) {
      requestAnimationFrame(() => pane.current?.follow(sid));
      return;
    }
    // After the re-render that restarts the marker sweep, so focus lands on the live element.
    requestAnimationFrame(() => pane.current?.jump(sid));
    const para = doc?.paras.find((p) => p.id === paraOf(sid));
    island.set({ mode: 'done', label: `Source ${n}${para ? ` · ¶ ${para.n}` : ''}` }, 2200);
  };

  // The answer whose sources are on show: the one last cited from, else the latest.
  const shown = useMemo(() => (activeCite && chat.find((c) => c.id === activeCite.exchangeId)) || [...chat].reverse().find((c) => c.answer), [chat, activeCite]);
  /** Reads the document aloud from the paragraph in view (the top if you haven't scrolled), marking each sentence. */
  const docItems = () => {
    if (!doc) return [];
    const place = pane.current?.where() ?? { progress: 0, para: 1 };
    let from = place.progress < 0.02 ? 0 : Math.max(0, doc.paras.findIndex((p) => !p.heading && p.n >= place.para));
    if (from > 0 && doc.paras[from - 1].heading) from -= 1;
    return doc.paras.slice(from).flatMap((p) =>
      p.sentences.map((s) => ({
        text: s.text,
        onStart: () => {
          setSpoken(s.id);
          pane.current?.follow(s.id);
        },
      })),
    );
  };
  const listenDoc = () => {
    if (!doc) return;
    if (readingDoc) return voice.stop();
    if (narrow) setSheet('peek');
    voice.say('doc', docItems());
  };

  // Talk: hands-free questions and spoken answers.
  const talk = useTalk({
    title: doc?.title ?? '',
    ask,
    parts: (ex) => {
      const order = ex.answer ? numberCites(ex.answer) : [];
      return (ex.answer?.segments ?? []).map((seg) => {
        const sid = seg.cites[0];
        return { text: seg.text, onStart: sid ? () => cite(sid, order.indexOf(sid) + 1, ex.id, true) : undefined };
      });
    },
    offers: (ex) => {
      if (!doc) return [];
      if (!ex) return suggestions;
      const asked = new Set([...chat.map((c) => c.q.toLowerCase()), ex.q.toLowerCase()]);
      // Without a key only the saved questions can be answered, so those are the ones worth offering.
      const pool = doc.sampleId && live === false ? savedQuestions(doc) : (ex.answer?.followups ?? []);
      return pool.filter((f) => !asked.has(f.toLowerCase()));
    },
    onHeard: setQ,
  });
  const canTalk = voice.canListen() && voice.canSpeak();

  const margin = useMemo(() => {
    const map = new Map<string, number[]>();
    if (shown?.answer) numberCites(shown.answer).forEach((sid, i) => map.set(sid, [i + 1]));
    return map;
  }, [shown]);

  const suggestions = useMemo(() => {
    if (!doc) return [];
    const asked = new Set(chat.map((c) => c.q.toLowerCase()));
    const saved = savedQuestions(doc).filter((s) => !asked.has(s.toLowerCase()));
    const last = chat[chat.length - 1];
    if (doc.sampleId && (live === false || !last || last.error)) return saved.slice(0, 4);
    if (!last) return live ? QUICK : [];
    return (last.answer?.followups ?? []).filter((f) => !asked.has(f.toLowerCase())).slice(0, 3);
  }, [doc, chat, live]);

  // The server sends at most ~180k characters; say where that cuts off instead of failing quietly.
  const cutoff = useMemo(() => {
    if (!doc) return null;
    let chars = 0;
    for (const p of doc.paras) {
      for (const s of p.sentences) chars += s.text.length + 8;
      if (chars > 178_000) return p.n || null;
    }
    return null;
  }, [doc]);

  const notice =
    cutoff
      ? `This document is long. Answers can only use paragraphs 1 to ${cutoff}; later parts are past what the model can read in one go.`
      : live === false
      ? doc?.sampleId
        ? 'Live answers are off on this copy of Margin, so you’re seeing saved answers for this sample.'
        : 'Live answers are off on this copy of Margin, so questions about your own documents can’t be answered here yet. The samples still work.'
      : null;

  // Loading a PDF or a link.
  const fromFile = async (file: File) => {
    setRough(null);
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return setError('That file isn’t a PDF. Margin reads PDFs, web links and pasted text.');
    if (file.size > 40 * 1024 * 1024) return setError('That PDF is over 40 MB. Try a smaller one.');
    setLoading(true);
    setError(null);
    try {
      const { readPdf } = await import('../lib/pdf');
      const res = await readPdf(file, (page, total) => island.set({ mode: 'reading', label: `Reading page ${page} / ${total}`, progress: page / total }));
      if (res.paragraphs.join(' ').length < 200) throw new Error('empty');
      const pages = res.pages > 80 ? `first 80 of ${res.pages} pages` : `${res.pages} ${res.pages === 1 ? 'page' : 'pages'}`;
      const d = buildDoc({ title: res.title, source: `PDF · ${pages}`, kind: 'pdf' }, res.paragraphs);
      library.save(d, []);
      navigate(`/read?doc=${d.id}`);
    } catch (e) {
      island.set({ mode: 'error', label: 'Couldn’t read that PDF' }, 3000);
      setError(
        (e as Error)?.message === 'empty'
          ? 'Margin found almost no text in that PDF. It may be a scan; scanned pages aren’t supported yet. If you can copy its text, paste it in instead.'
          : 'That PDF couldn’t be opened. It may be damaged or password-protected.',
      );
    } finally {
      setLoading(false);
    }
  };

  const openNew = (d: Doc) => {
    setRough(null);
    library.save(d, []);
    navigate(`/read?doc=${d.id}`);
  };

  const fromLink = async (raw: string) => {
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setLoading(true);
    setError(null);
    setRough(null);
    island.set({ mode: 'thinking', label: `Fetching ${url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}` });
    try {
      const res = await fetch('/api/fetch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; title?: string; paragraphs?: string[]; source?: string; messy?: boolean };
      if (!res.ok || !data.paragraphs) throw new Error(data.error ?? 'That page couldn’t be read. Copy its text and paste it in instead.');
      const d = buildDoc({ title: data.title ?? url, source: `Web page · ${data.source}`, kind: 'link' }, data.paragraphs);
      if (data.messy) {
        island.set({ mode: 'error', label: 'That page came through messy' }, 3000);
        setRough(d);
        setError('Most of what came through from that page is menus, links or scraps rather than readable text, so answers about it would be shaky. Copy the article’s text and paste it in instead.');
        return;
      }
      openNew(d);
    } catch (e) {
      island.set({ mode: 'error', label: 'Couldn’t open that link' }, 3000);
      setError((e as Error).message.includes('fetch') ? ERROR_COPY.offline : (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const fromText = (raw: string) => {
    setError(null);
    setRough(null);
    const { title, paragraphs } = readPasted(raw);
    if (paragraphs.join(' ').length < 200) return setError('That’s only a few lines. Paste a bit more of the text.');
    const words = paragraphs.join(' ').split(/\s+/).length;
    openNew(buildDoc({ title, source: `Pasted text · ${words.toLocaleString()} words`, kind: 'text' }, paragraphs));
  };

  // ⌘K for the palette, / to jump to the question box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && talk.on && !/textarea|input/i.test((e.target as HTMLElement).tagName)) {
        talk.end();
      } else if (e.key === 'Escape' && voice.get().mode !== 'idle' && !/textarea|input/i.test((e.target as HTMLElement).tagName)) {
        voice.stop();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === '/' && doc && !/input|textarea/i.test((e.target as HTMLElement).tagName)) {
        e.preventDefault();
        askBox.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, talk.on]);

  const commands: Command[] = [
    ...(doc
      ? (suggestions.length ? suggestions : QUICK).map((s, i) => ({ id: `ask${i}`, group: 'Ask this document', label: s, run: () => ask(s) }))
      : []),
    { id: 'new', group: 'Go', label: 'Open a new document', hint: 'PDF or link', run: () => navigate('/read') },
    { id: 'home', group: 'Go', label: 'Margin home page', run: () => navigate('/') },
    ...SAMPLES.map((s) => ({ id: `s-${s.id}`, group: 'Samples', label: s.title, hint: s.label, run: () => navigate(`/read?sample=${s.id}`) })),
    ...recent
      .filter((e) => e.doc.kind !== 'sample')
      .map((e) => ({ id: `r-${e.doc.id}`, group: 'Read before', label: e.doc.title, hint: e.doc.source, run: () => navigate(`/read?doc=${e.doc.id}`) })),
  ];

  const body = doc ? doc.paras.filter((p) => !p.heading).length : 0;
  useIslandDeck(
    doc
      ? {
          kicker: doc.source,
          title: doc.title,
          where: () => {
            const w = pane.current?.where() ?? { progress: 0, para: 1 };
            return { progress: w.progress, meta: `¶ ${w.para} of ${body}` };
          },
          sources: shown?.answer
            ? numberCites(shown.answer).map((sid, i) => ({
                n: i + 1,
                run: () => cite(sid, i + 1, shown.id),
                on: activeCite?.exchangeId === shown.id && activeCite.n === i + 1,
              }))
            : undefined,
          actions: [
            ...(pending ? [{ label: 'Stop', tone: 'stop' as const, run: stop }] : []),
            {
              label: 'Ask',
              run: () => {
                if (narrow) setSheet('open');
                askBox.current?.focus();
              },
            },
            ...(canTalk ? [talk.on ? { label: 'End talk', tone: 'stop' as const, run: talk.end } : { label: 'Talk', run: talk.start }] : []),
            ...(voice.canSpeak() ? [readingDoc ? { label: 'Stop reading', tone: 'stop' as const, run: () => voice.stop() } : { label: 'Listen', run: listenDoc }] : []),
            { label: 'Top', run: () => pane.current?.top() },
            { label: 'Library', hint: '⌘K', run: () => setPalette(true) },
            { label: 'New', tone: 'ink' as const, run: () => navigate('/read') },
          ],
        }
      : {
          kicker: 'Margin',
          title: 'Open something to read',
          actions: [
            { label: 'Try a sample', tone: 'ink' as const, run: () => navigate('/read?sample=contract') },
            { label: 'Library', hint: '⌘K', run: () => setPalette(true) },
            { label: 'Home page', run: () => navigate('/') },
          ],
        },
  );

  const peekY = Math.round(vh * 0.84 - 150);
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 70 || info.velocity.y > 400) setSheet('peek');
    else if (info.offset.y < -70 || info.velocity.y < -400) setSheet('open');
  };

  return (
    <div className="app">
      <Bar center={doc && <span className="bar__doc">{doc.title}</span>}>
        <button className="btn btn--ghost btn--lib" onClick={() => setPalette(true)} aria-keyshortcuts="Control+K Meta+K" aria-label="Library and commands">
          <svg viewBox="0 0 20 20" aria-hidden>
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.2 13.2 3.3 3.3" />
          </svg>
          <span className="hide-sm">Library</span> <kbd className="hide-sm">⌘K</kbd>
        </button>
        {doc && (
          <button className="btn btn--ink" onClick={() => navigate('/read')}>
            New
          </button>
        )}
      </Bar>

      {doc ? (
        <div className="reader">
          <DocPane key={doc.id} ref={pane} doc={doc} revealed={revealed} marked={marked} peek={peek} margin={margin} onAskAbout={(t) => ask(`Explain this sentence: “${t}”`)} onListen={voice.canSpeak() ? listenDoc : undefined} onPrepare={() => !readingDoc && voice.prepare(docItems())} listening={readingDoc} spoken={readingDoc ? spoken : null} />
          <motion.aside
            className={`chat ${narrow ? `chat--sheet is-${sheet}` : ''}`}
            aria-label="Questions and answers"
            drag={narrow ? 'y' : false}
            dragConstraints={{ top: 0, bottom: peekY }}
            dragElastic={0.08}
            dragListener={false}
            dragControls={drag}
            onDragEnd={onDragEnd}
            animate={narrow ? { y: sheet === 'open' ? 0 : peekY } : { y: 0 }}
            transition={{ type: 'spring', stiffness: 340, damping: 36 }}
            style={narrow ? { height: Math.round(vh * 0.84) } : undefined}
          >
            {narrow && (
              <motion.button
                className="chat__handle"
                aria-label={sheet === 'open' ? 'Show the document' : 'Show questions and answers'}
                onClick={() => setSheet((s) => (s === 'open' ? 'peek' : 'open'))}
                onPointerDown={(e) => drag.start(e)}
                style={{ touchAction: 'none' }}
              >
                <span />
              </motion.button>
            )}
            <div className="chat__head">
              <h2>Questions</h2>
              <div className="chat__side">
                <span>{chat.length ? `${chat.length} asked` : ''}</span>
                {canTalk && (
                  <button
                    className={`talk ${talk.on ? 'is-on' : ''}`}
                    onClick={talk.on ? talk.end : talk.start}
                    aria-pressed={talk.on}
                    title={talk.on ? 'End the conversation (Esc)' : 'Talk to Margin hands-free: ask out loud, hear the answer, keep going'}
                  >
                    {talk.on ? (
                      <span className="island__bars ex__bars" aria-hidden>
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      <svg viewBox="0 0 20 20" aria-hidden>
                        <path d="M3 10h1.5M6.5 7v6M10 4.5v11M13.5 7v6M16.5 10H17" />
                      </svg>
                    )}
                    {talk.on ? 'End talk' : 'Talk'}
                  </button>
                )}
                <span className="sr-only" aria-live="polite">
                  {{ off: '', listening: 'Margin is listening', waiting: 'Say Hey Margin to ask again', thinking: 'Margin is finding the answer', speaking: 'Margin is answering' }[talk.phase]}
                </span>
              </div>
            </div>
            <Chat
              doc={doc}
              chat={chat}
              pending={pending}
              freshId={freshId}
              suggestions={suggestions}
              notice={notice}
              onAsk={ask}
              onCite={cite}
              onPeek={setPeek}
              activeCite={activeCite}
            />
            <div className="chat__ask" onFocus={() => narrow && setSheet('open')}>
              <AskBar ref={askBox} value={q} onChange={setQ} onSubmit={ask} busy={Boolean(pending)} placeholder="Ask about this document" mic micHint={doc?.title} onMic={talk.on ? talk.interrupt : undefined} listenHint={talk.phase === 'waiting' ? 'Say “Hey Margin”, then your question' : undefined} />
            </div>
          </motion.aside>
        </div>
      ) : (
        <motion.main id="main" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease: EASE }}>
          <Start
            onFile={fromFile}
            onLink={fromLink}
            onText={fromText}
            onAnyway={rough ? () => openNew(rough) : undefined}
            onSample={(id) => navigate(`/read?sample=${id}`)}
            onOpen={(id) => navigate(`/read?doc=${id}`)}
            onRemove={(id) => {
              library.remove(id);
              setRecent(library.list());
            }}
            recent={recent.filter((e) => e.doc.kind !== 'sample')}
            busy={loading}
            error={error}
          />
        </motion.main>
      )}
      <Palette open={palette} onClose={() => setPalette(false)} commands={commands} />
    </div>
  );
}
