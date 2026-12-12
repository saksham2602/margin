import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EASE } from '../lib/motion';

export type Command = { id: string; group: string; label: string; hint?: string; run: () => void };

/** ⌘K command search: filter, arrow keys, Enter. */
export function Palette({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => (c.label + ' ' + c.group).toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement;
      setQuery('');
      setActive(0);
      requestAnimationFrame(() => input.current?.focus());
    } else if (returnTo.current instanceof HTMLElement) {
      returnTo.current.focus();
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = (c?: Command) => {
    if (!c) return;
    onClose();
    c.run();
  };

  let lastGroup = '';
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="palette-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={onClose}>
          <motion.div
            className="palette"
            role="dialog"
            aria-modal="true"
            aria-label="Commands"
            initial={{ opacity: 0, y: -12, scale: 0.98, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, scale: 0.98, filter: 'blur(4px)' }}
            transition={{ duration: 0.26, ease: EASE }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(results.length - 1, a + 1)));
              else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
              else if (e.key === 'Enter') (e.preventDefault(), run(results[active]));
              else if (e.key === 'Tab') e.preventDefault();
            }}
          >
            <div className="palette__search">
              <svg viewBox="0 0 20 20" aria-hidden>
                <circle cx="9" cy="9" r="5.5" />
                <path d="m13.2 13.2 3.3 3.3" />
              </svg>
              <input
                ref={input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents and actions"
                aria-label="Search documents and actions"
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-list"
                aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
              />
              <kbd>esc</kbd>
            </div>
            <div className="palette__list" id="palette-list" role="listbox" ref={list} onMouseDown={(e) => e.preventDefault()}>
              {results.length === 0 && <p className="palette__empty">Nothing matches “{query}”.</p>}
              {results.map((c, i) => {
                const head = c.group !== lastGroup ? c.group : null;
                lastGroup = c.group;
                return (
                  <div key={c.id}>
                    {head && (
                      <div className="palette__group" role="presentation">
                        {head}
                      </div>
                    )}
                    <div
                      id={`cmd-${c.id}`}
                      role="option"
                      aria-selected={i === active}
                      data-i={i}
                      className={`palette__item ${i === active ? 'is-active' : ''}`}
                      onMouseMove={() => setActive(i)}
                      onClick={() => run(c)}
                    >
                      {i === active && <motion.span layoutId="palette-hl" className="palette__hl" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                      <span className="palette__label">{c.label}</span>
                      {c.hint && <span className="palette__hint">{c.hint}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
