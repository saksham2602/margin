import { motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { useFit } from '../lib/fit';
import { island } from '../lib/island';
import { EASE, reducedMotion } from '../lib/motion';

type S = { t: string; key?: number };
const PARAS: S[][] = [
  [{ t: 'This was a harder year than we planned for.' }, { t: 'Revenue grew 6% to $41.2 million, well short of the 15% we told you to expect last spring.', key: 1 }, { t: 'We made a profit, but a thin one.' }],
  [{ t: 'Three things went wrong.' }, { t: 'First, the supplier of our aluminium frames closed for four months after a fire, and we had no second source ready.', key: 2 }, { t: 'Second, we launched the Loop cargo bike with too few sizes.' }],
  [{ t: 'Some things went right.' }, { t: 'Our repair service, which we started almost by accident in 2022, now earns 18% of revenue.', key: 3 }],
  [{ t: 'We now buy frames from two suppliers on two continents, even though it costs us about 3% more per frame.' }],
  [{ t: 'Our largest bet for 2026 is repair.' }, { t: 'We plan to train 40 more mechanics and to offer repair by subscription.' }],
  [{ t: 'For 2026 we expect revenue to grow by 8 to 10%.' }, { t: 'Please read these numbers as our honest best guess rather than a promise.', key: 4 }],
];
// Paragraphs without a key point; short phones skip them so the page stays legible.
const MINOR = new Set([3, 4]);
const NOTES = ['Missed its own forecast: 6% against 15%', 'One supplier, one fire, four months lost', 'Repair is 18% of revenue and growing', 'The 2026 forecast is a guess, in its own words'];

export function WatchItRead() {
  const ref = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useFit(pin, stage, copy);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const reduce = reducedMotion();
  // With reduced motion the scene simply shows its finished state.
  const [step, setStep] = useState(reduce ? PARAS.length : -1);
  const scan = useTransform(p, [0.06, 0.86], ['0%', '100%']);
  const scanOpacity = useTransform(p, [0, 0.06, 0.86, 0.92], [0, 1, 1, 0]);

  useMotionValueEvent(p, 'change', (v) => {
    if (reduce) return;
    const n = v < 0.06 ? -1 : Math.min(PARAS.length, Math.floor(((v - 0.06) / 0.8) * PARAS.length));
    setStep(n);
    if (v <= 0.001 || v >= 0.999) return island.set({ mode: 'idle' });
    if (n >= PARAS.length) island.set({ mode: 'done', label: 'Found 4 key points' });
    else island.set({ mode: 'reading', label: `Reading ¶ ${Math.max(1, n + 1)} / ${PARAS.length}`, progress: Math.max(0, n + 1) / PARAS.length });
  });

  return (
    <section className="read-scene" ref={ref} aria-labelledby="read-title">
      <div className="read-scene__pin" ref={pin}>
        <div className="read-scene__copy" ref={copy}>
          <h2 id="read-title" className="h2">First, it reads every word.</h2>
          <p className="lede">
            Before you ask a thing, Margin breaks the document into numbered sentences. That’s the whole trick: anything it tells you later has to point back to one of them.
          </p>
        </div>
        <div className="read-scene__stage" ref={stage}>
          <div className="sheet read-scene__sheet">
            <div className="sheet__head">
              <span>Tidewater Bicycle Company · Letter to owners</span>
              <span>Sample · fictional</span>
            </div>
            <motion.div className="scanline" style={{ top: scan, opacity: scanOpacity }} aria-hidden />
            {PARAS.map((para, i) => (
              <p key={i} className={`read-scene__p ${i <= step ? 'is-read' : ''} ${MINOR.has(i) ? 'read-scene__p--minor' : ''}`}>
                <span className="pnum">{i + 1}</span>
                {para.map((s, j) => (
                  <span key={j}>
                    {s.key ? (
                      <mark className={`sweep ${i < step ? 'is-on' : ''}`}>
                        {s.t}
                        <sup className={`cite cite--static ${i < step ? 'is-on' : ''}`}>{s.key}</sup>
                      </mark>
                    ) : (
                      s.t
                    )}{' '}
                  </span>
                ))}
              </p>
            ))}
          </div>
          <ol className="read-scene__notes" aria-label="Key points found">
            {NOTES.map((note, i) => {
              const para = PARAS.findIndex((pp) => pp.some((s) => s.key === i + 1));
              const on = para < step;
              return (
                <motion.li
                  key={note}
                  className="note"
                  initial={false}
                  animate={{ opacity: on ? 1 : 0, x: on ? 0 : 18, filter: on ? 'blur(0px)' : 'blur(4px)' }}
                  transition={{ duration: 0.5, ease: EASE }}
                >
                  <sup className="cite cite--static">{i + 1}</sup>
                  {note}
                </motion.li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
