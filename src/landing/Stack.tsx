import { motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef } from 'react';
import { linkProps } from '../lib/router';
import { SAMPLES, type Sample } from '../samples';

function Card({ s, i, total, progress }: { s: Sample; i: number; total: number; progress: MotionValue<number> }) {
  const start = i / total;
  const scale = useTransform(progress, [start, 1], [1, 1 - (total - i - 1) * 0.04]);
  const dim = useTransform(progress, [start, Math.min(1, start + 1 / total)], [0, i < total - 1 ? 0.06 : 0]);
  const body = s.paragraphs.filter((p) => !p.startsWith('# ')).slice(0, 2);
  return (
    <div className="stack__slot" style={{ top: `calc(var(--bar-h) + 4vh + ${i * 22}px)` }}>
      <motion.article className="sheet stack__card" style={{ scale }}>
        <motion.div className="stack__dim" style={{ opacity: dim }} aria-hidden />
        <div className="stack__meta">
          <span className="stack__label">{s.label}</span>
          <span className="stack__source">{s.source}</span>
        </div>
        <div className="stack__grid">
          <div>
            <h3 className="stack__title">{s.title}</h3>
            <p className="stack__blurb">{s.blurb}</p>
            <a className="btn btn--ink" {...linkProps(`/read?sample=${s.id}`)}>
              Read this one
            </a>
          </div>
          <div className="stack__excerpt" aria-hidden>
            {body.map((p, k) => (
              <p key={k}>{p}</p>
            ))}
          </div>
          <ul className="stack__qs" aria-label={`Questions for the ${s.label.toLowerCase()}`}>
            {s.saved.slice(0, 3).map((a) => (
              <li key={a.q}>
                <a {...linkProps(`/read?sample=${s.id}&q=${encodeURIComponent(a.q)}`)}>
                  <span>{a.q}</span>
                  <svg viewBox="0 0 20 20" aria-hidden>
                    <path d="M4 10h12M11 5l5 5-5 5" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </motion.article>
    </div>
  );
}

export function Stack() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  return (
    <section className="stack" aria-labelledby="stack-title">
      <div className="stack__intro">
        <h2 id="stack-title" className="h2">
          Not sure what to ask? Start here.
        </h2>
        <p className="lede">Three short documents, each with questions already answered and sourced. Try ours, then ask your own.</p>
      </div>
      <div className="stack__track" ref={ref}>
        {SAMPLES.map((s, i) => (
          <Card key={s.id} s={s} i={i} total={SAMPLES.length} progress={scrollYProgress} />
        ))}
      </div>
    </section>
  );
}
