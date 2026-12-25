import type { Item } from "./items";
/** One stroke: x, y and pressure (0 to 1) after each other, in page units. */
export interface Look { /** 1: highlighter */ k?: 1; /** colour */ c?: string; /** layer */ l?: number; /** dashes 1, dots 2 */ d?: 1 | 2; /** fill of a closed shape */ f?: string; /** kind of pen: 1 fineliner, always even; 2 fountain pen; 3 brush; 4 calligraphy, a flat nib; 5 pencil */ b?: 1 | 2 | 3 | 4 | 5; /** second of the clock it was written, only while recording */ t?: number }
export interface Stroke extends Look { w: number; p: number[]; box: [number, number, number, number]; text?: string }
/** h: height in page units, H when left out. pdf: which page of the PDF lies under it, from 1. */
export interface Page extends More { strokes: Stroke[]; h?: number; pdf?: number }
/** Only where a page differs. from: another PDF than the main one. frame: where the PDF lies, the rest is margin. */
export interface More { from?: string; frame?: [number, number, number, number]; paper?: Paper; bg?: string; items?: Item[]; name?: string; star?: 1; /** stays with the page when pages move */ id?: string; /** what the handwriting says, for searching */ read?: string; /** recordings made on this page: when they began, and how long they are */ recs?: { path: string; at: number; len: number }[] }
export interface Layer { id: number; name: string; off?: 1 }
export type Paper = "blank" | "lined" | "squared" | "dotted" | "cornell";
export interface Doc { pages: Page[]; layers: Layer[]; paper: Paper; /** the PDF's path */ pdf?: string; set?: Settings }
/** Of the whole notebook: a line at the top of each page, page numbers, no gap between pages, only for reading. */
export interface Settings { head?: string; nums?: 1; tight?: 1; lock?: 1; /** one page at a time, turned sideways */ side?: 1; tags?: string[]; /** one page without an end */ board?: 1; /** how many pages the PDF had: a page deleted here stays gone, one the PDF got since comes */ leaves?: number }
export const empty = (): Doc => ({ pages: [{ strokes: [] }], layers: [{ id: 0, name: "Layer 1" }], paper: "blank" });
export const W = 1000, H = 1414, GAP = 24;

/** Line width at point i: a light touch is thin, a firm one thick. */
const wide = (s: Stroke, i: number) => {
  if (s.b) {
    const f = s.p[i * 3 + 2]; if (s.b === 1) return s.w; if (s.b === 2) return s.w * (0.25 + 1.5 * f); if (s.b === 3) return s.w * (0.3 + 4 * f * f); if (s.b === 5) return s.w * (0.75 + 0.5 * f);
    // A flat nib held at 45 degrees: thin along it, wide across it. The angle comes from a few points, so it does not flicker.
    const a = Math.max(0, i - 2) * 3, z = Math.min(count(s) - 1, i) * 3, dx = s.p[z] - s.p[a], dy = s.p[z + 1] - s.p[a + 1], l = Math.hypot(dx, dy); return s.w * (l ? 0.35 + 1.5 * Math.abs((dx + dy) / l) * 0.707 : 0.8);
  }
  const x = Math.min(0.3, Math.max(0, s.w - 3) * 0.06); return s.w * (0.35 + x + (1.15 - 2 * x) * s.p[i * 3 + 2]); }; // a thick pen swells less: its full width coming late looks like lag
export const count = (s: Stroke) => s.p.length / 3;

/** Adds a point. False when the pen has not really moved. */
export function put(s: Stroke, x: number, y: number, force: number, least: number): boolean {
  const n = s.p.length;
  if (n) {
    if (Math.hypot(x - s.p[n - 3], y - s.p[n - 2]) < least) return false;
    force = s.p[n - 1] + (force - s.p[n - 1]) * (s.w > 3 ? 0.65 : 0.4); // pressure jumps would show as beads
  }
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(force * 1000) / 1000);
  const r = s.w, b = s.box;
  if (x - r < b[0]) b[0] = x - r; if (y - r < b[1]) b[1] = y - r; if (x + r > b[2]) b[2] = x + r; if (y + r > b[3]) b[3] = y + r;
  return true;
}
export const fresh = (w: number, o: Look = {}): Stroke => ({ ...(o.k ? { k: 1 as const } : {}), ...(o.c ? { c: o.c } : {}), ...(o.l ? { l: o.l } : {}), ...(o.d ? { d: o.d } : {}), ...(o.b ? { b: o.b } : {}), ...(o.t ? { t: o.t } : {}), w, p: [], box: [1e9, 1e9, -1e9, -1e9] });

/** Draws the pieces that end at points from..to-1. A piece runs from middle to middle, so later points never change it. */
export function pieces(c: CanvasRenderingContext2D, s: Stroke, from: number, to: number) {
  if (s.d) c.setLineDash(s.d === 1 ? [s.w * 3, s.w * 2.5] : [0.01, s.w * 2]);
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
  if (was) c.stroke(); if (s.d) c.setLineDash([]);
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
  const p = s.p, n = p.length; c.lineWidth = s.w; c.strokeStyle = s.c ?? YELLOW; c.lineCap = "round"; c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 3; i < n; i += 3) c.quadraticCurveTo(p[i - 3], p[i - 2], (p[i - 3] + p[i]) / 2, (p[i - 2] + p[i + 1]) / 2);
  c.lineTo(p[n - 3] + (n === 3 ? 0.01 : 0), p[n - 2]); c.stroke();
}
export function whole(c: CanvasRenderingContext2D, s: Stroke) {
  if (s.f) { const p = s.p; c.fillStyle = s.f; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 3; i < p.length; i += 3) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); }
  if (!s.w) return; // only a fill: a canvas takes no width of nothing, and would draw with the one before
  if (!s.k) { c.strokeStyle = c.fillStyle = s.c ?? INK; pieces(c, s, 1, count(s)); tail(c, s); return; }
  c.save(); c.globalCompositeOperation = "multiply"; band(c, s); c.restore(); // ink under it stays black
}
export const INK = "#111";
export function pen(c: CanvasRenderingContext2D, s?: Stroke) { c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = c.fillStyle = s?.c ?? INK; }
const STEP = 40;
/** The lines of the paper inside r. They are not ink: rubber and lasso leave them alone. */
export function sheet(c: CanvasRenderingContext2D, kind: Paper, r: number[], H: number, bg = "#fff") {
  c.fillStyle = bg; c.fillRect(0, 0, W, H); if (kind === "blank") return;
  const a = Math.max(1, Math.floor(r[1] / STEP)), b = Math.min(Math.ceil(H / STEP) - 1, Math.ceil(r[3] / STEP)), l = Math.max(1, Math.floor(r[0] / STEP)), m = Math.min(W / STEP - 1, Math.ceil(r[2] / STEP));
  if (kind === "dotted") { c.fillStyle = "#b5b5b5"; for (let y = a; y <= b; y++) for (let x = l; x <= m; x++) c.fillRect(x * STEP - 1, y * STEP - 1, 2, 2); return; }
  c.strokeStyle = "#dadada"; c.lineWidth = 1; c.beginPath();
  for (let y = a; y <= b; y++) { c.moveTo(0, y * STEP); c.lineTo(W, y * STEP); } if (kind === "squared") for (let x = l; x <= m; x++) { c.moveTo(x * STEP, 0); c.lineTo(x * STEP, H); } c.stroke();
  if (kind === "cornell") { c.strokeStyle = "#9a9a9a"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(W * 0.28, STEP * 2); c.lineTo(W * 0.28, H - STEP * 7); c.moveTo(0, STEP * 2); c.lineTo(W, STEP * 2); c.moveTo(0, H - STEP * 7); c.lineTo(W, H - STEP * 7); c.stroke(); }
}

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
const KEYS = ["from", "frame", "paper", "bg", "items", "name", "star", "id", "read", "recs"] as const;
const big = (g: Page) => !!(g.h || g.pdf || KEYS.some((k) => g[k] !== undefined));
const more = (g: Page) => KEYS.filter((k) => g[k] !== undefined).map((k) => `"${k}":${JSON.stringify(g[k])},`).join("");
const FINE = 32; // a point is kept to 1/32 of a unit, less than a dot on the screen
/** Points as steps from one to the next, seven bits to a byte, then base64: a quarter of the size of numbers. */
export function pack(p: number[]): string {
  const b: number[] = []; let x = 0, y = 0, f = 0; const put = (v: number) => { let n = v < 0 ? -v * 2 - 1 : v * 2; while (n > 127) { b.push((n % 128) + 128); n = Math.floor(n / 128); } b.push(n); };
  for (let i = 0; i < p.length; i += 3) { const a = Math.round(p[i] * FINE), c = Math.round(p[i + 1] * FINE), g = Math.round(p[i + 2] * 100); put(a - x); put(c - y); put(g - f); x = a; y = c; f = g; }
  let t = ""; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.slice(i, i + 8192)); return btoa(t);
}
export function unpack(q: string): number[] {
  const t = atob(q), out: number[] = [], now = [0, 0, 0]; let k = 0, n = 0, m = 1; for (let i = 0; i < t.length; i++) { const v = t.charCodeAt(i); n += (v & 127) * m; if (v > 127) { m *= 128; continue; } now[k] += n % 2 ? -(n + 1) / 2 : n / 2; out.push(k < 2 ? now[k] / FINE : now[k] / 100); k = (k + 1) % 3; n = 0; m = 1; }
  return out;
}
const line = (s: Stroke, q: string) => `{${s.k ? '"k":1,' : ""}${s.c ? `"c":"${s.c}",` : ""}${s.l ? `"l":${s.l},` : ""}${s.d ? `"d":${s.d},` : ""}${s.b ? `"b":${s.b},` : ""}${s.t ? `"t":${s.t},` : ""}${s.f ? `"f":"${s.f}",` : ""}"w":${s.w},"q":"${q}"}`;
export const write = (d: Doc) => `{"base-pen":1,"paper":"${d.paper}","layers":${JSON.stringify(d.layers)},${d.set && Object.values(d.set).some(Boolean) ? `"set":${JSON.stringify(d.set)},` : ""}${d.pdf ? `"pdf":${JSON.stringify(d.pdf)},` : ""}"pages":[${d.pages.map((g) => `\n${big(g) ? `{"h":${g.h ?? H},"pdf":${g.pdf ?? 0},${more(g)}"s":` : ""}[${g.strokes.map((s) => (s.text ??= line(s, pack(s.p)))).join(",\n")}]${big(g) ? "}" : ""}`).join(",")}\n]}\n`;
export function read(text: string): Doc {
  if (!text.trim()) return empty();
  const d = JSON.parse(text); if (d?.["base-pen"] !== 1 || !Array.isArray(d.pages)) throw new Error("not a pen page");
  for (const g of d.pages) for (const x of (Array.isArray(g) ? g : g?.s) ?? []) if (typeof x?.q === "string") x.p = unpack(x.q);
  const pages: Page[] = d.pages.map((g: any) => ({ ...(g.h > 0 ? { h: g.h } : {}), ...(g.pdf > 0 ? { pdf: g.pdf } : {}), ...(Array.isArray(g) ? {} : Object.fromEntries(KEYS.filter((k) => g[k] !== undefined && g[k] !== null).map((k) => [k, g[k]]))), strokes: (Array.isArray(g) ? g : g.s).map((x: any) => {
    if (typeof x.w !== "number" || !Array.isArray(x.p) || !x.p.length || x.p.length % 3 || x.p.some((n: unknown) => typeof n !== "number")) throw new Error("a stroke is damaged");
    const s = fresh(x.w, { k: x.k === 1 ? 1 : undefined, c: /^#[0-9a-f]{3,8}$/i.test(x.c) ? x.c : undefined, l: Number.isInteger(x.l) ? x.l : undefined, d: x.d === 1 || x.d === 2 ? x.d : undefined, b: [1, 2, 3, 4, 5].includes(x.b) ? x.b : undefined, t: x.t > 0 ? x.t : undefined }); if (/^#[0-9a-f]{3,8}$/i.test(x.f)) s.f = x.f; s.p = x.p; const b = s.box;
    if (typeof x.q === "string" && !/[^\w+/=]/.test(x.q)) s.text = line(s, x.q); // as it is in the file already: the first save after opening need not make it all again
    for (let i = 0; i < s.p.length; i += 3) { b[0] = Math.min(b[0], s.p[i] - s.w); b[1] = Math.min(b[1], s.p[i + 1] - s.w); b[2] = Math.max(b[2], s.p[i] + s.w); b[3] = Math.max(b[3], s.p[i + 1] + s.w); }
    return s;
  }) }));
  const layers: Layer[] = (Array.isArray(d.layers) ? d.layers : []).filter((l: any) => Number.isInteger(l?.id)).map((l: any) => ({ id: l.id, name: String(l.name ?? "Layer"), ...(l.off ? { off: 1 as const } : {}) }));
  if (!layers.length) layers.push({ id: 0, name: "Layer 1" });
  for (const g of pages) for (const s of g.strokes as Stroke[]) if (!layers.some((l) => l.id === (s.l ?? 0))) layers.push({ id: s.l ?? 0, name: "Layer " + (layers.length + 1) }); // never ink that nobody can see
  return { pages: pages.length ? pages : [{ strokes: [] }], layers, paper: ["lined", "squared", "dotted", "cornell"].includes(d.paper) ? d.paper : "blank", ...(typeof d.pdf === "string" && d.pdf ? { pdf: d.pdf } : {}), ...(d.set && typeof d.set === "object" ? { set: { ...(typeof d.set.head === "string" && d.set.head ? { head: d.set.head } : {}), ...(d.set.nums ? { nums: 1 as const } : {}), ...(d.set.tight ? { tight: 1 as const } : {}), ...(d.set.lock ? { lock: 1 as const } : {}), ...(d.set.side ? { side: 1 as const } : {}), ...(d.set.board ? { board: 1 as const } : {}), ...(d.set.leaves > 0 ? { leaves: Math.floor(d.set.leaves) } : {}), ...(Array.isArray(d.set.tags) && d.set.tags.length ? { tags: d.set.tags.map(String) } : {}) } } : {}) };
}

const HEAD_OF = /\{(?:"k":1,)?(?:"c":"#[0-9a-fA-F]{3,8}",)?(?:"l":-?(?:0|[1-9]\d*),)?(?:"d":[12],)?(?:"b":[1-5],)?(?:"t":(?:0|[1-9]\d*)(?:\.\d+)?,)?(?:"f":"#[0-9a-fA-F]{3,8}",)?"w":(?:0|[1-9]\d*)(?:\.\d+)?,"q":"/y, NEXT = /,\r?\n/y, LAST = /\r?\n\]\}[ \t\r\n]*$/y;
const B64 = new Uint8Array(128).fill(255); [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((c, i) => { B64[c.charCodeAt(0)] = i; });
/** The end of packed points that begin at `at`, or -1 when `unpack` would not give whole points. Only counts, so it needs no memory. */
function packed(text: string, at: number): number {
  let i = at, was = 0, n = 0; for (; ; i++) { const c = text.charCodeAt(i), v = c < 128 ? B64[c] : 255; if (v === 255) break; const k = (i - at) & 3; if (k && !(was & (k === 1 ? 32 : k === 2 ? 8 : 2))) n++; was = v; } // a number ends at each byte below 128
  while (text[i] === "=") i++; const len = i - at; return n && n % 3 === 0 && len % 4 === 0 && text[i] === '"' && !(text[i - 3] === "=") ? i : -1;
}
/** The notebook as text with only page n in it. Null when it is not in every place as `write` makes it: then something may be damaged, and only `read` can tell. */
function single(text: string, n: number): { top: string; page: string } | null {
  const m = /"pages":\[(?=\r?\n)/.exec(text); if (!m) return null; const top = text.slice(0, m.index + m[0].length); let at = top.length, page: string | null = null; const eat = (r: RegExp) => { r.lastIndex = at; if (!r.test(text)) return false; at = r.lastIndex; return true; };
  if (text[at] === "\r") at++; at++;
  for (let i = 1; ; i++) {
    const from = at, wide = text[at] === "{"; if (wide) { const s = text.indexOf('"s":[', at); if (s < 0) return null; try { JSON.parse(text.slice(at, s) + '"s":[]}'); } catch { return null; } at = s + 4; }
    if (text[at++] !== "[") return null; if (text[at] !== "]") do { if (!eat(HEAD_OF)) return null; at = packed(text, at); if (at < 0 || text[at + 1] !== "}") return null; at += 2; } while (eat(NEXT));
    if (text[at++] !== "]" || (wide && text[at++] !== "}")) return null; if (i === n) page = text.slice(from, at); if (eat(NEXT)) continue; return eat(LAST) && page !== null ? { top, page } : null;
  }
}
/** Only page n of a notebook, from 1, as the one page of what comes back; none when there is no such page. The same as `read` gives for it, and it fails where `read` fails, but the lines of the other pages are not unpacked. */
export function readPage(text: string, n: number): Doc {
  const s = single(text, n); if (s) { const d = read(s.top + s.page + "]}"); if (n === 1 || d.layers.length === read(s.top + "]}").layers.length) return d; } // a layer that is missing in the list gets its place from the pages before
  const d = read(text); return { ...d, pages: d.pages.slice(n - 1, n) };
}

/**
 * Where the pen will be in ms milliseconds, from its last places [x, y, time]: x, y pairs, near first.
 * The screen shows a picture some time after the pen moved; this fills that gap. It is drawn only at the tip and
 * replaced by the true line at the next move. In a sharp turn or when the pen slows down it holds back, so nothing shoots out.
 */
export function expect(l: [number, number, number][], ms: number): number[] {
  const n = l.length; if (ms <= 0 || n < 3) return [];
  const z = l[n - 1]; let m = n - 2; while (m > 0 && z[2] - l[m][2] < 8) m--; let a = m - 1; while (a > 0 && l[m][2] - l[a][2] < 8) a--; if (a < 0) { const d = z[2] - l[m][2], q = ms * 0.6; if (m !== 0 || d < 5 || d > 60) return []; const x = (z[0] - l[0][0]) / d, y = (z[1] - l[0][1]) / d; return Math.hypot(x, y) < 0.05 ? [] : [z[0] + x * q, z[1] + y * q]; } // a new line: straight on, a little less far
  const d1 = z[2] - l[m][2], d0 = l[m][2] - l[a][2]; if (d1 <= 0 || d0 <= 0 || d1 > 60 || d0 > 60) return [];
  const vx = (z[0] - l[m][0]) / d1, vy = (z[1] - l[m][1]) / d1, ux = (l[m][0] - l[a][0]) / d0, uy = (l[m][1] - l[a][1]) / d0, v = Math.hypot(vx, vy), u = Math.hypot(ux, uy); if (v < 0.02 || u < 0.001) return [];
  const turn = Math.max(0, (vx * ux + vy * uy) / (v * u)), t = ms * turn * Math.min(1, v / u), gap = (d0 + d1) / 2, ax = ((vx - ux) / gap) * 0.7, ay = ((vy - uy) / gap) * 0.7;
  const at = (q: number) => [z[0] + vx * q + (ax * q * (q + d1)) / 2, z[1] + vy * q + (ay * q * (q + d1)) / 2];
  return t < 1 ? [] : [...at(t / 2), ...at(t)];
}

/** Rubs a part out of a stroke. Null: not touched. Otherwise what is left of it, in none, one or more strokes. */
export function cut(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): Stroke[] | null {
  if ((s.f && !s.w) || !touches(s, ax, ay, bx, by, r)) return null; // a fill kept by itself: the rubber leaves it
  r += s.w / 2; // the ends are round: without this a wide line would close the gap again
  const p = s.p, out: Stroke[] = []; let now = fresh(s.w, s), gone = false;
  const add = (x: number, y: number, f: number) => { if (far(x, y, ax, ay, bx, by) <= r) { gone = true; if (now.p.length > 3) out.push(now); if (now.p.length) now = fresh(s.w, s); } else keep(now, x, y, f); };
  add(p[0], p[1], p[2]);
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i - 3], y = p[i - 2], l = Math.hypot(p[i] - x, p[i + 1] - y), near = Math.min(far(x, y, ax, ay, bx, by), far(p[i], p[i + 1], ax, ay, bx, by), far(ax, ay, x, y, p[i], p[i + 1]), far(bx, by, x, y, p[i], p[i + 1])) <= r + 1 || cross(x, y, p[i], p[i + 1], ax, ay, bx, by);
    const n = near ? Math.ceil(l / 1.5) : 1; // a fast line has few points: between them the rubber must find something too
    for (let k = 1; k <= n; k++) { const t = k / n; add(x + (p[i] - x) * t, y + (p[i + 1] - y) * t, p[i - 1] + (p[i + 2] - p[i - 1]) * t); }
  }
  if (now.p.length > 3) out.push(now); if (!gone) return null;
  // The fill of a shape stays when its line is rubbed: by itself, under the pieces, as a line of no width.
  if (s.f) { const q = fresh(0, { ...s, b: 1, c: s.f, d: undefined }); q.f = s.f; for (let i = 0; i < p.length; i += 3) keep(q, p[i], p[i + 1], p[i + 2]); out.unshift(q); } return out;
}
function keep(s: Stroke, x: number, y: number, f: number) {
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(f * 1000) / 1000); const r = s.w, b = s.box;
  b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r);
}
/** The same stroke in another place and size. */
export function shift(s: Stroke, f: (x: number, y: number) => [number, number], size: number): Stroke {
  const n = fresh(Math.round(s.w * size * 100) / 100, s); for (let i = 0; i < s.p.length; i += 3) { const [x, y] = f(s.p[i], s.p[i + 1]); keep(n, x, y, s.p[i + 2]); } if (s.f) n.f = s.f; return n;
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

/** Pen held still at the end: what was meant? A line, a triangle, a box, a circle, or nothing (null). */
export function shape(s: Stroke): { line: boolean; pts: [number, number][] } | null {
  const p: [number, number][] = []; for (let i = 0; i < s.p.length; i += 3) p.push([s.p[i], s.p[i + 1]]); const n = p.length; if (n < 4) return null;
  let long = 0; for (let i = 1; i < n; i++) long += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  const a = p[0], z = p[n - 1], gap = Math.hypot(z[0] - a[0], z[1] - a[1]); if (long < 25) return null;
  if (gap > long * 0.88 && p.every(([x, y]) => far(x, y, a[0], a[1], z[0], z[1]) < 4 + gap * 0.07)) return { line: true, pts: [a, z] };
  if (gap > Math.max(20, long * 0.22)) return null;
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0; if (w < 12 || h < 12) return null;
  const size = Math.hypot(w, h), off = (d: (x: number, y: number) => number) => p.reduce((m, [x, y]) => m + d(x, y), 0) / n / size, edge = (c: [number, number][]) => (x: number, y: number) => Math.min(...c.map((q, i) => { const o = c[(i + 1) % c.length]; return far(x, y, q[0], q[1], o[0], o[1]); }));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, upright: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  // A box drawn by hand leans. Leaning a little it is set upright, leaning more it keeps its angle.
  let box = upright, fit = off(edge(upright)); for (let g = -40; g <= 45; g += 5) { if (!g) continue; const co = Math.cos((g * Math.PI) / 180), si = Math.sin((g * Math.PI) / 180), u = p.map(([x, y]) => x * co + y * si), v = p.map(([x, y]) => y * co - x * si), u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), k = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as [number, number][]).map(([a, b]) => [a * co - b * si, a * si + b * co] as [number, number]), e = off(edge(k));
    if (e < fit - 0.004) { fit = e; const mx = (k[0][0] + k[2][0]) / 2, my = (k[0][1] + k[2][1]) / 2, hw = (u1 - u0) / 2, hh = (v1 - v0) / 2; box = Math.abs(g) <= 10 ? [[mx - hw, my - hh], [mx + hw, my - hh], [mx + hw, my + hh], [mx - hw, my + hh]] : k; } }
  // The biggest triangle in it: far corners from each other.
  let b = a, c = a, m = -1; for (const q of p) { const d = Math.hypot(q[0] - cx, q[1] - cy); if (d > m) { m = d; b = q; } } m = -1; for (const q of p) { const d = Math.hypot(q[0] - b[0], q[1] - b[1]); if (d > m) { m = d; c = q; } } let t = a; m = -1; for (const q of p) { const d = far(q[0], q[1], b[0], b[1], c[0], c[1]); if (d > m) { m = d; t = q; } }
  const tri: [number, number][] = [b, c, t], round = off((x, y) => { const g = Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)); return g < 0.01 ? size : Math.abs(1 - 1 / g) * Math.hypot(x - cx, y - cy); }), all: [number, string][] = [[round, "o"], [fit, "b"], [off(edge(tri)), "t"]], best = all.sort((u, v) => u[0] - v[0])[0];
  if (best[0] > 0.05) return null;
  if (best[1] === "o") { const same = Math.abs(w - h) < 0.12 * Math.max(w, h), rx = same ? (w + h) / 4 : w / 2, ry = same ? (w + h) / 4 : h / 2; return { line: false, pts: Array.from({ length: 73 }, (_, i) => [cx + rx * Math.cos((i / 36) * Math.PI), cy + ry * Math.sin((i / 36) * Math.PI)]) }; }
  const k = best[1] === "b" ? box : tri; return { line: false, pts: [...k, k[0]] };
}
/** An even line through these points. Corners stand three times, which keeps them sharp. */
export function even(like: Stroke, pts: [number, number][], round = pts.length > 10): Stroke {
  const s = fresh(like.w, like); pts.forEach(([x, y], i) => { const o = pts[i - 1]; if (o && !round) { const n = Math.ceil(Math.hypot(x - o[0], y - o[1]) / 12); for (let k = 1; k < n; k++) keep(s, o[0] + ((x - o[0]) * k) / n, o[1] + ((y - o[1]) * k) / n, 0.5); } for (let k = 0; k < (round ? 1 : 3); k++) keep(s, x, y, 0.5); }); return s;
}
