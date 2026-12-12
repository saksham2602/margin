import { motion, useInView } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Roll } from '../components/Roll';
import { EASE, reducedMotion } from '../lib/motion';

/** Entrances are skipped entirely for visitors who ask for reduced motion. */
const REDUCE = reducedMotion();

function Statement({ children }: { children: string }) {
  return (
    <motion.h3
      className="reads__statement"
      initial={REDUCE ? false : { clipPath: 'inset(0 0 100% 0)', y: 24 }}
      whileInView={{ clipPath: 'inset(0 0 0% 0)', y: 0 }}
      viewport={{ once: true, margin: '-15% 0px' }}
      transition={{ duration: 0.9, ease: EASE }}
    >
      {children}
    </motion.h3>
  );
}

function DropDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-20% 0px' });
  const [pages, setPages] = useState(0);
  useEffect(() => {
    if (!inView) return;
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      setPages(n);
      if (n >= 12) clearInterval(t);
    }, 110);
    return () => clearInterval(t);
  }, [inView]);
  return (
    <div className="demo demo--drop" ref={ref} aria-hidden>
      <motion.div className="demo__file" initial={REDUCE ? false : { y: -70, rotate: -8, opacity: 0 }} animate={inView ? { y: 0, rotate: 0, opacity: 1 } : {}} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
        <span>PDF</span>
      </motion.div>
      <div className="demo__zone">
        <span>
          <Roll value={pages} /> of 12 pages read
        </span>
      </div>
    </div>
  );
}

const URL_TEXT = 'https://example.org/annual-report';
function LinkDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-20% 0px' });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= URL_TEXT.length) clearInterval(t);
    }, 38);
    return () => clearInterval(t);
  }, [inView]);
  const done = n >= URL_TEXT.length;
  return (
    <div className="demo demo--link" ref={ref} aria-hidden>
      <div className="demo__url">
        <span>{URL_TEXT.slice(0, n)}</span>
        <motion.span className="demo__caret" layout transition={{ type: 'spring', stiffness: 700, damping: 40 }} />
      </div>
      <div className="demo__lines">
        {[92, 100, 84, 96, 60].map((w, i) => (
          <motion.span
            key={i}
            style={{ width: `${w}%` }}
            initial={REDUCE ? false : { scaleX: 0 }}
            animate={done ? { scaleX: 1 } : { scaleX: 0 }}
            transition={{ duration: 0.6, ease: EASE, delay: 0.1 + i * 0.07 }}
          />
        ))}
      </div>
    </div>
  );
}

function SampleDemo() {
  return (
    <div className="demo demo--fan" aria-hidden>
      {['Contract', 'Annual letter', 'Essay'].map((label, i) => (
        <motion.div
          key={label}
          className="demo__sheet"
          initial={REDUCE ? false : { rotate: 0, x: 0 }}
          whileInView={{ rotate: (i - 1) * 7, x: (i - 1) * 58, y: Math.abs(i - 1) * 8 }}
          viewport={{ once: true, margin: '-20% 0px' }}
          transition={{ type: 'spring', stiffness: 200, damping: 16, delay: 0.15 }}
        >
          <b>{label}</b>
          <i />
          <i />
          <i />
          <i />
        </motion.div>
      ))}
    </div>
  );
}

export function Reads() {
  return (
    <section className="reads" aria-labelledby="reads-title">
      <h2 id="reads-title" className="h2 reads__title">
        Feed it almost anything with words.
      </h2>
      <div className="reads__row">
        <Statement>A PDF, dropped in.</Statement>
        <p className="reads__body">Opened right in your browser, up to 80 pages. Contracts, papers, reports, manuals: if it has real text in it, Margin can read it.</p>
        <DropDemo />
      </div>
      <div className="reads__row">
        <Statement>A link, pasted.</Statement>
        <p className="reads__body">Margin fetches the page, keeps the article and leaves the menus, ads and footers behind.</p>
        <LinkDemo />
      </div>
      <div className="reads__row">
        <Statement>Or a sample, to poke around.</Statement>
        <p className="reads__body">A contract, a company letter and a Thoreau essay, each with questions already answered, so you can see how it works before you bring your own.</p>
        <SampleDemo />
      </div>
      <p className="reads__privacy">
        Your documents live in this browser. When you ask, the text and your question travel to Google’s Gemini, which writes the answer; Margin’s own server keeps nothing.
      </p>
    </section>
  );
}
