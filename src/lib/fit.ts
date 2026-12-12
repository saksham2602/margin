import { useLayoutEffect, type RefObject } from 'react';

/**
 * Scales a pinned scene's stage down until it fits inside its sticky frame, so short screens
 * (an iPhone SE, a laptop with a tall browser bar) never spill one scene over the next.
 * Stacked layouts scale from the top; side-by-side layouts from the centre.
 */
export function useFit(pinRef: RefObject<HTMLElement | null>, stageRef: RefObject<HTMLElement | null>, copyRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const pin = pinRef.current;
    const stage = stageRef.current;
    const copy = copyRef.current;
    if (!pin || !stage || !copy) return;
    const fit = () => {
      stage.style.transform = '';
      const ps = getComputedStyle(pin);
      const padT = parseFloat(ps.paddingTop);
      const padB = parseFloat(ps.paddingBottom);
      const pr = pin.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const stacked = copy.getBoundingClientRect().bottom <= sr.top + 1;
      const avail = stacked ? pr.bottom - padB - sr.top : pr.height - padT - padB;
      const s = Math.max(0.5, Math.min(1, avail / stage.offsetHeight));
      stage.style.transformOrigin = stacked ? '50% 0' : '50% 50%';
      stage.style.transform = s < 0.995 ? `scale(${s.toFixed(3)})` : '';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(pin);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [pinRef, stageRef, copyRef]);
}

/** The scale currently applied to an element by useFit (1 when unscaled). */
export const scaleOf = (el: HTMLElement) => el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;
