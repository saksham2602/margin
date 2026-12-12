import { AnimatePresence, motion } from 'motion/react';
import { forwardRef, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useDeck, useIsland, type DeckPlace, type IslandDeck, type IslandState } from '../lib/island';
import { EASE, reducedMotion } from '../lib/motion';

/** A soft spring with a little overshoot, like the hardware island settling. */
const MORPH = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 } as const;
import { Roll } from './Roll';

function Body({ s }: { s: IslandState }) {
  switch (s.mode) {
    case 'idle':
      return (
        <>
          <span className="island__dot" />
          <span>{s.label ?? 'Ready'}</span>
        </>
      );
    case 'reading': {
      const m = s.label.match(/^(.*?)(\d+)( \/ )(\d+)(.*)$/);
      return (
        <>
          <span className="island__page" aria-hidden />
          {m ? (
            <span>
              {m[1]}
              <Roll value={m[2]} />
              {m[3]}
              {m[4]}
              {m[5]}
            </span>
          ) : (
            <span>{s.label}</span>
          )}
        </>
      );
    }
    case 'thinking':
      return (
        <>
          <span className="island__dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span>{s.label}</span>
        </>
      );
    case 'done':
      return (
        <>
          <svg className="island__tick" viewBox="0 0 16 16" aria-hidden>
            <motion.path d="M3 8.5 6.5 12 13 4.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, ease: EASE, delay: 0.12 }} />
          </svg>
          <span>{s.label}</span>
        </>
      );
    case 'voice':
      return (
        <>
          <span className="island__bars" aria-hidden>
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>{s.label}</span>
        </>
      );
    case 'error':
      return (
        <>
          <span className="island__bang" aria-hidden>
            !
          </span>
          <span>{s.label}</span>
        </>
      );
  }
}

function useMedia(query: string) {
  const [match, setMatch] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Where the reader is, re-read on every scroll (any scroller: the page or the document pane) while open. */
function usePlace(where?: () => DeckPlace) {
  const [place, setPlace] = useState(() => where?.());
  useEffect(() => {
    if (!where) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setPlace(where()));
    };
    on();
    window.addEventListener('scroll', on, { capture: true, passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on, { capture: true });
      window.removeEventListener('resize', on);
    };
  }, [where]);
  return place;
}

const rise = {
  hidden: { opacity: 0, y: -6 },
  shown: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE, delay: 0.06 + i * 0.035 } }),
};

type PanelProps = { deck: IslandDeck; id: string; close: () => void; home: () => void };
const Panel = forwardRef<HTMLDivElement, PanelProps>(function Panel({ deck, id, close, home }, ref) {
  const place = usePlace(deck.where);
  const pct = Math.round(Math.min(1, Math.max(0, place?.progress ?? 0)) * 100);
  const box = useRef<HTMLDivElement | null>(null);
  const run = (fn: () => void) => () => {
    close();
    // After the panel has started to fold, so a scroll jump doesn't fight the morph.
    requestAnimationFrame(() => {
      fn();
      // Unless the action moved focus somewhere on purpose (a cited sentence, the question box), keep it on the pill.
      if (!document.activeElement || document.activeElement === document.body) home();
    });
  };
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.island__src.is-on, .island__item.is-on, button')?.focus({ preventScroll: true });
  }, []);
  let i = 0;
  return (
    <motion.div
      ref={(el: HTMLDivElement | null) => {
        box.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      id={id}
      className="island__panel"
      role="group"
      aria-label="Quick menu"
      initial="hidden"
      animate="shown"
      exit={{ opacity: 0, transition: { duration: 0.14 } }}
    >
      <motion.div className="island__intro" variants={rise} custom={i++}>
        <p className="island__kicker">{deck.kicker}</p>
        <p className="island__title">{deck.title}</p>
      </motion.div>

      {place && (
        <motion.div className="island__where" variants={rise} custom={i++}>
          <div className="island__meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="How far through">
            <span style={{ transform: `scaleX(${Math.max(0.015, pct / 100)})` }} />
          </div>
          <p>
            <span className="island__pct">
              <Roll value={String(pct)} />%
            </span>
            <span>{place.meta}</span>
          </p>
        </motion.div>
      )}

      {deck.sources && deck.sources.length > 0 && (
        <motion.div className="island__sources" variants={rise} custom={i++}>
          <p className="island__label">Sources in the last answer</p>
          <div>
            {deck.sources.map((s) => (
              <button key={s.n} className={`island__src ${s.on ? 'is-on' : ''}`} onClick={run(s.run)} aria-label={`Go to source ${s.n}`} aria-current={s.on || undefined}>
                {s.n}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {deck.list && (
        <motion.ol className="island__list" variants={rise} custom={i++}>
          {deck.list.map((l, k) => (
            <li key={l.label}>
              <button className={`island__item ${place?.at === k ? 'is-on' : ''}`} onClick={run(l.run)} aria-current={place?.at === k ? 'location' : undefined}>
                <span className="island__num">{String(k + 1).padStart(2, '0')}</span>
                {l.label}
              </button>
            </li>
          ))}
        </motion.ol>
      )}

      <motion.div className="island__actions" variants={rise} custom={i++}>
        {deck.actions.map((a) => (
          <button key={a.label} className={`island__act ${a.tone ? `island__act--${a.tone}` : ''}`} onClick={run(a.run)}>
            {a.label}
            {a.hint && <kbd>{a.hint}</kbd>}
          </button>
        ))}
      </motion.div>
    </motion.div>
  );
});

/**
 * Reading status that morphs between states, Dynamic Island style. When the page gives it a deck, the pill
 * is also a button: it opens into a small panel with where you are, the last answer's sources and shortcuts.
 */
export function Island() {
  const s = useIsland();
  const deck = useDeck();
  const [open, setOpen] = useState(false);
  // The panel stays laid out at full width while it fades away, so nothing inside reflows as the box folds.
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const id = useId();
  const slot = useRef<HTMLDivElement>(null);
  const phone = useMedia('(max-width: 640px)');
  const [size, setSize] = useState<{ headW: number; headH: number; panelW: number; panelH: number; shift: number; room: number } | null>(null);

  useEffect(() => {
    if (!deck) setOpen(false);
  }, [deck]);

  // Real width and height are animated (never a scale), so text and buttons inside never stretch.
  useLayoutEffect(() => {
    const measure = () => {
      const h = head.current;
      if (!h) return;
      const p = panel.current;
      // On phones the slot fills the gap between the wordmark and the buttons: the closed pill centres in that gap
      // (the two sides differ in width) and never grows past it; open, it centres on the screen.
      const sl = slot.current?.getBoundingClientRect();
      const bar = slot.current?.parentElement?.getBoundingClientRect();
      const shift = sl && bar ? Math.round(sl.left + sl.width / 2 - (bar.left + bar.width / 2)) : 0;
      const room = sl ? Math.round(sl.width) : 0;
      setSize((prev) => {
        const next = { headW: h.offsetWidth, headH: h.offsetHeight, panelW: p?.offsetWidth ?? prev?.panelW ?? 0, panelH: p?.offsetHeight ?? 0, shift, room };
        return prev && Object.entries(next).every(([k, v]) => prev[k as keyof typeof prev] === v) ? prev : next;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (head.current) ro.observe(head.current);
    if (panel.current) ro.observe(panel.current);
    if (slot.current) ro.observe(slot.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open, deck, leaving, phone]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      hit.current?.focus();
    };
    // Focus leaving the island (Tab past the last item) folds it away too.
    const out = (e: FocusEvent) => {
      if (e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false);
    };
    const el = root.current;
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    el?.addEventListener('focusout', out);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      el?.removeEventListener('focusout', out);
    };
  }, [open]);

  const toggle = () => {
    if (open) setLeaving(true);
    setOpen((o) => !o);
  };
  const fold = () => {
    setLeaving(true);
    setOpen(false);
  };

  const label = s.mode === 'idle' ? (s.label ?? 'Ready') : s.label;
  const row = (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={s.mode + ('label' in s && s.mode !== 'reading' ? s.label : '')}
        className="island__row"
        initial={{ opacity: 0, y: 7 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -7 }}
        transition={{ duration: 0.26, ease: EASE }}
        aria-hidden
      >
        <Body s={s} />
      </motion.div>
    </AnimatePresence>
  );

  // The first measured size and place apply at once; only later changes morph.
  const settled = useRef(false);
  useEffect(() => {
    if (size) settled.current = true;
  }, [size]);
  const wide = open || leaving;
  const target = size && {
    width: open ? Math.max(size.panelW, size.headW) : size.headW,
    height: size.headH + (open ? size.panelH : 0),
    borderRadius: open ? 24 : size.headH / 2,
    marginLeft: open || !phone ? 0 : size.shift,
  };

  return (
    // The slot keeps the closed pill's width in the bar, so opening the island never moves the bar around it.
    <div ref={slot} className="island-slot" style={size && !phone ? { width: size.headW } : undefined}>
      {/* Screen readers hear state changes, not every progress tick. */}
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {s.mode === 'reading' ? 'Reading the document' : s.mode === 'idle' ? '' : s.label}
      </span>
      <motion.div
        ref={root}
        className={`island island--${s.mode} ${deck ? 'is-live' : ''} ${open ? 'is-open' : ''}`}
        initial={false}
        animate={target ?? undefined}
        transition={reducedMotion() || !settled.current ? { duration: 0 } : MORPH}
        style={{ x: '-50%' }}
      >
        <div className={`island__inner ${wide ? 'is-wide' : ''}`}>
          {deck ? (
            <motion.button
              ref={(el: HTMLButtonElement | null) => {
                hit.current = el;
                head.current = el;
              }}
              className="island__head"
              style={phone && size?.room ? { maxWidth: size.room - 16 } : undefined}
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              aria-label={`${label}. ${open ? 'Close' : 'Open'} the quick menu`}
              onClick={toggle}
              whileTap={{ scale: 0.96 }}
            >
              {row}
              <svg className="island__chev" viewBox="0 0 12 12" aria-hidden>
                <path d="m3 4.5 3 3 3-3" />
              </svg>
            </motion.button>
          ) : (
            <div ref={head as React.RefObject<HTMLDivElement>} className="island__head" style={phone && size?.room ? { maxWidth: size.room - 16 } : undefined} aria-hidden>
              {row}
            </div>
          )}
          <AnimatePresence onExitComplete={() => setLeaving(false)}>
            {open && deck && <Panel key="panel" ref={panel} deck={deck} id={id} close={fold} home={() => hit.current?.focus({ preventScroll: true })} />}
          </AnimatePresence>
        </div>
        {s.mode === 'reading' && !wide && <span className="island__bar" style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, s.progress))})` }} />}
      </motion.div>
    </div>
  );
}
