import { motion } from 'motion/react';
import { Wordmark } from '../components/Wordmark';
import { EASE, reducedMotion } from '../lib/motion';
import { linkProps } from '../lib/router';

/** Entrances are skipped entirely for visitors who ask for reduced motion. */
const REDUCE = reducedMotion();

/** The last call to action, where the pencil thread ends. */
export function Closing() {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <h2 id="closing-title" className="h2">
        Got something to read?
      </h2>
      <a className="btn btn--ink btn--lg" {...linkProps('/read')}>
        Open Margin
      </a>
    </section>
  );
}

export function Footer({ onTop }: { onTop: () => void }) {
  return (
    <footer className="foot">
      <div className="foot__main">
        <motion.div
          className="foot__mark"
          initial={REDUCE ? false : { clipPath: 'inset(0 100% 0 0)' }}
          whileInView={{ clipPath: 'inset(0 0% 0 0)' }}
          viewport={{ once: true, margin: '-10% 0px' }}
          transition={{ duration: 1.1, ease: EASE }}
        >
          <Wordmark size="xl" />
        </motion.div>
        <ul className="foot__meta">
          <li>
            Built by{' '}
            <a href="https://iamsaksham.vercel.app" target="_blank" rel="noreferrer">
              Saksham Bhatia
            </a>
          </li>
          <li>Answers by Google Gemini</li>
          <li>Set in Sentient and Switzer, from Fontshare</li>
          <li>Sample documents are fictional; Walden is public domain</li>
        </ul>
      </div>
      <div className="foot__base">
        <span>© 2026 Saksham Bhatia</span>
        <button className="foot__top" onClick={onTop}>
          Back to top
          <svg viewBox="0 0 20 20" aria-hidden>
            <path d="M10 15.5V4.5M5 9.5l5-5 5 5" />
          </svg>
        </button>
      </div>
    </footer>
  );
}
