import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { MAX_PASTE, readingMinutes } from '../lib/doc';
import type { Entry } from '../lib/library';
import { EASE, reducedMotion } from '../lib/motion';
import { SAMPLES } from '../samples';

/** Entrances are skipped entirely for visitors who ask for reduced motion. */
const REDUCE = reducedMotion();

type Props = {
  onFile: (f: File) => void;
  onLink: (url: string) => void;
  onText: (text: string) => void;
  /** Set when a link came through but reads badly: opens what was found anyway. */
  onAnyway?: () => void;
  onSample: (id: string) => void;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  recent: Entry[];
  busy: boolean;
  error: string | null;
};

export function Start({ onFile, onLink, onText, onAnyway, onSample, onOpen, onRemove, recent, busy, error }: Props) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'link' | 'text'>('link');
  const [tried, setTried] = useState<'file' | 'link' | 'text' | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const linkBox = useRef<HTMLInputElement>(null);
  const pasteBox = useRef<HTMLTextAreaElement>(null);
  const switched = useRef(false);

  // Moving between the link and the paste box carries focus with it (but not on first load).
  useEffect(() => {
    if (!switched.current) return;
    (mode === 'text' ? pasteBox : linkBox).current?.focus();
  }, [mode]);
  const show = (m: 'link' | 'text') => {
    switched.current = true;
    setMode(m);
  };
  const enough = text.trim().length >= 200;

  return (
    <div className="start">
      <motion.h1 className="start__title" initial={REDUCE ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
        What are we reading?
      </motion.h1>

      <div className="start__inputs">
        <motion.label
          className={`drop ${over ? 'is-over' : ''} ${busy ? 'is-busy' : ''}`}
          initial={REDUCE ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE, delay: 0.06 }}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) (setTried('file'), onFile(f));
          }}
        >
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) (setTried('file'), onFile(f));
              e.target.value = '';
            }}
          />
          <span className="drop__sheet" aria-hidden>
            <span>PDF</span>
          </span>
          <span className="drop__title">{over ? 'Let go to read it' : 'Drop a PDF here'}</span>
          <span className="drop__hint">or click to pick one · up to 80 pages · opened right here in your browser</span>
        </motion.label>

        <motion.form
          className={`linkform ${mode === 'text' ? 'is-text' : ''}`}
          noValidate
          initial={REDUCE ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE, delay: 0.12 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === 'link' && url.trim()) (setTried('link'), onLink(url.trim()));
            if (mode === 'text' && enough) (setTried('text'), onText(text));
          }}
        >
          {mode === 'link' ? (
            <>
              <label htmlFor="link" className="linkform__label">
                Or paste a link to an article
              </label>
              <div className="linkform__row">
                <input ref={linkBox} id="link" type="url" inputMode="url" enterKeyHint="go" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} autoComplete="url" />
                <button className="btn btn--ink" disabled={busy || !url.trim()}>
                  Read
                </button>
              </div>
              <button type="button" className="linkform__swap" onClick={() => show('text')} disabled={busy}>
                No link, or a page that won’t open? <u>Paste its text</u>
              </button>
            </>
          ) : (
            <>
              <label htmlFor="paste" className="linkform__label">
                Paste the text itself
              </label>
              <textarea
                ref={pasteBox}
                id="paste"
                className="linkform__paste"
                placeholder="Select the article on its page, copy it, and paste it here. The first line becomes the title."
                value={text}
                maxLength={MAX_PASTE}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  // ⌘/Ctrl + Enter reads it; plain Enter stays a new line.
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && enough && !busy) (e.preventDefault(), setTried('text'), onText(text));
                  if (e.key === 'Escape' && !text) show('link');
                }}
                disabled={busy}
                spellCheck={false}
              />
              <div className="linkform__row linkform__row--end">
                <button type="button" className="linkform__swap" onClick={() => show('link')} disabled={busy}>
                  <u>Use a link instead</u>
                </button>
                <span className="linkform__count" aria-live="polite">
                  {text.trim() && !enough ? 'A little more text, please' : text.trim() ? `${text.trim().split(/\s+/).length.toLocaleString()} words` : ''}
                </span>
                <button className="btn btn--ink" disabled={busy || !enough}>
                  Read
                </button>
              </div>
            </>
          )}
        </motion.form>
      </div>

      {error && (
        <motion.div className="start__error" role="alert" initial={REDUCE ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          <span>{error}</span>
          {tried === 'link' && (onAnyway || mode === 'link') && (
            <span className="start__fix">
              {mode === 'link' && (
                <button type="button" className="btn btn--ghost" onClick={() => show('text')}>
                  Paste its text instead
                </button>
              )}
              {onAnyway && (
                <button type="button" className="btn btn--ghost" onClick={onAnyway}>
                  Open it anyway
                </button>
              )}
            </span>
          )}
        </motion.div>
      )}

      <section className="start__samples" aria-labelledby="samples-h">
        <h2 id="samples-h" className="start__h">
          Or borrow one of ours
        </h2>
        <div className="samples">
          {SAMPLES.map((s, i) => (
            <motion.button
              key={s.id}
              className="sample"
              onClick={() => onSample(s.id)}
              disabled={busy}
              initial={REDUCE ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.18 + i * 0.06 }}
              whileHover={{ y: -4 }}
            >
              <span className="sample__label">{s.label}</span>
              <span className="sample__title">{s.title}</span>
              <span className="sample__blurb">{s.blurb}</span>
              <span className="sample__lines" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </motion.button>
          ))}
        </div>
      </section>

      {recent.length > 0 && (
        <section className="start__recent" aria-labelledby="recent-h">
          <h2 id="recent-h" className="start__h">
            Read before
          </h2>
          <ul className="recent">
            {recent.map((e) => (
              <li key={e.doc.id}>
                <button className="recent__open" onClick={() => onOpen(e.doc.id)}>
                  <span className="recent__title">{e.doc.title}</span>
                  <span className="recent__meta">
                    {e.doc.source} · {readingMinutes(e.doc)} min · {e.chat.length} {e.chat.length === 1 ? 'question' : 'questions'}
                  </span>
                </button>
                <button className="recent__remove" onClick={() => onRemove(e.doc.id)} aria-label={`Remove ${e.doc.title}`}>
                  <svg viewBox="0 0 20 20" aria-hidden>
                    <path d="M5 5l10 10M15 5 5 15" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
