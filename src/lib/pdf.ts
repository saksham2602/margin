import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };
type Line = { y: number; x0: number; x1: number; h: number; text: string; tabular: boolean; bullet: boolean; tx: number };

const BULLET = /^[•●▪◦‣∙■□➢➤►–*-]$/;

/** Groups a page's text items into visual lines, keeping each line's left and right edge and type size. */
function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  let end = 0;
  for (const item of items) {
    const y = item.transform[5];
    const x = item.transform[4];
    const blank = !item.str.trim();
    if (!cur || Math.abs(cur.y - y) > 1.5) {
      if (blank) continue;
      cur = { y, x0: x, x1: x + item.width, h: item.height, text: '', tabular: false, bullet: BULLET.test(item.str.trim()) || /^[•●▪◦‣■➢➤►]\s/.test(item.str.trim()), tx: x };
      lines.push(cur);
      end = x;
    }
    if (blank) {
      if (item.str && !cur.text.endsWith(' ')) cur.text += ' ';
      continue;
    }
    // With a bullet glyph, the indent that matters is where its text begins (wrapped lines hang there).
    if (cur.bullet && cur.tx === cur.x0 && x > cur.x0 + 1) cur.tx = x;
    // A wide gap inside one line is a column jump (a right-aligned date, a table cell).
    if (cur.text && x - end > 30) {
      cur.text = cur.text.trimEnd() + ' · ';
      cur.tabular = true;
    }
    cur.text += item.str;
    end = x + item.width;
    cur.x1 = Math.max(cur.x1, end);
    cur.h = Math.max(cur.h, item.height);
  }
  return lines.filter((l) => l.text.trim());
}

/** A line that opens with a short "Label:" (resume bullets, form fields) starts its own paragraph. */
const LABEL = /^[A-Z][^:.!?]{1,38}:\s/;

/**
 * Pulls readable paragraphs out of a PDF in the browser. Text is rebuilt into lines, then a line starts a
 * new paragraph when there is a larger vertical gap, the type size changes (headings), the indent grows
 * (bullets), the line before stopped well short of the margin or was a tabular row, or the line opens with a label.
 */
export async function readPdf(file: File, onPage: (page: number, total: number) => void) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const pdf = await task.promise;
  const numPages = pdf.numPages;
  const total = Math.min(numPages, 80);
  const paragraphs: string[] = [];

  for (let n = 1; n <= total; n++) {
    onPage(n, total);
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    const lines = toLines(content.items.filter((i) => 'str' in i) as unknown as TextItem[]);
    const right = Math.max(...lines.map((l) => l.x1), 0);
    const left = Math.min(...lines.map((l) => l.x0), right);
    const short = left + (right - left) * 0.7;
    let para = '';
    let prev: Line | null = null;
    let indent = 0;
    let head: Line | null = null; // the paragraph's first line
    for (const line of lines) {
      if (prev) {
        const h = Math.max(prev.h, line.h, 6);
        const breaks =
          Math.abs(prev.y - line.y) > h * 1.6 ||
          Math.abs(prev.h - line.h) > 0.6 ||
          line.bullet ||
          line.x0 > indent + 6 ||
          (head?.bullet && line.x0 < head.x0 - 3) ||
          prev.x1 < short ||
          prev.tabular ||
          LABEL.test(line.text);
        if (breaks) {
          if (para.trim()) paragraphs.push(para);
          para = '';
          indent = line.tx;
          head = line;
        } else if (/(?:^|\s)[A-Za-z]+-$/.test(para) && /^[a-z]/.test(line.text)) {
          // A word hyphenated at the line end ("infor-" "mation"); "GPT-4o-" "transcribe" keeps its hyphen.
          para = para.slice(0, -1);
        } else if (!para.endsWith(' ')) {
          para += ' ';
        }
      }
      if (!prev) {
        indent = line.tx;
        head = line;
      }
      // Each bullet is its own paragraph now, so the glyph itself is dropped.
      para += para ? line.text.trim() : line.text.trim().replace(/^[•●▪◦‣∙■□➢➤►]\s*/, '');
      prev = line;
    }
    if (para.trim()) paragraphs.push(para);
    page.cleanup();
  }

  const meta = await pdf.getMetadata().catch(() => null);
  const metaTitle = (meta?.info as { Title?: string } | undefined)?.Title?.trim();
  // Metadata titles are often junk ("about:blank", "untitled", "Microsoft Word - x.docx"); fall back to the file name.
  const usable = metaTitle && metaTitle.length > 3 && !/^(about:|https?:|untitled|document\d*$)/i.test(metaTitle);
  const title = usable ? metaTitle.replace(/^Microsoft (Word|PowerPoint) - /, '').replace(/\.(docx?|pptx?)$/i, '') : file.name.replace(/\.pdf$/i, '');
  await task.destroy();

  const clean = paragraphs.map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 1 && !/^\d+$/.test(p));
  return { title, paragraphs: clean, pages: numPages };
}
