import Lenis from 'lenis';
import { useEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from './motion';

const expoOut = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** Smooth wheel scrolling for the window or for one scroll container. */
export function useLenis(wrapper?: RefObject<HTMLElement | null>, content?: RefObject<HTMLElement | null>) {
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    if (wrapper && (!wrapper.current || !content?.current)) return;
    const l = new Lenis({
      wrapper: wrapper?.current ?? undefined,
      content: content?.current ?? undefined,
      lerp: 0.11,
      smoothWheel: true,
      syncTouch: false,
    });
    lenis.current = l;
    let raf = requestAnimationFrame(function loop(t) {
      l.raf(t);
      raf = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(raf);
      l.destroy();
      lenis.current = null;
    };
  }, [wrapper, content]);
  return lenis;
}

/** Scrolls an element into the reading line of its scroll container. */
export function scrollToEl(lenis: Lenis | null, container: HTMLElement, el: HTMLElement, onDone?: () => void) {
  const offset = -Math.round(container.clientHeight * 0.32);
  if (lenis) {
    lenis.scrollTo(el, { offset, duration: 1.1, easing: expoOut, onComplete: () => onDone?.() });
    return;
  }
  const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop + offset;
  container.scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
  setTimeout(() => onDone?.(), reducedMotion() ? 0 : 600);
}
