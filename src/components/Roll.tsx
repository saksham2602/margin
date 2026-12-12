import { AnimatePresence, motion } from 'motion/react';
import { EASE } from '../lib/motion';

/** Rolling digits: each digit slides when it changes. */
export function Roll({ value, className }: { value: number | string; className?: string }) {
  const chars = String(value).split('');
  return (
    <span className={`roll ${className ?? ''}`} aria-label={String(value)}>
      {chars.map((c, i) => (
        <span className="roll__slot" key={chars.length - i} aria-hidden>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={c}
              className="roll__digit"
              initial={{ y: '-90%', opacity: 0, filter: 'blur(2px)' }}
              animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
              exit={{ y: '90%', opacity: 0, filter: 'blur(2px)' }}
              transition={{ duration: 0.32, ease: EASE }}
            >
              {c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}
