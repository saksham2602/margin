import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

const ITEMS = [
  {
    q: 'Is it free?',
    a: 'Yes. Margin runs on the free tier of Google’s Gemini: nothing to pay, no account to make, no card to enter.',
  },
  {
    q: 'Can it be wrong?',
    a: 'It can, which is exactly why every claim wears a number. Click it and read the sentence for yourself. When the document doesn’t say, Margin is told to admit it rather than guess.',
  },
  {
    q: 'Where does my document go?',
    a: 'It stays in this browser, so it’s still there when you come back. When you ask, the text and your question go to Gemini to write the answer. Google may use free-tier requests to improve its models, so keep confidential files out of it.',
  },
  {
    q: 'What if the free quota runs out?',
    a: 'The samples keep working: their suggested questions have saved answers, clearly marked. Questions about your own documents will ask you to try again later.',
  },
  {
    q: 'What can’t it read?',
    a: 'Scanned PDFs with no text layer, pages behind a login, and sites that only show their words after running JavaScript.',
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
                    transition={{ height: { type: 'spring', stiffness: 300, damping: 22 }, opacity: { duration: 0.2 } }}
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
