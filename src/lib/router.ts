import { useSyncExternalStore } from 'react';

const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
if (typeof window !== 'undefined') window.addEventListener('popstate', notify);

export function navigate(to: string, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  const go = () => {
    history[replace ? 'replaceState' : 'pushState'](null, '', to);
    notify();
    if (!replace) window.scrollTo(0, 0);
  };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (doc.startViewTransition && !replace && !matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(go);
  else go();
}

const snapshot = () => location.pathname + location.search;

export function useRoute() {
  const href = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    snapshot,
  );
  const url = new URL(href, location.origin);
  return { path: url.pathname.replace(/\/$/, '') || '/', params: url.searchParams };
}

/** Plain anchor that navigates client-side; modified clicks still open new tabs. */
export function linkProps(to: string) {
  return {
    href: to,
    onClick: (e: import('react').MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      navigate(to);
    },
  };
}
