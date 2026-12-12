export type Sentence = { id: string; text: string };
export type Para = { id: string; n: number; heading: boolean; sentences: Sentence[] };
export type DocKind = 'sample' | 'pdf' | 'link';
export type Doc = {
  id: string;
  title: string;
  source: string;
  kind: DocKind;
  sampleId?: string;
  paras: Para[];
  addedAt: number;
  words: number;
};

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('en', { granularity: 'sentence' }) : null;

export function splitSentences(text: string): string[] {
  const raw = segmenter
    ? Array.from(segmenter.segment(text), (s) => s.segment)
    : text.match(/[^.!?]+(?:[.!?]+["'”’)\]]*|$)\s*/g) ?? [text];
  const out: string[] = [];
  for (const piece of raw) {
    const t = piece.trim();
    if (!t) continue;
    // Glue tiny fragments ("Fig.", "No. 4") onto the sentence before them.
    if (out.length && (t.length < 14 || /^[a-z0-9,;)]/.test(t))) out[out.length - 1] += ' ' + t;
    else out.push(t);
  }
  return out;
}

// "Label: value" lines (resume skills, form fields) are content, not headings, even when short.
const isHeading = (p: string) => p.startsWith('# ') || (p.length < 70 && !/[.!?:;,"”)]$/.test(p) && !p.startsWith('•') && !/\w:\s/.test(p));

export function buildDoc(meta: Omit<Doc, 'paras' | 'words' | 'addedAt' | 'id'> & { id?: string }, paragraphs: string[]): Doc {
  let words = 0;
  let n = 0;
  const paras: Para[] = paragraphs
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((p, i) => {
      const heading = isHeading(p);
      const clean = p.replace(/^# /, '');
      words += clean.split(' ').length;
      if (!heading) n += 1;
      const id = `p${i + 1}`;
      const parts = heading ? [clean] : splitSentences(clean);
      return { id, n: heading ? 0 : n, heading, sentences: parts.map((text, j) => ({ id: `${id}s${j + 1}`, text })) };
    });
  return { id: meta.id ?? `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, addedAt: Date.now(), words, paras, ...meta };
}

export const allSentences = (doc: Doc) => doc.paras.flatMap((p) => p.sentences);

/** Finds the sentence that contains a quote fragment (used to author saved answers by quote, not by id). */
export function findSentence(doc: Doc, fragment: string): string | null {
  const f = fragment.toLowerCase();
  for (const s of allSentences(doc)) if (s.text.toLowerCase().includes(f)) return s.id;
  if (import.meta.env.DEV) console.warn('[margin] no sentence for', fragment);
  return null;
}

export const paraOf = (sentenceId: string) => sentenceId.replace(/s\d+$/, '');

export const readingMinutes = (doc: Doc) => Math.max(1, Math.round(doc.words / 230));
