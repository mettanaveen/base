import { Notice, Platform, TextFileView, setIcon } from "obsidian";
import { type Box, GAP, H, INK, type Layer, type Page, type Paper, type Stroke, W, YELLOW, around, band, count, cut, empty, even, expect, fresh, inside, pen, pieces, put, read, shape, sheet, shift, tail, touches, whole, write } from "./ink";
import { Back } from "./pdf";
import { item } from "./items";

export const VIEW = "base-pen-test";
/** What the pages held before and after. The strokes themselves never change, so this costs next to nothing. */
type Step = { page: number; a: Stroke[]; b: Stroke[]; layers?: [Layer[], Layer[]] }[];
type Tool = "pen" | "marker" | "eraser" | "part" | "lasso";
interface Cache { cv: HTMLCanvasElement; scale: number }
const MOST = 10.5e6; // pixels in one page picture; iPadOS refuses canvases above 16.7 million
const ERASER = 9;
const INKS: [string, string][] = [["Black", INK], ["Grey", "#8a8a8a"], ["Blue", "#1f4fd8"], ["Red", "#c8281e"], ["Green", "#1d7a3a"]], MARKS: [string, string][] = [["Yellow", YELLOW], ["Grey", "#d2d2d2"], ["Pink", "#ffb3cf"], ["Blue", "#a9d6ff"], ["Green", "#b9ecae"]];
const PAPERS: [Paper, string][] = [["blank", "Blank"], ["lined", "Lined"], ["squared", "Squared"], ["dotted", "Dotted"]];

export class PenView extends TextFileView {
  private pages: Page[] = [{ strokes: [] }];
  private broken: string | null = null;
  private x = 0; private y = 0; private z = 1; private dpr = 1; private vw = 0; private vh = 0; private left = 0; private top = 0; private placed = false;
  private box!: HTMLElement; private base!: HTMLCanvasElement; private live!: HTMLCanvasElement; private b!: CanvasRenderingContext2D; private l!: CanvasRenderingContext2D;
  private cache = new Map<number, Cache>();
  private tool: Tool = "pen"; private rubs: "eraser" | "part" = "eraser"; private width = 3; private ink = INK; private broad = 26; private mark = YELLOW;
  private layers: Layer[] = empty().layers; private paper: Paper = "blank"; private pdf: string | undefined; private back_: Back | null = null; private tops: number[] = []; private layer = 0; private menuEl: HTMLElement | null = null; private menuOf = ""; private still = 0; private rest: [number, number] = [0, 0]; private snap: "line" | "shape" | null = null; private finger = false; private lead = 16; private way: [number, number, number][] = [];
  private done: Step[] = []; private undone: Step[] = [];
  // what the pen does now
  private id: number | null = null; private on = 0; private now: Stroke | null = null; private drawn = 0; private rubbing: Stroke[] | null = null; private loop: number[] | null = null;
  private sel: { page: number; list: Stroke[]; box: Box; el: HTMLElement; dx: number; dy: number; size: number } | null = null; private lifted: Set<Stroke> | null = null; private saveLater = 0; private since = 0; private last: [number, number] = [0, 0];
  private dirty: [number, number, number, number] | null = null;
  // fingers
  private hands = new Map<number, { x: number; y: number }>(); private from: { x: number; y: number; z: number; t: number } | null = null; private moved = 0; private vx = 0; private vy = 0; private vt = 0; private glide = 0; private lastPen = 0;
  private frame = 0; private settle = 0;
  // numbers
  private panel!: HTMLElement; private lag: number[] = []; private cost: number[] = []; private rate: number[] = []; private gaps: number[] = []; private byWidth: Record<number, [number, number]> = {}; private slow = 0; private frames = 0; private palms = 0; private cut = 0; private seen = 0; private kind = "";
  private buttons: Record<string, HTMLElement> = {};

  getViewType() { return VIEW; }
  getIcon() { return "pen-line"; }

  // ---- file ----
  getViewData() { return this.broken ?? write({ pages: this.pages, layers: this.layers, paper: this.paper, pdf: this.pdf }); }
  setViewData(data: string, clear: boolean) {
    this.end(false); this.unselect(); window.clearTimeout(this.saveLater); this.since = 0;
    try { const d = read(data); this.pages = d.pages; this.layers = d.layers; this.paper = d.paper; this.broken = null; this.tops = []; this.drop2(); void this.under(d.pdf); if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id; }
    catch (e) { this.broken = data; this.pages = [{ strokes: [] }]; new Notice(`This page could not be read (${(e as Error).message}). It is left as it is.`, 0); }
    this.done = []; this.undone = []; this.owed = []; this.cache.clear(); if (clear) this.placed = false; this.measure(); this.state();
  }
  clear() { Object.assign(this, empty()); this.tops = []; this.drop2(); void this.under(undefined); this.layer = 0; this.broken = null; this.done = []; this.undone = []; this.owed = []; this.cache.clear(); }
  /** Puts a PDF under the pages. Without it the ink stays, on white paper. */
  private async under(path: string | undefined) {
    if (path === this.pdf && (this.back_ || !path)) return; this.pdf = path; this.back_?.close(); this.back_ = null; if (!path) return;
    try {
      const doc = await Back.open(this.app, path); if (this.pdf !== path) { void doc.destroy?.(); return; }
      if (!this.pages.some((g) => g.pdf)) { const had = this.pages, made = await Back.pages(doc); if (this.pdf !== path) return; this.pages = [...made, ...had.filter((g) => g.strokes.length)]; this.tops = []; this.cache.clear(); this.placed = false; this.changed(); }
      this.back_ = this.backFor(doc); this.measure();
    } catch (e) { new Notice(`${(e as Error).message}. What you wrote is still here.`, 9000); }
  }
  private late = false;
  private changed() { this.state(); if (this.broken !== null) return; if (!this.since) this.since = performance.now(); this.plan(); }
  /** Saves in a pause of the hand: writing the file in the middle of a word costs a picture. After 10 seconds it does not wait any more. */
  private plan() {
    window.clearTimeout(this.saveLater); this.saveLater = window.setTimeout(() => { const t = performance.now(); if (this.id !== null || (t - this.lastPen < 900 && t - this.since < 10000)) this.plan(); else this.keepNow(); }, 1000);
  }
  private keepNow() { if (!this.since) return; window.clearTimeout(this.saveLater); this.since = 0; if (this.broken === null && this.file) void this.save(); }

  // ---- looks ----
  async onOpen() {
    const el = this.contentEl; el.empty(); el.addClass("bp"); el.closest(".workspace-leaf-content")?.addClass("bp-leaf");
    const bar = el.createDiv({ cls: "bp-bar", attr: { role: "toolbar", "aria-label": "Tools" } });
    const add = (key: string, icon: string, name: string, go: () => void) => { const b = bar.createEl("button", { attr: { "aria-label": name } }); setIcon(b, icon); b.onclick = go; return (this.buttons[key] = b); };
    // Tap a tool to take it, tap it again for what it can do.
    const use = (key: string, t: () => Tool) => () => { const same = this.tool === t(); this.tool = t(); this.unselect(); if (same) this.menu(key); else this.shut(); this.state(); };
    add("pen", "pen-line", "Pen", use("pen", () => "pen")); add("marker", "highlighter", "Highlighter", use("marker", () => "marker")); add("eraser", "eraser", "Eraser", use("eraser", () => this.rubs)); add("lasso", "lasso", "Lasso", () => { this.tool = "lasso"; this.shut(); this.state(); });
    add("undo", "undo-2", "Undo", () => this.back()); add("redo", "redo-2", "Redo", () => this.again());
    add("layers", "layers", "Layers", () => this.menu("layers")); add("paper", "notebook-text", "Paper", () => this.menu("paper")); add("more", "ellipsis", "More", () => this.menu("more"));
    for (const k of ["pen", "marker", "eraser", "layers", "paper", "more"]) this.buttons[k].addClass("has-more");
    this.box = el.createDiv({ cls: "bp-paper" }); this.base = this.box.createEl("canvas"); this.quick = this.box.createEl("canvas"); this.live = this.box.createEl("canvas");
    this.b = this.base.getContext("2d", { alpha: false })!; this.l = this.live.getContext("2d")!; this.q = this.quick.getContext("2d", { desynchronized: true })!;
    this.panel = el.createDiv({ cls: "bp-panel" }); this.panel.hide();
    const on = (t: string, f: (e: any) => void) => this.registerDomEvent(this.live, t as any, f, { passive: false } as any);
    on("pointerdown", (e) => this.down(e)); on("pointermove", (e) => this.move(e)); on("pointerup", (e) => this.up(e, false)); on("pointercancel", (e) => this.up(e, true)); on("lostpointercapture", (e) => this.up(e, false));
    on("pointerleave", (e: PointerEvent) => { if (this.id === null && e.pointerType !== "touch") this.wipe(); });
    // Without this the page scrolls, the text menu comes, or Obsidian pulls its side bar in while you write.
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"]) on(t, this.quiet);
    for (const t of ["contextmenu", "selectstart", "dragstart"]) on(t, (e) => e.preventDefault());
    on("wheel", (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY / 200), e.clientX - this.left, e.clientY - this.top); else { this.x -= e.deltaX; this.y -= e.deltaY; } this.look(); });
    this.registerDomEvent(document, "visibilitychange", () => { if (document.hidden) { this.end(false); this.keepNow(); } });
    this.scope?.register(["Mod"], "z", () => { this.back(); return false; }); this.scope?.register(["Mod", "Shift"], "z", () => { this.again(); return false; });
    const o = new ResizeObserver(() => this.measure()); o.observe(this.box); this.register(() => o.disconnect());
    this.measure(); this.state();
  }
  async onClose() { this.end(false); this.unselect(); window.clearTimeout(this.saveLater); window.clearTimeout(this.chores); this.owed = []; window.cancelAnimationFrame(this.frame); window.cancelAnimationFrame(this.glide); window.clearTimeout(this.settle); this.cache.clear(); this.back_?.close(); this.back_ = null; this.pdf = undefined; this.drop2(); }
  onResize() { this.measure(); }
  private state() {
    const b = this.buttons; if (!b.pen) return; const mark = (k: string, on: boolean) => { b[k].toggleClass("is-on", on); b[k].setAttribute("aria-pressed", String(on)); };
    for (const t of ["pen", "marker", "lasso"]) mark(t, this.tool === t); mark("eraser", this.tool === "eraser" || this.tool === "part"); b.pen.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.ink}` }); b.marker.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.mark}` });
    (b.undo as HTMLButtonElement).disabled = !this.done.length; (b.redo as HTMLButtonElement).disabled = !this.undone.length;
  }

  // ---- what a tool can do ----
  private shut() { this.menuEl?.remove(); this.menuEl = null; this.menuOf = ""; }
  private menu(key: string, again = false) {
    const was = this.menuOf; this.shut(); if (was === key && !again) return; this.menuOf = key; const m = (this.menuEl = this.contentEl.createDiv({ cls: "bp-menu" })), b = this.buttons[key], redo = () => { this.state(); this.menu(key, true); };
    const title = (t: string) => m.createDiv({ cls: "bp-menu-title", text: t }), row = (t: string, on: boolean, go: () => void, icon = "") => { const x = m.createEl("button", { cls: "bp-row", attr: { "aria-pressed": String(on) } }); if (icon) setIcon(x.createSpan(), icon); x.createSpan({ text: t }); x.toggleClass("is-on", on); x.onclick = go; return x; };
    const line = () => m.createDiv({ cls: "bp-choices" }), widths = (l: number[], now: number, scale: number, set: (n: number) => void) => { const d = line(); l.forEach((w, i) => { const x = d.createEl("button", { attr: { "aria-label": ["Thin", "Medium", "Thick", "Very thick"][i] } }); x.createSpan({ cls: "bp-dot" }).setCssStyles({ width: w * scale + "px", height: w * scale + "px" }); x.toggleClass("is-on", w === now); x.onclick = () => { set(w); redo(); }; }); };
    const colours = (l: [string, string][], now: string, set: (c: string) => void) => { const d = line(); for (const [n, c] of l) { const x = d.createEl("button", { attr: { "aria-label": n } }); x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: c }); x.toggleClass("is-on", c === now); x.onclick = () => { set(c); redo(); }; } };
    if (key === "pen") { title("Pen"); widths([2, 3, 5, 8], this.width, 2, (w) => (this.width = w)); colours(INKS, this.ink, (c) => (this.ink = c)); m.createDiv({ cls: "bp-hint", text: "Hold the pen still at the end: a line gets straight, a circle, box or triangle gets clean." }); }
    if (key === "marker") { title("Highlighter"); widths([16, 26, 40], this.broad, 0.55, (w) => (this.broad = w)); colours(MARKS, this.mark, (c) => (this.mark = c)); }
    if (key === "eraser") { title("Eraser"); for (const [t, n] of [["eraser", "Whole line"], ["part", "Only a part"]] as ["eraser" | "part", string][]) row(n, this.rubs === t, () => { this.tool = this.rubs = t; redo(); }); }
    if (key === "paper") { title("Paper"); for (const [k, n] of PAPERS) row(n, this.paper === k, () => { this.paper = k; this.again2(); this.changed(); redo(); }); }
    if (key === "layers") {
      title("Layers"); for (const l of [...this.layers].reverse()) { const d = m.createDiv({ cls: "bp-layer" }), x = d.createEl("button", { cls: "bp-row", text: l.name, attr: { "aria-pressed": String(l.id === this.layer) } }); x.toggleClass("is-on", l.id === this.layer); x.onclick = () => { this.layer = l.id; if (l.off) this.see(l, true); redo(); };
        const eye = d.createEl("button", { attr: { "aria-label": (l.off ? "Show " : "Hide ") + l.name } }); setIcon(eye, l.off ? "eye-off" : "eye"); eye.onclick = () => { this.see(l, !!l.off); redo(); };
        const out = d.createEl("button", { attr: { "aria-label": "Delete " + l.name } }); setIcon(out, "trash-2"); (out as HTMLButtonElement).disabled = this.layers.length < 2; out.onclick = () => { this.dropLayer(l); redo(); }; }
      row("Add a layer", false, () => { const was = this.layers, id = Math.max(...was.map((l) => l.id)) + 1; let n = was.length + 1; while (was.some((l) => l.name === "Layer " + n)) n++; this.layers = [...was, { id, name: "Layer " + n }]; this.layer = id; this.did([{ page: 0, a: this.pages[0].strokes, b: this.pages[0].strokes, layers: [was, this.layers] }]); redo(); }, "plus");
      m.createDiv({ cls: "bp-hint", text: "You write, erase and lasso only on the marked layer." });
    }
    if (key === "more") {
      title("More"); for (const [t, i, f] of this.extra) row(t, false, () => { this.shut(); f(); }, i); row("Fit the page", false, () => { this.placed = false; this.measure(); this.shut(); }, "maximize"); row("Finger draws", this.finger, () => { this.finger = !this.finger; redo(); }, "pointer");
      const feel = !this.lane && this.lead === 16 ? 1 : this.lane && this.lead === 16 ? 2 : this.lane && this.lead === 22 ? 3 : 0;
      row("Pen feel: " + (feel || "own"), false, () => { const f = (feel % 3) + 1; this.lane = f > 1; this.lead = f === 3 ? 22 : 16; this.count(); redo(); }, "gauge");
      row("Line ahead: " + ["off", "normal", "more", "strong"][[0, 16, 22, 28].indexOf(this.lead)], this.lead > 0, () => { this.lead = this.lead === 0 ? 16 : this.lead === 16 ? 22 : this.lead === 22 ? 28 : 0; this.count(); redo(); }, "zap");
      row("Test: add 3000 strokes", false, () => { this.shut(); this.fill(); }, "waves"); row("Numbers", this.panel.isShown(), () => { this.shut(); this.numbers(); }, "activity");
    }
    const top = b.getBoundingClientRect().top - this.contentEl.getBoundingClientRect().top; m.setCssStyles({ top: Math.max(4, Math.min(top, this.contentEl.clientHeight - m.offsetHeight - 4)) + "px" });
  }
  /** More rows, from the plugin or the web page. */
  extra: [string, string, () => void][] = [];
  private numbers() { this.panel.toggle(!this.panel.isShown()); this.count(); }
  /** Every page drawn anew. */
  private again2() { this.unselect(); for (const n of this.cache.keys()) this.redo(n, [0, 0, W, this.tall(n)]); this.paint(true); }
  private see(l: Layer, on: boolean) { this.layers = this.layers.map((x) => (x.id === l.id ? { id: x.id, name: x.name, ...(on ? {} : { off: 1 as const }) } : x)); this.again2(); this.changed(); }
  private dropLayer(l: Layer) {
    const was = this.layers, now = was.filter((x) => x.id !== l.id), step: Step = this.pages.map((g, page) => ({ page, a: g.strokes, b: g.strokes.filter((s) => (s.l ?? 0) !== l.id) })).filter((c) => c.a.length !== c.b.length); let lost = 0;
    if (!step.length) step.push({ page: 0, a: this.pages[0].strokes, b: this.pages[0].strokes }); step[0].layers = [was, now]; for (const c of step) { lost += c.a.length - c.b.length; this.pages[c.page].strokes = c.b; }
    this.layers = now; if (this.layer === l.id) this.layer = now[now.length - 1].id; this.again2(); this.did(step); if (lost) new Notice(`${l.name} is deleted with ${lost} ${lost === 1 ? "stroke" : "strokes"}. Undo brings it back.`, 6000);
  }
  /** Strokes of the layers you see, lowest first, inside r. */
  private draw(c: CanvasRenderingContext2D, n: number, r: number[], fine = false) {
    const g = this.pages[n]; sheet(c, g.paper ?? (g.pdf ? "blank" : this.paper), r, this.tall(n), g.bg); if (g.pdf) { const f = this.frameOf(n); if (g.frame) { c.fillStyle = "#fff"; c.fillRect(f[0], f[1], f[2], f[3]); } this.backOf(g)?.paint(c, g.pdf, f, fine); }
    const all = g.strokes, low = this.layers[0]?.id, things = (up: boolean) => { for (const i of g.items ?? []) if (!!i.up === up) item(c, i, this.photo); pen(c); }; things(false); if (this.layers[0]?.off) things(true);
    for (const l of this.layers) { if (!l.off) for (const s of all) if ((s.l ?? 0) === l.id && !this.lifted?.has(s) && s.box[0] <= r[2] + 2 && s.box[2] >= r[0] - 2 && s.box[1] <= r[3] + 2 && s.box[3] >= r[1] - 2) whole(c, s); if (l.id === low && !l.off) things(true); }
  }
  private frameOf(n: number) { return this.pages[n].frame ?? [0, 0, W, this.tall(n)]; }
  /** Pictures on pages, loaded when first needed. */
  private photos = new Map<string, HTMLImageElement | null>();
  private photo = (path: string): HTMLImageElement | null => {
    const had = this.photos.get(path); if (had !== undefined) return had?.complete && had.naturalWidth ? had : null; const f = this.app.vault.getFileByPath(path); if (!f) { this.photos.set(path, null); return null; }
    const i = createEl("img"); this.photos.set(path, i); i.onload = () => { this.pages.forEach((g, n) => { if (g.items?.some((x) => x.t === "pic" && x.path === path)) this.redo(n, [0, 0, W, this.tall(n)]); }); this.calm(); }; i.src = this.app.vault.getResourcePath(f); return null;
  };
  private calm() { if (this.id === null && performance.now() - this.lastPen > 300) this.paint(true); else { this.late = true; this.rested(); } }
  /** The PDF of a page. A notebook can use several. */
  private more = new Map<string, Back | null>();
  private backOf(g: Page): Back | null {
    if (!g.from) return this.back_; const had = this.more.get(g.from); if (had !== undefined) return had; const path = g.from; this.more.set(path, null);
    void Back.open(this.app, path).then((doc) => { if (!this.more.has(path)) { void doc.destroy?.(); return; } this.more.set(path, this.backFor(doc, path)); this.paint(true); }, (e: Error) => { new Notice(`${e.message}. What you wrote is still here.`, 9000); }); return null;
  }
  private backFor(doc: unknown, from?: string) { return new Back(doc, () => this.id !== null, (n) => { this.pages.forEach((g, i) => { if (g.pdf === n && g.from === from) this.redo(i, [0, 0, W, this.tall(i)]); }); this.calm(); }); }
  private drop2() { for (const b of this.more.values()) b?.close(); this.more.clear(); this.photos.clear(); }

  // ---- what is where ----
  private measure() {
    if (!this.box) return; const r = this.box.getBoundingClientRect(); if (!r.width || !r.height) return;
    this.left = r.left; this.top = r.top; const d = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (this.base.width !== w || this.base.height !== h || d !== this.dpr) { for (const c of [this.base, this.quick, this.live]) { c.width = w; c.height = h; } this.dpr = d; }
    this.vw = r.width; this.vh = r.height;
    if (!this.placed) { this.placed = true; this.z = Math.min(1.6, (this.vw - 24) / W); this.x = (this.vw - W * this.z) / 2; this.y = 12; }
    this.look();
  }
  private keep() {
    const w = W * this.z, h = (this.topOf(this.pages.length) - GAP) * this.z, m = 12;
    this.x = w + 2 * m <= this.vw ? (this.vw - w) / 2 : Math.min(m, Math.max(this.vw - w - m, this.x));
    this.y = h + 2 * m <= this.vh ? m : Math.min(m, Math.max(this.vh - h - m, this.y));
  }
  private zoom(by: number, cx: number, cy: number) { const z = Math.min(8, Math.max(0.25, this.z * by)), k = z / this.z; this.x = cx - (cx - this.x) * k; this.y = cy - (cy - this.y) * k; this.z = z; }
  private tall(n: number) { return this.pages[n]?.h ?? H; }
  private topOf(n: number) { if (this.tops.length !== this.pages.length + 1) { let y = 0; this.tops = [0, ...this.pages.map((g) => (y += (g.h ?? H) + GAP))]; } return this.tops[n]; }
  private pageAt(wy: number) { let a = 0, b = this.pages.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.topOf(m) - GAP / 2 <= wy) a = m; else b = m - 1; } return a; }

  /** Moved or zoomed: pictures at once, sharp lines when it is quiet. */
  private look() {
    this.keep(); if (!this.frame) this.frame = window.requestAnimationFrame(() => { this.frame = 0; this.paint(false); });
    window.clearTimeout(this.settle); this.settle = window.setTimeout(() => { if (this.id === null && !this.hands.size && !this.glide) this.paint(true); else this.look(); }, 140);
  }
  private want(n: number) { return Math.min(this.z * this.dpr, Math.sqrt(MOST / (W * this.tall(n)))); }
  private picture(n: number, sharp: boolean): Cache {
    let c = this.cache.get(n); const scale = this.want(n); if (c && (!sharp || Math.abs(c.scale - scale) < 0.001)) return c;
    const cv = c?.cv ?? createEl("canvas"); cv.width = Math.round(W * scale); cv.height = Math.round(this.tall(n) * scale); c = { cv, scale }; this.cache.set(n, c);
    this.redo(n, [0, 0, W, this.tall(n)]); return c;
  }
  /** Draws one part of a page's picture again. */
  private redo(n: number, r: [number, number, number, number]) {
    this.pay(); const c = this.cache.get(n); if (!c) return; const g = c.cv.getContext("2d", { alpha: false })!, k = c.scale;
    const x = Math.floor(r[0] * k) - 1, y = Math.floor(r[1] * k) - 1, w = Math.ceil(r[2] * k) + 1 - x, h = Math.ceil(r[3] * k) + 1 - y;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.setTransform(k, 0, 0, k, 0, 0); this.draw(g, n, [r[0] - 2 / k, r[1] - 2 / k, r[2] + 2 / k, r[3] + 2 / k]);
    g.restore();
  }
  private paint(sharp: boolean) {
    if (!this.vw || !this.b) return; this.pay(); const c = this.b, d = this.dpr, z = this.z;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = this.around; c.fillRect(0, 0, this.base.width, this.base.height);
    const a = this.pageAt(-this.y / z), e = this.pageAt((this.vh - this.y) / z); if (sharp) this.order(a, e);
    for (const n of [...this.cache.keys()]) if (n < a || n > e || !this.pages[n]) { const x = this.cache.get(n)!; x.cv.width = x.cv.height = 0; this.cache.delete(n); }
    for (let n = a; n <= e; n++) {
      const lines = sharp && z * d > this.want(n) + 0.001, hh = this.tall(n), px = this.x * d, py = (this.y + this.topOf(n) * z) * d;
      if (lines) {
        c.save(); this.aim(c, n); c.beginPath(); c.rect(0, 0, W, hh); c.clip(); const l = -this.x / z, t = -this.y / z - this.topOf(n); this.draw(c, n, [l, t, l + this.vw / z, t + this.vh / z], true);
        c.restore();
      } else { const p = this.picture(n, sharp); c.drawImage(p.cv, Math.round(px), Math.round(py), Math.round(W * z * d), Math.round(hh * z * d)); }
    }
    this.placeSel(); if (this.now && !this.now.k && !this.snap) { c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, this.tall(this.on)); c.clip(); pen(c, this.now); pieces(c, this.now, 1, count(this.now)); c.restore(); }
  }
  /** What the PDF has to draw: pages on the screen, the part you zoomed into, then the next page. */
  private order(a: number, e: number) {
    const k = this.z * this.dpr, all = new Map<Back, { jobs: { n: number; scale: number; part: [number, number, number, number] | null }[]; keep: Set<number> }>(), of = (g: Page) => { const b = this.backOf(g); if (!b) return null; let o = all.get(b); if (!o) all.set(b, (o = { jobs: [], keep: new Set() })); return o; };
    if (!this.back_ && !this.more.size && !this.pages[a]?.from) return; if (this.back_) all.set(this.back_, { jobs: [], keep: new Set() }); for (const b of this.more.values()) if (b) all.set(b, { jobs: [], keep: new Set() });
    const add = (n: number) => { const g = this.pages[n]; if (!g?.pdf) return; const o = of(g); if (!o) return; o.keep.add(g.pdf); o.jobs.push({ n: g.pdf, scale: this.want(n) * (this.frameOf(n)[2] / W), part: null }); };
    for (let n = a; n <= e; n++) add(n);
    const m = this.pageAt((this.vh / 2 - this.y) / this.z), g = this.pages[m], b = g.pdf ? this.backOf(g) : null; // sharp for the page in the middle
    if (b && g.pdf && k > this.want(m) + 0.001) {
      const [px, py, s, h] = b.place(g.pdf, this.frameOf(m)), q = k * s, on = (v: number) => Math.round(v * q) / q, t = -this.y / this.z - this.topOf(m), l = -this.x / this.z;
      const r: [number, number, number, number] = [on(Math.max(0, (l - px) / s)), on(Math.max(0, (t - py) / s)), on(Math.min(W, (l + this.vw / this.z - px) / s)), on(Math.min(h, (t + this.vh / this.z - py) / s))]; if (r[2] > r[0] && r[3] > r[1]) of(g)!.jobs.push({ n: g.pdf, scale: q, part: r });
    }
    add(e + 1); for (const [x, o] of all) x.need(o.jobs, o.keep);
  }
  private get around() { return getComputedStyle(document.body).getPropertyValue("color-scheme") === "dark" || document.body.hasClass("theme-dark") ? "#2a2a2a" : "#e9e9e9"; }
  private aim(c: CanvasRenderingContext2D, n: number) { const k = this.z * this.dpr; c.setTransform(k, 0, 0, k, this.x * this.dpr, (this.y + this.topOf(n) * this.z) * this.dpr); }

  // ---- the layer above: only the tip of the line, so it is quick to clear ----
  /** The fast lane: a surface of its own for the newest bit of ink, which the browser may show without waiting for the page. The big surface below then changes only now and then. */
  private quick!: HTMLCanvasElement; private q!: CanvasRenderingContext2D; private qr: Box | null = null; private lane = true; private after = 0;
  private sweep() { window.cancelAnimationFrame(this.after); this.after = 0; const r = this.qr; if (!r) return; this.q.setTransform(1, 0, 0, 1, 0, 0); this.q.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); this.qr = null; }
  /** Puts the ink so far on the big surface. */
  private settleInk(s: Stroke) { const c = this.b; if (count(s) <= this.drawn) return; c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, this.tall(this.on)); c.clip(); pen(c, s); pieces(c, s, this.drawn, count(s)); c.restore(); this.drawn = count(s); }
  private swift(s: Stroke, ahead: number[]) {
    this.sweep(); const n = count(s), from = Math.max(1, Math.min(this.drawn, n) - 10), c = this.q, k = this.z * this.dpr, ox = this.x * this.dpr, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr; let a = 1e9, b = 1e9, d = -1e9, e = -1e9;
    const see = (x: number, y: number) => { a = Math.min(a, x); b = Math.min(b, y); d = Math.max(d, x); e = Math.max(e, y); }; for (let i = Math.max(0, from - 2); i < n; i++) see(s.p[i * 3], s.p[i * 3 + 1]); for (let i = 0; i < ahead.length; i += 2) see(ahead[i], ahead[i + 1]);
    c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, this.tall(this.on)); c.clip(); pen(c, s); pieces(c, s, from, n); tail(c, s, ahead); c.restore(); const m = s.w * k + 4;
    this.qr = [Math.max(0, Math.floor(a * k + ox - m)), Math.max(0, Math.floor(b * k + oy - m)), Math.min(this.quick.width, Math.ceil(d * k + ox + m)), Math.min(this.quick.height, Math.ceil(e * k + oy + m))];
  }
  private wipe() { const r = this.dirty; if (!r) return; this.l.setTransform(1, 0, 0, 1, 0, 0); this.l.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); this.dirty = null; }
  private spot(xs: number[], ys: number[], by: number) { const w = this.live.width, h = this.live.height; this.dirty = [Math.max(0, Math.floor(Math.min(...xs) - by)), Math.max(0, Math.floor(Math.min(...ys) - by)), Math.min(w, Math.ceil(Math.max(...xs) + by)), Math.min(h, Math.ceil(Math.max(...ys) + by))]; }
  private ring(cx: number, cy: number, r: number, full: boolean) {
    this.wipe(); const d = this.dpr, c = this.l; c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.arc(cx * d, cy * d, r * d, 0, 7);
    if (full) { c.fillStyle = "#111"; c.fill(); } else { c.strokeStyle = "#777"; c.lineWidth = d; c.stroke(); } this.spot([cx * d], [cy * d], r * d + 3 * d);
  }
  private tip(ahead: number[]) {
    const s = this.now!, k = this.z * this.dpr, n = s.p.length; this.wipe(); if (!n) return; if (this.lane && !s.k && !this.snap) { this.swift(s, ahead); return; } this.sweep();
    if (s.k || this.snap) { const g = this.l, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, ox = this.x * this.dpr; g.save(); this.aim(g, this.on); g.beginPath(); g.rect(0, 0, W, this.tall(this.on)); g.clip(); if (s.k) band(g, s); else { pen(g, s); whole(g, s); } g.restore(); this.spot([s.box[0] * k + ox, s.box[2] * k + ox], [s.box[1] * k + oy, s.box[3] * k + oy], 4); return; } const c = this.l; c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, this.tall(this.on)); c.clip(); pen(c, s); tail(c, s, ahead); c.restore();
    const xs = [s.p[n - 3]], ys = [s.p[n - 2]]; if (n > 3) { xs.push(s.p[n - 6]); ys.push(s.p[n - 5]); } for (let i = 0; i < ahead.length; i += 2) { xs.push(ahead[i]); ys.push(ahead[i + 1]); }
    const oy = (this.y + this.topOf(this.on) * this.z) * this.dpr; this.spot(xs.map((x) => x * k + this.x * this.dpr), ys.map((y) => y * k + oy), s.w * k + 4);
  }

  // ---- hands ----
  private at(e: PointerEvent): [number, number] { return [(e.clientX - this.left - this.x) / this.z, (e.clientY - this.top - this.y) / this.z - this.topOf(this.on)]; }
  private draws(e: PointerEvent) { return e.pointerType === "pen" || (e.pointerType === "mouse" && e.button === 0) || (e.pointerType === "touch" && this.finger); }
  private down(e: PointerEvent) {
    e.preventDefault(); const r = this.box.getBoundingClientRect(); this.left = r.left; this.top = r.top; const t = performance.now();
    if (!this.draws(e)) {
      if (e.pointerType !== "touch") return;
      if (this.id !== null || t - this.lastPen < 400 || e.width > 70 || e.height > 70) { this.palms++; return; }
      window.cancelAnimationFrame(this.glide); this.glide = 0; this.hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.hands.size === 1) { this.from = { x: this.x, y: this.y, z: this.z, t }; this.moved = 0; } this.vx = this.vy = 0; this.vt = t; this.hold(e); return;
    }
    if (this.broken !== null) { new Notice("This page could not be read, so nothing is written on it."); return; }
    if (this.id !== null) { if (e.pointerType === "touch") return; this.end(true); }
    // The hand often lands just before the pen: what it moved goes back.
    if (this.hands.size) { if (this.from && t - this.from.t < 500) { this.x = this.from.x; this.y = this.from.y; this.z = this.from.z; } this.palms += this.hands.size; this.hands.clear(); this.paint(false); }
    window.cancelAnimationFrame(this.glide); this.glide = 0; if (e.pointerType === "pen") this.lastPen = t;
    this.on = this.pageAt((e.clientY - this.top - this.y) / this.z); this.id = e.pointerId; this.kind = e.pointerType; this.seen = 0; this.hold(e);
    const [x, y] = this.at(e); this.last = [x, y]; this.shut(); this.snap = null;
    this.unselect(); const back = e.button === 5 || (e.buttons & 32) !== 0;
    if (back || this.tool === "eraser" || this.tool === "part") { this.rubbing = this.pages[this.on].strokes; this.rub([[x, y]]); this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false); return; }
    if (this.tool === "lasso") { this.loop = [x, y]; return; }
    this.live.toggleClass("is-marker", this.tool === "marker");
    const own = this.layers.find((l) => l.id === this.layer)!; if (own.off) this.see(own, true);
    this.now = this.tool === "marker" ? fresh(this.broad, { k: 1, c: this.mark === YELLOW ? undefined : this.mark, l: this.layer }) : fresh(this.width, { c: this.ink === INK ? undefined : this.ink, l: this.layer }); this.rest = [e.clientX, e.clientY]; this.wait(); this.drawn = 1; this.way = [[x, y, e.timeStamp]]; put(this.now, x, y, this.press(e), 0); this.tip([]); this.time(e, t, 1); this.start = t; this.first = 1; this.beat = t; this.watch();
  }
  /** Half a second without moving: the line becomes what it was meant to be. */
  private wait() {
    window.clearTimeout(this.still); this.still = window.setTimeout(() => { const s = this.now; if (!s || this.snap || this.id === null) return; const f = shape(s); if (!f) return; this.snap = f.line ? "line" : "shape"; this.now = even(s, f.pts); this.live.toggleClass("is-marker", !!s.k); this.paint(true); this.tip([]); }, 480);
  }
  private start = 0; private beat = 0; private first = 0; private begin: number[] = []; private lateStart = 0;
  /** Looks for frames that came late while writing. */
  private watch() { window.requestAnimationFrame((t) => { if (!this.now) return; const by = (this.byWidth[this.now.w] ??= [0, 0]); by[1]++; if (this.first) { this.first = 0; this.begin.push(t - this.start); if (t - this.start > 25) this.lateStart++; } if (this.frames++ && t - this.beat > 25) { this.slow++; by[0]++; } if (t > this.beat) { this.gaps.push(t - this.beat); if (this.gaps.length > 2000) this.gaps.splice(0, 1000); } this.beat = t; this.watch(); }); }
  private hold(e: PointerEvent) { try { this.live.setPointerCapture(e.pointerId); } catch { /* already gone */ } }
  private press(e: PointerEvent) { return e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5; }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) {
      if (this.hands.has(e.pointerId)) { e.preventDefault(); this.drag(e); }
      else if (this.id === null && e.pointerType !== "touch") { if (e.pointerType === "pen") this.lastPen = performance.now(); if (!this.hands.size) this.ring(e.clientX - this.left, e.clientY - this.top, this.tool === "eraser" || this.tool === "part" ? this.rubber : 2.5, this.tool === "pen"); }
      return;
    }
    e.preventDefault(); const t = performance.now(); if (e.pointerType === "pen") this.lastPen = t;
    const all = e.getCoalescedEvents?.() ?? [], list = all.length ? all : [e]; this.seen += list.length;
    if (this.rubbing) { this.rub(list.map((q) => this.at(q))); this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false); return; }
    if (this.loop) { for (const q of list) this.loop.push(...this.at(q)); this.rope(); return; }
    let s = this.now; if (!s) return; let more = false;
    if (this.snap) { if (this.snap === "line") { const [x, y] = this.at(e); this.now = even(s, [[s.p[0], s.p[1]], [x, y]]); this.tip([]); } return; }
    if (Math.hypot(e.clientX - this.rest[0], e.clientY - this.rest[1]) > 4) { this.rest = [e.clientX, e.clientY]; this.wait(); }
    for (const q of list) { const [x, y] = this.at(q); more = put(s, x, y, this.press(q), Math.max(0.35 / this.z, s.w * 0.14)) || more; }
    if (more && !s.k && (!this.lane || count(s) - this.drawn > 24)) this.settleInk(s);
    for (const q of list) { const [x, y] = this.at(q); this.way.push([x, y, q.timeStamp]); } if (this.way.length > 40) this.way.splice(0, 20);
    const end = this.way[this.way.length - 1]; this.tip([end[0], end[1], ...expect(this.way, this.lead)]); this.time(e, t, list.length);
  }
  private time(e: PointerEvent, t: number, _n: number) { const end = performance.now(), l = end - e.timeStamp; this.cost.push(end - t); if (l >= 0 && l < 1000) this.lag.push(l); if (this.cost.length > 4000) { this.cost.splice(0, 2000); this.lag.splice(0, 2000); } }
  private up(e: PointerEvent, cancelled: boolean) {
    if (e.pointerId === this.id) { if (cancelled) this.cut++; if (e.pointerType === "pen") this.lastPen = performance.now(); this.end(true); return; }
    if (!this.hands.delete(e.pointerId)) return;
    if (!this.hands.size && !cancelled && this.moved > 8 && performance.now() - this.vt < 60 && Math.hypot(this.vx, this.vy) > 0.15) this.slide(); this.look();
  }
  /** The stroke counts from here on. A stroke that iPadOS breaks off is kept too: what you wrote is never thrown away. */
  private end(user: boolean) {
    const s = this.now, r = this.rubbing, n = this.on, o = this.loop, snap = this.snap; window.clearTimeout(this.still); this.snap = null; this.id = null; this.now = null; this.rubbing = null; this.loop = null; if (this.l) this.wipe(); if (s && !s.k && !snap && s.p.length && this.lane) { this.on = n; this.settleInk(s); window.cancelAnimationFrame(this.after); this.after = window.requestAnimationFrame(() => this.sweep()); } else if (this.q) this.sweep();
    if (r) { if (r !== this.pages[n].strokes) this.did([{ page: n, a: r, b: this.pages[n].strokes }]); return; } if (o) { if (user) this.select(n, o); return; } if (!s?.p.length) return;
    const was = this.pages[n].strokes; this.pages[n].strokes = [...was, s]; const c = this.b; c.save(); this.aim(c, n); c.beginPath(); c.rect(0, 0, W, this.tall(this.on)); c.clip(); pen(c, s); if (s.k || snap) whole(c, s); else tail(c, s); c.restore();
    const under = this.layers.slice(this.layers.findIndex((l) => l.id === (s.l ?? 0)) + 1).some((l) => !l.off);
    if (this.cache.has(n)) this.owed.push([n, s]);
    if (under) this.fresh(n, s.box); // it lies beneath other layers
    const ms = performance.now() - this.start; if (user && ms > 150) this.rate.push((this.seen / ms) * 1000);
    if (n === this.pages.length - 1 && !this.pages[n].pdf) { this.grow(); this.look(); }
    this.did([{ page: n, a: was, b: this.pages[n].strokes }], true);
  }
  /** Always one empty page at the end, except after the last page of a PDF. */
  private grow() { if (!this.pages[this.pages.length - 1].pdf) this.pages.push({ strokes: [] }); }
  private did(s: Step, later = false) { this.done.push(s); if (this.done.length > 300) this.done.shift(); this.undone = []; if (later) { if (!this.since) this.since = performance.now(); this.rested(); return; } this.changed(); this.count(); }
  /** Lines that are on the screen but not yet in the picture of their page. */
  private owed: [number, Stroke][] = []; private chores = 0;
  private pay() { for (const [n, s] of this.owed.splice(0)) { const p = this.cache.get(n); if (!p) continue; const g = p.cv.getContext("2d", { alpha: false })!; g.setTransform(p.scale, 0, 0, p.scale, 0, 0); pen(g); whole(g, s); } }
  /** The next letter often starts right after the last one: what can wait, waits until the pen rests. */
  private rested() { window.clearTimeout(this.chores); this.chores = window.setTimeout(() => { if (this.id !== null || performance.now() - this.lastPen < 220) { this.rested(); return; } this.pay(); this.changed(); this.count(); if (this.late) { this.late = false; this.look(); } }, 240); }

  private drag(e: PointerEvent) {
    const h = this.hands.get(e.pointerId)!, dx = e.clientX - h.x, dy = e.clientY - h.y, t = performance.now(), two = [...this.hands.values()];
    if (two.length >= 2) { const o = two.find((x) => x !== h)!, was = Math.hypot(h.x - o.x, h.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (was > 10) this.zoom(now / was, (e.clientX + o.x) / 2 - this.left, (e.clientY + o.y) / 2 - this.top); this.x += dx / 2; this.y += dy / 2; this.moved = 0; }
    else { this.moved += Math.hypot(dx, dy); if (this.moved < 5) { h.x = e.clientX; h.y = e.clientY; return; } this.x += dx; this.y += dy; const dt = Math.max(1, t - this.vt); this.vx += (dx / dt - this.vx) * 0.4; this.vy += (dy / dt - this.vy) * 0.4; }
    this.vt = t; h.x = e.clientX; h.y = e.clientY; this.look();
  }
  private slide() {
    let t = performance.now(); const go = () => { const n = performance.now(), dt = Math.min(40, n - t); t = n; const ox = this.x, oy = this.y; this.x += this.vx * dt; this.y += this.vy * dt; const f = Math.exp(-dt / 325); this.vx *= f; this.vy *= f; this.look();
      this.glide = Math.hypot(this.vx, this.vy) > 0.02 && (this.x !== ox || this.y !== oy) ? window.requestAnimationFrame(go) : 0; }; this.glide = window.requestAnimationFrame(go);
  }

  // ---- eraser, undo ----
  private get rubber() { return (this.tool === "part" ? 7 : ERASER) * this.z; }
  private rub(way: [number, number][]) {
    const part = this.tool === "part", n = this.on, was = this.pages[n].strokes, hit: Stroke[] = []; let list = was;
    for (const [x, y] of way) {
      const [a, b] = this.last; this.last = [x, y]; let next: Stroke[] | null = null;
      for (let i = 0; i < list.length; i++) { const s = list[i], left = (s.l ?? 0) !== this.layer ? null : part ? cut(s, a, b, x, y, 7) : touches(s, a, b, x, y, ERASER) ? [] : null; if (left) { next ??= list.slice(0, i); next.push(...left); hit.push(s); } else next?.push(s); }
      if (next) list = next;
    }
    if (hit.length) { this.pages[n].strokes = list; this.fresh(n, around(hit)); }
  }
  private fresh(n: number, box: Box) { this.redo(n, box); this.paint(true); }
  private turn(s: Step, back: boolean) {
    this.unselect(); const y = s[0]?.layers; if (y) { this.layers = back ? y[0] : y[1]; if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id; }
    for (const c of s) { const from = back ? c.b : c.a, to = back ? c.a : c.b, x = new Set(from), y = new Set(to); this.pages[c.page].strokes = to; const d = [...from.filter((q) => !y.has(q)), ...to.filter((q) => !x.has(q))]; if (d.length) this.redo(c.page, around(d)); }
    if (y) this.again2(); else this.paint(true); this.changed(); if (this.menuOf === "layers") this.menu("layers", true);
  }
  back() { this.end(false); const s = this.done.pop(); if (!s) return; this.undone.push(s); this.turn(s, true); }
  again() { this.end(false); const s = this.undone.pop(); if (!s) return; this.done.push(s); this.turn(s, false); }

  // ---- lasso ----
  private quiet = (e: Event) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };
  private rope() {
    const l = this.loop!, k = this.z * this.dpr, c = this.l, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, xs: number[] = [], ys: number[] = []; this.wipe();
    c.setTransform(1, 0, 0, 1, 0, 0); c.save(); c.setLineDash([6 * this.dpr, 5 * this.dpr]); c.lineWidth = 1.5 * this.dpr; c.strokeStyle = "#111"; c.beginPath();
    for (let i = 0; i < l.length; i += 2) { const x = l[i] * k + this.x * this.dpr, y = l[i + 1] * k + oy; xs.push(x); ys.push(y); c.lineTo(x, y); } c.stroke(); c.restore();
    this.dirty = [0, 0, 0, 0]; this.dirty = [Math.max(0, xs.reduce((a, b) => Math.min(a, b)) - 6), Math.max(0, ys.reduce((a, b) => Math.min(a, b)) - 6), xs.reduce((a, b) => Math.max(a, b)) + 6, ys.reduce((a, b) => Math.max(a, b)) + 6];
  }
  private select(n: number, loop: number[]) { const list = loop.length < 8 ? [] : this.pages[n].strokes.filter((s) => (s.l ?? 0) === this.layer && inside(s, loop)); if (list.length) this.hold2(n, list); }
  private hold2(n: number, list: Stroke[]) {
    this.unselect(); const el = this.box.createDiv({ cls: "bp-sel" }), bar = el.createDiv({ cls: "bp-sel-bar" }), size = el.createDiv({ cls: "bp-sel-size", attr: { "aria-label": "Size" } });
    const s = (this.sel = { page: n, list, box: around(list), el, dx: 0, dy: 0, size: 1 });
    const b = (icon: string, name: string, go: () => void) => { const x = bar.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onclick = go; x.onpointerdown = (e) => e.stopPropagation(); };
    b("copy", "Copy", () => { const w = s.box[3] - s.box[1] > 60 ? 24 : 40, made = s.list.map((q) => shift(q, (x, y) => [x + 24, y + w], 1)), was = this.pages[n].strokes; this.pages[n].strokes = [...was, ...made]; this.redo(n, around(made)); this.paint(true); this.did([{ page: n, a: was, b: this.pages[n].strokes }]); this.hold2(n, made); });
    b("trash-2", "Delete", () => { const out = new Set(s.list), was = this.pages[n].strokes; this.pages[n].strokes = was.filter((q) => !out.has(q)); this.unselect(); this.fresh(n, s.box); this.did([{ page: n, a: was, b: this.pages[n].strokes }]); });
    b("x", "Done", () => this.unselect());
    let on: { id: number; x: number; y: number; grow: boolean } | null = null;
    el.addEventListener("pointerdown", (e) => { this.quiet(e); if (on || (e.pointerType === "touch" && (e.width > 70 || performance.now() - this.lastPen < 300))) return; on = { id: e.pointerId, x: e.clientX, y: e.clientY, grow: e.target === size }; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } this.lift(); });
    el.addEventListener("pointermove", (e) => { if (on?.id !== e.pointerId) return; if (e.pointerType === "pen") this.lastPen = performance.now(); if (on.grow) { const w = (s.box[2] - s.box[0]) * this.z, h = (s.box[3] - s.box[1]) * this.z; s.size = Math.min(6, Math.max(0.2, 1 + ((e.clientX - on.x) * w + (e.clientY - on.y) * h) / (w * w + h * h))); } else { s.dx = (e.clientX - on.x) / this.z; s.dy = (e.clientY - on.y) / this.z; } this.placeSel(); });
    const drop = (e: PointerEvent) => { if (on?.id !== e.pointerId) return; on = null; this.drop(); }; el.addEventListener("pointerup", drop); el.addEventListener("pointercancel", drop);
    for (const t of ["touchstart", "touchmove"]) el.addEventListener(t, (e) => { if (!(e.target as HTMLElement).closest("button")) this.quiet(e); }, { passive: false });
    this.placeSel();
  }
  /** The strokes held go into a small picture of their own, which moves without drawing the page again. */
  private lift() {
    const s = this.sel!; if (this.lifted) return; const k = Math.min(this.z * this.dpr, Math.sqrt(MOST / Math.max(1, (s.box[2] - s.box[0]) * (s.box[3] - s.box[1])))), c = s.el.createEl("canvas"); s.el.prepend(c);
    c.width = Math.max(1, Math.ceil((s.box[2] - s.box[0]) * k)); c.height = Math.max(1, Math.ceil((s.box[3] - s.box[1]) * k)); const g = c.getContext("2d")!; g.setTransform(k, 0, 0, k, -s.box[0] * k, -s.box[1] * k); pen(g); for (const q of s.list) whole(g, q);
    this.lifted = new Set(s.list); this.fresh(s.page, s.box);
  }
  private drop() {
    const s = this.sel; if (!s || !this.lifted) return; const { dx, dy, size, box, page } = s; this.lifted = null;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(size - 1) < 0.01) { s.dx = s.dy = 0; s.size = 1; s.el.querySelector("canvas")?.remove(); this.fresh(page, box); return; }
    // Dropped on the page under its middle, and never outside the paper.
    const w = (box[2] - box[0]) * size, h = (box[3] - box[1]) * size, top = this.topOf(page) + box[1] + dy, to = this.pageAt(top + h / 2), x0 = Math.max(Math.min(0, W - w), Math.min(Math.max(0, W - w), box[0] + dx)), y0 = Math.max(Math.min(0, this.tall(to) - h), Math.min(Math.max(0, this.tall(to) - h), top - this.topOf(to)));
    const made = s.list.map((q) => shift(q, (x, y) => [x0 + (x - box[0]) * size, y0 + (y - box[1]) * size], size)), out = new Set(s.list), a = this.pages[page].strokes, step: Step = [];
    if (to === page) { const at = new Map(s.list.map((q, i) => [q, made[i]])); this.pages[page].strokes = a.map((q) => at.get(q) ?? q); step.push({ page, a, b: this.pages[page].strokes }); }
    else { const c = this.pages[to].strokes; this.pages[page].strokes = a.filter((q) => !out.has(q)); this.pages[to].strokes = [...c, ...made]; step.push({ page, a, b: this.pages[page].strokes }, { page: to, a: c, b: this.pages[to].strokes }); if (to === this.pages.length - 1) this.grow(); }
    this.redo(page, box); this.redo(to, around(made)); this.paint(true); this.did(step); this.hold2(to, made);
  }
  private placeSel() {
    const s = this.sel; if (!s) return; const z = this.z, y = this.y + (this.topOf(s.page) + s.box[1] + s.dy) * z, w = (s.box[2] - s.box[0]) * z * s.size, h = (s.box[3] - s.box[1]) * z * s.size, x = this.x + (s.box[0] + s.dx) * z;
    s.el.setCssStyles({ transform: `translate(${x}px,${y}px)`, width: w + "px", height: h + "px" }); const bar = s.el.querySelector(".bp-sel-bar") as HTMLElement; bar.toggleClass("is-under", y < 60); bar.setCssStyles({ left: Math.max(4 - x, Math.min(0, this.vw - x - 140)) + "px" });
  }
  private unselect() { const s = this.sel; if (!s) return; this.sel = null; s.el.remove(); if (this.lifted) { this.lifted = null; this.fresh(s.page, s.box); } }

  // ---- numbers ----
  private fill() {
    if (this.broken !== null) return; this.unselect(); const n = this.pageAt((this.vh / 2 - this.y) / this.z), was = this.pages[n].strokes, add: Stroke[] = [];
    for (let i = 0; i < 3000; i++) { const s = fresh(2, { l: this.layer }), x = 50 + (i % 60) * 15, y = 60 + Math.floor(i / 60) * 26, q = i * 1.7; for (let k = 0; k < 24; k++) put(s, x + k * 0.5 + Math.sin(k * 0.9 + q) * 3, y + Math.cos(k * 0.7 + q) * 7, 0.4 + 0.3 * Math.sin(k / 4), 0); add.push(s); }
    this.pages[n].strokes = [...was, ...add]; if (n === this.pages.length - 1) this.grow(); this.redo(n, [0, 0, W, this.tall(n)]); this.paint(true); this.did([{ page: n, a: was, b: this.pages[n].strokes }]); new Notice("3000 strokes added. Now write on this page: does it still feel the same? Undo takes them away.", 8000);
  }
  private report(): string[] {
    const q = (l: number[], p: number) => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1) : "-"), has = (k: string) => (k in PointerEvent.prototype ? "yes" : "no");
    return [`Base Pen test ${this.app && (this.app as any).plugins?.manifests?.[VIEW]?.version}`, `Drawn with: ${this.kind || "-"}`, `Points in a second: ${q(this.rate, 0.5)}`, `Pen to screen, usual: ${q(this.lag, 0.5)} ms`, `Pen to screen, slowest 5%: ${q(this.lag, 0.95)} ms`, `Drawing, slowest 5%: ${q(this.cost, 0.95)} ms`,
      `Pictures in a second: ${this.gaps.length ? Math.round(1000 / Number(q(this.gaps, 0.5))) : "-"}`, `Pen feel: ${this.lane ? (this.lead === 22 ? 3 : 2) : 1}, fast lane ${this.lane ? ((this.q.getContextAttributes?.() as any)?.desynchronized ? "on" : "asked, not given") : "off"}`, `Line ahead: ${this.lead} ms`, `Late frames: ${this.slow} of ${this.frames}`, `Late starts of a line: ${this.lateStart} of ${this.begin.length}`, `Late by width: ${Object.entries(this.byWidth).map(([w, [a, b]]) => `${w}: ${a}/${b}`).join(", ") || "-"}`, `Hand touches ignored: ${this.palms}`, `Strokes broken off: ${this.cut}`, `Strokes on all pages: ${this.pages.reduce((n, g) => n + g.strokes.length, 0)}`, `In between points: ${has("getCoalescedEvents")}, expected points: ${has("getPredictedEvents")}`, `Screen: ${Math.round(this.vw)} x ${Math.round(this.vh)}, ${this.dpr}x${Platform.isMobile ? ", mobile" : ""}`];
  }
  private count() {
    if (!this.panel?.isShown()) return; const el = this.panel, t = this.report(); el.empty(); for (const x of t) el.createDiv({ text: x });
    const f = el.createDiv({ cls: "bp-foot" }); f.createEl("button", { text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.join("\n")).then(() => new Notice("Copied."), () => new Notice("Copying is not allowed here."));
    f.createEl("button", { text: "Start again" }).onclick = () => { this.lag = []; this.cost = []; this.rate = []; this.gaps = []; this.byWidth = {}; this.begin = []; this.lateStart = 0; this.slow = this.frames = this.palms = this.cut = 0; this.count(); };
  }
}
