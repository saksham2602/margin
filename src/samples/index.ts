import { buildDoc, findSentence, type Doc } from '../lib/doc';
import type { Answer } from '../lib/answer';

/** A saved answer is written against quotes, then resolved to sentence ids when the sample loads. */
type SavedSeg = { text: string; quotes: string[] };
type Saved = { q: string; also?: string[]; answer: SavedSeg[]; followups: string[] };

export type Sample = {
  id: string;
  title: string;
  source: string;
  blurb: string;
  label: string;
  paragraphs: string[];
  saved: Saved[];
};

const contract: Sample = {
  id: 'contract',
  title: 'Services Agreement: Fieldnote Studio and Lumen Grocers',
  source: 'Sample contract · fictional companies',
  label: 'Contract',
  blurb: 'Eight clauses on fees, deadlines, who owns what, and how to walk away.',
  paragraphs: [
    '# Services Agreement',
    'This agreement is made on 3 March 2025 between Fieldnote Studio, a design practice (“the Studio”), and Lumen Grocers, a chain of neighbourhood food shops (“the Client”). Both companies are fictional and appear here only as a sample document.',
    '# 1. The work',
    'The Studio will design and build a new ordering website for the Client, including a product catalogue, a basket and a checkout. The full list of pages and features is set out in Schedule A, and anything not listed there is outside this agreement.',
    'Either party may propose a change to the work in writing. A change takes effect only when both parties have signed a short change note that states its cost and its effect on the timeline.',
    '# 2. Timeline',
    'The work will run in three phases: discovery, design and build. Discovery begins on 17 March 2025 and lasts three weeks. The Studio will deliver a working site for review no later than 30 June 2025.',
    'If the Client takes more than five working days to give feedback at any review point, the delivery date moves back by the same number of days.',
    '# 3. Fees and payment',
    'The total fee for the work is £48,000, excluding VAT. The Client will pay 30% when this agreement is signed, 40% at the end of the design phase and the remaining 30% on launch.',
    'The Studio will send an invoice at each of these points, and each invoice is due within 21 days. Late invoices carry interest at 4% a year above the Bank of England base rate, counted from the day after the due date. If any invoice is more than 30 days late, the Studio may pause the work until it is paid.',
    '# 4. Ownership',
    'Once the Client has paid all fees in full, the Client owns the finished designs and the code written specifically for this project. The Studio keeps ownership of its own tools, templates and code libraries that existed before this agreement, and grants the Client a permanent licence to use them as part of the site.',
    'The Studio may show the finished site in its portfolio, but not before the site is public.',
    '# 5. Confidentiality',
    'Each party will keep the other’s confidential information private and use it only for this project. This duty continues for three years after the agreement ends.',
    '# 6. Ending the agreement',
    'Either party may end this agreement by giving 30 days’ written notice. If the Client ends it early, the Client pays for all work done up to the end of the notice period and receives whatever has been produced so far.',
    'Either party may end the agreement immediately if the other breaks a significant term and does not fix it within 14 days of being asked to.',
    '# 7. Support after launch',
    'For 60 days after launch, the Studio will fix any defects in its work free of charge. After that, support is available at a day rate of £650.',
    '# 8. Liability',
    'Neither party is liable for indirect losses, such as lost profits. The Studio’s total liability under this agreement is limited to the total fee.',
  ],
  saved: [
    {
      q: 'When can either side end this agreement?',
      also: ['when can either side end this', 'how do i cancel', 'how can we terminate', 'termination'],
      answer: [
        { text: 'Either side can end it by giving 30 days’ written notice.', quotes: ['by giving 30 days'] },
        { text: 'If Lumen ends it early, it still pays for all work done up to the end of the notice period, and it keeps whatever has been made so far.', quotes: ['If the Client ends it early'] },
        { text: 'Either side can also end it at once if the other breaks a significant term and doesn’t fix it within 14 days of being asked.', quotes: ['end the agreement immediately'] },
      ],
      followups: ['What happens if an invoice is paid late?', 'Who owns the finished work?', 'Summarise the key dates'],
    },
    {
      q: 'What happens if an invoice is paid late?',
      also: ['late payment', 'what if we pay late', 'what happens if payment is late'],
      answer: [
        { text: 'Each invoice is due within 21 days.', quotes: ['each invoice is due within 21 days'] },
        { text: 'After that, interest runs at 4% a year above the Bank of England base rate, from the day after the due date.', quotes: ['Late invoices carry interest'] },
        { text: 'If an invoice is more than 30 days late, Fieldnote can pause the work until it is paid.', quotes: ['more than 30 days late'] },
      ],
      followups: ['How is the £48,000 fee split?', 'When can either side end this agreement?', 'What does support cost after launch?'],
    },
    {
      q: 'Who owns the finished work?',
      also: ['who owns the code', 'ownership', 'who owns the designs'],
      answer: [
        { text: 'Lumen owns the finished designs and the project code, but only once every fee has been paid in full.', quotes: ['paid all fees in full'] },
        { text: 'Fieldnote keeps the tools, templates and libraries it had before, and gives Lumen a permanent licence to use them in the site.', quotes: ['keeps ownership of its own tools'] },
        { text: 'Fieldnote may show the site in its portfolio, but only after the site is public.', quotes: ['may show the finished site'] },
      ],
      followups: ['When can either side end this agreement?', 'What is the liability cap?', 'Summarise the key dates'],
    },
    {
      q: 'Summarise the key dates',
      also: ['key dates', 'list the key dates', 'timeline', 'what are the deadlines'],
      answer: [
        { text: '• Signed on 3 March 2025.', quotes: ['made on 3 March 2025'] },
        { text: '• Discovery starts on 17 March 2025 and runs for three weeks.', quotes: ['Discovery begins on 17 March'] },
        { text: '• A working site is due by 30 June 2025, later if Lumen takes more than five working days to give feedback.', quotes: ['no later than 30 June', 'more than five working days'] },
        { text: '• Defects are fixed free for 60 days after launch.', quotes: ['For 60 days after launch'] },
      ],
      followups: ['What happens if an invoice is paid late?', 'How is the £48,000 fee split?', 'Who owns the finished work?'],
    },
  ],
};

const letter: Sample = {
  id: 'letter',
  title: 'Tidewater Bicycle Company: Letter to owners, 2025',
  source: 'Sample annual letter · fictional company',
  label: 'Annual letter',
  blurb: 'A chief executive owns up to a hard year and places bets on the next one.',
  paragraphs: [
    '# A letter to our owners',
    'Dear owners,',
    'This was a harder year than we planned for. Revenue grew 6% to $41.2 million, well short of the 15% we told you to expect last spring. We made a profit, but a thin one: $1.9 million, down from $3.4 million in 2024.',
    'Three things went wrong. First, the supplier of our aluminium frames closed for four months after a fire, and we had no second source ready. Second, we launched the Loop cargo bike in May with too few sizes, and returns ran at 11%, three times our usual rate. Third, we opened two shops in cities where we had never sold online, and both are still losing money.',
    'Some things went right. Our repair service, which we started almost by accident in 2022, now earns 18% of revenue. Riders who use it buy again within two years at twice the rate of those who do not.',
    '# What we changed',
    'We now buy frames from two suppliers on two continents, even though it costs us about 3% more per frame. We think of this as insurance, and we would rather pay it than lose another season.',
    'We have stopped opening shops in new cities until we have sold at least 2,000 bikes online there first. The two new shops will stay open through June 2026, and we will close either one that is not breaking even by then.',
    'The Loop now comes in four sizes instead of two. Returns in the last quarter fell to 4%.',
    '# What we are betting on',
    'Our largest bet for 2026 is repair. We plan to train 40 more mechanics and to offer repair by subscription, so that a rider pays a small monthly fee and never has to think about a service again.',
    'Our second bet is used bikes. We will buy back our own bikes, refurbish them in our workshops and sell them with the same warranty as new ones. We expect this to stay a small business for a while, and we are starting it because it keeps good bikes on the road.',
    'We are not planning any new shops in 2026.',
    '# Our people',
    'We ended the year with 212 employees, up from 184. Staff turnover fell to 9%. Every mechanic now has paid training time each week, which we think is the main reason they stay.',
    '# What to expect',
    'For 2026 we expect revenue to grow by 8 to 10% and our profit margin to move closer to 5%. We were wrong about growth last year, so please read these numbers as our honest best guess rather than a promise.',
    'Thank you for staying with us through a difficult year. Ines Morrow, Chief Executive.',
    'Tidewater Bicycle Company and everyone named in this letter are fictional. It was written as a sample document for Margin.',
  ],
  saved: [
    {
      q: 'What went wrong this year?',
      also: ['what went wrong', 'what were the problems', 'why did profit fall'],
      answer: [
        { text: 'Growth came in at 6% against the 15% they had promised, and profit fell from $3.4 million to $1.9 million.', quotes: ['Revenue grew 6%', 'a thin one'] },
        { text: '• Their only frame supplier closed for four months after a fire.', quotes: ['closed for four months'] },
        { text: '• The Loop cargo bike launched with too few sizes, and 11% were returned.', quotes: ['too few sizes'] },
        { text: '• Two new shops, opened in cities with no online sales, are still losing money.', quotes: ['opened two shops'] },
      ],
      followups: ['What are they betting on next year?', 'Is the 2026 forecast reliable?', 'What did they change?'],
    },
    {
      q: 'What are they betting on next year?',
      also: ['what are they betting on', 'plans for 2026', 'what is next', 'strategy'],
      answer: [
        { text: 'Repair is the biggest bet: 40 more mechanics and repair by subscription for a small monthly fee.', quotes: ['largest bet for 2026', 'train 40 more mechanics'] },
        { text: 'The second is used bikes, bought back, refurbished and sold with the same warranty as new.', quotes: ['second bet is used bikes', 'buy back our own bikes'] },
        { text: 'They are not opening any new shops in 2026.', quotes: ['not planning any new shops'] },
      ],
      followups: ['Why does repair matter so much?', 'Is the 2026 forecast reliable?', 'What went wrong this year?'],
    },
    {
      q: 'Is the 2026 forecast reliable?',
      also: ['is the forecast reliable', 'can we trust the forecast', 'what do they expect for 2026'],
      answer: [
        { text: 'They expect 8 to 10% growth and a margin closer to 5%.', quotes: ['grow by 8 to 10%'] },
        { text: 'The chief executive asks readers to treat it as an honest best guess, not a promise, because last year’s forecast was wrong.', quotes: ['We were wrong about growth'] },
        { text: 'For scale: they forecast 15% for 2025 and grew 6%.', quotes: ['Revenue grew 6%'] },
      ],
      followups: ['What are they betting on next year?', 'What went wrong this year?', 'How many people work there?'],
    },
  ],
};

const walden: Sample = {
  id: 'walden',
  title: 'Where I Lived, and What I Lived For',
  source: 'From Walden, Henry David Thoreau, 1854 · public domain, abridged',
  label: 'Essay',
  blurb: 'Thoreau explains why he went to the woods. Five paragraphs, abridged.',
  paragraphs: [
    '# Where I Lived, and What I Lived For',
    'I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived. I did not wish to live what was not life, living is so dear; nor did I wish to practise resignation, unless it was quite necessary. I wanted to live deep and suck out all the marrow of life, to live so sturdily and Spartan-like as to put to rout all that was not life, to cut a broad swath and shave close, to drive life into a corner, and reduce it to its lowest terms.',
    'Still we live meanly, like ants; though the fable tells us that we were long ago changed into men. Our life is frittered away by detail. An honest man has hardly need to count more than his ten fingers, or in extreme cases he may add his ten toes, and lump the rest. Simplicity, simplicity, simplicity! I say, let your affairs be as two or three, and not a hundred or a thousand; instead of a million count half a dozen, and keep your accounts on your thumb-nail.',
    'Why should we live with such hurry and waste of life? We are determined to be starved before we are hungry. Men say that a stitch in time saves nine, and so they take a thousand stitches to-day to save nine to-morrow.',
    'Shams and delusions are esteemed for soundest truths, while reality is fabulous. If men would steadily observe realities only, and not allow themselves to be deluded, life, to compare it with such things as we know, would be like a fairy tale and the Arabian Nights’ Entertainments.',
    'Let us spend one day as deliberately as Nature, and not be thrown off the track by every nutshell and mosquito’s wing that falls on the rails. Let us rise early and fast, or break fast, gently and without perturbation; let company come and let company go, let the bells ring and the children cry, determined to make a day of it.',
    'Time is but the stream I go a-fishing in. I drink at it; but while I drink I see the sandy bottom and detect how shallow it is. Its thin current slides away, but eternity remains. I would drink deeper; fish in the sky, whose bottom is pebbly with stars.',
  ],
  saved: [
    {
      q: 'Why did he go to the woods?',
      also: ['why did thoreau go to the woods', 'why the woods', 'what was his reason'],
      answer: [
        { text: 'To live deliberately: to face only the essential facts of life and learn what they had to teach.', quotes: ['I went to the woods'] },
        { text: 'He did not want to reach the end and find he had never really lived.', quotes: ['discover that I had not lived'] },
        { text: 'He wanted to “live deep”, cutting life down to its lowest terms to see what it was.', quotes: ['suck out all the marrow'] },
      ],
      followups: ['What does he say about simplicity?', 'What does he mean by time as a stream?', 'Why does he dislike hurry?'],
    },
    {
      q: 'What does he say about simplicity?',
      also: ['simplicity', 'what is his advice'],
      answer: [
        { text: 'He thinks life is “frittered away by detail”.', quotes: ['frittered away by detail'] },
        { text: 'His answer is to cut your affairs down to two or three, not a hundred or a thousand, and to keep your accounts on your thumb-nail.', quotes: ['Simplicity, simplicity', 'two or three'] },
        { text: 'He mocks the habit of taking a thousand stitches today to save nine tomorrow.', quotes: ['a thousand stitches'] },
      ],
      followups: ['Why did he go to the woods?', 'What does he mean by time as a stream?', 'How should we spend a day?'],
    },
    {
      q: 'What does he mean by time as a stream?',
      also: ['time as a stream', 'what does the stream mean'],
      answer: [
        { text: 'Time is something he dips into, like a stream he fishes in, and it turns out to be shallow.', quotes: ['stream I go a-fishing in', 'detect how shallow'] },
        { text: 'The current of time slides away, but eternity stays, so he wants to “drink deeper” and “fish in the sky”.', quotes: ['eternity remains', 'fish in the sky'] },
      ],
      followups: ['Why did he go to the woods?', 'What does he say about simplicity?', 'What is “reality is fabulous” about?'],
    },
  ],
};

export const SAMPLES: Sample[] = [contract, letter, walden];

export function sampleDoc(id: string): Doc | null {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) return null;
  return buildDoc({ id: `sample-${s.id}`, title: s.title, source: s.source, kind: 'sample', sampleId: s.id }, s.paragraphs);
}

const norm = (q: string) => q.toLowerCase().replace(/[^a-z0-9£$% ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Returns a saved answer for a sample when the question matches one we wrote. */
export function savedAnswer(doc: Doc, question: string): Answer | null {
  const s = SAMPLES.find((x) => x.id === doc.sampleId);
  if (!s) return null;
  const q = norm(question);
  const hit = s.saved.find((a) => [a.q, ...(a.also ?? [])].some((v) => norm(v) === q));
  if (!hit) return null;
  return {
    segments: hit.answer.map((seg) => ({ text: seg.text, cites: seg.quotes.map((quote) => findSentence(doc, quote)).filter((x): x is string => Boolean(x)) })),
    followups: hit.followups,
    saved: true,
  };
}

export const savedQuestions = (doc: Doc) => SAMPLES.find((x) => x.id === doc.sampleId)?.saved.map((a) => a.q) ?? [];
