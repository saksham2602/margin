import { useEffect, useRef, useSyncExternalStore } from 'react';

export type IslandState =
  | { mode: 'idle'; label?: string }
  | { mode: 'reading'; label: string; progress: number }
  | { mode: 'thinking'; label: string }
  | { mode: 'done'; label: string; count?: number }
  | { mode: 'error'; label: string }
  | { mode: 'voice'; label: string };

let state: IslandState = { mode: 'idle' };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

export const island = {
  set(next: IslandState, settleAfter?: number) {
    clearTimeout(timer);
    // Scroll-driven scenes repeat the same state many times a second; only real changes re-render.
    if (JSON.stringify(next) !== JSON.stringify(state)) {
      state = next;
      subs.forEach((f) => f());
    }
    if (settleAfter) timer = setTimeout(() => island.set({ mode: 'idle' }), settleAfter);
  },
  get: () => state,
};

export function useIsland() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );
}

/* ——— The deck: what the island opens into ——— */

export type DeckItem = { label: string; run: () => void; hint?: string; tone?: 'ink' | 'stop' };
/** Read while the island is open, on every scroll, so the numbers stay live without re-rendering the page. */
export type DeckPlace = { progress: number; meta: string; at?: number };
export type IslandDeck = {
  kicker: string;
  title: string;
  where?: () => DeckPlace;
  /** Numbered sources of the latest answer; tapping one jumps to its sentence. */
  sources?: { n: number; run: () => void; on?: boolean }[];
  /** A jump list (the landing page's sections); `where().at` marks the current one. */
  list?: { label: string; run: () => void }[];
  actions: DeckItem[];
};

let deck: IslandDeck | null = null;
const deckSubs = new Set<() => void>();

export function useDeck() {
  return useSyncExternalStore(
    (f) => (deckSubs.add(f), () => deckSubs.delete(f)),
    () => deck,
  );
}

/**
 * Gives the island its deck while the calling page is mounted. The deck is rebuilt on every render of the
 * page, so its callbacks never go stale; the island only re-renders when the deck's visible content changes.
 */
export function useIslandDeck(next: IslandDeck | null) {
  const sig = next && JSON.stringify([next.kicker, next.title, next.sources?.map((s) => [s.n, s.on]), next.list?.map((l) => l.label), next.actions.map((a) => [a.label, a.hint, a.tone])]);
  const latest = useRef(next);
  latest.current = next;
  useEffect(() => {
    deck = latest.current && {
      ...latest.current,
      // Callbacks read through the ref, so a deck published on an earlier render still calls current code.
      where: latest.current.where && (() => latest.current?.where?.() ?? { progress: 0, meta: '' }),
      sources: latest.current.sources?.map((s, i) => ({ ...s, run: () => latest.current?.sources?.[i]?.run() })),
      list: latest.current.list?.map((l, i) => ({ ...l, run: () => latest.current?.list?.[i]?.run() })),
      actions: latest.current.actions.map((a, i) => ({ ...a, run: () => latest.current?.actions[i]?.run() })),
    };
    deckSubs.forEach((f) => f());
  }, [sig]);
  useEffect(
    () => () => {
      deck = null;
      deckSubs.forEach((f) => f());
    },
    [],
  );
}
