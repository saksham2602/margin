import { motion } from 'motion/react';
import { useState } from 'react';
import { AskBar } from '../components/AskBar';
import { EASE, reducedMotion } from '../lib/motion';
import { linkProps, navigate } from '../lib/router';

/** Entrances are skipped entirely for visitors who ask for reduced motion. */
const REDUCE = reducedMotion();

const PROMPTS = ['When can either side end this agreement?', 'What happens if an invoice is paid late?', 'Who owns the finished work?', 'Summarise the key dates'];

const LINES = [['Answers', 'that'], ['show', 'their', 'work.']];

export function Hero() {
  const [q, setQ] = useState('');
  let w = 0;
  return (
    <section className="hero">
      <div className="hero__copy">
        <h1 className="hero__title" aria-label="Answers that show their work.">
          {LINES.map((line, li) => (
            <span className="hero__line" key={li} aria-hidden>
              {line.map((word) => {
                const d = 0.08 + w++ * 0.055;
                const marked = li === 1 && word === 'work.';
                return (
                  <span className="hero__mask" key={word}>
                    <motion.span
                      className={marked ? 'hero__word hero__word--marked' : 'hero__word'}
                      initial={REDUCE ? false : { y: '105%' }}
                      animate={{ y: '0%' }}
                      transition={{ duration: 0.9, ease: EASE, delay: d }}
                    >
                      {word}
                      {marked && (
                        <svg className="hero__pencil" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden>
                          <motion.path
                            d="M3 15c38-6 88-9 136-7 20 1 38 3 58 6"
                            initial={REDUCE ? false : { pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.7, ease: EASE, delay: 0.95 }}
                          />
                        </svg>
                      )}
                    </motion.span>
                  </span>
                );
              })}
            </span>
          ))}
        </h1>
        <motion.p className="hero__lede" initial={REDUCE ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.55 }}>
          Hand Margin a PDF, a link or one of our samples and ask it anything. Every claim in the reply carries a small number: tap it and the document turns to the exact sentence, so you never have to take its word for it.
        </motion.p>
        <motion.div className="hero__ask" initial={REDUCE ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.7 }}>
          <AnimatedAsk q={q} setQ={setQ} />
          <p className="hero__alt">
            Or <a {...linkProps('/read')}>bring your own PDF or link</a>. Free, and nothing to sign up for.
          </p>
        </motion.div>
      </div>
      <Galley />
    </section>
  );
}

function AnimatedAsk({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <AskBar
      size="lg"
      value={q}
      onChange={setQ}
      prompts={PROMPTS}
      label="Ask the sample contract a question"
      chip={
        <>
          <span className="chip__dot" /> Sample contract
        </>
      }
      onSubmit={(question) => navigate(`/read?sample=contract&q=${encodeURIComponent(question)}`)}
    />
  );
}

/** The first-viewport artifact: a galley sheet with one sentence marked and answered in the margin. */
function Galley() {
  return (
    <motion.div className="galley" initial={REDUCE ? false : { opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1, ease: EASE, delay: 0.25 }}>
      <div className="sheet galley__sheet" aria-label="Sample page from a services agreement">
        <div className="sheet__head">
          <span>Services Agreement</span>
          <span>Sample · fictional</span>
        </div>
        <p className="galley__dim">
          <span className="pnum">10</span>Each party will keep the other’s confidential information private and use it only for this project. This duty continues for three years after the agreement ends.
        </p>
        <h3 className="galley__h">6. Ending the agreement</h3>
        <p>
          <span className="pnum">11</span>
          <span className="galley__cite" aria-hidden>
            1
          </span>
          <motion.mark className="sweep" initial={REDUCE ? false : { backgroundSize: '0% 100%' }} animate={{ backgroundSize: '100% 100%' }} transition={{ duration: 0.9, ease: EASE, delay: 1.35 }}>
            Either party may end this agreement by giving 30 days’ written notice.
          </motion.mark>{' '}
          If the Client ends it early, the Client pays for all work done up to the end of the notice period and receives whatever has been produced so far.
        </p>
        <p className="galley__dim">
          <span className="pnum">12</span>Either party may end the agreement immediately if the other breaks a significant term and does not fix it within 14 days of being asked to.
        </p>
        <h3 className="galley__h galley__dim">7. Support after launch</h3>
        <p className="galley__dim galley__fade">
          <span className="pnum">13</span>For 60 days after launch, the Studio will fix any defects in its work free of charge. After that, support is available at a day rate of £650.
        </p>
      </div>
      <motion.aside className="note galley__note" initial={REDUCE ? false : { opacity: 0, x: 16, rotate: 0 }} animate={{ opacity: 1, x: 0, rotate: -1.2 }} transition={{ duration: 0.8, ease: EASE, delay: 1.7 }}>
        <span className="note__q">When can either side end this?</span>
        <span className="note__a">
          With 30 days’ written notice.<sup className="cite cite--static">1</sup>
        </span>
      </motion.aside>
    </motion.div>
  );
}
