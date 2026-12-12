/**
 * POST /api/fetch { url } — fetches a public web page and returns its readable text
 * as { title, paragraphs }. No key needed. Private and local addresses are refused.
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/** True for loopback, private, link-local, CGNAT and unique-local addresses (v4, v6 and v4-mapped v6). */
function privateIp(ip: string) {
  const v4 = ip.replace(/^::ffff:/i, '');
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('::ffff:');
}

async function publicHost(url: URL) {
  if (!/^https?:$/.test(url.protocol) || PRIVATE.test(url.hostname)) return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !privateIp(a.address));
  } catch {
    return false;
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const PRIVATE = /^(localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|.*\.local$|.*\.internal$)/i;
const MAX_BYTES = 3_000_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decode(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function pick(html: string) {
  const article = html.match(/<article[\s\S]*?<\/article>/i)?.[0];
  if (article && article.length > 1500) return article;
  const main = html.match(/<main[\s\S]*?<\/main>/i)?.[0];
  if (main && main.length > 1500) return main;
  return html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html;
}

function toParagraphs(html: string) {
  const cleaned = pick(html)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|figure|iframe|template)[\s\S]*?<\/\1>/gi, '')
    // Boxes around an article (notices, infoboxes, navigation tables, hatnotes) are not its text.
    .replace(/<table[^>]*class="[^"]*(box|nav|metadata|sidebar)[^"]*"[\s\S]*?<\/table>/gi, '')
    .replace(/<(div|span|sup)[^>]*(role="note"|class="[^"]*(hatnote|reference|mw-editsection|noprint)[^"]*")[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|li|h[1-6]|blockquote|tr|dd|dt|pre)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');
  return decode(cleaned)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').replace(/^(•\s*)+(?=•)/, '').replace(/(\s*•)+$/, '').trim())
    .filter((p) => p.replace(/[•\s]/g, '').length > 0)
    .filter((p) => p.length > 40 || (/[.!?:]$/.test(p) && p.length > 15))
    .slice(0, 400);
}

export async function POST(request: Request) {
  let url: URL;
  try {
    const body = (await request.json()) as { url?: string };
    url = new URL(String(body.url ?? '').trim());
  } catch {
    return json({ error: 'That doesn’t look like a link. Paste a full address starting with https://' }, 400);
  }
  if (!(await publicHost(url))) {
    return json({ error: 'Margin can only open public web pages.' }, 400);
  }

  // Follow redirects by hand so a public link can't bounce to a private address.
  let res: Response | null = null;
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; MarginReader/1.0)', accept: 'text/html,text/plain;q=0.9' },
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);
    const next = res && res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) break;
    url = new URL(next, url);
    if (!(await publicHost(url))) return json({ error: 'Margin can only open public web pages.' }, 400);
    res = null;
  }
  if (!res) return json({ error: 'The page took too long to answer. Try again, or save it as a PDF and drop it in.' }, 504);
  if (!res.ok) return json({ error: `The site said no (HTTP ${res.status}). Some sites block readers; save it as a PDF instead.` }, 502);

  const type = res.headers.get('content-type') ?? '';
  if (type.includes('pdf')) return json({ error: 'That link is a PDF. Download it and drop the file in.' }, 415);
  if (!/html|text\/plain/.test(type)) return json({ error: 'That link isn’t a web page Margin can read.' }, 415);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'That page is too large to read here.' }, 413);

  const html = (await res.text()).slice(0, MAX_BYTES);
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim() || url.hostname;
  const paragraphs = type.includes('text/plain') ? html.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean) : toParagraphs(html);

  if (paragraphs.join(' ').length < 400) {
    return json({ error: 'Margin couldn’t find much text on that page. It may need JavaScript or a login.' }, 422);
  }
  return json({ title: title.slice(0, 160), paragraphs, source: url.hostname.replace(/^www\./, '') });
}
