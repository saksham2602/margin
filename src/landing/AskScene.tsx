import { motion, useMotionValueEvent, useScroll } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { scaleOf, useFit } from '../lib/fit';
import { island } from '../lib/island';
import { EASE, reducedMotion } from '../lib/motion';

const QUESTION = 'What happens if an invoice is paid late?';
const ANSWER = [
  { text: 'Each invoice is due within 21 days.', cite: 1 },
  { text: 'After that, interest runs at 4% a year above the Bank of England base rate.', cite: 2 },
  { text: 'If it is more than 30 days late, Fieldnote can pause the work until it is paid.', cite: 3 },
];
const WORDS = ANSWER.flatMap((seg, si) => seg.text.split(' ').map((w, wi, arr) => ({ w, si, last: wi === arr.length - 1 })));

type Sent = { t: string; cite?: number };
const DOC: { h?: string; n?: number; s?: Sent[] }[] = [
  { h: '3. Fees and payment' },
  { n: 6, s: [{ t: 'The total fee for the work is £48,000, excluding VAT.' }, { t: 'The Client will pay 30% when this agreement is signed, 40% at the end of the design phase and the remaining 30% on launch.' }] },
  {
    n: 7,
    s: [
      { t: 'The Studio will send an invoice at each of these points, and each invoice is due within 21 days.', cite: 1 },
      { t: 'Late invoices carry interest at 4% a year above the Bank of England base rate, counted from the day after the due date.', cite: 2 },
      { t: 'If any invoice is more than 30 days late, the Studio may pause the work until it is paid.', cite: 3 },
    ],
  },
  { h: '4. Ownership' },
  { n: 8, s: [{ t: 'Once the Client has paid all fees in full, the Client owns the finished designs and the code written specifically for this project.' }] },
  { n: 9, s: [{ t: 'The Studio may show the finished site in its portfolio, but not before the site is public.' }] },
];

/** 0–1 scroll progress mapped onto the story beats. */
function beats(v: number) {
  const typed = Math.round(Math.min(1, Math.max(0, (v - 0.04) / 0.2)) * QUESTION.length);
  const thinking = v > 0.25 && v < 0.33;
  const words = Math.round(Math.min(1, Math.max(0, (v - 0.33) / 0.22)) * WORDS.length);
  const active = v < 0.58 ? 0 : v < 0.72 ? 1 : v < 0.86 ? 2 : 3;
  return { typed, thinking, words, active };
}

export function AskScene() {
  const ref = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  useFit(pin, stage, copy);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [b, setB] = useState(() => beats(reducedMotion() ? 0.6 : 0));
  const [shift, setShift] = useState(0);
  const [thread, setThread] = useState<string | null>(null);
  const reduce = reducedMotion();

  useMotionValueEvent(p, 'change', (v) => {
    if (reduce) return;
    const next = beats(v);
    setB((prev) => (prev.typed === next.typed && prev.words === next.words && prev.active === next.active && prev.thinking === next.thinking ? prev : next));
    if (v <= 0.001 || v >= 0.999) island.set({ mode: 'idle' });
    else if (next.thinking) island.set({ mode: 'thinking', label: 'Checking the page' });
    else if (next.words > 0 && next.active === 0) island.set({ mode: 'thinking', label: 'Writing the answer' });
    else if (next.active > 0) island.set({ mode: 'done', label: `Source ${next.active} of 3` });
    else if (next.typed > 0) island.set({ mode: 'idle', label: 'Listening' });
  });

  // Move the cited sentence onto the reading line, then draw a pencil thread to it from its number.
  useLayoutEffect(() => {
    const measure = () => {
      if (!b.active || !stage.current || !win.current || !content.current) {
        setShift(0);
        setThread(null);
        return;
      }
      const sent = content.current.querySelector<HTMLElement>(`[data-cite="${b.active}"]`);
      const cite = stage.current.querySelector<HTMLElement>(`[data-num="${b.active}"]`);
      if (!sent || !cite) return;
      // Rects are in screen pixels; the stage may be scaled by useFit, so convert back to its own units.
      const k = scaleOf(stage.current);
      const H = win.current.clientHeight;
      const sTop = (sent.getBoundingClientRect().top - content.current.getBoundingClientRect().top) / k;
      const target = Math.round(H * 0.34 - sTop);
      setShift(Math.min(0, target));
      const st = stage.current.getBoundingClientRect();
      const wr = win.current.getBoundingClientRect();
      const cr = cite.getBoundingClientRect();
      const card = (cite.closest('.chatcard') ?? cite).getBoundingClientRect();
      const stacked = wr.top > card.bottom - 2;
      // Leave the answer card at its edge, level with the number, so the thread never crosses the text.
      const x1 = (stacked ? cr.left + cr.width / 2 - st.left : card.right - st.left) / k;
      const y1 = (stacked ? card.bottom - st.top : cr.top + cr.height / 2 - st.top) / k;
      // Stacked (phones): the thread would have to cross the text, so the highlight alone does the pointing.
      if (stacked) return setThread(null);
      const x2 = (wr.left - st.left) / k + 10;
      const yEnd = (wr.top - st.top) / k + sTop + Math.min(0, target) + 12;
      setThread(stacked ? `M${x1} ${y1}C${x1 + 30} ${y1 + 50} ${x2} ${yEnd - 60} ${x2} ${yEnd}` : `M${x1} ${y1}C${x1 + 70} ${y1} ${x2 - 70} ${yEnd} ${x2} ${yEnd}`);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [b.active]);

  const typedText = QUESTION.slice(0, b.typed);
  return (
    <section className="ask-scene" ref={ref} aria-labelledby="ask-title">
      <div className="ask-scene__pin" ref={pin}>
        <div className="ask-scene__copy" ref={copy}>
          <h2 id="ask-title" className="h2">Then you ask. It answers with receipts.</h2>
          <p className="lede">Every part of the answer is pinned to the line it came from. Click a number and the document scrolls straight there, so checking takes a second, not a second read.</p>
        </div>
        <div className="ask-scene__stage" ref={stage}>
          <div className="chatcard" aria-hidden>
            <div className={`chatcard__q ${b.typed ? 'is-on' : ''}`}>
              {typedText || <span className="muted">Ask about this document</span>}
              {b.typed > 0 && b.typed < QUESTION.length && <span className="caret" />}
            </div>
            <div className="chatcard__a">
              {b.thinking && (
                <span className="thinking">
                  <i />
                  <i />
                  <i /> Checking the page
                </span>
              )}
              {!b.thinking &&
                WORDS.slice(0, b.words).map((w, i) => (
                  <span key={i}>
                    <span className="nobr">
                    <motion.span className="word" initial={{ opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ duration: 0.35, ease: EASE }}>
                      {w.w}
                    </motion.span>
                    {w.last && (
                      <motion.sup
                        className={`cite ${b.active === ANSWER[w.si].cite ? 'is-active' : ''}`}
                        data-num={ANSWER[w.si].cite}
                        initial={{ scale: 0.3, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 600, damping: 22 }}
                      >
                        {ANSWER[w.si].cite}
                      </motion.sup>
                    )}
                    </span>{' '}
                  </span>
                ))}
            </div>
          </div>
          <div className="docwin" ref={win} aria-hidden>
            <motion.div className="docwin__content" ref={content} animate={{ y: shift }} transition={reduce ? { duration: 0 } : { duration: 0.9, ease: EASE }}>
              {DOC.map((block, i) =>
                block.h ? (
                  <h4 key={i} className="docwin__h">
                    {block.h}
                  </h4>
                ) : (
                  <p key={i} className="docwin__p">
                    <span className="pnum">{block.n}</span>
                    {block.s?.map((s, j) => (
                      <span key={j}>
                        {s.cite ? (
                          <mark data-cite={s.cite} className={`sweep ${b.active === s.cite ? 'is-on' : ''}`}>
                            {s.t}
                          </mark>
                        ) : (
                          s.t
                        )}{' '}
                      </span>
                    ))}
                  </p>
                ),
              )}
            </motion.div>
          </div>
          <svg className="thread" aria-hidden>
            {thread && (
              <motion.path
                key={thread}
                d={thread}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: reduce ? 0 : 0.7, ease: EASE, delay: reduce ? 0 : 0.45 }}
              />
            )}
          </svg>
        </div>
      </div>
    </section>
  );
}
