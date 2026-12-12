export type Sentence = { id: string; text: string };
export type Para = { id: string; n: number; heading: boolean; sentences: Sentence[] };
export type DocKind = 'sample' | 'pdf' | 'link' | 'text';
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

export const MAX_PASTE = 180_000;

/**
 * Text copied from a page, a PDF viewer or an email, turned into paragraphs and a title.
 * Blank lines separate paragraphs when there are any; lines wrapped mid-sentence are joined back up.
 * Wikipedia-style reference marks ([12], [citation needed]) are dropped.
 */
export function readPasted(raw: string): { title: string; paragraphs: string[] } {
  const text = raw
    .slice(0, MAX_PASTE)
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .replace(/\[(?:\d+|[a-z]|citation needed|note \d+)\]/gi, '');
  const all = text.split('\n').map((l) => l.trim()).filter(Boolean);
  // Hard-wrapped text (copied from a PDF viewer) has many lines of about the same width.
  const widths = all.map((l) => l.length).sort((a, b) => a - b);
  const wrap = widths[Math.floor(widths.length * 0.75)] ?? 0;
  const wrapped = all.length >= 6 && wrap >= 40 && wrap <= 110;
  const blocks = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : wrapped ? [text] : text.split('\n');
  const paragraphs: string[] = [];
  for (const block of blocks) {
    let prev = '';
    let cur = '';
    for (const line of block.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const item = /^([•\-*–]|\d+[.)])\s/.test(line);
      // A short line with no closing punctuation is a heading; a sentence that ends well short of the
      // wrap width ends its paragraph.
      const afterHeading = prev.length < 70 && !/[.!?:,;"”)]$/.test(prev) && /^[A-Z0-9“"]/.test(line);
      const afterEnd = wrapped && /[.!?:"”)]$/.test(prev) && prev.length < wrap * 0.8;
      if (cur && (item || afterHeading || afterEnd)) {
        paragraphs.push(cur);
        cur = line;
      } else if (!cur) cur = line;
      else cur = wrapped && /[a-z]-$/.test(cur) && /^[a-z]/.test(line) ? cur.slice(0, -1) + line : `${cur} ${line}`;
      prev = line;
    }
    if (cur) paragraphs.push(cur);
  }
  const first = paragraphs[0] ?? '';
  // A short first line is the title; otherwise the title is the opening words and every line stays.
  if (first.length <= 90 && !/[.!?]$/.test(first) && paragraphs.length > 1) return { title: first.replace(/^#\s*/, ''), paragraphs: paragraphs.slice(1) };
  return { title: first ? `${first.split(' ').slice(0, 7).join(' ').replace(/[,;:.]$/, '')}…` : 'Pasted text', paragraphs };
}

export const allSentences =(doc: Doc) => doc.paras.flatMap((p) => p.sentences);

/** Finds the sentence that contains a quote fragment (used to author saved answers by quote, not by id). */
export function findSentence(doc: Doc, fragment: string): string | null {
  const f = fragment.toLowerCase();
  for (const s of allSentences(doc)) if (s.text.toLowerCase().includes(f)) return s.id;
  if (import.meta.env.DEV) console.warn('[margin] no sentence for', fragment);
  return null;
}

export const paraOf = (sentenceId: string) => sentenceId.replace(/s\d+$/, '');

export const readingMinutes = (doc: Doc) => Math.max(1, Math.round(doc.words / 230));
