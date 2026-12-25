import { Notice, type TFile, setIcon } from "obsidian";
import { type Doc, H, type Page, type Paper, W, around, read, shift, touches, type Stroke, write } from "./ink";
import { FONTS, type Formula, type Graph, type Item, type Photo, type Sticky, type Table, type Words, placed, wrap } from "./items";
import { answer, formula } from "./calc";
import { graph, math, rowsOf } from "./parts";
import { Back } from "./pdf";
import { pdfOf } from "./out";
import { changed, holds, kept, version } from "./keep";
import { thumb } from "./thumb";
import { type PenView, type Tool, around_, within } from "./view";

type Row = [string, string, () => void];
const NOTES = ["#ffe98a", "#ffd0dc", "#cfe6ff", "#d6f2cd", "#e6e6e6"], FAR = 28, FILLS = [undefined, "#ffffff", "#ececec", "#fff3b8", "#dcecff", "#dff3d8"];
const BULLET = /^(• |☐ |☑ |(\d+)\. )/; let brush: CanvasRenderingContext2D | null = null; const ctx = () => (brush ??= createEl("canvas").getContext("2d")!);
/** Everything on a page that is not a line: words, pictures, notes, tape, a ruler, and what is done with whole pages. */
export class More {
  constructor(private v: PenView) {}
  private held: { n: number; i: Item; el: HTMLElement; rest: () => void } | null = null; private typing: { stop: (keep: boolean) => void; now: () => { n: number; list: Item[] } } | null = null; private drawer: HTMLElement | null = null; private watch: IntersectionObserver | null = null; private ruler: HTMLElement | null = null; private finder: HTMLElement | null = null; private large = false; private seen: IntersectionObserver | null = null;
  close() { this.drop(); this.watch?.disconnect(); this.seen?.disconnect(); this.drawer?.remove(); this.drawer = null; this.finder?.remove(); this.finder = null; this.ruler?.remove(); this.ruler = null; this.v.guide = null; }
  /** Puts away what is held or typed; typed words are kept. */
  drop() { this.typing?.stop(true); const h = this.held; this.held = null; h?.rest(); h?.el.remove(); }
  /** Another notebook comes, or this one goes. What is being changed in a window goes into the one it belongs to, and no menu is about the next. */
  leave() { const e = this.ends; this.ends = null; this.going = true; try { e?.(); } catch (x) { console.error("Base Pen: a window that was open", x); } finally { this.going = false; } this.shutSheet(); this.v.shut(); }
  private ends: (() => void) | null = null; private going = false;
  /** What a window still has to do when it is not finished: only when something was changed in it. */
  private owes(state: () => string, go: () => void) { let was = state(); return (this.ends = () => { const t = state(); if (t === was) return; was = t; go(); }); }
  /** Where a page is by the time something is done with it, or -1. Other pages may have come or gone, or another notebook. */
  spot(n: number) { const v = this.v, f = v.file, g = v.pages[n]; return () => { if (!g || v.file !== f || v.opening) return -1; const k = v.pages.indexOf(g); const id = k >= 0 ? k : g.id ? v.pages.findIndex((q) => q.id === g.id) : -1; if (id >= 0) return id; const same = v.pages.findIndex((q) => q.strokes === g.strokes); if (same >= 0) return same;
      const all = (q: Page) => write({ ...v.whole, pages: [{ ...q, id: undefined }] }), was = all(g), l = v.pages.flatMap((q, i) => (all(q) === was ? [i] : [])); return l.length === 1 ? l[0] : -1; /* read again from the file */ }; }
  /** The same for something that is put there: the page at that place will do, another notebook will not. */
  land(n: number) { const v = this.v, f = v.file, at = this.spot(n); return () => { if (v.file !== f || v.opening) throw new Error("That notebook is not open any more, so nothing was put in it."); const k = at(); return k >= 0 ? k : Math.min(n, v.pages.length - 1); }; }
  /** What the page would hold if the typing ended now: that goes into the file while somebody types. */
  get inWork() { return this.typing?.now() ?? this.half(); }
  /** A window that makes or changes a thing. `out`: the app went to the background meanwhile, so what it would make now goes into every save until it is finished or closed. */
  private form: { state: () => string; first: string; go: () => void; out: boolean } | null = null; private peek: { got?: { n: number; list: Item[] } } | null = null;
  private half() {
    const f = this.form; if (!f?.out || f.state() === f.first || this.peek) return null; const p: { got?: { n: number; list: Item[] } } = (this.peek = {}), was = this.going; this.going = true;
    try { f.go(); } catch { /* that page is not here */ } finally { this.going = was; this.peek = null; } return p.got ?? null;
  }
  /** iPadOS may end the app in the background without a word. A form stays open; a name that was typed goes in. */
  away() { if (this.form) { this.form.out ||= this.form.state() !== this.form.first; return; } try { this.ends?.(); } catch (e) { console.error("Base Pen: a window that was open", e); } }
  get here() { return this.v.pageNow - 1; }
  private items(n: number) { return this.v.pages[n]?.items ?? []; }
  private set(n: number, list: Item[]) { this.v.pages[n].items = list.length ? list : undefined; }
  private swap(n: number, a: Item, b: Item | null) { if (b) changed(a, b); this.set(n, this.items(n).flatMap((x) => (x === a ? (b ? [b] : []) : [x]))); }
  put(n: number, i: Item) { this.v.edit(() => this.set(n, [...this.items(n), i])); }
  /** The thing on top at this place. */
  private hit(n: number, x: number, y: number): Item | null {
    for (const i of [...this.items(n)].reverse()) { const cx = i.x + i.w / 2, cy = i.y + i.h / 2, c = Math.cos(-(i.r ?? 0)), s = Math.sin(-(i.r ?? 0)), u = cx + (x - cx) * c - (y - cy) * s, w = cy + (x - cx) * s + (y - cy) * c; if (u >= i.x - 4 && u <= i.x + i.w + 4 && w >= i.y - 4 && w <= i.y + i.h + 4) return i; } return null;
  }
  /** Opens what can be typed in. */
  private open(n: number, i: Item) { if (i.t === "text" || i.t === "note") this.write(n, i); else if (i.t === "table") this.table(n, i); else if (i.t === "graph") this.graph(n, i); else if (i.t === "math") this.formula(n, i); }
  private static typeable = (i: Item) => ["text", "note", "table", "graph", "math"].includes(i.t);
  /** A tap on a box at the start of a line ticks it. */
  private tick(n: number, i: Item, x: number, y: number) {
    if ((i.t !== "text" && i.t !== "note") || i.r || !i.text || !/[☐☑]/.test(i.text)) return false; const size = i.size ?? 22, note = i.t === "note", left = note ? i.x + 12 : i.x, up = note ? i.y + i.w * 0.16 : i.y, step = size * (note ? 1.25 : (i as Words).line ?? 1.25), c = ctx(); if (x < left - 10 || x > left + size * 1.4) return false; c.font = note ? `${size}px ${FONTS.sans}` : fontOf(i as Words);
    let at = Math.floor((y - up) / step); const rows = i.text.split("\n"); for (let k = 0; k < rows.length; k++) { const l = wrap(rows[k], note ? i.w - 24 : i.w, (s) => c.measureText(s).width).length; if (at === 0 && /^[☐☑]/.test(rows[k])) { rows[k] = (rows[k][0] === "☐" ? "☑" : "☐") + rows[k].slice(1); this.v.edit(() => this.swap(n, i, { ...i, text: rows.join("\n") })); return true; } at -= l; if (at < 0) return false; } return false;
  }
  tap(n: number, x: number, y: number, finger: boolean, loop?: number[]) {
    if (this.seek(n, x, y) || this.v.set.lock) return;
    let i = this.hit(n, x, y); const had = this.held?.i; this.drop();
    if (!i && loop && loop.length > 8) i = this.items(n).find((q) => within(loop, q.x + q.w / 2, q.y + q.h / 2)) ?? null;
    if (!i) return; if (i.t === "tape" && finger) { const t = i; this.v.edit(() => this.swap(n, t, { ...t, open: t.open ? undefined : 1 })); return; }
    if (this.tick(n, i, x, y)) return; if (finger && had === i && More.typeable(i)) { this.open(n, i); return; } this.hold(n, i);
  }
  /** Tape drawn by hand. */
  taped(n: number, way: number[], c: string) {
    const xs = way.filter((_, i) => !(i % 2)), ys = way.filter((_, i) => i % 2), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y; if (w < 8 && h < 8) { this.pulled("tape", n, [way[0], way[1], way[0], way[1]], c); return; }
    const X = x - 15, Y = y - 15, a = w + 30, d = h + 30; this.put(n, { t: "tape", x: X, y: Y, w: a, h: d, up: 1, c, broad: 30, way: way.map((q, i) => +(i % 2 ? (q - Y) / d : (q - X) / a).toFixed(4)) });
  }
  tapes() { const n = this.here, l = this.items(n).filter((i) => i.t === "tape"); if (!l.length) { new Notice("There is no tape on this page."); return; } const on = l.some((i) => i.t === "tape" && !i.open); this.v.edit(() => this.set(n, this.items(n).map((i) => { if (i.t !== "tape") return i; const j = { ...i, open: on ? (1 as const) : undefined }; changed(i, j); return j; }))); }
  /** Tape over printed words: one piece for each line it covers, from the start of a word to the end of one. */
  async snapped(n: number, b: number[], c: string) {
    const v = this.v, g = v.pages[n], of = v.file, x = Math.min(b[0], b[2]), u = Math.max(b[0], b[2]), y = Math.min(b[1], b[3]), d = Math.max(b[1], b[3]); let rows: number[][] = [];
    if (u - x >= 8) try { const back = v.backOf(g), f = v.frameOf(n), all = back ? await back.lines(g.pdf!) : [], k = f[2] / W, t = f[1], l = f[0]; rows = cover(all.map((w) => [l + w[0] * k, t + w[1] * k, l + w[2] * k, t + w[3] * k]), x, y, u, d); } catch { /* no words: a plain tape */ }
    if (v.file !== of || v.opening) return; if (!rows.length || v.pages[n] !== g) { this.pulled("tape", v.pages.indexOf(g) < 0 ? n : v.pages.indexOf(g), b, c); return; }
    v.edit(() => this.set(n, [...this.items(n), ...rows.map((r) => ({ t: "tape" as const, x: r[0] - 3, y: r[1] - 2, w: r[2] - r[0] + 6, h: r[3] - r[1] + 4, up: 1 as const, c }))]));
  }
  pulled(tool: Tool, n: number, b: number[], tape = "#c9c9c9") {
    const x = Math.min(b[0], b[2]), y = Math.min(b[1], b[3]), w = Math.abs(b[2] - b[0]), h = Math.abs(b[3] - b[1]);
    if (w < 8 && h < 8) { const i = this.hit(n, b[0], b[1]); if (i && tool === "tape" && i.t === "tape") { this.v.edit(() => this.swap(n, i, { ...i, open: i.open ? undefined : 1 })); return; } if (i && this.tick(n, i, b[0], b[1])) return; if (i && More.typeable(i) && tool === "text") { this.open(n, i); return; } if (i) { this.hold(n, i); return; } if (tool === "tape") { this.v.paint(true); return; } }
    if (tool === "tape") { this.put(n, { t: "tape", x, y: h < 16 ? y - 14 : y, w: Math.max(w, 10), h: Math.max(h, h < 16 ? 30 : h), up: 1, c: tape }); return; }
    const size = 26, X = Math.max(8, Math.min(W - 60, x)); this.write(n, { t: "text", x: X, y: Math.max(0, w < 40 ? b[1] - size * 0.7 : y), w: w < 40 ? Math.min(420, W - X - 8) : w, h: Math.max(h, size * 1.25), size, text: "", up: 1, ...(this.v.inkColour === "#111" ? {} : { c: this.v.inkColour }) }, true);
  }

  // ---- typing ----
  private write(n: number, i: Words | Sticky, isNew = false) {
    this.drop(); if (this.v.refused()) return; const v = this.v, el = v.box.createDiv({ cls: "bp-type" }), bar = el.createDiv({ cls: "bp-sel-bar" }), a = el.createEl("textarea", { attr: { "aria-label": i.t === "note" ? "Sticky note" : "Text", spellcheck: "true" } }); let now = { ...i } as Words | Sticky;
    a.value = i.text ?? ""; const list = this.items(n); if (!isNew) { this.set(n, list.filter((x) => x !== i)); v.redo(n, [0, 0, W, v.tall(n)]); v.paint(true); }
    const place = () => { const z = v.z, note = now.t === "note", s = now.size ?? 22, up = note ? now.w * 0.16 : 0; el.setCssStyles({ left: v.x + now.x * z + "px", top: v.y + (v.topOf(n) + now.y) * z + "px", width: now.w * z + "px", height: now.h * z + "px", background: note ? (now as Sticky).c : (now as Words).fill ?? "transparent" });
      const w = now as Words; a.setCssStyles({ fontSize: s * z + "px", lineHeight: String(note ? 1.25 : w.line ?? 1.25), padding: note ? `${up * z}px ${12 * z}px 0` : "0", color: note ? "#111" : w.c ?? "#111", background: "transparent", fontFamily: note ? FONTS.sans : FONTS[w.font ?? "sans"] ?? w.font, fontWeight: !note && w.bold ? "700" : "400", fontStyle: !note && w.italic ? "italic" : "normal", textAlign: note ? "left" : w.align ?? "left", textDecoration: !note && (w.under || w.strike) ? `${w.under ? "underline " : ""}${w.strike ? "line-through" : ""}` : "none" });
      if (!note) { a.style.height = "0"; const need = a.scrollHeight / z; a.style.height = "100%"; now.h = Math.max(s * 1.25, need); el.style.height = now.h * z + "px"; } bar.toggleClass("is-under", v.y + (v.topOf(n) + now.y) * z < 60); };
    let typed = false; const same = (t: string) => !isNew && t === (i.text ?? "") && JSON.stringify({ ...now, h: 0 }) === JSON.stringify({ ...i, h: 0 });
    const stop = (keep: boolean) => {
      if (this.typing !== me) return; this.typing = null; el.remove(); const text = a.value.split("\n").map((l) => { const r = answer(l); return r === null ? l : `${l.trimEnd()} ${r}`; }).join("\n").trimEnd(), gone = now.t === "text" && !text.trim(); this.set(n, list); // as it was, so that it is one step back
      if (!keep || (isNew && gone) || same(text)) { v.redo(n, [0, 0, W, v.tall(n)]); v.paint(true); if (typed) v.changed(); return; }
      const made = { ...now, text }; v.edit(() => { if (isNew) this.set(n, [...list, made]); else this.swap(n, i, gone ? null : made); });
    };
    const sofar = () => { const text = a.value.trimEnd(), gone = now.t === "text" && !text.trim(), made = gone ? [] : [{ ...now, text }]; if (!isNew && made[0]) changed(i, made[0]); return { n, list: same(text) ? list : isNew ? [...list, ...made] : list.flatMap((x) => (x === i ? made : [x])) }; };
    const me = (this.typing = { stop, now: sofar }), b = (icon: string, name: string, go: () => void, on: HTMLElement = bar) => { const x = on.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); }; x.onclick = () => { go(); if (this.typing === me) { place(); a.focus(); } }; };
    b("a-arrow-down", "Smaller", () => { now.size = Math.max(10, Math.round((now.size ?? 22) / 1.15)); }); b("a-arrow-up", "Bigger", () => { now.size = Math.min(160, Math.round((now.size ?? 22) * 1.15)); });
    if (i.t === "text") { const w = () => now as Words; b("bold", "Bold", () => { w().bold = w().bold ? undefined : 1; }); b("italic", "Italic", () => { w().italic = w().italic ? undefined : 1; }); b("underline", "Underline", () => { w().under = w().under ? undefined : 1; }); b("align-center", "Left, middle, right", () => { const o = w().align; w().align = o === "center" ? "right" : o === "right" ? undefined : "center"; }); }
    else b("palette", "Paper colour", () => { const s = now as Sticky; s.c = NOTES[(NOTES.indexOf(s.c) + 1) % NOTES.length]; });
    b("list", "Bullets, numbers, boxes to tick", () => { const s = a.selectionStart, from = a.value.lastIndexOf("\n", s - 1) + 1, end = a.value.indexOf("\n", Math.max(a.selectionEnd, from)), to = end < 0 ? a.value.length : end, l = a.value.slice(from, to).split("\n"), m = BULLET.exec(l[0]), next = !m ? "•" : m[2] ? "☐" : m[1] === "• " ? "1" : ""; const made = l.map((t, k) => (next === "1" ? `${k + 1}. ` : next ? next + " " : "") + t.replace(BULLET, "")).join("\n"); a.setRangeText(made, from, to, "end"); });
    if (i.t === "text") { const w = () => now as Words, more = el.createDiv({ cls: "bp-sel-bar bp-more-bar" }); more.hide(); b("ellipsis", "More", () => { more.toggle(!more.isShown()); });
      b("strikethrough", "Strike through", () => { w().strike = w().strike ? undefined : 1; }, more); b("case-sensitive", "Typeface", () => { const l = [undefined, "serif", "mono"]; w().font = l[(l.indexOf(w().font) + 1) % 3]; }, more); b("unfold-vertical", "Space between lines", () => { const l = [undefined, 1.5, 2, 1]; w().line = l[(l.indexOf(w().line) + 1) % 4]; }, more); b("paint-bucket", "Colour behind", () => { w().fill = FILLS[(FILLS.indexOf(w().fill) + 1) % FILLS.length]; }, more); b("square", "Frame", () => { w().edge = w().edge ? undefined : "#111"; }, more);
      for (const [name, c] of [["Black", undefined], ["Blue", "#1f4fd8"], ["Red", "#c8281e"], ["Green", "#1d7a3a"]] as [string, string | undefined][]) { const x = more.createEl("button", { attr: { "aria-label": name } }); x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: c ?? "#111" }); x.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); }; x.onclick = () => { w().c = c; place(); a.focus(); }; } }
    b("check", "Done", () => stop(true)); a.oninput = () => { place(); typed = true; v.changed(); }; for (const t of ["pointerdown", "touchstart", "touchmove", "wheel"]) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true }); a.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") stop(true);
      if (e.key !== "Enter" || e.shiftKey || e.isComposing || a.selectionStart !== a.selectionEnd) return; const s = a.selectionStart, from = a.value.lastIndexOf("\n", s - 1) + 1, l = a.value.slice(from, s), m = BULLET.exec(l), sum = answer(l);
      if (m && l === m[0]) { e.preventDefault(); a.setRangeText("", from, s, "end"); place(); } else if (m || sum !== null) { e.preventDefault(); a.setRangeText(`${sum === null ? "" : " " + sum}\n${m ? (m[2] ? `${+m[2] + 1}. ` : m[1] === "☑ " ? "☐ " : m[1]) : ""}`, s, s, "end"); place(); } };
    place(); a.focus(); if (isNew) a.setSelectionRange(a.value.length, a.value.length);
  }

  // ---- holding a thing: move, size, turn ----
  private hold(n: number, i: Item) {
    this.drop(); const v = this.v, el = v.box.createDiv({ cls: "bp-hold" }), bar = el.createDiv({ cls: "bp-sel-bar" }), size = el.createDiv({ cls: "bp-sel-size", attr: { "aria-label": "Size" } }); let now = i; const start = this.items(n);
    const place = () => { const z = v.z; el.setCssStyles({ left: v.x + now.x * z + "px", top: v.y + (v.topOf(n) + now.y) * z + "px", width: now.w * z + "px", height: now.h * z + "px" }); bar.toggleClass("is-under", v.y + (v.topOf(n) + now.y) * z < 60); };
    const b = (icon: string, name: string, go: () => void) => { const x = bar.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onpointerdown = (e) => e.stopPropagation(); x.onclick = go; }, put = (j: Item | null, on = true) => { v.edit(() => this.swap(n, i, j)); if (j && on) this.hold(n, j); else this.drop(); };
    if (More.typeable(i)) b(i.t === "text" || i.t === "note" ? "type" : "pencil", i.t === "text" || i.t === "note" ? "Write" : "Change", () => this.open(n, i));
    if (i.t === "note") b("palette", "Paper colour", () => put({ ...i, c: NOTES[(NOTES.indexOf(i.c) + 1) % NOTES.length] })); if (i.t === "tape") b("eye", "Show or cover", () => put({ ...i, open: i.open ? undefined : 1 }));
    if (i.t !== "tape") b("rotate-cw", "Turn", () => put({ ...i, r: (((i.r ?? 0) + Math.PI / 12) % (Math.PI * 2)) || undefined })); if (i.t === "pic") { b("crop", "Cut to size", () => this.crop(n, i)); b("flip-horizontal-2", "Mirror", () => put({ ...i, fx: i.fx ? undefined : 1 })); b("sticker", "Keep as a sticker", () => void this.keep(i)); b("layers-2", "Under or over the ink", () => put({ ...i, up: i.up ? undefined : 1 })); }
    b("copy", "Copy", () => { v.clipThing(i); new Notice("Copied. Paste it on any page, with Add or Lasso, Paste."); }); b("copy-plus", "Duplicate", () => { const j = { ...i, x: Math.min(W - 20, i.x + 24), y: Math.min(v.tall(n) - 20, i.y + 24) }; this.put(n, j); this.hold(n, j); }); b("trash-2", "Delete", () => put(null)); b("x", "Done", () => this.drop());
    let on: { id: number; x: number; y: number; grow: boolean } | null = null, frame = 0; // put away in the middle of a move: it goes back where it was
    this.held = { n, i, el, rest: () => { if (!on) return; on = null; window.cancelAnimationFrame(frame); this.set(n, this.items(n).map((x) => (x === now ? i : x))); v.redo(n, [0, 0, W, v.tall(n)]); v.paint(true); } };
    el.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); if (on) return; on = { id: e.pointerId, x: e.clientX, y: e.clientY, grow: e.target === size }; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } };
    el.onpointermove = (e) => { if (on?.id !== e.pointerId) return; const dx = (e.clientX - on.x) / v.z, dy = (e.clientY - on.y) / v.z, was = now;
      if (!on.grow) now = { ...i, x: Math.max(20 - i.w, Math.min(W - 20, i.x + dx)), y: Math.max(20 - i.h, Math.min(v.tall(n) - 20, i.y + dy)) }; else if (i.t === "pic" || i.t === "note") { const k = Math.max(0.1, 1 + (dx * i.w + dy * i.h) / (i.w * i.w + i.h * i.h)); now = { ...i, w: i.w * k, h: i.h * k }; } else if (i.t === "math") now = placed(i, i.x, i.y, Math.max(0.3, 1 + dx / i.w)); else if (i.t === "table") { const w = Math.max(80, i.w + dx), t = { ...i, w, rows: i.h + dy > i.h * 1.02 || i.rows ? (i.rows ?? rowsOf(i, wrap, ctx())).map((q) => Math.max(10, q * ((i.h + dy) / i.h))) : undefined }; now = { ...t, h: tallOf(t) }; } else now = { ...i, w: Math.max(30, i.w + dx), h: Math.max(14, i.t === "text" ? i.h : i.h + dy) };
      this.set(n, this.items(n).map((x) => (x === was ? now : x))); place(); frame ||= window.requestAnimationFrame(() => { frame = 0; v.redo(n, [0, 0, W, v.tall(n)]); v.paint(false); }); };
    el.onpointerup = el.onpointercancel = (e) => { if (on?.id !== e.pointerId) return; const moved = Math.hypot(e.clientX - on.x, e.clientY - on.y) > 3; on = null; window.cancelAnimationFrame(frame); this.set(n, start); if (!moved) { now = i; v.redo(n, [0, 0, W, v.tall(n)]); v.paint(true); if (More.typeable(i)) this.open(n, i); return; } const made = now; v.edit(() => this.swap(n, i, made)); this.hold(n, made); };
    for (const t of ["touchstart", "touchmove"]) el.addEventListener(t, (e) => { if (!(e.target as HTMLElement).closest("button")) v.quiet(e); }, { passive: false }); place();
  }
  /** Moved or zoomed: what floats above the page goes along. */
  follow() { if (this.held) { const { n, i } = this.held; this.held.el.setCssStyles({ left: this.v.x + i.x * this.v.z + "px", top: this.v.y + (this.v.topOf(n) + i.y) * this.v.z + "px", width: i.w * this.v.z + "px", height: i.h * this.v.z + "px" }); } if (this.drawer) this.mark(); }

  // ---- adding ----
  adds(): Row[] {
    const at = this.land(this.here), page = (paper?: Paper): (() => void) => () => this.page(at(), { strokes: [], ...(paper ? { paper } : {}) });
    return [["Plain page", "file", page("blank")], ["Lined page", "align-justify", page("lined")], ["Squared page", "grid-3-x-3", page("squared")], ["Dotted page", "grip", page("dotted")], ["Cornell page", "panels-left-bottom", page("cornell")],
      ["Picture", "image", () => this.choose("image/*", (f) => this.picture(at(), f))], ["Sticky note", "sticky-note", () => this.note(at())], ["PDF", "file-text", () => this.choose("application/pdf", (f) => this.pdf(at(), f))], ["From my files", "folder-open", () => this.vault(at())], ["Table", "table", () => this.table(at())], ["Graph", "chart-spline", () => this.graph(at())], ["Formula", "sigma", () => this.formula(at())], ["Template", "layout-template", () => this.templates(at())], ...(this.v.canPaste ? [["Paste", "clipboard-paste", () => this.v.paste()] as Row] : [])];
  }
  private page(at: number, ...made: Page[]) { this.v.edit(() => this.v.pages.splice(at + 1, 0, ...made)); this.v.goTo(at + 2); }
  note(at = this.here) { const v = this.v, y = Math.max(20, Math.min(v.tall(at) - 280, (v.vh * 0.3 - v.y) / v.z - v.topOf(at))); this.write(at, { t: "note", x: W - 300, y, w: 260, h: 240, c: NOTES[0], text: "", size: 22, up: 1 }, true); }
  /** The device's own chooser: photos, files or the camera. */
  private choose(accept: string, go: (f: File) => Promise<void>, camera = false) { const i = createEl("input", { type: "file", attr: { accept, ...(camera ? { capture: "environment" } : {}) } }); i.onchange = () => { const f = i.files?.[0]; if (f) void (async () => go(f))().catch((e) => new Notice((e as Error).message, 8000)); }; i.click(); }
  /** Puts a file into the vault, where attachments go. */
  private async store(name: string, data: ArrayBuffer): Promise<TFile> { const a = this.v.app, at = await a.fileManager.getAvailablePathForAttachment(name.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim(), this.v.file?.path ?? ""); return a.vault.createBinary(at, data); }
  async picture(at: number, f: File) { const to = this.land(at), p = await this.store(f.name || "Picture.png", await f.arrayBuffer()); const k = await this.ratio(p); this.show(to(), p.path, k); }
  private async ratio(p: TFile) { const i = createEl("img"); i.src = this.v.app.vault.getResourcePath(p); try { await i.decode(); } catch { throw new Error("This picture cannot be shown here"); } return i.naturalHeight / i.naturalWidth; }
  private show(at: number, path: string, k: number, w = 520) { const v = this.v, h = v.tall(at); if (w * k > h * 0.7) w = (h * 0.7) / k; const y = this.mid(at, w * k, (W - w) / 2, w), i: Photo = { t: "pic", path, x: (W - w) / 2, y, w, h: w * k }; this.put(at, i); v.take("lasso"); v.toSee(at, i.y, i.h); this.hold(at, i); }
  async pdf(at: number, f: File) { const to = this.land(at), p = await this.store(f.name, await f.arrayBuffer()); await this.pdfPages(to(), p); }
  async pdfPages(at: number, p: TFile) { const to = this.land(at), doc = await Back.open(this.v.app, p.path), made = await Back.pages(doc); void doc.destroy?.(); this.page(to(), ...made.map((g) => ({ ...g, from: p.path }))); }
  /** A sheet of paper through the camera: straight on the page, greys pulled apart. */
  scan() {
    const to = this.land(this.here); this.choose("image/*", async (f) => {
      to();
      const b = await createImageBitmap(f), k = Math.min(1, 2200 / Math.max(b.width, b.height)), c = createEl("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext("2d")!; g.drawImage(b, 0, 0, c.width, c.height); b.close(); clean(g, c.width, c.height);
      const data = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85)); if (!data) throw new Error("The scan could not be kept"); const p = await this.store("Scan.jpg", await data.arrayBuffer()), h = Math.round((W * c.height) / c.width); this.page(to(), { strokes: [], h, paper: "blank", items: [{ t: "pic", path: p.path, x: 0, y: 0, w: W, h }] });
    }, true);
  }
  /** Where new things land: in the middle of what is seen, or the nearest free place under or over it. */
  private mid(at: number, h: number, x = 0, w = W) {
    const v = this.v, g = v.pages[at], top = 20, low = Math.max(top, v.tall(at) - h - 20), y = Math.max(top, Math.min(low, (v.vh / 2 - v.y) / v.z - v.topOf(at) - h / 2)), all = [...(g?.strokes ?? []).map((s) => s.box as number[]), ...(g?.items ?? []).filter((i) => i.w * i.h < W * v.tall(at) * 0.6).map((i) => [i.x, i.y, i.x + i.w, i.y + i.h])];
    const free = (y: number) => !all.some((b) => b[0] < x + w && b[2] > x && b[1] < y + h + 8 && b[3] > y - 8); for (let d = 0; d < v.tall(at); d += 16) for (const q of [y + d, y - d]) if (q >= top && q <= low && free(q)) return q; return y;
  }
  /** Typed words as a thing, as high as they need. */
  typed(x: number, y: number, w: number, text: string, size = 24): Words { text = text.split("\n").map((l) => { const r = answer(l); return r === null ? l : `${l.trimEnd()} ${r}`; }).join("\n"); const i: Words = { t: "text", x: Math.max(0, Math.min(W - 60, x)), y: Math.max(0, y), w: Math.min(w, W - Math.max(0, x)), h: 0, text, size, up: 1 }, c = ctx(); c.font = fontOf(i); i.h = wrap(text, i.w, (s) => c.measureText(s).width).length * size * 1.25; return i; }
  /** A graph from the calculator: what it draws and from where to where. */
  plotted(given: unknown[]): boolean {
    const s = given.flatMap((g) => [g, (g as any)?.spec]).find((g) => Array.isArray((g as any)?.expressions)) as any; if (!s) return false; const r = [s.xMin, s.xMax, s.yMin, s.yMax].map(Number), f = s.expressions.map(String); if (!f.length || r.some((n) => !Number.isFinite(n))) return false;
    const n = this.here, g: Graph = { t: "graph", x: 250, y: 0, w: 500, h: 380, up: 1, f, range: r as Graph["range"], ...(s.angle === "deg" ? { deg: 1 as const } : {}) }; g.y = this.mid(n, g.h, g.x, g.w); this.made(() => n, null, g); return true;
  }
  words(at: number, text: string) { const i = this.typed(100, 0, 800, text); i.y = this.mid(at, i.h, i.x, i.w); this.put(at, i); this.v.take("lasso"); this.v.toSee(at, i.y, i.h); this.hold(at, i); }
  set2(x: number, y: number, tex: string, size: number): Formula { const m = math(ctx(), tex, size); return { t: "math", x, y, w: m.w, h: m.up + m.low, tex, size, up: 1 }; }
  /** A window with a form; what it makes is held at once. */
  private made(to: () => number, was: Item | null, now: Item) {
    const l = this.v.pages, twin = was && JSON.stringify(was), old = !was || l.some((g) => g.items?.includes(was)) ? was : l.flatMap((g) => g.items ?? []).find((i) => JSON.stringify(i) === twin) ?? null; // pages from outside: the same thing, read again
    const at = old ? l.findIndex((g) => g.items?.includes(old)) : -1, n = at < 0 ? to() : at; if (this.peek) { this.peek.got = { n, list: old && at >= 0 ? this.items(n).map((x) => (x === old ? now : x)) : [...this.items(n), now] }; return; }
    if (old && at >= 0) this.v.edit(() => this.swap(n, old, now)); else this.put(n, now); this.shutSheet(); if (this.going) return; this.v.take("lasso"); this.v.toSee(n, now.y, now.h); this.hold(n, now);
  }
  private foot(box: HTMLElement, state: () => string, go: () => void) { this.owes(state, go); this.form = { state, first: state(), go, out: false }; const b = box.createEl("button", { cls: "bp-row is-on bp-done", text: "Done" }); b.onclick = go; }
  private quiet(e: HTMLElement) { e.onkeydown = (x) => x.stopPropagation(); return e; }
  private formula(n: number, was?: Formula) {
    this.drop(); const to = this.land(n), box = this.sheet("Formula"), i = box.createEl("textarea", { cls: "bp-form", attr: { "aria-label": "Formula", placeholder: "\\frac{a}{b} = \\sqrt{x^2+1}", spellcheck: "false", autocapitalize: "off" } }), c = box.createEl("canvas", { cls: "bp-look" }), size = was?.size ?? 40; i.value = was?.tex ?? ""; this.quiet(i);
    const show = () => { const m = math(ctx(), i.value, 40), k = 2; c.width = Math.max(1, m.w * k); c.height = Math.max(1, (m.up + m.low + 8) * k); const g = c.getContext("2d")!; g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); math(g, i.value, 40).draw(0, m.up + 4); }; i.oninput = show;
    const keys = box.createDiv({ cls: "bp-choices is-many" }); for (const [t, tex] of [["a/b", "\\frac{}{}"], ["√", "\\sqrt{}"], ["x²", "^{}"], ["x₁", "_{}"], ["∑", "\\sum_{}^{}"], ["∫", "\\int_{}^{}"], ["π", "\\pi"], ["α", "\\alpha"], ["Δ", "\\Delta"], ["·", "\\cdot"], ["≤", "\\leq"], ["→", "\\to"]]) { const b = keys.createEl("button", { text: t }); b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => { const s = i.selectionStart; i.setRangeText(tex, s, i.selectionEnd, "end"); const q = tex.indexOf("{}"); if (q >= 0) i.selectionStart = i.selectionEnd = s + q + 1; show(); i.focus(); }; }
    this.foot(box, () => i.value.trim(), () => { const t = i.value.trim(); if (!t) { this.shutSheet(); return; } const f = this.set2(was?.x ?? 0, was?.y ?? 0, t, size); if (!was) { f.x = Math.max(20, (W - f.w) / 2); f.y = this.mid(to(), f.h, f.x, f.w); } else if (was.r) f.r = was.r; if (was?.c) f.c = was.c; this.made(to, was ?? null, f); }); show(); i.focus();
  }
  private graph(n: number, was?: Graph) {
    this.drop(); const to = this.land(n), box = this.sheet("Graph"), i = box.createEl("textarea", { cls: "bp-form", attr: { "aria-label": "Functions, one in a line", placeholder: "sin(x)\nx^2/4", spellcheck: "false", autocapitalize: "off" } }); this.quiet(i); i.value = was?.f.join("\n") ?? "";
    let deg = !!was?.deg; const r = [...(was?.range ?? [-10, 10, -10, 10])], line = box.createDiv({ cls: "bp-range" }); ["x from", "to", "y from", "to"].forEach((t, k) => { const l = line.createEl("label", { text: t }), q = l.createEl("input", { type: "text", attr: { inputmode: "text", "aria-label": (k < 2 ? "x " : "y ") + (k % 2 ? "to" : "from") } }); q.value = String(r[k]); this.quiet(q); q.oninput = () => { r[k] = formula(q.value)?.(0) ?? NaN; show(); }; });
    const c = box.createEl("canvas", { cls: "bp-look" }), say = box.createDiv({ cls: "bp-hint" }), of = (): Graph => ({ t: "graph", x: was?.x ?? 250, y: was?.y ?? 0, w: was?.w ?? 500, h: was?.h ?? 380, up: 1, ...(was?.r ? { r: was.r } : {}), f: i.value.split("\n").map((t) => t.trim()).filter(Boolean), range: r as Graph["range"], ...(deg ? { deg: 1 as const } : {}) });
    const bad = () => { const g = of(), f = g.f.find((t) => !formula(t.replace(/^\s*(?:y|f\(x\))\s*=/i, ""))); return f ? `Not understood: ${f}` : !(r[1] > r[0] && r[3] > r[2]) ? "From must be less than to." : ""; }, show = () => { const g = { ...of(), x: 0, y: 0, w: 500, h: 380 }; c.width = 500; c.height = 380; graph(c.getContext("2d")!, g); say.setText(bad()); }; i.oninput = show; const dg = box.createEl("button", { cls: "bp-row is-switch", text: "Angles in degrees" }), lit = () => { dg.toggleClass("is-on", deg); dg.setAttribute("aria-pressed", String(deg)); }; lit(); dg.onclick = () => { deg = !deg; lit(); show(); };
    this.foot(box, () => JSON.stringify(of()), () => { const g = of(); if (this.going ? !was && !g.f.length : bad()) return; if (!(r[1] > r[0] && r[3] > r[2])) g.range = was?.range ?? [-10, 10, -10, 10]; if (!was) g.y = this.mid(to(), g.h, g.x, g.w); this.made(to, was ?? null, g); }); show(); i.focus();
  }
  private table(n: number, was?: Table) {
    this.drop(); const to = this.land(n), box = this.sheet("Table"), cells = (was?.cells ?? Array.from({ length: 3 }, () => ["", "", ""])).map((r) => [...r]); let head: 1 | undefined = was ? was.head : 1, size = was?.size ?? 22; box.addClass("is-wide"); const g = box.createDiv({ cls: "bp-table" }), line = box.createDiv({ cls: "bp-choices is-many" });
    const draw = () => { g.empty(); g.style.gridTemplateColumns = `repeat(${cells[0].length}, minmax(90px, 1fr))`; cells.forEach((r, y) => r.forEach((t, x) => { const i = g.createEl("input", { type: "text", attr: { "aria-label": `Row ${y + 1}, column ${x + 1}` } }); i.value = t; i.oninput = () => { cells[y][x] = i.value; }; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { if (y === cells.length - 1) { cells.push(cells[0].map(() => "")); draw(); } (g.children[(y + 1) * cells[0].length] as HTMLElement).focus(); } }; i.onpaste = (e) => { const l = e.clipboardData?.getData("text/plain") ?? ""; if (!/\t|\n./.test(l)) return; e.preventDefault(); l.trimEnd().split("\n").forEach((q, a) => { while (cells.length <= y + a) cells.push(cells[0].map(() => "")); q.replace(/\r$/, "").split("\t").forEach((v, b) => { while (cells[0].length <= x + b) cells.forEach((c) => c.push("")); cells[y + a][x + b] = v; }); }); draw(); }; })); }; draw();
    const b = (icon: string, name: string, go: () => void) => { const x = line.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onclick = () => { go(); draw(); }; return x; };
    b("between-horizontal-end", "Row more", () => cells.push(cells[0].map(() => ""))); b("list-x", "Row less", () => { if (cells.length > 1) cells.pop(); }); b("between-vertical-end", "Column more", () => cells.forEach((r) => r.push(""))); b("columns-2", "Column less", () => { if (cells[0].length > 1) cells.forEach((r) => r.pop()); }); b("a-arrow-down", "Smaller", () => { size = Math.max(10, size - 2); }); b("a-arrow-up", "Bigger", () => { size = Math.min(60, size + 2); }); const h = b("table-properties", "First row as heading", () => { head = head ? undefined : 1; h.toggleClass("is-on", !!head); }); h.toggleClass("is-on", !!head);
    this.foot(box, () => JSON.stringify([cells, size, head]), () => { if (this.going && !was && !cells.flat().some((c) => c.trim())) return; const t: Table = { t: "table", x: was?.x ?? 100, y: was?.y ?? 0, w: was?.w ?? Math.min(800, cells[0].length * 200), h: 0, up: 1, ...(was?.r ? { r: was.r } : {}), cells, size, head, ...(was?.cols?.length === cells[0].length ? { cols: was.cols } : {}), ...(was?.rows?.length === cells.length ? { rows: was.rows } : {}) }; t.x = was?.x ?? (W - t.w) / 2; t.h = tallOf(t); if (!was) t.y = this.mid(to(), t.h, t.x, t.w); this.made(to, was ?? null, t); }); (g.firstElementChild as HTMLElement)?.focus();
  }
  /** Shows only a part of a picture. */
  private crop(n: number, i: Photo) {
    const v = this.v, p = v.photo(i.path); if (!p) return; this.drop(); const to = this.land(n), box = this.sheet("Cut to size"), k = Math.min(1, 246 / p.naturalWidth, 420 / p.naturalHeight), w = p.naturalWidth * k, h = p.naturalHeight * k, d = box.createDiv({ cls: "bp-crop" }), c = d.createEl("canvas"), f = d.createDiv({ cls: "bp-crop-on" }), r = [...(i.crop ?? [0, 0, 1, 1])]; c.width = w * 2; c.height = h * 2; c.getContext("2d")!.drawImage(p, 0, 0, c.width, c.height); d.setCssStyles({ width: w + "px", height: h + "px" });
    const show = () => f.setCssStyles({ left: r[0] * w + "px", top: r[1] * h + "px", width: r[2] * w + "px", height: r[3] * h + "px" }); show(); let from: [number, number] | null = null; d.onpointerdown = (e) => { e.preventDefault(); d.setPointerCapture(e.pointerId); const b = d.getBoundingClientRect(); from = [(e.clientX - b.left) / w, (e.clientY - b.top) / h]; }; d.onpointermove = (e) => { if (!from) return; const b = d.getBoundingClientRect(), q = (t: number) => Math.max(0, Math.min(1, t)), x = q((e.clientX - b.left) / w), y = q((e.clientY - b.top) / h); r[0] = Math.min(q(from[0]), x); r[1] = Math.min(q(from[1]), y); r[2] = Math.abs(q(from[0]) - x); r[3] = Math.abs(q(from[1]) - y); show(); }; d.onpointerup = d.onpointercancel = () => { from = null; };
    box.createDiv({ cls: "bp-hint", text: "Pull a box around what should stay. The file itself is not changed." }); const all = box.createEl("button", { cls: "bp-row", text: "The whole picture" }); all.onclick = () => { r.splice(0, 4, 0, 0, 1, 1); show(); };
    this.foot(box, () => r.join(), () => { if (r[2] < 0.03 || r[3] < 0.03) return; const w2 = i.w, full = r[2] > 0.995 && r[3] > 0.995, made: Photo = { ...i, h: (w2 * r[3] * p.naturalHeight) / (r[2] * p.naturalWidth), crop: full ? undefined : (r.map((q) => +q.toFixed(4)) as Photo["crop"]) }; this.made(to, i, made); });
  }
  /** Pictures and PDFs that are in the vault already. */
  private vault(at: number) {
    const v = this.v, to = this.land(at), box = this.sheet("From my files"), q = box.createEl("input", { type: "search", cls: "bp-name", attr: { placeholder: "Search pictures and PDFs", "aria-label": "Search pictures and PDFs" } }), list = box.createDiv(), all = v.app.vault.getFiles().filter((f) => /^(png|jpe?g|gif|webp|svg|pdf)$/i.test(f.extension)).sort((a, b) => b.stat.mtime - a.stat.mtime); this.quiet(q);
    const show = () => { list.empty(); const t = q.value.trim().toLowerCase(), l = all.filter((f) => f.path.toLowerCase().includes(t)); for (const f of l.slice(0, 40)) { const b = list.createEl("button", { cls: "bp-row" }); setIcon(b.createSpan(), f.extension === "pdf" ? "file-text" : "image"); b.createSpan({ text: f.basename }); b.onclick = () => { this.shutSheet(); void (f.extension === "pdf" ? this.pdfPages(to(), f) : this.ratio(f).then((k) => this.show(to(), f.path, k))).catch((e: Error) => new Notice(e.message, 8000)); }; } if (!l.length) list.createDiv({ cls: "bp-hint", text: "Nothing found." }); }; q.oninput = show; show();
  }

  // ---- templates: pages or notebooks to start from, in a folder of their own ----
  private temps = "Templates";
  async template(n: number | null) { this.drop(); const v = this.v, a = v.app, pages = n === null ? v.pages : [v.pages[n]], name = (n === null ? v.file?.basename : v.pages[n].name || `${v.file?.basename}, page ${n + 1}`) ?? "Template"; if (!a.vault.getFolderByPath(this.temps)) await a.vault.createFolder(this.temps); let at = `${this.temps}/${name.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim()}.basepen`; for (let k = 2; a.vault.getAbstractFileByPath(at); k++) at = at.replace(/(?: \d+)?\.basepen$/, ` ${k}.basepen`);
    await a.vault.create(at, write({ pages: pages.map((g) => ({ ...g, id: undefined, recs: undefined, paper: g.paper ?? v.paperNow, ...(g.pdf && !g.from ? { from: v.pdf } : {}) })), layers: v.layers, paper: v.paperNow, set: v.set })); new Notice("Kept. You find it under Add, Template."); }
  private templates(at: number) {
    const v = this.v, to = this.land(at), box = this.sheet("Templates"), all = v.app.vault.getFiles().filter((f) => f.extension === "basepen" && f.path.split("/").slice(0, -1).includes(this.temps)); if (!all.length) box.createDiv({ cls: "bp-hint", text: "Nothing here yet." });
    for (const f of all) { const b = box.createEl("button", { cls: "bp-row", text: f.basename }); b.onclick = () => { this.shutSheet(); void v.app.vault.read(f).then((t) => { const at = to(), d = read(t), low = v.layers[0].id, had = new Set(v.layers.map((l) => l.id)), l = d.pages.map((g) => ({ ...g, strokes: g.strokes.map((s) => (had.has(s.l ?? 0) ? s : { ...s, l: low || undefined, text: undefined })) })); this.drop(); const empty = v.pages.every((g) => !g.strokes.length && !g.items?.length && !g.pdf); v.edit(() => { if (empty) { v.pages.splice(0, v.pages.length, ...l); v.set = d.set ?? {}; } else v.pages.splice(at + 1, 0, ...l); }); v.goTo(empty ? 1 : at + 2); }).catch((e: Error) => new Notice(`This template could not be used: ${e.message}`, 8000)); }; }
    const k = box.createEl("button", { cls: "bp-row", text: "Keep this page as a template" }); k.onclick = () => { this.shutSheet(); void this.template(to()); }; const w = box.createEl("button", { cls: "bp-row", text: "Keep the whole notebook as a template" }); w.onclick = () => { this.shutSheet(); void this.template(null); };
  }
  /** What holds for the whole notebook. */
  private book() {
    const v = this.v, f = v.file, box = this.sheet("This notebook"), set = (k: "nums" | "tight" | "lock" | "side") => { this.drop(); v.set = { ...v.set, [k]: v.set[k] ? undefined : 1 }; const at = v.pageNow; v.newLook(); if (k === "side") v.goTo(at); this.book(); }, row = (t: string, k: "nums" | "tight" | "lock" | "side") => { const b = box.createEl("button", { cls: "bp-row is-switch", text: t, attr: { "aria-pressed": String(!!v.set[k]) } }); b.toggleClass("is-on", !!v.set[k]); b.onclick = () => set(k); };
    row("Page numbers", "nums"); const old = box.createEl("button", { cls: "bp-row", text: "Earlier versions" }); old.onclick = () => void this.earlier(); row("One page at a time, swipe sideways", "side"); row("No gap between pages", "tight"); row("Only for reading", "lock"); const i = box.createEl("input", { type: "text", cls: "bp-name", attr: { placeholder: "Line at the top: {title}, {page}, {pages}", "aria-label": "Line at the top of each page" } }); this.quiet(i); i.value = v.set.head ?? ""; i.onchange = this.owes(() => i.value.trim(), () => { if (v.file !== f) return; v.set = { ...v.set, head: i.value.trim() || undefined }; v.newLook(); });
  }
  /** What this device kept of the notebook. A tapped one is looked at first. */
  private async earlier() {
    const v = this.v, f = v.file; let bad = false; const box = this.sheet("Earlier versions"), hint = box.createDiv({ cls: "bp-hint", text: "Looking for earlier versions…" }), l = f ? await kept(f.path).catch((e) => { console.error("Base Pen: earlier versions", e); bad = true; return []; }) : []; if (!box.isConnected) return; hint.setText(bad ? "The earlier versions could not be read on this device now. Try again after Obsidian was closed and opened." : l.length ? "Kept on this device only. Tap one to look at its pages, this notebook stays." : "Nothing kept yet. While you write, a version is kept every ten minutes on this device.");
    for (const q of l) { const b = box.createEl("button", { cls: "bp-row" }); b.createSpan({ text: new Date(q.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) }); b.onclick = () => void this.look(f!, q.k, b.textContent!); }
  }
  /** The pages of an earlier version, as pictures. Looking changes nothing. */
  private async look(f: TFile, k: IDBValidKey, when: string) {
    const v = this.v; if (v.file !== f) return; const box = this.sheet(when), copy = box.createEl("button", { cls: "bp-row", text: "Open as a copy" }), hint = box.createDiv({ cls: "bp-hint", text: "Looking at its pages…" }); copy.onclick = () => { this.shutSheet(); void this.copyOf(f, k).catch((e: Error) => new Notice(`This version could not be opened: ${e.message}`, 9000)); };
    let d: Doc; try { const text = await version(k); if (v.file !== f || !box.isConnected) return; if (text === null) throw new Error("newer ones took its place"); d = read(text); } catch (e) { if (v.file === f) hint.setText(`This version could not be shown: ${(e as Error).message}`); return; }
    hint.setText("Bring back adds a page after the one you are on. Nothing is replaced."); let turn: Promise<unknown> = Promise.resolve(); const here = () => v.file === f && box.isConnected;
    const show = async (c: HTMLElement, n: number) => { if (!here() || v.opening) return; const g = d.pages[n], from = g.from ?? d.pdf; if (!holds(v.whole, { ...d, pages: [g] }) || (g.pdf && !v.pages.some((q) => q.pdf === g.pdf && (q.from ?? v.pdf) === from))) c.querySelector(".bp-more-now")!.setText("Has more than now"); const src = await thumb(v.app, d, n + 1); if (src && here()) c.querySelector(".bp-thumb-pic")!.createEl("img", { attr: { src, alt: "" } }); };
    const eyes = (this.seen = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { eyes.unobserve(e.target); const c = e.target as HTMLElement; turn = turn.then(() => show(c, +c.dataset.n!)).catch((x) => console.error("Base Pen: a picture of an earlier page", x)); } }, { root: box, rootMargin: "300px" }));
    d.pages.forEach((g, n) => { const c = box.createDiv({ cls: "bp-thumb", attr: { "data-n": String(n) } }); c.createDiv({ cls: "bp-thumb-pic", attr: { role: "img", "aria-label": `Page ${n + 1}` } }).style.aspectRatio = `${W} / ${g.h ?? H}`; const foot = c.createDiv({ cls: "bp-thumb-foot" }); foot.createSpan({ text: g.name ? `${n + 1} · ${g.name}` : String(n + 1) }); foot.createSpan({ cls: "bp-more-now" }); foot.createEl("button", { text: "Bring back" }).onclick = () => this.bringBack(f, d, g); eyes.observe(c); });
  }
  /** One earlier page as a new page after this one, with the layers it needs. One step back takes it away. */
  private bringBack(f: TFile, d: Doc, g: Page) {
    const v = this.v; if (v.file !== f) return; const made: Page = { ...g, id: undefined, recs: undefined, strokes: [...g.strokes], ...(g.items ? { items: g.items.map((i) => ({ ...i })) } : {}), ...(g.pdf ? { from: g.from ?? d.pdf } : { paper: g.paper ?? d.paper }) }, was = v.pages.length, at = this.here;
    v.edit(() => { const need = [...new Set(g.strokes.map((s) => s.l ?? 0))].filter((id) => !v.layers.some((l) => l.id === id)); if (need.length) v.layers = [...v.layers, ...need.map((id) => d.layers.find((l) => l.id === id) ?? { id, name: "Layer" })]; v.pages.splice(at + 1, 0, made); }); if (v.pages.length === was) return; this.shutSheet(); v.goTo(at + 2); new Notice(`It is page ${at + 2} now. Undo takes it away.`);
  }
  private async copyOf(f: TFile, k: IDBValidKey) {
    const a = this.v.app, text = await version(k); if (text === null) throw new Error("newer ones took its place"); const up = f.parent && f.parent.path !== "/" ? f.parent.path + "/" : ""; let at = `${up}${f.basename} (earlier).basepen`; for (let n = 2; a.vault.getAbstractFileByPath(at); n++) at = `${up}${f.basename} (earlier ${n}).basepen`; await a.workspace.getLeaf(false).openFile(await a.vault.create(at, text));
  }
  shortcuts() { const box = this.sheet("Keys"); for (const [k, t] of [["P, H, E", "Pen, highlighter, eraser"], ["V, T, S", "Lasso, text box, shapes"], ["L, M", "Laser pointer, move the page"], ["1 to 8", "My pens"], ["Ctrl or ⌘ Z", "Undo, with Shift redo"], ["Ctrl or ⌘ A", "Take all of the page"], ["Ctrl or ⌘ C, X, V", "Copy, cut, paste"], ["Delete", "Delete what is held"], ["Ctrl or ⌘ F", "Find"], ["Ctrl or ⌘ + − 0", "Zoom, fit"], ["Page up, down", "Turn pages"]]) { const d = box.createDiv({ cls: "bp-key" }); d.createEl("b", { text: k }); d.createSpan({ text: t }); } }

  // Stickers are pictures in a folder of their own.
  private dir = "Stickers";
  /** What the lasso holds, as a picture without paper. */
  async sticker(c: HTMLCanvasElement) { const a = this.v.app, b = await blob(c, "image/png").catch(() => null); if (!b) return; if (!a.vault.getFolderByPath(this.dir)) await a.vault.createFolder(this.dir); let n = `${this.dir}/Sticker.png`; for (let k = 2; a.vault.getAbstractFileByPath(n); k++) n = `${this.dir}/Sticker ${k}.png`; await a.vault.createBinary(n, await b.arrayBuffer()); new Notice("Kept under More, Stickers."); }
  private async keep(i: Photo) { const a = this.v.app, f = a.vault.getFileByPath(i.path); if (!f) return; if (f.path.startsWith(this.dir + "/")) { new Notice("It is a sticker already."); return; } if (!a.vault.getFolderByPath(this.dir)) await a.vault.createFolder(this.dir); let n = `${this.dir}/${f.name}`; for (let k = 2; a.vault.getAbstractFileByPath(n); k++) n = `${this.dir}/${f.basename} ${k}.${f.extension}`; await a.vault.copy(f, n); new Notice("Kept under More, Stickers."); }
  stickers() {
    const v = this.v, to = this.land(this.here), box = this.sheet("Stickers"), all = v.app.vault.getFiles().filter((f) => /^(png|jpe?g|gif|webp|svg)$/i.test(f.extension) && f.path.split("/").includes("Stickers")), g = box.createDiv({ cls: "bp-stick" });
    for (const f of all) { const b = g.createEl("button", { attr: { "aria-label": f.basename } }); b.createEl("img", { attr: { src: v.app.vault.getResourcePath(f), alt: "" } }); b.onclick = () => { this.shutSheet(); void this.ratio(f).then((k) => this.show(to(), f.path, k, 180)).catch((e: Error) => new Notice(e.message)); }; }
    if (!all.length) box.createDiv({ cls: "bp-hint", text: "Nothing here yet. Hold a picture on a page and tap Keep as a sticker, or add one:" }); const add = box.createEl("button", { cls: "bp-row", text: "Add a picture as a sticker" });
    add.onclick = () => this.choose("image/*", async (f) => { const a = v.app; if (!a.vault.getFolderByPath(this.dir)) await a.vault.createFolder(this.dir); let n = `${this.dir}/${f.name}`; for (let k = 2; a.vault.getAbstractFileByPath(n); k++) n = `${this.dir}/${k} ${f.name}`; await a.vault.createBinary(n, await f.arrayBuffer()); this.stickers(); });
  }
  private card: HTMLElement | null = null;
  private shutSheet() { if (this.peek) return; const out = this.form?.out; this.form = null; this.ends = null; this.seen?.disconnect(); this.card?.remove(); this.card = null; if (out) this.v.changed(); }
  private sheet(title: string) { this.shutSheet(); this.v.shut(); const c = (this.card = this.v.contentEl.createDiv({ cls: "bp-menu bp-sheet" })), h = c.createDiv({ cls: "bp-sheet-head" }); h.createDiv({ cls: "bp-menu-title", text: title }); const x = h.createEl("button", { attr: { "aria-label": "Close" } }); setIcon(x, "x"); x.onclick = () => this.shutSheet(); return c; }

  // ---- rows under More ----
  rows(): Row[] { const g = this.v.pages[this.here]; return [["Find", "search", () => this.find()], ["Cover tape", "bandage", () => { this.v.take("tape"); this.v.open2("tape"); }], ["Laser pointer", "wand", () => this.v.take("laser")], ["Move the page", "hand", () => this.v.take("hand")], [this.ruler ? "Put the ruler away" : "Ruler", "ruler", () => this.rule()], ["Stickers", "sticker", () => this.stickers()], ["Scan paper", "scan-line", () => this.scan()], [g?.star ? "Remove bookmark" : "Bookmark this page", "bookmark", () => this.star(this.here)], [g?.frame ? "Take the margin away" : "Room beside the page", "panel-right-dashed", () => this.margin("side")], ...(g?.frame ? [] : [["Room below the page", "panel-bottom-dashed", () => this.margin("low")] as Row]), ...this.extra(), ["This notebook", "notebook", () => this.book()], ...(around_.link ? [["Copy a link to this page", "link", () => void navigator.clipboard.writeText(around_.link!(this.v, this.here + 1)).then(() => new Notice("Link copied."), () => new Notice("Copying is not allowed here."))] as Row] : []), ["Export", "file-output", () => this.export()], ["Keys", "keyboard", () => this.shortcuts()]]; }
  /** Rows the plugin adds here. */
  extra: () => Row[] = () => [];
  star(n: number) { this.v.edit(() => { const g = this.v.pages[n]; if (g.star) delete g.star; else g.star = 1; }); }
  /** Room to write beside or below: the page gets smaller, or longer, and all that is on it goes along. */
  margin(where: "side" | "low") {
    const v = this.v, n = this.here, g = v.pages[n], h = v.tall(n), size = (k: number) => { g.strokes = g.strokes.map((s) => shift(s, (x, y) => [x * k, y * k], k)); g.items = g.items?.map((i) => { const j = placed(i, i.x * k, i.y * k, k); changed(i, j); return j; }); };
    if (g.frame) { const f = g.frame, k = f[2] / W; if (f[0] || f[1] || g.strokes.some((s) => s.p.some((v, i) => i % 3 < 2 && v > f[2 + (i % 3)])) || g.items?.some((i) => i.x + i.w > f[2] + 0.5 || i.y + i.h > f[3] + 0.5)) { new Notice("Something is written in the margin. Move or erase it first."); return; } v.edit(() => { if (k < 1) size(1 / k); g.h = Math.round(f[3] / k); delete g.frame; }); return; }
    v.edit(() => { if (where === "low") { g.frame = [0, 0, W, h]; g.h = h + 420; } else { const k = 0.7; size(k); g.h = Math.round(h * k); g.frame = [0, 0, W * k, h * k]; } }); v.goTo(n + 1);
  }

  // ---- sound and ink together ----
  /** Lines remember when they were written while this is on. */
  recording = false; private play: { at: number; len: number; now: number; audio: HTMLAudioElement } | null = null;
  recorded(path: string, at: number, len: number, n = this.here) { this.v.edit(() => { const g = this.v.pages[n]; g.recs = [...(g.recs ?? []), { path, at, len }]; }); }
  /** Written later than the sound has come. */
  later(t: number) { const p = this.play; return !!p && t > p.at + p.now && t <= p.at + p.len + 1; }
  /** Ink of a recording comes back as it plays. Tap a line to hear what was said then. */
  follows(path: string, audio: HTMLAudioElement) {
    const v = this.v, rec = v.pages.flatMap((g) => g.recs ?? []).find((r) => r.path === path); if (!rec) return; const all = () => v.pages.flatMap((g, n) => g.strokes.filter((s) => s.t && s.t >= rec.at && s.t <= rec.at + rec.len + 1).map((s) => ({ s, n })));
    const show = (now: number | null) => { const p = this.play, was = p?.audio === audio ? p.now : now === null ? null : Infinity; if (was === null) return; this.play = now === null ? null : { at: rec.at, len: rec.len, now, audio }; const a = Math.min(was, now ?? Infinity) + rec.at, b = Math.max(was, now ?? Infinity) + rec.at, by = new Map<number, Stroke[]>(); for (const { s, n } of all()) if (s.t! > a && s.t! <= b) by.set(n, [...(by.get(n) ?? []), s]); for (const [n, l] of by) v.redo(n, around(l)); if (by.size) { v.paint(true); const [n, l] = [...by.entries()].pop()!; if (now !== null && was !== Infinity && now > was && n !== v.pageNow - 1) v.goTo(n + 1); void l; } };
    audio.addEventListener("play", () => show(audio.currentTime)); audio.addEventListener("timeupdate", () => { if (this.play?.audio === audio) show(audio.currentTime); }); audio.addEventListener("ended", () => show(null)); audio.addEventListener("pause", () => { if (audio.ended || !audio.isConnected) show(null); });
  }
  silent() { if (!this.play) return; this.play = null; for (const n of this.v.cache.keys()) this.v.redo(n, [0, 0, W, this.v.tall(n)]); this.v.paint(true); }
  /** While it plays: a tap on a line goes to its moment. */
  private seek(n: number, x: number, y: number) { const p = this.play; if (!p) return false; const s = this.v.pages[n].strokes.find((s) => s.t && s.t >= p.at && s.t <= p.at + p.len + 1 && touches(s, x, y, x, y, 14)); if (!s) return false; p.audio.currentTime = Math.max(0, s.t! - p.at - 0.5); return true; }

  // ---- ruler ----
  /** Lines that start beside it run along its edge. */
  private rule() {
    if (this.ruler) { this.ruler.remove(); this.ruler = null; this.v.guide = null; return; }
    const v = this.v, el = (this.ruler = v.box.createDiv({ cls: "bp-ruler" })), turn = el.createDiv({ cls: "bp-ruler-turn", attr: { "aria-label": "Turn" } }), say = el.createSpan(), L = Math.min(620, v.vw * 0.8), T = 64; let cx = v.vw / 2, cy = v.vh / 2, a = 0, edge: 1 | -1 | 0 = 0;
    const draw = () => { el.setCssStyles({ width: L + "px", height: T + "px", transform: `translate(${cx - L / 2}px,${cy - T / 2}px) rotate(${a}rad)` }); say.setText(`${Math.round((((-a * 180) / Math.PI) % 180 + 180) % 180)}°`); }; let on: { id: number; x: number; y: number; turn: boolean } | null = null;
    el.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); on = { id: e.pointerId, x: e.clientX, y: e.clientY, turn: e.target === turn }; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } };
    el.onpointermove = (e) => { if (on?.id !== e.pointerId) return; if (on.turn) { a = Math.atan2(e.clientY - v.top - cy, e.clientX - v.left - cx); const q = Math.PI / 12, r = Math.round(a / q) * q; if (Math.abs(a - r) < 0.025) a = r; } else { cx += e.clientX - on.x; cy += e.clientY - on.y; } on.x = e.clientX; on.y = e.clientY; draw(); }; el.onpointerup = el.onpointercancel = () => { on = null; };
    for (const t of ["touchstart", "touchmove"]) el.addEventListener(t, v.quiet, { passive: false }); let page = 0;
    v.guide = (x, y, first) => { if (first) page = v.pageAt(y); const top = v.topOf(v.on), sx = v.x + x * v.z, sy = v.y + (top + y) * v.z, c = Math.cos(a), s = Math.sin(a), along = (sx - cx) * c + (sy - cy) * s, off = -(sx - cx) * s + (sy - cy) * c; if (first) edge = Math.abs(along) < L / 2 + 10 && Math.abs(Math.abs(off) - T / 2) < FAR ? (off > 0 ? 1 : -1) : 0; if (!edge) return [x, y]; void page; const o = edge * (T / 2 + 2), l = Math.max(-L / 2, Math.min(L / 2, along)), X = cx + l * c - o * s, Y = cy + l * s + o * c; return [(X - v.x) / v.z, (Y - v.y) / v.z - top]; }; draw();
  }

  // ---- pages ----
  changed() { if (this.drawer) this.fillStrip(); }
  get stripOpen() { return !!this.drawer; }
  strip(large = false) { if (this.drawer && !(large && !this.large)) { this.drawer.remove(); this.drawer = null; this.watch?.disconnect(); return; } this.drawer?.remove(); this.large = large; this.v.shut(); this.drawer = this.v.contentEl.createDiv({ cls: "bp-strip" + (large ? " is-large" : "") }); this.fillStrip(); }
  private mark() { this.drawer?.querySelectorAll<HTMLElement>(".bp-thumb").forEach((e) => e.toggleClass("is-on", +e.dataset.n! === this.v.pageNow)); }
  private fillStrip() {
    const v = this.v, d = this.drawer!, was = d.scrollTop; d.empty(); this.watch?.disconnect(); const w = this.watch = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { w.unobserve(e.target); void this.small(e.target as HTMLElement); } }, { root: d, rootMargin: "300px" });
    v.pages.forEach((g, k) => { const c = d.createDiv({ cls: "bp-thumb", attr: { "data-n": String(k + 1) } }), b = c.createEl("button", { cls: "bp-thumb-pic", attr: { "aria-label": `Page ${k + 1}` } }); b.style.aspectRatio = `${W} / ${v.tall(k)}`; b.onclick = () => { v.goTo(k + 1); if (this.large) this.strip(); }; const f = c.createDiv({ cls: "bp-thumb-foot" }); f.createSpan({ text: g.name ? `${k + 1} · ${g.name}` : String(k + 1) }); if (g.star) setIcon(f.createSpan(), "bookmark"); const m = f.createEl("button", { attr: { "aria-label": `Page ${k + 1}, more` } }); setIcon(m, "ellipsis"); m.onclick = () => this.pageMenu(k); w.observe(b); });
    d.scrollTop = was; this.mark(); if (!was) d.querySelector(".is-on")?.scrollIntoView({ block: "center" });
  }
  private async small(b: HTMLElement) { const n = +(b.parentElement!.dataset.n!) - 1, v = this.v, g = v.pages[n]; if (!g) return; const cv = await this.image(n, this.large ? 420 : 220).catch(() => null); if (cv && b.isConnected) { b.empty(); b.append(cv); } }
  private pageMenu(k: number) {
    const v = this.v, at = this.spot(k), box = this.sheet(`Page ${k + 1}`), r = (t: string, i: string, go: (n: number) => void, off = false) => { const x = box.createEl("button", { cls: "bp-row" }); setIcon(x.createSpan(), i); x.createSpan({ text: t }); (x as HTMLButtonElement).disabled = off; x.onclick = () => { this.shutSheet(); const n = at(); if (n < 0) new Notice("This page changed meanwhile. Open its menu again."); else go(n); }; }, g = v.pages[k];
    const name = box.createEl("input", { type: "text", cls: "bp-name", attr: { placeholder: "Name of this page", "aria-label": "Name of this page" } }); name.value = g.name ?? ""; name.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") name.blur(); }; name.onchange = this.owes(() => name.value.trim(), () => { const n = at(); if (n >= 0) v.edit(() => { const q = v.pages[n]; if (name.value.trim()) q.name = name.value.trim(); else delete q.name; }); });
    r(g.star ? "Remove bookmark" : "Bookmark", "bookmark", (n) => this.star(n)); r("Duplicate", "copy", (n) => v.edit(() => v.pages.splice(n + 1, 0, { ...v.pages[n], id: undefined, strokes: [...v.pages[n].strokes] }))); r("Keep as a template", "layout-template", (n) => void this.template(n)); r("New page after it", "file-plus", (n) => this.page(n, { strokes: [], ...(g.paper ? { paper: g.paper } : {}) }));
    const move = (n: number, by: number) => v.edit(() => { const [x] = v.pages.splice(n, 1); v.pages.splice(Math.max(0, n + by), 0, x); }); r("Move up", "arrow-up", (n) => move(n, -1), k === 0); r("Move down", "arrow-down", (n) => move(n, 1), k === v.pages.length - 1);
    r("Delete", "trash-2", (n) => { v.edit(() => v.pages.splice(n, 1)); new Notice(`Page ${n + 1} is deleted. Undo brings it back.`, 5000); });
  }
  /** A page as a picture, with its PDF. */
  async image(n: number, width: number, bare = false): Promise<HTMLCanvasElement> {
    const v = this.v, g = v.pages[n], h = v.tall(n), k = width / W, cv = createEl("canvas"); cv.width = width; cv.height = Math.round(h * k); const c = cv.getContext("2d", { alpha: false })!;
    for (const i of g.items ?? []) if (i.t === "pic" && !v.photo(i.path)) for (let t = 0; t < 40 && !v.photo(i.path) && v.app.vault.getFileByPath(i.path); t++) await sleep(50);
    c.setTransform(k, 0, 0, k, 0, 0); let under: ((c: CanvasRenderingContext2D) => void) | undefined;
    if (g.pdf) { let b = v.backOf(g); for (let t = 0; t < 60 && !b; t++) { await sleep(50); b = v.backOf(g); } if (b) { const pic = await b.shot(g.pdf, k * v.frameOf(n)[2]); under = (c) => { const f = v.frameOf(n), s = Math.min(f[2] / pic.width, f[3] / pic.height); c.drawImage(pic, f[0] + (f[2] - pic.width * s) / 2, f[1] + (f[3] - pic.height * s) / 2, pic.width * s, pic.height * s); }; } }
    const w = this.inWork, had = g.items; if (w && v.pages[w.n] === g) g.items = w.list; v.bare = bare; try { v.draw(c, n, [0, 0, W, h], false, under); } finally { v.bare = false; g.items = had; } return cv; // text that is open is on the page too
  }

  // ---- find ----
  /** Typed words, words of the PDF, and handwriting that was read. */
  find(first = "") {
    this.finder?.remove(); const v = this.v, d = (this.finder = v.contentEl.createDiv({ cls: "bp-find" })), i = d.createEl("input", { type: "search", attr: { placeholder: "Find in this notebook", "aria-label": "Find in this notebook" } }), say = d.createSpan(), b = (icon: string, name: string, go: () => void) => { const x = d.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onclick = go; };
    let hits: number[] = [], at = -1, turn = 0; const go = (by: number) => { if (!hits.length) return; at = (at + by + hits.length) % hits.length; v.goTo(hits[at] + 1); say.setText(`Page ${hits[at] + 1}, ${at + 1} of ${hits.length}`); };
    const run = async () => { const q = i.value.trim().toLowerCase(), me = ++turn; hits = []; at = -1; say.setText(""); if (!q) return; for (let n = 0; n < v.pages.length; n++) { const g = v.pages[n]; let t = [g.name, g.read, ...(g.items ?? []).map((x) => ("text" in x ? x.text : x.t === "table" ? x.cells.flat().join(" ") : ""))].join("\n"); if (g.pdf) { const b = v.backOf(g); if (b) t += "\n" + (await b.words(g.pdf)); } if (me !== turn) return; if (t.toLowerCase().includes(q)) hits.push(n); if (n % 20 === 19) say.setText(`Looking, page ${n + 1}`); } if (hits.length) go(1); else say.setText("Not found"); };
    let wait = 0; i.oninput = () => { window.clearTimeout(wait); wait = window.setTimeout(() => void run(), 250); }; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") go(e.shiftKey ? -1 : 1); if (e.key === "Escape") { d.remove(); this.finder = null; } };
    b("chevron-up", "Before", () => go(-1)); b("chevron-down", "Next", () => go(1)); b("x", "Close", () => { d.remove(); this.finder = null; }); i.focus(); if (first) { i.value = first; void run(); }
  }

  // ---- out ----
  private last = { kind: "pdf" as "pdf" | "png" | "jpg", bare: false };
  private export() {
    const v = this.v, box = this.sheet("Export"), n = v.pages.length, l = this.last; let which = "all"; const line = (list: [string, string][], now: () => string, set: (k: string) => void) => { const d = box.createDiv({ cls: "bp-choices is-words" }), all: [string, HTMLElement][] = list.map(([k, t]) => { const b = d.createEl("button", { text: t }); b.onclick = () => { set(k); lit(); }; return [k, b]; }), lit = () => { for (const [k, b] of all) { b.toggleClass("is-on", k === now()); b.setAttribute("aria-pressed", String(k === now())); } }; lit(); return lit; };
    line([["pdf", "PDF"], ["png", "PNG"], ["jpg", "JPG"]], () => l.kind, (k) => { l.kind = k as "pdf"; }); const lit = line([["all", "All pages"], ["this", "This page"], ["some", "Some"]], () => which, (k) => { which = k; i.toggle(k === "some"); if (k === "some") i.focus(); }); void lit; const i = box.createEl("input", { type: "text", cls: "bp-name", attr: { placeholder: `1-3, 5 (of ${n})`, "aria-label": "Which pages" } }); this.quiet(i); i.hide();
    const p = box.createEl("button", { cls: "bp-row is-switch", text: "Without the lines of the paper" }), on = () => { p.toggleClass("is-on", l.bare); p.setAttribute("aria-pressed", String(l.bare)); }; on(); p.onclick = () => { l.bare = !l.bare; on(); };
    const go = box.createEl("button", { cls: "bp-row is-on bp-done", text: "Export" }); go.onclick = () => { const pick = which === "all" ? undefined : which === "this" ? [this.here] : pagesIn(i.value, n); if (pick && !pick.length) { new Notice("Type the pages, for example 1-3, 5."); return; } this.shutSheet(); void this.out(l.kind, pick, l.bare); };
  }
  async out(kind: "pdf" | "png" | "jpg", pick?: number[], bare = false) {
    this.drop(); const v = this.v, f = v.file; if (!f) return; const note = new Notice("Making it …", 0);
    try {
      const last = v.pages.length - 1, all = pick ?? v.pages.map((_, n) => n).filter((n) => n < last || n === 0 || v.pages[n].strokes.length || v.pages[n].items?.length || v.pages[n].pdf); const jpg: { data: Uint8Array; w: number; h: number; tall: number }[] = [];
      const up = v.app.fileManager.getNewFileParent(f.path), dir = up && up.path !== "/" ? up.path + "/" : "", keep = async (base: string, data: ArrayBuffer) => { let at = `${dir}${base}.${kind}`; for (let k = 2; v.app.vault.getAbstractFileByPath(at); k++) at = `${dir}${base} ${k}.${kind}`; return v.app.vault.createBinary(at, data); }, mime = kind === "pdf" ? "application/pdf" : kind === "png" ? "image/png" : "image/jpeg", done: TFile[] = [], files: File[] = [];
      for (const [k, n] of all.entries()) { note.setMessage(`Page ${k + 1} of ${all.length}`); const c = await this.image(n, kind === "pdf" ? 1800 : 2000, bare); if (kind !== "pdf") { const data = await (await blob(c, mime)).arrayBuffer(), made = await keep(`${f.basename}, page ${n + 1}`, data); done.push(made); files.push(new File([data], made.name, { type: mime })); c.width = 0; await sleep(0); continue; } jpg.push({ data: new Uint8Array(await (await blob(c, "image/jpeg")).arrayBuffer()), w: c.width, h: c.height, tall: v.tall(n) / W }); c.width = 0; await sleep(0); }
      if (kind === "pdf") { const data = pdfOf(jpg), made = await keep(f.basename + (pick ? `, page ${pick.map((n) => n + 1).join(" ").slice(0, 40)}` : ""), data); done.push(made); files.push(new File([data], made.name, { type: mime })); }
      note.hide(); const nav = navigator as any; new Notice(done.length === 1 ? `Saved as ${done[0].path}` : `Saved ${done.length} pictures in ${dir || "the vault"}`, 6000); if (document.body.hasClass("is-mobile") && nav.canShare?.({ files })) await nav.share({ files }).catch(() => {}); return done[0];
    } catch (e) { note.hide(); new Notice(`Not exported: ${(e as Error).message}`, 9000); }
  }
}
const fontOf = (i: Words) => `${i.italic ? "italic " : ""}${i.bold ? "700 " : ""}${i.size}px ${FONTS[i.font ?? "sans"] ?? `"${i.font}", ${FONTS.sans}`}`, tallOf = (t: Table) => rowsOf(t, wrap, ctx()).reduce((a, b) => a + b, 0);
/** "1-3, 5" as page places. */
export const pagesIn = (t: string, n: number) => [...new Set(t.split(/[,;\s]+/).flatMap((q) => { const m = /^(\d+)(?:-(\d+))?$/.exec(q); if (!m) return []; const a = +m[1], b = +(m[2] ?? a); return Array.from({ length: Math.max(0, Math.min(b, n) - a + 1) }, (_, i) => a + i - 1); }))].filter((k) => k >= 0 && k < n);
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const blob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((r, no) => c.toBlob((b) => (b ? r(b) : no(new Error("the picture is too big for this device"))), type, 0.88));
/** Paper turns white, ink stays dark: each spot is measured against the light around it. */
function clean(g: CanvasRenderingContext2D, w: number, h: number) {
  const d = g.getImageData(0, 0, w, h), p = d.data, S = 32, gw = Math.ceil(w / S), gh = Math.ceil(h / S), top = new Float32Array(gw * gh); for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, l = Math.max(p[i], p[i + 1], p[i + 2]), k = ((y / S) | 0) * gw + ((x / S) | 0); if (l > top[k]) top[k] = l; }
  const T = top.slice(); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < gw && Y < gh) { s += T[Y * gw + X]; n++; } } top[y * gw + x] = Math.max(60, s / n); }
  for (let y = 0; y < h; y++) { const fy = Math.min(gh - 1, Math.max(0, y / S - 0.5)), y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), v = fy - y0; for (let x = 0; x < w; x++) { const fx = Math.min(gw - 1, Math.max(0, x / S - 0.5)), x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), u = fx - x0, l = (top[y0 * gw + x0] * (1 - u) + top[y0 * gw + x1] * u) * (1 - v) + (top[y1 * gw + x0] * (1 - u) + top[y1 * gw + x1] * u) * v, i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const q = p[i + c] / l; p[i + c] = q > 0.85 ? 255 : 255 * Math.pow(q / 0.85, 1.4); } } }
  g.putImageData(d, 0, 0);
}

/** The words a pulled box touches, line by line, each line as one piece. */
export function cover(words: number[][], x: number, y: number, u: number, d: number): number[][] {
  const flat = d - y < 12, mid = (y + d) / 2, in_ = words.filter((w) => w[2] > x + 2 && w[0] < u - 2 && (flat ? mid > w[1] - 4 && mid < w[3] + 4 : (w[1] + w[3]) / 2 > y && (w[1] + w[3]) / 2 < d)), out: number[][] = [];
  for (const w of [...in_].sort((a, b) => a[1] - b[1] || a[0] - b[0])) { const r = out.find((q) => Math.min(q[3], w[3]) - Math.max(q[1], w[1]) > (w[3] - w[1]) * 0.5); if (r) { r[0] = Math.min(r[0], w[0]); r[1] = Math.min(r[1], w[1]); r[2] = Math.max(r[2], w[2]); r[3] = Math.max(r[3], w[3]); } else out.push([...w]); }
  return flat ? out.slice(0, 1) : out;
}
