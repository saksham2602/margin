import { motion, useMotionValue, useMotionValueEvent, useScroll, useSpring } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { reducedMotion } from '../lib/motion';

type P = [number, number];

/**
 * Centripetal Catmull-Rom through the points, as cubic Béziers. Unlike the uniform form it never
 * overshoots into hooks where dense points (a loop) meet sparse ones (a straight run).
 */
function smooth(pts: P[]): { d: string; segs: number[][] } {
  const segs: number[][] = [];
  if (pts.length < 2) return { d: '', segs };
  const dist = (a: P, b: P) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const d1 = dist(p0, p1);
    const d2 = dist(p1, p2) || 1e-6;
    const d3 = dist(p2, p3);
    const c1: P = d1 < 1e-6 ? p1 : ([0, 1].map((k) => (d1 * d1 * p2[k] - d2 * d2 * p0[k] + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1[k]) / (3 * d1 * (d1 + d2))) as P);
    const c2: P = d3 < 1e-6 ? p2 : ([0, 1].map((k) => (d3 * d3 * p1[k] - d2 * d2 * p3[k] + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2[k]) / (3 * d3 * (d3 + d2))) as P);
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
    segs.push([p1[0], p1[1], c1[0], c1[1], c2[0], c2[1], p2[0], p2[1]]);
  }
  return { d, segs };
}

/**
 * Running-max y against drawn length, measured straight from the Béziers. Asking the SVG for hundreds of
 * points along a page-long path took tens of milliseconds; this is plain arithmetic, so a rebuild is cheap.
 */
function lengthTable(segs: number[][]) {
  const STEPS = 12;
  const ys: number[] = [];
  const lens: number[] = [];
  let len = 0;
  let maxY = -Infinity;
  let px = segs[0]?.[0] ?? 0;
  let py = segs[0]?.[1] ?? 0;
  ys.push(py);
  lens.push(0);
  maxY = py;
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of segs) {
    for (let k = 1; k <= STEPS; k++) {
      const t = k / STEPS;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const e = t * t * t;
      const x = a * x0 + b * x1 + c * x2 + e * x3;
      const y = a * y0 + b * y1 + c * y2 + e * y3;
      len += Math.hypot(x - px, y - py);
      maxY = Math.max(maxY, y);
      ys.push(maxY);
      lens.push(len);
      px = x;
      py = y;
    }
  }
  return { ys: Float32Array.from(ys), lens: Float32Array.from(lens), total: len || 1 };
}

/**
 * The red pencil line that draws itself down the lower half of the page as you scroll,
 * running through the gaps between blocks and ending at the last call to action.
 * Anchors are measured from the page, so the route follows the real layout at any width.
 */
export function Thread({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [d, setD] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const line = useRef<SVGPathElement>(null);
  // y → drawn length table, sampled from the real path: the tip follows a reading line on screen
  // instead of overall scroll progress (curls and sweeps would otherwise leave it behind or ahead).
  const table = useRef<{ ys: Float32Array; lens: Float32Array; total: number } | null>(null);
  const raw = useMotionValue(0);
  const drawn = useSpring(raw, { stiffness: 420, damping: 48, restDelta: 0.0005 });
  const { scrollY } = useScroll();
  const reduce = reducedMotion();

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const build = () => {
      const box = el.getBoundingClientRect();
      const W = el.clientWidth;
      const H = el.offsetHeight;
      const rect = (sel: string) => {
        const r = el.querySelector(sel)?.getBoundingClientRect();
        return r ? { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, cx: r.left - box.left + r.width / 2, cy: r.top - box.top + r.height / 2 } : null;
      };
      const track = rect('.stack__track');
      const faqH = rect('.faq h2');
      const faqList = rect('.faq__list');
      const closing = rect('.closing h2');
      const btn = rect('.closing .btn');
      const content = rect('.reads__row');
      if (!track || !faqH || !faqList || !closing || !btn || !content) return;

      // One pencil rule down the left margin, waving gently; loops only where the margin has room.
      const roomy = content.l > 90;
      const x = roomy ? content.l / 2 : Math.max(8, content.l / 2);
      const wave = roomy ? 12 : 2;
      const pts: P[] = [[x, -10]];
      const rule = (from: number, to: number) => {
        const n = Math.max(1, Math.round((to - from) / 380));
        for (let i = 1; i <= n; i++) pts.push([x + (i < n ? (i % 2 ? wave : -wave) : 0), from + ((to - from) * i) / n]);
      };
      // A cursive loop (a trochoid): it leaves the line heading down, swings out by 2·size,
      // crosses back over itself and rejoins the line heading down, with no corners anywhere.
      const loop = (lx: number, cy: number, size: number) => {
        const k = size * 0.42;
        pts.push([lx, cy - k * Math.PI - size * 0.8]);
        for (let i = 0; i <= 28; i++) {
          const t = -Math.PI + (i / 28) * Math.PI * 2;
          pts.push([lx + size * (1 + Math.cos(t)), cy + k * t - size * Math.sin(t)]);
        }
        pts.push([lx, cy + k * Math.PI + size * 0.8]);
      };

      const loopY = track.t + (track.b - track.t) * 0.45;
      if (roomy) {
        const size = Math.min(30, (content.l - x - 10) / 2);
        rule(0, loopY - size * 2.2);
        loop(x, loopY, size);
        rule(loopY + size * 1.4, faqH.t - 40);
      } else {
        rule(0, faqH.t - 40);
      }

      const twoCol = faqH.r < faqList.l;
      if (roomy && twoCol) {
        // Into the empty column under the FAQ heading for one larger loop, then back to the margin.
        const lx = faqH.l + 40;
        pts.push([x + 8, faqH.b - 20]);
        loop(lx, faqH.b + 170, 56);
        pts.push([x + 16, faqList.b], [x, closing.t - 20]);
      } else {
        rule(faqH.t - 40, closing.t - 30);
      }

      // Down past the closing line, then a single sweep underneath it into the button.
      const under = Math.max(closing.b, btn.b) + 46;
      pts.push([x, closing.b - 10], [x + 26, under - 12], [x + 120, under], [btn.cx - 90, under], [btn.cx - 12, btn.b + 26], [btn.cx, btn.b + 3]);

      const route = smooth(pts.map(([x, y]) => [Math.max(4, Math.min(W - 4, x)), Math.max(-10, Math.min(H, y))] as P));
      table.current = lengthTable(route.segs);
      setD(route.d);
      setSize({ w: W, h: H });
      follow();
    };
    build();
    // Rebuilding samples the whole page-long path, so it waits until the page has stopped changing size:
    // an opening accordion or a window drag resizes on every frame, and rebuilding each time stalls them.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(build, 160);
    };
    const ro = new ResizeObserver(settle);
    ro.observe(el);
    document.fonts?.ready.then(build);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, []);

  const follow = () => {
    const t = table.current;
    const el = wrap.current;
    if (!t || !el) return;
    // The tip sits 62% of the way down the viewport (lower on the last screen, so it can reach the end).
    const top = el.getBoundingClientRect().top;
    const remaining = el.offsetHeight + top - innerHeight;
    const reading = innerHeight * (remaining < innerHeight * 0.38 ? 1 - Math.max(0, remaining) / innerHeight : 0.62);
    const y = reading - top;
    let lo = 0;
    let hi = t.ys.length - 1;
    if (y <= t.ys[0]) return raw.set(0);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (t.ys[mid] <= y) lo = mid;
      else hi = mid - 1;
    }
    raw.set(t.lens[lo] / t.total);
  };

  useMotionValueEvent(scrollY, 'change', follow);

  return (
    <div className="threaded" ref={wrap}>
      <svg className="threaded__line" width={size.w} height={size.h} viewBox={`0 0 ${size.w || 1} ${size.h || 1}`} aria-hidden>
        {d && (reduce ? <path d={d} /> : <motion.path ref={line} d={d} style={{ pathLength: drawn }} />)}
      </svg>
      <div className="threaded__body">{children}</div>
    </div>
  );
}
