import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { EASE } from '../lib/motion';

const ITEMS = [
  {
    q: 'How does it know where the answer is?',
    a: 'Before you ask anything, Margin numbers every sentence in the document. Its answers have to cite those numbers, so every claim leads back to a line you can read yourself.',
  },
  {
    q: 'What if it gets something wrong?',
    a: 'That’s what the numbers are for. Click one and read the sentence for yourself. When the document doesn’t say, Margin is told to admit it rather than guess.',
  },
  {
    q: 'Is my document private?',
    a: 'It stays in your browser, so it’s still there when you come back. To write an answer, the text and your question are sent to Google’s Gemini, and Google may use them to improve its models. Keep confidential files out of it. Voice works the same way: a spoken question is recorded and sent to a speech service (Groq, or Gemini as a backup) to be written down, and text read aloud is voiced by Gemini, or by Groq when Gemini is busy. While Talk waits for “Hey Margin”, your browser’s own speech recognition listens, which in Chrome also runs on Google’s servers.',
  },
  {
    q: 'What can I give it?',
    a: 'PDFs up to 80 pages and most article links. Scanned PDFs with no text layer, pages behind a login, and sites that only show their words after running JavaScript won’t work.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. Open it and start reading. Your recent documents are remembered in this browser, ready for next time.',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="faq" aria-labelledby="faq-title">
      <h2 id="faq-title" className="h2">
        Fair questions.
      </h2>
      <div className="faq__list">
        {ITEMS.map((item, i) => {
          const isOpen = open === i;
          return (
            <div className={`faq__item ${isOpen ? 'is-open' : ''}`} key={item.q}>
              <h3>
                <button aria-expanded={isOpen} aria-controls={isOpen ? `faq-${i}` : undefined} id={`faq-b-${i}`} onClick={() => setOpen(isOpen ? null : i)}>
                  <span>{item.q}</span>
                  <motion.span className="faq__icon" animate={{ rotate: isOpen ? 45 : 0 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }} aria-hidden>
                    <svg viewBox="0 0 20 20">
                      <path d="M10 4v12M4 10h12" />
                    </svg>
                  </motion.span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    id={`faq-${i}`}
                    role="region"
                    aria-labelledby={`faq-b-${i}`}
                    className="faq__panel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    // A short eased slide, not a bouncy spring: every frame of a height change re-lays out the page.
                    transition={{ height: { duration: 0.32, ease: EASE }, opacity: { duration: 0.2 } }}
                  >
                    <p>{item.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
