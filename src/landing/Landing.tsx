import { useEffect } from 'react';
import { Bar } from '../components/Bar';
import { Thread } from '../components/Thread';
import { island, useIslandDeck } from '../lib/island';
import { linkProps, navigate } from '../lib/router';
import { useLenis } from '../lib/smooth';
import { AskScene } from './AskScene';
import { Faq } from './Faq';
import { Closing, Footer } from './Footer';
import { Hero } from './Hero';
import { Reads } from './Reads';
import { Stack } from './Stack';
import { WatchItRead } from './WatchItRead';

/** The landing page's chapters, as the island's jump list. */
const SECTIONS = [
  { label: 'Answers that show their work', sel: '.hero' },
  { label: 'First, it reads every word', sel: '.read-scene' },
  { label: 'Then you ask', sel: '.ask-scene' },
  { label: 'What you can feed it', sel: '.reads' },
  { label: 'Three to try', sel: '.stack' },
  { label: 'Fair questions', sel: '.faq' },
  { label: 'Got something to read?', sel: '.closing' },
];

export function Landing() {
  const lenis = useLenis();
  useEffect(() => {
    document.title = 'Margin: answers that show their work';
    island.set({ mode: 'idle', label: 'Scroll to begin' });
  }, []);

  const go = (sel: string) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return;
    const y = sel === '.hero' ? 0 : el.getBoundingClientRect().top + window.scrollY - 24;
    if (lenis.current) lenis.current.scrollTo(y, { duration: 1.4 });
    else window.scrollTo({ top: y, behavior: 'smooth' });
  };
  useIslandDeck({
    kicker: 'Margin',
    title: 'A reader whose answers show their work',
    where: () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const line = innerHeight * 0.4;
      let at = 0;
      SECTIONS.forEach((s, i) => {
        const el = document.querySelector(s.sel);
        if (el && el.getBoundingClientRect().top <= line) at = i;
      });
      return { progress: max > 0 ? scrollY / max : 0, meta: `Part ${at + 1} of ${SECTIONS.length}`, at };
    },
    list: SECTIONS.map((s) => ({ label: s.label, run: () => go(s.sel) })),
    actions: [
      { label: 'Open Margin', tone: 'ink', run: () => navigate('/read') },
      { label: 'Try a sample', run: () => navigate('/read?sample=contract') },
    ],
  });
  return (
    <>
      <Bar>
        <a className="btn btn--ink" {...linkProps('/read')}>
          Open Margin
        </a>
      </Bar>
      <main id="main">
        <Hero />
        <WatchItRead />
        <AskScene />
        <Thread>
          <Reads />
          <Stack />
          <Faq />
          <Closing />
        </Thread>
      </main>
      <Footer
        onTop={() => {
          if (lenis.current) lenis.current.scrollTo(0, { duration: 1.6 });
          else window.scrollTo({ top: 0, behavior: 'auto' });
          document.querySelector<HTMLElement>('.wordmark')?.focus({ preventScroll: true });
        }}
      />
    </>
  );
}
