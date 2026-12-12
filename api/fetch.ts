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

// A tag, including attributes whose quoted values contain ">" (Wikipedia's data-mw JSON does).
const TAG = /<(?:"[^"]*"|'[^']*'|[^'">])*>/g;
// Where an article's own text ends and its apparatus begins.
const BACK_MATTER = /^(references|notes|citations|footnotes|sources|bibliography|external links|further reading|see also|works cited|notes and references)$/i;

/** True for "text" that is really code or data: JSON, wiki markup, markup that slipped through. */
function looksLikeData(p: string) {
  if (/\\"|\[\[|\]\]|\{\{|<br\s*\/?>|":\s*[\[{"]/.test(p)) return true;
  const symbols = (p.match(/[{}[\]<>|=\\"]/g) ?? []).length;
  return symbols >= 8 && symbols / p.length > 0.06; // a few quotation marks in a sentence are just prose
}

/**
 * True when what came out of a page reads like navigation, link lists and scraps rather than an
 * article: little of it is full sentences, much of it is short lines, or the same lines repeat.
 */
function messy(paragraphs: string[]) {
  const body = paragraphs.filter((p) => !p.startsWith('# '));
  if (!body.length) return true;
  const chars = body.reduce((n, p) => n + p.length, 0);
  const prose = (p: string) => {
    const words = p.split(' ');
    const avg = p.replace(/\s/g, '').length / words.length;
    return words.length >= 8 && /[.!?"”’)]$/.test(p) && avg > 2.8 && avg < 9;
  };
  const proseShare = body.filter(prose).reduce((n, p) => n + p.length, 0) / chars;
  const shortShare = body.filter((p) => p.length < 60).length / body.length;
  const repeatShare = 1 - new Set(body.map((p) => p.toLowerCase())).size / body.length;
  return proseShare < 0.45 || shortShare > 0.6 || repeatShare > 0.25;
}

function toParagraphs(html: string) {
  const body = pick(html);
  // Stop at the first back-matter heading (References, External links, ...).
  const end = [...body.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)].find((m) => BACK_MATTER.test(decode(m[1].replace(TAG, '')).trim()));
  const cleaned = (end ? body.slice(0, end.index) : body)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|figure|iframe|template)[\s\S]*?<\/\1>/gi, '')
    // Boxes around an article (notices, infoboxes, navigation tables, hatnotes) are not its text.
    .replace(/<table[^>]*class="[^"]*(box|nav|metadata|sidebar)[^"]*"[\s\S]*?<\/table>/gi, '')
    .replace(/<(div|span|sup|ol|ul)[^>]*(role="note"|class="[^"]*(hatnote|reference|mw-editsection|noprint|kartographer|mw-empty-elt|gallery)[^"]*")[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|li|h[1-6]|blockquote|tr|dd|dt|pre)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(TAG, '');
  return decode(cleaned)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').replace(/^(•\s*)+(?=•)/, '').replace(/(\s*•)+$/, '').trim())
    .filter((p) => p.replace(/[•\s]/g, '').length > 0)
    .filter((p) => p.length > 40 || (/[.!?:]$/.test(p) && p.length > 15))
    .filter((p) => !looksLikeData(p))
    .slice(0, 400);
}

/**
 * Wikipedia articles come through Wikipedia's own plain-text API: clean prose with section headings,
 * none of the page's maps, infoboxes or hidden data.
 */
async function wikipedia(url: URL) {
  const host = /^([a-z-]+)\.(?:m\.)?wikipedia\.org$/i.exec(url.hostname);
  const page = /^\/wiki\/(.+)$/.exec(url.pathname)?.[1];
  if (!host || !page || /^(Special|File|Category|Help|Talk|Wikipedia|Template|Portal|User):/i.test(decodeURIComponent(page))) return null;
  const api = new URL(`https://${host[1]}.wikipedia.org/w/api.php`);
  for (const [k, v] of Object.entries({ action: 'query', prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', redirects: '1', format: 'json', formatversion: '2', titles: decodeURIComponent(page).replace(/_/g, ' ') })) {
    api.searchParams.set(k, v);
  }
  const res = await fetch(api, { headers: { 'user-agent': 'MarginReader/1.0 (reading assistant)' }, signal: AbortSignal.timeout(12_000) }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json().catch(() => null)) as { query?: { pages?: { title?: string; extract?: string; missing?: boolean }[] } } | null;
  const art = data?.query?.pages?.[0];
  if (!art?.extract || art.missing) return null;
  const paragraphs: string[] = [];
  for (const block of art.extract.split(/\n+/)) {
    const line = block.trim();
    if (!line) continue;
    const heading = /^=+\s*(.*?)\s*=+$/.exec(line);
    if (heading) {
      if (BACK_MATTER.test(heading[1])) break;
      paragraphs.push(`# ${heading[1]}`);
    } else paragraphs.push(line.replace(/\s+/g, ' '));
  }
  // Drop a heading left with nothing under it.
  const kept = paragraphs.filter((p, i) => !p.startsWith('# ') || (paragraphs[i + 1] && !paragraphs[i + 1].startsWith('# ')));
  return kept.length ? { title: `${art.title ?? decodeURIComponent(page)} - Wikipedia`, paragraphs: kept.slice(0, 600) } : null;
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

  const wiki = await wikipedia(url);
  if (wiki) return json({ ...wiki, source: url.hostname.replace(/^(www|m)\./, '').replace(/\.m\./, '.') });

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
  if (!res) return json({ error: 'The page took too long to answer. Try again, or copy its text and paste it in instead.' }, 504);
  if (!res.ok) return json({ error: `The site said no (HTTP ${res.status}). Some sites block readers like Margin; copy the article’s text and paste it in instead.` }, 502);

  const type = res.headers.get('content-type') ?? '';
  if (type.includes('pdf')) return json({ error: 'That link is a PDF. Download it and drop the file in.' }, 415);
  if (!/html|text\/plain/.test(type)) return json({ error: 'That link isn’t a web page Margin can read. If you can copy its text, paste it in instead.' }, 415);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'That page is too large to fetch here. Copy the part you want and paste it in instead.' }, 413);

  const html = (await res.text()).slice(0, MAX_BYTES);
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim() || url.hostname;
  const paragraphs = type.includes('text/plain') ? html.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean) : toParagraphs(html);

  if (paragraphs.join(' ').length < 400) {
    return json({ error: 'Margin couldn’t find much text on that page. It may need JavaScript or a login. Open it yourself, copy the text, and paste it in instead.' }, 422);
  }
  // Repeated lines (cookie notices, "Share", "Read more") say nothing new the second time.
  const seen = new Set<string>();
  const unique = paragraphs.filter((p) => !seen.has(p) && seen.add(p));
  return json({ title: title.slice(0, 160), paragraphs: unique, source: url.hostname.replace(/^www\./, ''), ...(messy(paragraphs) ? { messy: true } : {}) });
}
