import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { answerText, type Answer } from '../lib/answer';
import { allSentences, type Doc } from '../lib/doc';
import type { Exchange } from '../lib/library';
import { EASE } from '../lib/motion';
import { useVoice, voice } from '../lib/voice';

/** Numbers each cited sentence in order of first appearance within one answer. */
export function numberCites(a: Answer) {
  const order: string[] = [];
  for (const seg of a.segments) for (const c of seg.cites) if (!order.includes(c)) order.push(c);
  return order;
}

type Props = {
  doc: Doc;
  chat: Exchange[];
  pending: string | null;
  freshId: string | null;
  suggestions: string[];
  notice: string | null;
  onAsk: (q: string) => void;
  onCite: (sid: string, n: number, exchangeId: string, quiet?: boolean) => void;
  onPeek: (sid: string | null) => void;
  activeCite: { exchangeId: string; n: number } | null;
};

export function Chat({ doc, chat, pending, freshId, suggestions, notice, onAsk, onCite, onPeek, activeCite }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [chat.length, pending]);

  return (
    <div className="chat__list" ref={list}>
      {chat.length === 0 && !pending && (
        <div className="chat__empty">
          <p className="chat__hello">Ask it anything. Every answer points back to the sentences it used.</p>
          {notice && <p className="chat__notice">{notice}</p>}
          <Suggestions items={suggestions} onAsk={onAsk} />
          <p className="chat__tip">Tip: double-click any sentence to ask about it.</p>
        </div>
      )}
      {chat.map((ex, i) => (
        <ExchangeView
          key={ex.id}
          doc={doc}
          ex={ex}
          fresh={ex.id === freshId}
          onCite={onCite}
          onPeek={onPeek}
          activeN={activeCite?.exchangeId === ex.id ? activeCite.n : null}
          last={i === chat.length - 1 && !pending}
          suggestions={suggestions}
          onAsk={onAsk}
        />
      ))}
      {pending && (
        <div className="ex">
          <p className="ex__q">{pending}</p>
          <div className="ex__thinking" aria-label="Answering">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
    </div>
  );
}

function Suggestions({ items, onAsk }: { items: string[]; onAsk: (q: string) => void }) {
  if (!items.length) return null;
  return (
    <ul className="suggest" aria-label="Suggested questions">
      {items.map((q, i) => (
        <motion.li key={q} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE, delay: 0.05 * i }}>
          <button onClick={() => onAsk(q)}>{q}</button>
        </motion.li>
      ))}
    </ul>
  );
}

type ExProps = {
  doc: Doc;
  ex: Exchange;
  fresh: boolean;
  last: boolean;
  activeN: number | null;
  suggestions: string[];
  onCite: Props['onCite'];
  onPeek: Props['onPeek'];
  onAsk: (q: string) => void;
};

function ExchangeView({ doc, ex, fresh, last, activeN, suggestions, onCite, onPeek, onAsk }: ExProps) {
  const a = ex.answer;
  const order = useMemo(() => (a ? numberCites(a) : []), [a]);
  const byId = useMemo(() => new Map(allSentences(doc).map((s) => [s.id, s])), [doc]);
  const [copied, setCopied] = useState(false);
  const v = useVoice();
  const key = `ex:${ex.id}`;
  const speaking = v.mode === 'speaking' && v.key === key;
  // Reading the answer aloud turns the document to each part's source as that part is spoken.
  const parts = () =>
    (a?.segments ?? []).map((seg) => {
      const sid = seg.cites[0];
      return { text: seg.text, onStart: sid ? () => onCite(sid, order.indexOf(sid) + 1, ex.id, true) : undefined };
    });
  const listen = () => {
    if (!a) return;
    if (speaking) return voice.stop();
    voice.say(key, parts());
  };
  const prepare = () => !speaking && voice.prepare(parts());
  let w = 0;

  return (
    <motion.div className="ex" initial={fresh ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      <p className="ex__q">{ex.q}</p>
      {ex.error && (
        <p className="ex__error" role="alert">
          {ex.error}
        </p>
      )}
      {a && (
        <>
          <p className="ex__a">
            {a.segments.map((seg, si) => (
              <span key={si} className={seg.text.startsWith('• ') ? 'ex__item' : undefined}>
                {(() => {
                  const words = seg.text.split(' ');
                  const renderWord = (word: string, wi: number, space: boolean) => {
                    const d = Math.min(1.6, w++ * 0.018);
                    return fresh ? (
                      <motion.span key={wi} className="word" initial={{ opacity: 0, filter: 'blur(3px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ duration: 0.35, delay: d }}>
                        {word}
                        {space && ' '}
                      </motion.span>
                    ) : (
                      <span key={wi}>
                        {word}
                        {space && ' '}
                      </span>
                    );
                  };
                  return (
                    <>
                      {words.slice(0, -1).map((word, wi) => renderWord(word, wi, true))}
                      {/* The last word and its numbers never wrap apart. */}
                      <span className="nobr">
                        {renderWord(words[words.length - 1], words.length - 1, false)}
                        {seg.cites.map((sid) => {
                          const n = order.indexOf(sid) + 1;
                          return (
                            <motion.button
                              key={sid}
                              className={`cite ${activeN === n ? 'is-active' : ''}`}
                              onClick={() => onCite(sid, n, ex.id)}
                              onMouseEnter={() => onPeek(sid)}
                              onMouseLeave={() => onPeek(null)}
                              onFocus={() => onPeek(sid)}
                              onBlur={() => onPeek(null)}
                              aria-label={`Source ${n}: show in document`}
                              initial={fresh ? { scale: 0.3, opacity: 0 } : false}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 600, damping: 22, delay: fresh ? Math.min(1.6, w * 0.018) : 0 }}
                            >
                              {n}
                            </motion.button>
                          );
                        })}
                      </span>{' '}
                    </>
                  );
                })()}
              </span>
            ))}
          </p>
          {order.length > 0 && (
            <ol className="sources" aria-label="Sources">
              {order.map((sid, i) => (
                <li key={sid}>
                  <button className={activeN === i + 1 ? 'is-active' : ''} onClick={() => onCite(sid, i + 1, ex.id)} onMouseEnter={() => onPeek(sid)} onMouseLeave={() => onPeek(null)}>
                    <span className="sources__n">{i + 1}</span>
                    <span className="sources__q">{byId.get(sid)?.text}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="ex__meta">
            <span>{a.saved ? 'Saved answer' : a.general ? 'Not from the document · general knowledge' : a.model ? `Gemini · ${a.model}` : 'Gemini'}</span>
            <span className="ex__tools">
            {voice.canSpeak() && (
              <button onClick={listen} onPointerEnter={prepare} onFocus={prepare} aria-pressed={speaking} className={speaking ? 'is-on' : ''}>
                {speaking ? (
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
                {speaking ? 'Stop' : 'Listen'}
              </button>
            )}
            <button
              onClick={() => {
                const text = answerText(a) + '\n\n' + order.map((sid, i) => `[${i + 1}] “${byId.get(sid)?.text}”`).join('\n');
                navigator.clipboard?.writeText(text).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1400);
                });
              }}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span key={copied ? 'y' : 'n'} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ duration: 0.2 }}>
                  {copied ? 'Copied' : 'Copy with sources'}
                </motion.span>
              </AnimatePresence>
            </button>
            </span>
          </div>
        </>
      )}
      {last && suggestions.length > 0 && <Suggestions items={suggestions} onAsk={onAsk} />}
    </motion.div>
  );
}
