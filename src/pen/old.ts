/*
 * Reads notebooks made with FineNotes. Written from the published description of the file format
 * (contracts/api.md of FineNotes) and from files that were looked at. Nothing is ever written to the old files.
 */
import { type Doc, type Layer, type Page, type Paper, type Stroke, W, even, fresh, put } from "./ink";
import type { Item } from "./items";
type Any = any; // the old file can hold anything
export interface Old { doc: Doc; /** what our pages cannot show yet */ left: string[]; pages: number; strokes: number }

const BLOCK = /%%(goodobsidian|finenotes-page|finenotes-meta)\s*\n(v\d+[^:\n]*):([\s\S]*?)\n?%%/;
async function open(text: string): Promise<{ kind: string; label: string; data: Any } | null> {
  const m = BLOCK.exec(text); if (!m) return null; const raw = Uint8Array.from(atob(m[3].replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const back = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")); return { kind: m[1], label: m[2], data: JSON.parse(await new Response(back).text()) };
}
/** The folder with the pages, from the main file: "Pages/<id>". */
export function pagesOf(text: string): string | null { return /device-pages=([\w-]+)/.exec(BLOCK.exec(text)?.[2] ?? "")?.[1] ?? null; }

const ALL = "~notebook"; // not a page: what belongs to the whole notebook
const LISTS = ["strokes", "images", "textBoxes", "tables", "graphs", "checklists"];
/** One notebook out of the files of all devices: the newest value of each setting, all that was added, without what was deleted. */
function together(main: Any, metas: Any[], parts: Any[]): Any[] {
  const pages = new Map<string, { key: string; c: number; gone: boolean; now: Any; at: Record<string, number> }>();
  (main.pages ?? []).forEach((g: Any, i: number) => pages.set(String(g.id), { key: i.toString(36).padStart(6, "0") + "i", c: 0, gone: false, now: { ...g }, at: {} }));
  for (const m of metas) for (const g of m.pages ?? []) {
    const id = String(g.id), had = pages.get(id) ?? { key: String(g.key ?? "zzzzzz"), c: -1, gone: false, now: { id }, at: {} }, c = Number(g.c ?? 0); pages.set(id, had);
    if (c >= had.c) { had.c = c; had.gone = !!g.gone; if (g.key) had.key = String(g.key); }
    for (const [k, v] of Object.entries(g)) { if (["id", "key", "c", "fc", "gone"].includes(k)) continue; const t = Number(g.fc?.[k] ?? 0); if (!(k in had.now) || t > (had.at[k] ?? 0)) { had.now[k] = v; had.at[k] = t; } }
    for (const [k, t] of Object.entries(g.fc ?? {})) if (!(k in g) && Number(t) > (had.at[k] ?? 0)) { delete had.now[k]; had.at[k] = Number(t); } // taken away later
  }
  // A page that no list names yet: the list is still on its way, and what is written on it goes to the end.
  const like = [...pages.values()].find((g) => g.now.geometry && !g.now.board)?.now.geometry; for (const p of parts) if (!pages.has(String(p.page)) && String(p.page) !== ALL && Object.entries(p).some(([k, l]) => k !== "tomb" && Array.isArray(l) && l.length)) pages.set(String(p.page), { key: "zzzzzz~", c: -1, gone: false, now: { id: String(p.page), ...(like ? { geometry: like } : {}) }, at: {} });
  const nr = (d: Any) => Number(String(d ?? "").split(".").pop()) || 0;
  for (const [id, g] of pages) {
    const own = parts.filter((p) => String(p.page) === id), dead = own.flatMap((p) => p.tomb ?? []); if (!own.length) continue;
    for (const list of new Set([...LISTS, ...own.flatMap((p) => Object.keys(p).filter((k) => Array.isArray(p[k]) && k !== "tomb"))])) {
      const all = new Map<string, Any>(), off = (x: Any) => dead.some((t: Any) => (t.l === undefined || t.l === list) && t.id === x.id && (!x.d || !t.d || t.d === x.d));
      for (const x of [...(g.now[list] ?? []), ...own.flatMap((p) => p[list] ?? [])]) { if (off(x)) continue; const was = all.get(x.id); if (!was || nr(x.d) > nr(was.d)) all.set(x.id, x); }
      g.now[list] = [...all.values()];
    }
  }
  pages.delete(ALL); return [...pages.values()].filter((g) => !g.gone).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map((g) => g.now);
}

const hex = (v: Any): string | undefined => (typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
/** The old highlighter was see-through; ours has a light colour instead. */
const pale = (c: string) => { const h = c.length < 6 ? [...c.slice(1, 4)].map((x) => x + x).join("") : c.slice(1, 7); return "#" + [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.45 + 255 * 0.55).toString(16).padStart(2, "0")).join(""); };
const round = (n: number) => Math.round(n * 100) / 100;
const PAPER: Record<string, Paper> = { dotted: "dotted", squared: "squared", grid: "squared", lined: "lined", "ruled-narrow": "lined", "ruled-wide": "lined", legal: "lined", cornell: "lined", "single-column": "lined", "three-column": "lined", "title-date": "lined" };
const NOTES = 1, TAPE = 2;

function line(s: Any, k: number, layer: number, move: (x: number, y: number) => [number, number] = (x, y) => [x, y], size = 1, when = 0): Stroke[] {
  const p: number[] = s.pts ?? [], n = Math.floor(p.length / 3); if (!n) return []; const w = Math.max(0.3, (Number(s.size) || 3) * k * size), c = hex(s.color) ?? "#111111", at = (i: number): [number, number] => { const [x, y] = move(p[i * 3] / 100, p[i * 3 + 1] / 100); return [round(x * k), round(y * k)]; };
  const pts = Array.from({ length: n }, (_, i) => at(i)), mark = s.tool === "highlighter", same = !!s.shape || s.tool === "tape", calm = w / 0.925; // our line at half pressure is a little thinner than its number
  let out: Stroke;
  if (mark) { out = fresh(round(w), { k: 1, c: pale(c), l: layer }); pts.forEach(([x, y]) => put(out, x, y, 0.5, -1)); }
  else if (same) out = even(fresh(round(calm), { c, l: layer }), n === 1 ? [pts[0], pts[0]] : pts, ["circle", "ellipse", "cloud", "heart", "arc", "sector", "segment", "roundrect"].includes(s.shape));
  else { out = fresh(round(calm), { c, l: layer }); for (let i = 0; i < n; i++) { const [x, y] = pts[i]; out.p.push(x, y, round(Math.min(1, Math.max(0, p[i * 3 + 2] / 255)))); } box(out); }
  const f = hex(s.fill), a = pts[0], b = pts[n - 1]; if (f && n > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) out.f = f; if (when && Number.isFinite(Number(s.t0))) out.t = Math.round((when + Number(s.t0)) / 100) / 10; if (s.dash === "dash") out.d = 1; else if (s.dash === "dot") out.d = 2;
  const heads: Stroke[] = [], tip = (q: [number, number], from: [number, number], full: boolean) => { const l = Math.hypot(q[0] - from[0], q[1] - from[1]); if (l < 0.5) return; const r = Math.min(30 * k, Math.max(w * 4, l * 0.08)), ux = (from[0] - q[0]) / l, uy = (from[1] - q[1]) / l, arm = (t: number): [number, number] => [round(q[0] + r * (ux * Math.cos(t) - uy * Math.sin(t))), round(q[1] + r * (ux * Math.sin(t) + uy * Math.cos(t)))]; const h = even(fresh(round(calm), { c, l: layer }), full ? [arm(0.45), q, arm(-0.45), arm(0.45)] : [arm(0.45), q, arm(-0.45)]); if (full) h.f = c; heads.push(h); };
  if (s.heads && n > 1) { if (s.heads.start) tip(a, pts[1], s.heads.start === "filled"); if (s.heads.end) tip(b, pts[n - 2], s.heads.end === "filled"); }
  return [out, ...heads];
}
function box(s: Stroke) { const b = s.box; for (let i = 0; i < s.p.length; i += 3) { b[0] = Math.min(b[0], s.p[i] - s.w); b[1] = Math.min(b[1], s.p[i + 1] - s.w); b[2] = Math.max(b[2], s.p[i] + s.w); b[3] = Math.max(b[3], s.p[i + 1] + s.w); } }

/** main: the text of the notebook. files: the texts of all files in its folder of pages. */
export async function convert(main: string, files: string[]): Promise<Old> {
  const first = await open(main); if (!first || first.kind !== "goodobsidian") throw new Error("This is not a FineNotes notebook");
  if (!files.length && pagesOf(main)) throw new Error("Its pages are not on this device yet. Wait until sync is done, then try again");
  const metas: Any[] = [], parts: Any[] = [], left = new Map<string, number>(), miss = (w: string, n = 1) => left.set(w, (left.get(w) ?? 0) + n); let bad = 0;
  for (const t of files) { try { const o = await open(t); if (o?.kind === "finenotes-meta") metas.push(o.data); else if (o?.kind === "finenotes-page") parts.push(o.data); else bad++; } catch { bad++; } } if (bad) throw new Error(`${bad} of its page files could not be read. Wait until sync is done, then try again`);
  const waits = metas.flatMap((m) => Object.keys(m.files ?? {}).filter((p) => !parts.some((x) => String(x.page) === p && x.dev === m.dev))); if (waits.length) throw new Error(`${waits.length} of its pages are not on this device yet. Wait until sync is done, then try again`);
  const all = together(first.data, metas, parts), pages: Page[] = []; let strokes = 0, notes = false, tape = false; const books = new Map<string, number>();
  for (const g of all) {
    let gw = Number(g.geometry?.width) || 1024, gh = Number(g.geometry?.height) || 1448, dx = 0, dy = 0; const bd = g.backdrop ?? {};
    if (g.board) { // a board without edges: a page as large as what is on it
      const x: number[] = [], y: number[] = []; for (const s of g.strokes ?? []) for (let i = 0; i < s.pts.length; i += 3) { x.push(s.pts[i] / 100); y.push(s.pts[i + 1] / 100); } for (const i of [...(g.images ?? []), ...(g.textBoxes ?? [])]) { x.push(i.x, i.x + (i.w ?? 100)); y.push(i.y, i.y + (i.h ?? 60)); }
      const sum = (l: Any) => (l ?? []).reduce((n: number, q: Any) => n + (Number(q) || 0), 0); for (const i of [...(g.tables ?? []).map((t: Any) => ({ x: t.x, y: t.y, w: sum(t.cols), h: sum(t.rows) })), ...(g.equations ?? []), ...(g.graphs ?? [])]) { x.push(i.x, i.x + (i.w || 0)); y.push(i.y, i.y + (i.h || 0)); }
      let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const v of x) { a = Math.min(a, v); b = Math.max(b, v); } for (const v of y) { c = Math.min(c, v); d = Math.max(d, v); } if (a > b) { gw = 1024; gh = 1448; } else { dx = 40 - a; dy = 40 - c; gw = Math.max(1024, b - a + 80); gh = Math.max(gw * 0.7, d - c + 80); }
    }
    const k = W / gw, page: Page = { strokes: [], h: Math.round(gh * k) }, items: Item[] = [], put2 = (s: Stroke[]) => { page.strokes.push(...s); strokes += s.length; }, by = (x: number, y: number): [number, number] => [x + dx, y + dy];
    if (bd.kind === "pdf") { page.pdf = (Number(bd.page) || 0) + 1; page.from = String(bd.path); books.set(page.from, (books.get(page.from) ?? 0) + 1); const f = bd.frame; if (f) page.frame = [round(f.x * k), round(f.y * k), round(f.width * k), round(f.height * k)]; page.paper = PAPER[bd.marginPaper] ?? "blank"; }
    else { page.paper = PAPER[bd.kind] ?? "blank"; const c = hex(bd.paperColor); if (c && !/^#fff(fff)?$/i.test(c)) page.bg = c; }
    const heads = [...(g.title ? [g] : []), ...(g.chapters ?? []), ...(g.sections ?? [])].map((x: Any) => String(x?.title ?? x?.text ?? "").trim()).filter(Boolean); if (heads.length) page.name = [...new Set(heads)].join(" · "); if (g.bookmarked) page.star = 1;
    for (const s of g.strokes ?? []) if (s.tool === "tape") { tape = true; } else put2(line(s, k, 0, by, 1, Number(g.epoch) || 0));
    for (const i of g.images ?? []) {
      const at = { x: round((i.x + dx) * k), y: round((i.y + dy) * k), w: round(i.w * k), h: round(i.h * k), ...(i.rotation ? { r: i.rotation } : {}), ...(i.front || i.sticky ? { up: 1 as const } : {}) }; if (i.front || i.sticky) notes = true;
      if (!i.sticky) { const c = i.crop; items.push({ t: "pic", ...at, path: String(i.path), ...(i.flipX ? { fx: 1 as const } : {}), ...(i.flipY ? { fy: 1 as const } : {}), ...(c && c.w > 0 && c.h > 0 ? { crop: [c.x, c.y, c.w, c.h] as [number, number, number, number] } : {}) }); continue; }
      items.push({ t: "note", ...at, c: hex(i.sticky.color) ?? "#fde68a" }); const r = i.rotation ?? 0, cx = i.x + i.w / 2 + dx, cy = i.y + i.h / 2 + dy;
      for (const s of i.sticky.ink ?? []) put2(line(s, k, NOTES, (x, y) => { const u = (i.flipX ? i.w - x : x) - i.w / 2, v = (i.flipY ? i.h - y : y) - i.h / 2; return [cx + u * Math.cos(r) - v * Math.sin(r), cy + u * Math.sin(r) + v * Math.cos(r)]; }));
    }
    for (const t of g.textBoxes ?? []) {
      const size = (t.fontSize ?? 22) * k, on = (g.images ?? []).find((i: Any) => i.id === t.onSticky), rows = String(t.text ?? "").split("\n").length; if (!String(t.text ?? "").trim()) continue; if (t.markdown) miss("text with formatting (shown as it was typed)");
      items.push({ t: "text", x: round((t.x + dx) * k), y: round((t.y + dy) * k), w: round((t.w ?? 300) * k), h: round(t.h ? t.h * k : rows * size * (t.lineHeight ?? 1.25)), text: String(t.text), size: round(size), c: hex(t.color) ?? "#111111", ...(t.family || (t.font && t.font !== "sans") ? { font: String(t.family ?? t.font) } : {}), ...(t.bold ? { bold: 1 as const } : {}), ...(t.italic ? { italic: 1 as const } : {}), ...(t.underline ? { under: 1 as const } : {}), ...(t.strike ? { strike: 1 as const } : {}), ...(["center", "right", "justify"].includes(t.align) ? { align: t.align } : {}), ...(t.lineHeight ? { line: t.lineHeight } : {}), ...(hex(t.fill) ? { fill: t.fill } : {}), ...(on ? { up: 1 as const } : {}) });
    }
    for (const t of g.tables ?? []) { const cols = (t.cols ?? []).map(Number), rows = (t.rows ?? []).map(Number), w = cols.reduce((a: number, b: number) => a + b, 0), h = rows.reduce((a: number, b: number) => a + b, 0); if (!(w > 0 && h > 0) || !Array.isArray(t.cells)) { miss("tables"); continue; } items.push({ t: "table", x: round((t.x + dx) * k), y: round((t.y + dy) * k), w: round(w * k), h: round(h * k), up: 1, cells: rows.map((_: number, y: number) => cols.map((_: number, x: number) => String(t.cells[y]?.[x] ?? ""))), size: round((t.fontSize ?? 18) * k), cols: cols.map((q: number) => +(q / w).toFixed(4)), rows: rows.map((q: number) => round(q * k)) }); }
    for (const e of g.equations ?? []) items.push({ t: "math", x: round((e.x + dx) * k), y: round((e.y + dy) * k), w: round(e.w * k), h: round(e.h * k), up: 1, tex: String(e.tex ?? ""), size: round((e.size ?? 22) * k), ...(hex(e.color) ? { c: hex(e.color) } : {}) });
    for (const e of g.graphs ?? []) { const s = e.spec ?? {}, f = (s.expressions ?? []).map(String), r = [s.xMin, s.xMax, s.yMin, s.yMax].map(Number); if (!f.length || r.some((n) => !Number.isFinite(n))) { miss("graphs"); continue; } items.push({ t: "graph", x: round((e.x + dx) * k), y: round((e.y + dy) * k), w: round(e.w * k), h: round(e.h * k), up: 1, f, range: r as [number, number, number, number], ...(s.angle === "deg" ? { deg: 1 as const } : {}) }); }
    for (const s of g.strokes ?? []) if (s.tool === "tape") put2(line(s, k, TAPE, by));
    for (const [key, v] of Object.entries(g)) if (Array.isArray(v) && v.length && !["strokes", "images", "textBoxes", "tables", "equations", "graphs", "sections", "chapters"].includes(key)) miss(({ checklists: "checklists" } as Record<string, string>)[key] ?? key, v.length);
    if (items.length) page.items = items; pages.push(page);
  }
  const recs = new Map<string, { path: string; at: number; len: number }>(); const whole = parts.filter((q) => String(q.page) === ALL), dead = new Set(whole.flatMap((q) => q.tomb ?? []).map((t: Any) => t.id)); for (const d of [first.data, ...metas.map((m) => m.settings ?? {}), ...whole]) for (const r of d.recordings ?? d.meta?.recordings ?? []) if (dead.has(r?.id)) continue; else if (r?.path && Number(r.start) > 0) recs.set(String(r.path), { path: String(r.path), at: Number(r.start) / 1000, len: Math.max(1, Math.round((Number(r.duration) || 0) / 1000)) }); else miss("voice recordings (the sound files stay where they are)");
  for (const r of recs.values()) { const g = pages.find((q) => q.strokes.some((x) => x.t && x.t >= r.at && x.t <= r.at + r.len + 1)) ?? pages[0]; if (g) g.recs = [...(g.recs ?? []), r]; }
  const pdf = [...books].sort((a, b) => b[1] - a[1])[0]?.[0]; for (const g of pages) if (g.from === pdf) delete g.from;
  const layers: Layer[] = [{ id: 0, name: "Layer 1" }]; if (notes) layers.push({ id: NOTES, name: "On sticky notes" }); if (tape) layers.push({ id: TAPE, name: "Tape" });
  return { doc: { pages: pages.length ? pages : [{ strokes: [] }], layers, paper: "blank", ...(pdf ? { pdf } : {}) }, left: [...left].map(([w, n]) => `${n} ${w}`), pages: pages.length, strokes };
}
