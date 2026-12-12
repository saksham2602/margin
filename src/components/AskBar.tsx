import { AnimatePresence, motion } from 'motion/react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { EASE } from '../lib/motion';
import { useVoice, voice } from '../lib/voice';

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  busy?: boolean;
  disabled?: boolean;
  prompts?: string[];
  placeholder?: string;
  chip?: ReactNode;
  size?: 'lg' | 'md';
  label?: string;
  /** Show a mic for asking out loud (where the browser can record or recognise speech). */
  mic?: boolean;
  /** The document's title, so names from it are spelled right when a spoken question is written down. */
  micHint?: string;
  /** Replaces what the mic does when nothing is being recorded (during a conversation, it cuts in). */
  onMic?: () => void;
  /** What the box says while listening, before any speech (e.g. "Say “Hey Margin”"). */
  listenHint?: string;
};

export type AskBarHandle = { focus: () => void };

/** Question field: autosizing, cycling placeholder, Enter to send, Shift+Enter for a new line. */
export const AskBar = forwardRef<AskBarHandle, Props>(function AskBar(
  { value, onChange, onSubmit, busy, disabled, prompts, placeholder = 'Ask about this document', chip, size = 'md', label = 'Your question', mic, micHint, onMic, listenHint },
  ref,
) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [i, setI] = useState(0);
  const [focused, setFocused] = useState(false);
  useImperativeHandle(ref, () => ({ focus: () => area.current?.focus() }), []);
  const v = useVoice();
  const listening = v.mode === 'listening';
  const transcribing = v.mode === 'transcribing';
  const live = listening || transcribing;
  const [hasMic] = useState(() => Boolean(mic) && voice.canListen());
  // Latest callbacks, so a question finished after a re-render still goes to the current handlers.
  const latest = useRef({ onChange, onSubmit });
  latest.current = { onChange, onSubmit };
  // While talking, the mic means "that's my question"; while it's being written down, it cancels.
  const toggleMic = () => {
    if (listening) return voice.finish();
    if (transcribing) return voice.stop();
    if (onMic) return onMic();
    // Speech is added after anything already typed, so a half-written question can be finished out loud.
    const before = value.trim() ? value.trimEnd() + ' ' : '';
    voice.listen({
      hint: micHint,
      onText: (t) => latest.current.onChange(before + t),
      onFinal: (t) => {
        const q = (before + t).trim();
        latest.current.onChange(q);
        if (q) setTimeout(() => latest.current.onSubmit(q), 280);
      },
    });
  };

  useEffect(() => {
    if (!prompts?.length || value) return;
    const t = setInterval(() => setI((n) => (n + 1) % prompts.length), 3200);
    return () => clearInterval(t);
  }, [prompts, value]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = Math.min(el.scrollHeight, 180) + 'px';
    // Scroll only once the question is taller than the box; otherwise no scrollbar arrows.
    el.style.overflowY = el.scrollHeight > 180 ? 'auto' : 'hidden';
  }, [value]);

  const hint = listening
    ? v.heard
      ? 'Listening… pause when you’re done'
      : (listenHint ?? 'Listening… ask your question')
    : transcribing
      ? 'Writing it down…'
      : prompts?.length
        ? prompts[i]
        : placeholder;
  // With an empty field, Enter or the button asks the suggestion currently shown.
  const send = () => {
    const q = value.trim() || (prompts?.length ? hint : '');
    if (!q || busy || disabled) return;
    onSubmit(q);
  };

  return (
    <form
      className={`ask ask--${size} ${focused ? 'is-focused' : ''} ${busy ? 'is-busy' : ''} ${hasMic ? 'has-mic' : ''} ${live ? 'is-listening' : ''} ${listening && v.heard ? 'is-hearing' : ''} ${transcribing ? 'is-transcribing' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {chip && <div className="ask__chip">{chip}</div>}
      <div className="ask__field">
        <label className="sr-only" htmlFor={`ask-${size}`}>
          {label}
        </label>
        <textarea
          id={`ask-${size}`}
          ref={area}
          rows={1}
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
            if (e.key === 'Escape') {
              if (live) voice.stop();
              else onChange('');
            }
          }}
        />
        {!value && (
          <div className="ask__placeholder" aria-hidden>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={hint}
                initial={{ y: 14, opacity: 0, filter: 'blur(4px)' }}
                animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                exit={{ y: -14, opacity: 0, filter: 'blur(4px)' }}
                transition={{ duration: 0.45, ease: EASE }}
              >
                {hint}
              </motion.span>
            </AnimatePresence>
          </div>
        )}
        {hasMic && (
          <button
            type="button"
            className="ask__mic"
            onClick={toggleMic}
            disabled={busy || disabled}
            aria-pressed={live}
            aria-label={listening ? 'Done speaking' : transcribing ? 'Cancel' : 'Ask out loud'}
            title={listening ? 'Done speaking' : transcribing ? 'Cancel' : 'Ask out loud'}
          >
            <svg viewBox="0 0 20 20" aria-hidden>
              <rect x="7.25" y="2.75" width="5.5" height="9.5" rx="2.75" />
              <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
            </svg>
          </button>
        )}
        <button
          className="ask__send"
          type="submit"
          disabled={(!value.trim() && !prompts?.length) || busy || disabled}
          aria-label={busy ? 'Answering' : 'Ask'}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {busy ? (
              <motion.span key="busy" className="ask__spin" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} />
            ) : (
              <motion.svg key="go" viewBox="0 0 20 20" initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
                <path d="M10 15.5V4.5M5 9.5l5-5 5 5" />
              </motion.svg>
            )}
          </AnimatePresence>
        </button>
      </div>
    </form>
  );
});
