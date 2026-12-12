import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { readingMinutes, type Doc } from '../lib/doc';
import { scrollToEl, useLenis } from '../lib/smooth';

const MARK = 18;

export type DocPaneHandle = {
  jump: (sid: string) => void;
  /** Scrolls to a sentence without moving keyboard focus (used while reading aloud). */
  follow: (sid: string) => void;
  /** How far through the document the reader is, and the paragraph at the top third of the pane. */
  where: () => { progress: number; para: number };
  top: () => void;
};

type Props = {
  doc: Doc;
  revealed: number;
  marked: { sid: string; key: number } | null;
  peek: string | null;
  margin: Map<string, number[]>;
  onAskAbout: (text: string) => void;
  /** Read the document aloud from the current place; absent when the browser can't speak. */
  onListen?: () => void;
  listening?: boolean;
  /** The pointer is on Listen: a chance to start fetching the voice. */
  onPrepare?: () => void;
  /** The sentence being read aloud, lit at once (the citation sweep is too slow to follow speech). */
  spoken?: string | null;
};

/** The galley: the document as a typeset sheet, with ¶ numbers and red citation marks in the margin. */
export const DocPane = forwardRef<DocPaneHandle, Props>(function DocPane({ doc, revealed, marked, peek, margin, onAskAbout, onListen, onPrepare, listening, spoken }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const lenis = useLenis(wrap, inner);

  useImperativeHandle(
    ref,
    () => ({
      jump(sid) {
        const el = inner.current?.querySelector<HTMLElement>(`[data-sid="${sid}"]`);
        if (el && wrap.current) {
          scrollToEl(lenis.current, wrap.current, el);
          // Move focus to the cited sentence so keyboard and screen reader users land on it too.
          el.focus({ preventScroll: true });
        }
      },
      follow(sid) {
        const el = inner.current?.querySelector<HTMLElement>(`[data-sid="${sid}"]`);
        if (el && wrap.current) scrollToEl(lenis.current, wrap.current, el);
      },
      where() {
        const w = wrap.current;
        if (!w) return { progress: 0, para: 1 };
        const max = w.scrollHeight - w.clientHeight;
        const line = w.getBoundingClientRect().top + w.clientHeight * 0.3;
        let para = 1;
        for (const p of w.querySelectorAll<HTMLElement>('.doc__p')) {
          if (p.getBoundingClientRect().top > line) break;
          para = Number(p.querySelector('.pnum')?.textContent) || para;
        }
        return { progress: max > 0 ? w.scrollTop / max : 1, para };
      },
      top() {
        if (lenis.current) lenis.current.scrollTo(0, { duration: 1.2 });
        else wrap.current?.scrollTo({ top: 0, behavior: 'smooth' });
        wrap.current?.focus({ preventScroll: true });
      },
    }),
    [lenis],
  );

  // Citation marks sit level with the first line of the sentence they point to. Where two would collide,
  // the later one steps down just far enough to clear it, the way margin notes are set.
  const [marks, setMarks] = useState<Record<string, { n: number; sid: string; top: number }[]>>({});
  useLayoutEffect(() => {
    const root = inner.current;
    if (!root) return;
    const measure = () => {
      const cited = [...margin].flatMap(([sid, ns]) => ns.map((n) => ({ sid, n })));
      const placed: { pid: string; n: number; sid: string; at: number; base: number }[] = [];
      for (const c of cited) {
        const el = root.querySelector<HTMLElement>(`[data-sid="${c.sid}"]`);
        const p = el?.closest<HTMLElement>('.doc__p, .doc__h');
        const line = el?.getClientRects()[0];
        if (!el || !p || !line) continue;
        const pRect = p.getBoundingClientRect();
        // Measured from the paragraph box, so the paragraph's own entrance transform cancels out.
        const top = line.top - pRect.top + (line.height - MARK) / 2;
        placed.push({ pid: p.dataset.pid!, n: c.n, sid: c.sid, at: p.offsetTop + top, base: p.offsetTop });
      }
      placed.sort((a, b) => a.at - b.at || a.n - b.n);
      const out: Record<string, { n: number; sid: string; top: number }[]> = {};
      let floor = -Infinity;
      for (const m of placed) {
        const at = Math.max(m.at, floor);
        floor = at + MARK + 4;
        (out[m.pid] ??= []).push({ n: m.n, sid: m.sid, top: at - m.base });
      }
      setMarks(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [doc, margin]);

  return (
    <div className="docpane" ref={wrap} tabIndex={0} role="region" aria-label={`Document: ${doc.title}`}>
      <div className="docpane__inner" ref={inner}>
        <article className="sheet doc">
          <header className="doc__head">
            <p className="doc__source">{doc.source}</p>
            <h1 className="doc__title">{doc.title}</h1>
            <div className="doc__metarow">
              <p className="doc__meta">
                {readingMinutes(doc)} min read · {doc.paras.filter((p) => !p.heading).length} paragraphs · {doc.paras.reduce((n, p) => n + (p.heading ? 0 : p.sentences.length), 0)} sentences
              </p>
              {onListen && (
                <button className={`doc__listen ${listening ? 'is-on' : ''}`} onClick={onListen} onPointerEnter={onPrepare} onFocus={onPrepare} aria-pressed={listening}>
                  {listening ? (
                    <span className="island__bars ex__bars" aria-hidden>
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    <svg className="ex__icon" viewBox="0 0 20 20" aria-hidden>
                      <path d="M3.5 8v4h3l4 3.5v-11l-4 3.5zM13.5 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" />
                    </svg>
                  )}
                  {listening ? 'Stop reading' : 'Listen'}
                </button>
              )}
            </div>
          </header>
          {doc.paras.map((p, i) => {
            const shown = i < revealed;
            const pm = marks[p.id];
            const markList = pm && (
              <span className="doc__marks" aria-hidden>
                {pm.map((m) => (
                  <span key={m.n} className={marked?.sid === m.sid ? 'is-on' : ''} style={{ top: m.top }}>
                    {m.n}
                  </span>
                ))}
              </span>
            );
            if (p.heading) {
              // Headings can be cited too (a resume's "Education" line, a table row), so they carry an anchor and marks.
              const h = p.sentences[0];
              return (
                <h2 key={p.id} data-pid={p.id} className={`doc__h ${shown ? 'is-in' : ''}`}>
                  {markList}
                  {h && (
                    <span
                      key={marked?.sid === h.id ? `${h.id}-${marked.key}` : h.id}
                      data-sid={h.id}
                      tabIndex={-1}
                      className={`sent ${marked?.sid === h.id ? 'is-marked' : ''} ${peek === h.id ? 'is-peek' : ''} ${margin.has(h.id) ? 'is-cited' : ''} ${spoken === h.id ? 'is-spoken' : ''}`}
                    >
                      {h.text}
                    </span>
                  )}
                </h2>
              );
            }
            return (
              <p key={p.id} data-pid={p.id} className={`doc__p ${shown ? 'is-in' : ''}`}>
                <span className="pnum" aria-hidden>
                  {p.n}
                </span>
                {markList}
                {p.sentences.map((s) => {
                  const isMarked = marked?.sid === s.id;
                  return (
                    <span
                      key={isMarked ? `${s.id}-${marked.key}` : s.id}
                      data-sid={s.id}
                      tabIndex={-1}
                      className={`sent ${isMarked ? 'is-marked' : ''} ${peek === s.id ? 'is-peek' : ''} ${margin.has(s.id) ? 'is-cited' : ''} ${spoken === s.id ? 'is-spoken' : ''}`}
                      onDoubleClick={() => onAskAbout(s.text)}
                    >
                      {s.text}{' '}
                    </span>
                  );
                })}
              </p>
            );
          })}
          <p className="doc__end" aria-hidden>
            End of document
          </p>
        </article>
      </div>
    </div>
  );
});
