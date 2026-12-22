/** One stroke: x, y and pressure (0 to 1) after each other, in page units. */
export interface Stroke { /** 1: highlighter */ k?: 1; w: number; p: number[]; box: [number, number, number, number]; text?: string }
export interface Page { strokes: Stroke[] }
export const W = 1000, H = 1414, GAP = 24;

/** Line width at point i: a light touch is thin, a firm one thick. */
const wide = (s: Stroke, i: number) => s.w * (0.35 + 1.15 * s.p[i * 3 + 2]);
export const count = (s: Stroke) => s.p.length / 3;

/** Adds a point. False when the pen has not really moved. */
export function put(s: Stroke, x: number, y: number, force: number, least: number): boolean {
  const n = s.p.length;
  if (n) {
    if (Math.hypot(x - s.p[n - 3], y - s.p[n - 2]) < least) return false;
    force = s.p[n - 1] + (force - s.p[n - 1]) * 0.4; // pressure jumps would show as beads
  }
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(force * 1000) / 1000);
  const r = s.w, b = s.box;
  if (x - r < b[0]) b[0] = x - r; if (y - r < b[1]) b[1] = y - r; if (x + r > b[2]) b[2] = x + r; if (y + r > b[3]) b[3] = y + r;
  return true;
}
export const fresh = (w: number, k?: 1): Stroke => ({ ...(k ? { k } : {}), w, p: [], box: [1e9, 1e9, -1e9, -1e9] });

/** Draws the pieces that end at points from..to-1. A piece runs from middle to middle, so later points never change it. */
export function pieces(c: CanvasRenderingContext2D, s: Stroke, from: number, to: number) {
  const p = s.p; let was = 0;
  for (let i = Math.max(1, from); i < to; i++) {
    const a = (i - 1) * 3, b = i * 3, w = wide(s, i - 1);
    // Pieces of nearly the same width go in one line: ends laid over each other would show as knots.
    if (!was || Math.abs(w - was) > was * 0.02) {
      if (was) c.stroke(); c.lineWidth = was = w; c.beginPath();
      if (i === 1) c.moveTo(p[0], p[1]); else c.moveTo((p[a - 3] + p[a]) / 2, (p[a - 2] + p[a + 1]) / 2);
    }
    c.quadraticCurveTo(p[a], p[a + 1], (p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2);
  }
  if (was) c.stroke();
}
/** The last half piece, up to the tip, and on to where the pen is expected to be. */
export function tail(c: CanvasRenderingContext2D, s: Stroke, ahead: number[] = []) {
  const p = s.p, n = p.length; if (!n) return;
  const r = wide(s, n / 3 - 1);
  if (n === 3 && !ahead.length) { c.beginPath(); c.arc(p[0], p[1], r / 2, 0, 7); c.fill(); return; }
  c.lineWidth = r; c.beginPath();
  if (n > 3) c.moveTo((p[n - 6] + p[n - 3]) / 2, (p[n - 5] + p[n - 2]) / 2); else c.moveTo(p[0], p[1]);
  c.lineTo(p[n - 3], p[n - 2]); for (let i = 0; i < ahead.length; i += 2) c.lineTo(ahead[i], ahead[i + 1]);
  c.stroke();
}
export const YELLOW = "#ffe45c";
/** The highlighter in one go: laid over itself in pieces it would get darker. */
export function band(c: CanvasRenderingContext2D, s: Stroke) {
  const p = s.p, n = p.length; c.lineWidth = s.w; c.strokeStyle = YELLOW; c.lineCap = "round"; c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 3; i < n; i += 3) c.quadraticCurveTo(p[i - 3], p[i - 2], (p[i - 3] + p[i]) / 2, (p[i - 2] + p[i + 1]) / 2);
  c.lineTo(p[n - 3] + (n === 3 ? 0.01 : 0), p[n - 2]); c.stroke();
}
export function whole(c: CanvasRenderingContext2D, s: Stroke) {
  if (!s.k) { pieces(c, s, 1, count(s)); tail(c, s); return; }
  c.save(); c.globalCompositeOperation = "multiply"; band(c, s); c.restore(); // ink under it stays black
}
export function pen(c: CanvasRenderingContext2D) { c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = c.fillStyle = "#111"; }

/** Does the line a-b come within r of the stroke? */
export function touches(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const b = s.box; if (Math.max(ax, bx) + r < b[0] || Math.min(ax, bx) - r > b[2] || Math.max(ay, by) + r < b[1] || Math.min(ay, by) - r > b[3]) return false;
  const p = s.p, near = r + s.w / 2;
  if (p.length === 3) return far(p[0], p[1], ax, ay, bx, by) <= near;
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i - 3], y = p[i - 2], u = p[i], v = p[i + 1];
    if (cross(x, y, u, v, ax, ay, bx, by) || Math.min(far(x, y, ax, ay, bx, by), far(u, v, ax, ay, bx, by), far(ax, ay, x, y, u, v), far(bx, by, x, y, u, v)) <= near) return true;
  }
  return false;
}
function far(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
function cross(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) {
  const side = (x: number, y: number, u: number, v: number, s: number, t: number) => (u - x) * (t - y) - (v - y) * (s - x);
  return side(a, b, c, d, e, f) * side(a, b, c, d, g, h) < 0 && side(e, f, g, h, a, b) * side(e, f, g, h, c, d) < 0;
}

// A stroke's text is made once, so saving a full notebook does not hold up the pen.
export const write = (pages: Page[]) => `{"base-pen":1,"pages":[${pages.map((g) => `\n[${g.strokes.map((s) => (s.text ??= `{${s.k ? '"k":1,' : ""}"w":${s.w},"p":[${s.p.join()}]}`)).join(",\n")}]`).join(",")}\n]}\n`;
export function read(text: string): Page[] {
  if (!text.trim()) return [{ strokes: [] }];
  const d = JSON.parse(text); if (d?.["base-pen"] !== 1 || !Array.isArray(d.pages)) throw new Error("not a pen page");
  const pages = d.pages.map((g: any[]) => ({ strokes: g.map((x) => {
    if (typeof x.w !== "number" || !Array.isArray(x.p) || !x.p.length || x.p.length % 3 || x.p.some((n: unknown) => typeof n !== "number")) throw new Error("a stroke is damaged");
    const s = fresh(x.w, x.k === 1 ? 1 : undefined); s.p = x.p; const b = s.box;
    for (let i = 0; i < s.p.length; i += 3) { b[0] = Math.min(b[0], s.p[i] - s.w); b[1] = Math.min(b[1], s.p[i + 1] - s.w); b[2] = Math.max(b[2], s.p[i] + s.w); b[3] = Math.max(b[3], s.p[i + 1] + s.w); }
    return s;
  }) }));
  return pages.length ? pages : [{ strokes: [] }];
}

/**
 * Where the pen will be in ms milliseconds, from its last places [x, y, time]: x, y pairs, near first.
 * The screen shows a picture some time after the pen moved; this fills that gap. It is drawn only at the tip and
 * replaced by the true line at the next move. In a sharp turn or when the pen slows down it holds back, so nothing shoots out.
 */
export function expect(l: [number, number, number][], ms: number): number[] {
  const n = l.length; if (ms <= 0 || n < 3) return [];
  const z = l[n - 1]; let m = n - 2; while (m > 0 && z[2] - l[m][2] < 8) m--; let a = m - 1; while (a > 0 && l[m][2] - l[a][2] < 8) a--; if (a < 0) return [];
  const d1 = z[2] - l[m][2], d0 = l[m][2] - l[a][2]; if (d1 <= 0 || d0 <= 0 || d1 > 60 || d0 > 60) return [];
  const vx = (z[0] - l[m][0]) / d1, vy = (z[1] - l[m][1]) / d1, ux = (l[m][0] - l[a][0]) / d0, uy = (l[m][1] - l[a][1]) / d0, v = Math.hypot(vx, vy), u = Math.hypot(ux, uy); if (v < 0.02 || u < 0.001) return [];
  const turn = Math.max(0, (vx * ux + vy * uy) / (v * u)), t = ms * turn * Math.min(1, v / u), gap = (d0 + d1) / 2, ax = ((vx - ux) / gap) * 0.7, ay = ((vy - uy) / gap) * 0.7;
  const at = (q: number) => [z[0] + vx * q + (ax * q * (q + d1)) / 2, z[1] + vy * q + (ay * q * (q + d1)) / 2];
  return t < 1 ? [] : [...at(t / 2), ...at(t)];
}

/** Rubs a part out of a stroke. Null: not touched. Otherwise what is left of it, in none, one or more strokes. */
export function cut(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): Stroke[] | null {
  if (!touches(s, ax, ay, bx, by, r)) return null;
  r += s.w / 2; // the ends are round: without this a wide line would close the gap again
  const p = s.p, out: Stroke[] = []; let now = fresh(s.w, s.k), gone = false;
  const add = (x: number, y: number, f: number) => { if (far(x, y, ax, ay, bx, by) <= r) { gone = true; if (now.p.length > 3) out.push(now); if (now.p.length) now = fresh(s.w, s.k); } else keep(now, x, y, f); };
  add(p[0], p[1], p[2]);
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i - 3], y = p[i - 2], l = Math.hypot(p[i] - x, p[i + 1] - y), near = Math.min(far(x, y, ax, ay, bx, by), far(p[i], p[i + 1], ax, ay, bx, by), far(ax, ay, x, y, p[i], p[i + 1]), far(bx, by, x, y, p[i], p[i + 1])) <= r + 1 || cross(x, y, p[i], p[i + 1], ax, ay, bx, by);
    const n = near ? Math.ceil(l / 1.5) : 1; // a fast line has few points: between them the rubber must find something too
    for (let k = 1; k <= n; k++) { const t = k / n; add(x + (p[i] - x) * t, y + (p[i + 1] - y) * t, p[i - 1] + (p[i + 2] - p[i - 1]) * t); }
  }
  if (now.p.length > 3) out.push(now); return gone ? out : null;
}
function keep(s: Stroke, x: number, y: number, f: number) {
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(f * 1000) / 1000); const r = s.w, b = s.box;
  b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r);
}
/** The same stroke in another place and size. */
export function shift(s: Stroke, f: (x: number, y: number) => [number, number], size: number): Stroke {
  const n = fresh(Math.round(s.w * size * 100) / 100, s.k); for (let i = 0; i < s.p.length; i += 3) { const [x, y] = f(s.p[i], s.p[i + 1]); keep(n, x, y, s.p[i + 2]); } return n;
}
/** Most of the stroke lies inside the drawn loop. */
export function inside(s: Stroke, loop: number[]): boolean {
  const step = Math.max(1, Math.floor(count(s) / 24)) * 3; let hit = 0, all = 0;
  for (let i = 0; i < s.p.length; i += step) { all++; const x = s.p[i], y = s.p[i + 1]; let odd = false;
    for (let a = 0, b = loop.length - 2; a < loop.length; b = a, a += 2) if (loop[a + 1] > y !== loop[b + 1] > y && x < ((loop[b] - loop[a]) * (y - loop[a + 1])) / (loop[b + 1] - loop[a + 1]) + loop[a]) odd = !odd;
    if (odd) hit++; }
  return hit / all > 0.6;
}
export type Box = [number, number, number, number];
export const around = (l: Iterable<Stroke>): Box => { const b: Box = [1e9, 1e9, -1e9, -1e9]; for (const s of l) { b[0] = Math.min(b[0], s.box[0]); b[1] = Math.min(b[1], s.box[1]); b[2] = Math.max(b[2], s.box[2]); b[3] = Math.max(b[3], s.box[3]); } return b; };
