import type { Doc } from './doc';
import type { Answer } from './answer';

export type Exchange = { id: string; q: string; answer?: Answer; error?: string; at: number };
export type Entry = { doc: Doc; chat: Exchange[]; openedAt: number };

const KEY = 'margin.library.v1';
const MAX = 8;

function read(): Entry[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Entry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: Entry[]) {
  // Drop the oldest documents until the library fits in storage.
  let list = entries.slice(0, MAX);
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      return;
    } catch {
      list = list.slice(0, -1);
    }
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export const library = {
  list: read,
  get: (id: string) => read().find((e) => e.doc.id === id) ?? null,
  save(doc: Doc, chat: Exchange[]) {
    const rest = read().filter((e) => e.doc.id !== doc.id);
    write([{ doc, chat: chat.filter((c) => c.answer), openedAt: Date.now() }, ...rest]);
  },
  remove(id: string) {
    write(read().filter((e) => e.doc.id !== id));
  },
};
