// Adapted from Stencil Labs Template by Kedhareswer Naidu (MIT). See STENCIL-LICENSE.txt.
import * as React from "react";
type Pt = [number, number];
type Stroke = { pts: Pt[]; closed: boolean };
function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}
// The stencil face. Each glyph is polylines on a 4 × 6 grid ("x,y x,y|…"),
// y down, baseline at 6. Chamfers are 45° so only true corners get cut.
const GLYPHS: Record<string, string> = {
  A: "0,6 0,1.5 1.5,0 2.5,0 4,1.5 4,6|0,3.6 4,3.6",
  B: "0,0 3,0 4,1 4,2 3,3|0,3 3,3 4,4 4,5 3,6 0,6 0,0",
  C: "4,0 1,0 0,1 0,5 1,6 4,6",
  D: "0,0 0,6 3,6 4,5 4,1 3,0 0,0",
  E: "4,0 0,0 0,6 4,6|0,3 3,3",
  F: "4,0 0,0 0,6|0,3 3,3",
  G: "4,0 1,0 0,1 0,5 1,6 4,6 4,3 2,3",
  H: "0,0 0,6|4,0 4,6|0,3 4,3",
  I: "0.5,0 3.5,0|2,0 2,6|0.5,6 3.5,6",
  J: "1,0 4,0 4,5 3,6 1,6 0,5",
  K: "0,0 0,6|0,3 1.5,3 4,0|1.5,3 4,6",
  L: "0,0 0,6 4,6",
  M: "0,6 0,1 1,0 3,0 4,1 4,6|2,0 2,3.6",
  N: "0,6 0,0 4,6 4,0",
  O: "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0",
  P: "0,6 0,0 3,0 4,1 4,2 3,3 0,3",
  Q: "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|2.6,4.6 4,6",
  R: "0,6 0,0 3,0 4,1 4,2 3,3 0,3|2,3 4,6",
  S: "4,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 0,6",
  T: "0,0 4,0|2,0 2,6",
  U: "0,0 0,5 1,6 3,6 4,5 4,0",
  V: "0,0 0,3.5 2,6 4,3.5 4,0",
  W: "0,0 0,5 1,6 3,6 4,5 4,0|2,6 2,2.4",
  X: "0,0 4,6|4,0 0,6",
  Y: "0,0 2,3 4,0|2,3 2,6",
  Z: "0,0 4,0 0,6 4,6",
  "0": "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0",
  "1": "0.5,1.5 2,0 2,6|0.5,6 3.5,6",
  "2": "0,1 1,0 3,0 4,1 4,2 0,6 4,6",
  "3": "0,0 4,0 2,2.6 3,2.6 4,3.6 4,5 3,6 0,6",
  "4": "3,6 3,0 0,4 4,4",
  "5": "4,0 0,0 0,2.6 3,2.6 4,3.6 4,5 3,6 0,6",
  "6": "3.5,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.6 3,2.6 0,2.6",
  "7": "0,0 4,0 1.5,6",
  "8": "1,0 3,0 4,1 4,2 3,3 1,3 0,2 0,1 1,0|1,3 3,3 4,4 4,5 3,6 1,6 0,5 0,4 1,3",
  "9": "0.5,6 3,6 4,5 4,1 3,0 1,0 0,1 0,2.4 1,3.4 4,3.4",
  ".": "1.6,5.4 2.4,5.4",
  ",": "2,5.2 1.4,6.6",
  "-": "0.6,3.2 3.4,3.2",
  "/": "0.4,6 3.6,0",
  ":": "1.6,1.8 2.4,1.8|1.6,5.4 2.4,5.4",
  "!": "2,0 2,3.8|1.6,5.4 2.4,5.4",
  "?": "0,1 1,0 3,0 4,1 4,2 2,3.6 2,4.2|1.6,5.4 2.4,5.4",
  "'": "2,0 2,1.8",
  "&": "4,6 0.6,2.4 0.6,1 1.6,0 2.6,0 3.4,1 3.4,1.8 0,4.2 0,5 1,6 2.4,6 4,3.4",
  "+": "2,1.4 2,4.6|0.4,3 3.6,3",
  "#": "1.3,0.5 1.3,5.5|2.7,0.5 2.7,5.5|0,2 4,2|0,4 4,4",
};
const NARROW: Record<string, number> = {
  I: 4,
  ".": 2.4,
  ",": 2.4,
  ":": 2.4,
  "!": 2.4,
  "'": 2.4,
  "1": 4,
};

function parseGlyph(s: string): Pt[][] {
  return s.split("|").map((pl) =>
    pl
      .trim()
      .split(/\s+/)
      .map((p) => p.split(",").map(Number) as Pt),
  );
}

// Lays text out on one line. Unknown characters set as a space.
function layoutText(
  text: string,
  tracking = 1.25,
  space = 2.6,
): { lines: Pt[][]; width: number } {
  const lines: Pt[][] = [];
  let x = 0;
  let first = true;
  for (const raw of text.toUpperCase()) {
    const g = GLYPHS[raw];
    if (!first) x += tracking;
    first = false;
    if (!g) {
      x += space;
      continue;
    }
    const w = NARROW[raw] ?? 4;
    const shift = w < 4 ? -(4 - w) / 2 : 0;
    for (const pl of parseGlyph(g))
      lines.push(pl.map(([px, py]) => [px + x + shift, py] as Pt));
    x += w;
  }
  return { lines, width: Math.max(0, x) };
}

function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2
    ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1)
    : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function unit(a: Pt, b: Pt): Pt {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

const same = (a: Pt, b: Pt) =>
  Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

// Cuts the stencil bridges. A polyline breaks at every corner sharper than
// ~70°: the outgoing stroke keeps the corner, the incoming one stops `gap`
// short of it. An end that lands on another stroke's body (the bar of an E,
// the leg of an R) is pulled back the same way; where two strokes meet end to
// end, the earlier one keeps the corner. Closed loops with no sharp corner
// stay whole. Units are glyph units; `sw` is the stroke width.
function stencilize(lines: Pt[][], sw: number, gap: number): Stroke[] {
  const half = sw / 2;
  const sharp = (a: Pt, b: Pt, c: Pt) => {
    const u = unit(a, b);
    const v = unit(b, c);
    return u[0] * v[0] + u[1] * v[1] < 0.34;
  };
  // "cut": pull this end back; "own": reach over the joint; "": a free end
  const meet = (p: Pt, li: number): "cut" | "own" | "" => {
    let res = "" as "cut" | "own" | "";
    lines.forEach((other, oi) => {
      if (oi === li || res === "cut" || other.length < 2) return;
      if (same(p, other[0]) || same(p, other[other.length - 1])) {
        if (!res) res = oi < li ? "cut" : "own";
        return;
      }
      for (let i = 0; i < other.length - 1; i++)
        if (distToSeg(p, other[i], other[i + 1]) < 1e-3) res = "cut";
    });
    return res;
  };
  const out: Stroke[] = [];
  lines.forEach((pl, li) => {
    if (pl.length < 2) return;
    let pts = pl;
    let head = meet(pl[0], li);
    let tail = meet(pl[pl.length - 1], li);
    if (pl.length > 2 && same(pl[0], pl[pl.length - 1])) {
      const ring = pl.slice(0, -1);
      const n = ring.length;
      const k = ring.findIndex((p, i) =>
        sharp(ring[(i - 1 + n) % n], p, ring[(i + 1) % n]),
      );
      if (k < 0) {
        out.push({ pts: ring, closed: true });
        return;
      }
      // open the loop at its first sharp corner, which then cuts like any other
      pts = [...ring.slice(k), ...ring.slice(0, k), ring[k]];
      head = "own";
      tail = "cut";
    }
    const pieces: { pts: Pt[]; head: string; tail: string }[] = [];
    let cur: Pt[] = [pts[0]];
    let h = head as string;
    for (let i = 1; i < pts.length; i++) {
      cur.push(pts[i]);
      if (i < pts.length - 1 && sharp(pts[i - 1], pts[i], pts[i + 1])) {
        pieces.push({ pts: cur, head: h, tail: "cut" });
        cur = [pts[i]];
        h = "own";
      }
    }
    pieces.push({ pts: cur, head: h, tail });
    for (const pc of pieces) {
      const p = pc.pts.map((q) => [q[0], q[1]] as Pt);
      const n = p.length;
      const d0 = unit(p[0], p[1]);
      const d1 = unit(p[n - 2], p[n - 1]);
      const back =
        pc.head === "own" ? -half : pc.head === "cut" ? half + gap : 0;
      const fwd =
        pc.tail === "own" ? -half : pc.tail === "cut" ? half + gap : 0;
      p[0] = [p[0][0] + d0[0] * back, p[0][1] + d0[1] * back];
      p[n - 1] = [p[n - 1][0] - d1[0] * fwd, p[n - 1][1] - d1[1] * fwd];
      out.push({ pts: p, closed: false });
    }
  });
  return out;
}

function strokePath(s: Stroke): string {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return (
    s.pts.map((p, i) => (i ? "L" : "M") + r(p[0]) + " " + r(p[1])).join("") +
    (s.closed ? "Z" : "")
  );
}
export function Stencil({
  text,
  sw = 1,
  gap = 0.34,
  tracking = 1.3,
  label,
  className,
  style,
}: {
  text: string;
  sw?: number;
  gap?: number;
  tracking?: number;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { strokes, width } = React.useMemo(() => {
    const l = layoutText(text, tracking);
    return { strokes: stencilize(l.lines, sw, gap), width: l.width };
  }, [text, sw, gap, tracking]);
  const h = sw / 2;
  return (
    <svg
      className={"sl-stencil" + (className ? " " + className : "")}
      viewBox={[-h, -h, width + sw, 6 + sw]
        .map((v) => Math.round(v * 100) / 100)
        .join(" ")}
      role="img"
      aria-label={label ?? text}
      style={style}
    >
      <path d={strokes.map(strokePath).join("")} strokeWidth={sw} />
    </svg>
  );
}
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 26 26"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 2h16l3 3v16l-3 3H5l-3-3V5z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <rect x="8" y="10" width="3.2" height="5.5" fill="currentColor" />
      <rect x="14.8" y="10" width="3.2" height="5.5" fill="var(--sl-accent)" />
    </svg>
  );
}
