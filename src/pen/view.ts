import { Notice, Platform, type TFile, TextFileView, setIcon } from "obsidian";
import { Ahead, FAR, TAPS, first } from "./ahead";
import { type Box, GAP, H, INK, type Layer, type Page, type Settings, type Paper, type Stroke, W, YELLOW, around, band, count, cut, empty, even, expect, fresh, inside, pen, pieces, put, read, shape, sheet, shift, tail, touches, whole, write } from "./ink";
import { Back } from "./pdf";
import { type Item, item, load, placed } from "./items";
import { More } from "./more";
import { keep, merge } from "./keep";

export const VIEW = "base-pen-test";
/** What the plugin around this view adds: a way back, and rows under More. lab: rows for testing. */
export interface Around { type: string; lab: boolean; /** The plugin has its own column of tools. */ bare?: boolean; back?: () => void; more?: (v: PenView) => [string, string, () => void][]; /** What is written in this picture, as words or as a formula. */ readInk?: (picture: string, as: "text" | "math") => Promise<string>; /** a link to a page of this file */ link?: (v: PenView, page: number) => string; /** something was written on this page */ wrote?: (v: PenView, page: number) => void }
export const around_: Around = { type: VIEW, lab: true };
/** What the pages held before and after. The strokes themselves never change, so this costs next to nothing. */
type Step = { page: number; a: Stroke[]; b: Stroke[]; layers?: [Layer[], Layer[]]; /** all pages, when more than strokes changed */ all?: [Page[], Page[]] }[];
export type Tool = "pen" | "marker" | "eraser" | "part" | "lasso" | "text" | "shape" | "tape" | "hand" | "laser";
export type Form = "line" | "arrow" | "box" | "circle" | "triangle" | "diamond" | "axes" | "round" | "star" | "heart" | "curve" | "elbow";
const FORMS: [Form, string, string][] = [["line", "Line", "minus"], ["arrow", "Arrow", "move-up-right"], ["box", "Box", "square"], ["circle", "Circle", "circle"], ["triangle", "Triangle", "triangle"], ["diamond", "Diamond", "diamond"], ["axes", "Axes", "move-3d"], ["round", "Rounded box", "squircle"], ["star", "Star", "star"], ["heart", "Heart", "heart"], ["curve", "Curved arrow", "redo"], ["elbow", "Corner arrow", "corner-down-right"]];
const PENS: [Stroke["b"], string][] = [[undefined, "Ballpoint pen"], [1, "Fineliner"], [2, "Fountain pen"], [3, "Paintbrush"], [4, "Calligraphy pen"], [5, "Pencil"]];
interface Cache { cv: HTMLCanvasElement; scale: number }
const MOST = 10.5e6; // pixels in one page picture; iPadOS refuses canvases above 16.7 million
const LASER = "#e0142a", TAPES: [string, string][] = [["Grey", "#c9c9c9"], ["Sand", "#e6d3a3"], ["Yellow", "#f2c14e"], ["Pink", "#f4a6b8"], ["Blue", "#8fc9e8"], ["Green", "#9ad3a8"]];
const INKS: [string, string][] = [["Black", INK], ["Grey", "#8a8a8a"], ["Blue", "#1f4fd8"], ["Red", "#c8281e"], ["Green", "#1d7a3a"]], MARKS: [string, string][] = [["Yellow", YELLOW], ["Grey", "#d2d2d2"], ["Pink", "#ffb3cf"], ["Blue", "#a9d6ff"], ["Green", "#b9ecae"]];
const PAPERS: [Paper, string][] = [["blank", "Blank"], ["lined", "Lined"], ["squared", "Squared"], ["dotted", "Dotted"], ["cornell", "Cornell"]];

export class PenView extends TextFileView {
  pages: Page[] = [{ strokes: [] }];
  broken: string | null = null;
  x = 0; y = 0; z = 1; dpr = 1; vw = 0; vh = 0; left = 0; top = 0; private placed = false;
  box!: HTMLElement; private base!: HTMLCanvasElement; private live!: HTMLCanvasElement; private b!: CanvasRenderingContext2D; private l!: CanvasRenderingContext2D;
  cache = new Map<number, Cache>();
  tool: Tool = "pen"; private nib: Stroke["b"]; form: Form = "box"; private dash: Stroke["d"]; private filled = false; things = new More(this); guide: ((x: number, y: number, first: boolean) => [number, number]) | null = null; onState: (() => void) | null = null; private rubs: "eraser" | "part" = "eraser"; private width = 3; private ink = INK; private broad = 26; private mark = YELLOW;
  /** What was chosen last stays, on this device: the pen, its colour, saved pens. */
  private pref = { press: true, clean: true, scrub: false, rope: "free" as "free" | "box", takeInk: true, takeThings: true, only: false, size: 9, tape: "#c9c9c9", tapeWay: false, snap: true, eink: false, own: [] as string[], pens: [] as { b?: Stroke["b"]; w: number; c: string }[] }; private kept = "";
  private recall() { try { const d = JSON.parse((this.app as any).loadLocalStorage?.("base-pen") || "null"); if (!d) return; this.kept = JSON.stringify(d); Object.assign(this.pref, d.pref); this.nib = d.nib ?? undefined; this.width = d.width ?? 3; this.ink = d.ink ?? INK; this.broad = d.broad ?? 26; this.mark = d.mark ?? YELLOW; this.rubs = d.rubs === "part" ? "part" : "eraser"; this.finger = !!d.finger; if (Array.isArray(d.hand?.w) && d.hand.w.length === FAR.length && d.hand.w.every((r: unknown) => Array.isArray(r) && r.length === TAPS && r.every((v) => Number.isFinite(v) && Math.abs(v as number) < 60))) this.ahead = new Ahead(d.hand, 400 + Math.min(8000, d.hand.n / 10)); } catch { /* starts as new */ } }
  private remember() { const t = JSON.stringify({ pref: this.pref, nib: this.nib, width: this.width, ink: this.ink, broad: this.broad, mark: this.mark, rubs: this.rubs, finger: this.finger, ...(this.ahead.n > 500 ? { hand: { n: Math.min(1e6, this.ahead.n), w: this.ahead.w.map((r) => r.map((v) => +v.toFixed(3))) } } : {}) }); if (t === this.kept) return; this.kept = t; (this.app as any).saveLocalStorage?.("base-pen", t); }
  set: Settings = {}; get gap() { return this.set.tight ? 0 : GAP; } bare = false;
  layers: Layer[] = empty().layers; private paper: Paper = "blank"; pdf: string | undefined; back_: Back | null = null; tops: number[] = []; layer = 0; private menuEl: HTMLElement | null = null; private menuOf = ""; private still = 0; private rest: [number, number] = [0, 0]; private snap: "line" | "shape" | "form" | null = null; private finger = false; private lead = 16; private way: [number, number, number][] = [];
  private done: Step[] = []; private undone: Step[] = [];
  // what the pen does now
  id: number | null = null; on = 0; private now: Stroke | null = null; private drawn = 0; private rubbing: Stroke[] | null = null; private loop: number[] | null = null;
  private sel: { page: number; list: Stroke[]; things: Item[]; box: Box; el: HTMLElement; dx: number; dy: number; size: number } | null = null; private lifted: Set<unknown> | null = null; private saveLater = 0; private since = 0; private last: [number, number] = [0, 0];
  private stain: [number, number, number, number] | null = null;
  // fingers
  private hands = new Map<number, { x: number; y: number }>(); private from: { x: number; y: number; z: number; t: number } | null = null; private moved = 0; private vx = 0; private vy = 0; private vt = 0; private glide = 0; lastPen = 0;
  private frame = 0; private settle = 0;
  // numbers
  private panel!: HTMLElement; private lag: number[] = []; private cost: number[] = []; private rate: number[] = []; private gaps: number[] = []; private byWidth: Record<number, [number, number]> = {}; private slow = 0; private frames = 0; private palms = 0; private cut = 0; private seen = 0; private kind = "";
  private barEl: HTMLElement | null = null; private buttons: Record<string, HTMLElement> = {};

  getViewType() { return around_.type; }
  getIcon() { return "pen-line"; }

  // ---- file ----
  getViewData() { return this.broken ?? write({ pages: this.pages, layers: this.layers, paper: this.paper, pdf: this.pdf, set: this.set }); }
  setViewData(data: string, clear: boolean) {
    this.end(false); this.unselect(); window.clearTimeout(this.saveLater); this.since = 0;
    try { const d = read(data); this.pages = d.pages; this.layers = d.layers; this.paper = d.paper; this.set = d.set ?? {}; this.broken = null; this.tops = []; this.drop2(); void this.under(d.pdf); if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id; }
    catch (e) { this.broken = data; this.pages = [{ strokes: [] }]; new Notice(`This page could not be read (${(e as Error).message}). It is left as it is.`, 0); }
    this.done = []; this.undone = []; this.owed = []; this.cache.clear(); if (clear) this.placed = false; this.measure(); this.state();
  }
  clear() { Object.assign(this, empty()); this.set = {}; this.tops = []; this.drop2(); void this.under(undefined); this.layer = 0; this.broken = null; this.done = []; this.undone = []; this.owed = []; this.cache.clear(); }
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
  changed() { this.state(); if (this.broken !== null) return; if (!this.since) this.since = performance.now(); this.plan(); }
  /** Saves in a pause of the hand: writing the file in the middle of a word costs a picture. After 10 seconds it does not wait any more. */
  private plan() {
    window.clearTimeout(this.saveLater); this.saveLater = window.setTimeout(() => { const t = performance.now(); if (this.id !== null || (t - this.lastPen < 900 && t - this.since < 10000)) this.plan(); else this.keepNow(); }, 1000);
  }
  private keepNow() { if (!this.since) return; window.clearTimeout(this.saveLater); this.since = 0; if (this.broken === null && this.file) void this.save().then(() => { if (this.file && this.broken === null) return keep(this.file.path, this.getViewData()); }).catch((e) => console.error("Base Pen: saving", e)); }
  /** What another device wrote on this notebook comes in, as one step back. */
  join(text: string) { const d = read(text); this.edit(() => { const m = merge({ pages: this.pages, layers: this.layers, paper: this.paper, pdf: this.pdf, set: this.set }, d); this.pages.splice(0, this.pages.length, ...m.pages); this.layers = m.layers; }); this.keepNow(); return this.save(); }
  setEphemeralState(s: any) { const m = /page=(\d+)/.exec(s?.subpath ?? ""); if (m) window.setTimeout(() => this.goTo(+m[1]), 60); (super.setEphemeralState as any)?.call(this, s); }

  // ---- looks ----
  async onOpen() {
    this.recall(); const el = this.contentEl; el.empty(); el.addClass("bp"); el.toggleClass("is-eink", this.pref.eink); el.closest(".workspace-leaf-content")?.addClass("bp-leaf");
    const bar = el.createDiv({ cls: "bp-bar", attr: { role: "toolbar", "aria-label": "Tools" } });
    const add = (key: string, icon: string, name: string, go: () => void) => { const b = bar.createEl("button", { attr: { "aria-label": name } }); setIcon(b, icon); b.onclick = go; return (this.buttons[key] = b); };
    if (around_.back) add("back", "chevron-left", "Back to Desk", around_.back);
    // Tap a tool to take it, tap it again for what it can do.
    const use = (key: string, t: () => Tool) => () => { const same = this.tool === t(); this.tool = t(); this.unselect(); if (same) this.menu(key); else this.shut(); this.state(); };
    add("pen", "pen-line", "Pen", use("pen", () => "pen")); add("marker", "highlighter", "Highlighter", use("marker", () => "marker")); add("eraser", "eraser", "Eraser", use("eraser", () => this.rubs)); add("lasso", "lasso", "Lasso", use("lasso", () => "lasso")); add("text", "case-sensitive", "Text box", () => this.take("text")); add("shape", "shapes", "Shapes", use("shape", () => "shape")); add("add", "square-plus", "Add", () => this.menu("add")); add("pages", "layout-grid", "Pages", () => this.things.strip());
    add("undo", "undo-2", "Undo", () => this.back()); add("redo", "redo-2", "Redo", () => this.again());
    add("layers", "layers", "Layers", () => this.menu("layers")); add("paper", "notebook-text", "Paper", () => this.menu("paper")); add("more", "ellipsis", "More", () => this.menu("more"));
    for (const k of ["pen", "marker", "eraser", "shape", "add", "layers", "paper", "more"]) this.buttons[k].addClass("has-more");
    this.barEl = bar;
    this.box = el.createDiv({ cls: "bp-paper" }); this.base = this.box.createEl("canvas"); this.quick = this.box.createEl("canvas"); this.live = this.box.createEl("canvas");
    this.b = this.base.getContext("2d", { alpha: false })!; this.l = this.live.getContext("2d")!; this.q = this.quick.getContext("2d", { desynchronized: true })!;
    this.panel = el.createDiv({ cls: "bp-panel" }); this.panel.hide();
    const on = (t: string, f: (e: any) => void) => this.registerDomEvent(this.live, t as any, f, { passive: false } as any);
    on("pointerdown", (e) => this.down(e)); on("pointermove", (e) => this.move(e)); on("pointerup", (e) => this.up(e, false)); on("pointercancel", (e) => this.up(e, true)); on("lostpointercapture", (e) => this.up(e, false));
    on("pointerleave", (e: PointerEvent) => { if (this.id === null && e.pointerType !== "touch") this.wipe(); });
    // Without this the page scrolls, the text menu comes, or Obsidian pulls its side bar in while you write.
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"]) on(t, this.quiet);
    for (const t of ["contextmenu", "selectstart", "dragstart"]) on(t, (e) => e.preventDefault());
    on("wheel", (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY / 200), e.clientX - this.left, e.clientY - this.top); else { const y = this.y; this.x -= e.deltaX; this.y -= e.deltaY; if (this.set.side) { this.keep(); const now = performance.now(), d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : this.y === y ? e.deltaY : 0; if (Math.abs(d) > 3 && now - this.wheeled > 350 && this.pages[this.solo + Math.sign(d)]) { this.wheeled = now; this.goTo(this.solo + 1 + Math.sign(d)); return; } if (this.y !== y) this.wheeled = now; } } this.look(); });
    const quit = (this.app.workspace as any)?.on?.("quit", (all: any) => all?.add?.(() => this.flush())); if (quit) this.registerEvent(quit);
    this.registerDomEvent(document, "visibilitychange", () => { if (document.hidden) { this.end(false); this.keepNow(); } });
    this.registerDomEvent(document, "keydown", (e: KeyboardEvent) => this.key(e)); this.registerDomEvent(document, "paste", (e: ClipboardEvent) => { if (this.mine(e.target)) this.pasted(e); });
    const o = new ResizeObserver(() => this.measure()); o.observe(this.box); this.register(() => o.disconnect());
    this.measure(); this.state();
  }
  /** What was written last is in the file before the page goes away: closed, another file in its place, or Obsidian quits. */
  private async flush() { if (this.id !== null || this.now) this.end(false); if (!this.since || this.broken !== null || !this.file) return; window.clearTimeout(this.saveLater); this.since = 0; try { await this.save(); } catch (e) { console.error("Base Pen: saving at the end", e); new Notice("The last lines could not be saved: " + (e as Error).message, 0); } }
  async onUnloadFile(f: TFile) { await this.flush(); await (super.onUnloadFile as any)?.call(this, f); }
  async onClose() { await this.flush(); this.end(false); this.things.close(); this.unselect(); window.clearTimeout(this.saveLater); window.clearTimeout(this.chores); this.owed = []; window.cancelAnimationFrame(this.frame); window.cancelAnimationFrame(this.glide); window.clearTimeout(this.settle); this.cache.clear(); this.back_?.close(); this.back_ = null; this.drop2(); }
  onResize() { this.measure(); }
  state() {
    this.remember();
    this.barEl?.toggle(!around_.bare); this.onState?.(); const b = this.buttons; if (!b.pen) return; const mark = (k: string, on: boolean) => { b[k].toggleClass("is-on", on); b[k].setAttribute("aria-pressed", String(on)); };
    for (const t of ["pen", "marker", "lasso", "text", "shape"]) mark(t, this.tool === t); mark("eraser", this.tool === "eraser" || this.tool === "part"); b.pen.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.ink}` }); b.marker.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.mark}` });
    (b.undo as HTMLButtonElement).disabled = !this.done.length; (b.redo as HTMLButtonElement).disabled = !this.undone.length;
  }

  // ---- what a tool can do ----
  take(t: Tool) { this.end(false); this.unselect(); this.things.drop(); this.shut(); this.tool = t === "eraser" ? this.rubs : t; this.state(); }
  get fingers() { return this.finger; }
  flipFinger() { this.finger = !this.finger; this.state(); }
  get inkColour() { return this.ink; }
  /** The card of a tool, beside a button of the plugin's own column. */
  card(key: string, at: HTMLElement) { this.anchor = at; this.menu(key); }
  open2(key: string) { this.menu(key); }
  get paperNow() { return this.paper; }
  /** The notebook looks different from now on. */
  newLook() { this.tops = []; this.cache.clear(); this.paint(true); this.look(); this.state(); this.set.lock && this.unselect(); if (!this.since) this.since = performance.now(); this.keepNow(); }
  private anchor: HTMLElement | null = null; private wider = false;
  shut() { this.menuEl?.remove(); this.menuEl = null; this.menuOf = ""; }
  private menu(key: string, again = false) {
    const was = this.menuOf; if (!again && was !== key && !around_.bare) this.anchor = null; this.shut(); if (was === key && !again) return; this.menuOf = key; const m = (this.menuEl = this.contentEl.createDiv({ cls: "bp-menu" })), b = this.anchor ?? this.buttons[key] ?? this.buttons.more, redo = () => { this.state(); this.menu(key, true); };
    const title = (t: string) => m.createDiv({ cls: "bp-menu-title", text: t }), row = (t: string, on: boolean, go: () => void, icon = "") => { const x = m.createEl("button", { cls: "bp-row", attr: { "aria-pressed": String(on) } }); if (icon) setIcon(x.createSpan(), icon); x.createSpan({ text: t }); x.toggleClass("is-on", on); x.onclick = go; return x; };
    const line = () => m.createDiv({ cls: "bp-choices" }), widths = (l: number[], now: number, scale: number, set: (n: number) => void) => { const d = line(); l.forEach((w, i) => { const x = d.createEl("button", { attr: { "aria-label": ["Thin", "Medium", "Thick", "Very thick"][i] } }); x.createSpan({ cls: "bp-dot" }).setCssStyles({ width: w * scale + "px", height: w * scale + "px" }); x.toggleClass("is-on", w === now); x.onclick = () => { set(w); redo(); }; }); };
    const flip = (t: string, on: boolean, go: () => void) => row(t, on, () => { go(); redo(); }).addClass("is-switch");
    const slide = (name: string, a: number, b: number, now: number, set: (n: number) => void) => { const i = m.createEl("input", { type: "range", cls: "bp-slide", attr: { min: a, max: b, step: 0.5, value: now, "aria-label": name } }); i.value = String(now); i.oninput = () => { set(+i.value); this.remember(); }; i.onchange = () => redo(); };
    const mine = () => { const is = (q: { b?: Stroke["b"]; w: number; c: string }) => (q.b ?? 0) === (this.nib ?? 0) && q.w === this.width && q.c === this.ink, l = this.pref.pens, d = m.createDiv({ cls: "bp-choices is-many" }); l.forEach((q, n) => { const x = d.createEl("button", { attr: { "aria-label": `My pen ${n + 1}` } }); x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: q.c, width: Math.min(26, 6 + q.w * 1.6) + "px", height: Math.min(26, 6 + q.w * 1.6) + "px" }); x.toggleClass("is-on", is(q)); x.onclick = () => { this.nib = q.b; this.width = q.w; this.ink = q.c; redo(); }; }); const had = l.findIndex(is); if (had >= 0) row("Forget this pen", false, () => { this.pref.pens = l.filter((_, n) => n !== had); redo(); }, "minus"); else if (l.length < 8) row("Keep this pen", false, () => { this.pref.pens = [...l, { b: this.nib, w: this.width, c: this.ink }]; redo(); }, "plus"); };
    const colours = (l: [string, string][], now: string, set: (c: string) => void) => { l = [...l, ...this.pref.own.filter((c) => !l.some((q) => q[1] === c)).map((c) => ["Own colour " + c, c] as [string, string])]; const d = line(); for (const [n, c] of l) { const x = d.createEl("button", { attr: { "aria-label": n } }); x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: c }); x.toggleClass("is-on", c === now); x.onclick = () => { set(c); redo(); }; } d.addClass("is-many"); const any = d.createEl("label", { cls: "bp-any", attr: { "aria-label": "Any colour" } }); setIcon(any.createSpan(), "palette"); const i = any.createEl("input", { type: "color" }); i.value = /^#[0-9a-f]{6}$/i.test(now) ? now : "#1f4fd8"; i.onchange = () => { this.pref.own = [i.value, ...this.pref.own.filter((c) => c !== i.value)].slice(0, 4); set(i.value); redo(); }; };
    if (key === "pen") { title("Pen"); for (const [k, n] of PENS) row(n, this.nib === k, () => { this.nib = k; redo(); }); widths([2, 3, 5, 8], this.width, 2, (w) => (this.width = w)); slide("Width of the pen", 1, 20, this.width, (w) => (this.width = w)); colours(INKS, this.ink, (c) => (this.ink = c)); mine();
      if (!this.wider) row("More", false, () => { this.wider = true; redo(); }, "ellipsis"); else { flip("Clean shapes when held", this.pref.clean, () => (this.pref.clean = !this.pref.clean)); flip("Scribble to erase", this.pref.scrub, () => (this.pref.scrub = !this.pref.scrub)); flip("Pressure", this.pref.press, () => (this.pref.press = !this.pref.press)); flip("E-ink screen", this.pref.eink, () => { this.pref.eink = !this.pref.eink; this.contentEl.toggleClass("is-eink", this.pref.eink); }); this.wider = false; } m.createDiv({ cls: "bp-hint", text: "Hold the pen still at the end: a line gets straight, a circle, box or triangle gets clean." }); }
    if (key === "shape") { title("Shapes"); const d = m.createDiv({ cls: "bp-choices is-many" }); for (const [k, n, i] of FORMS) { const x = d.createEl("button", { attr: { "aria-label": n, "aria-pressed": String(this.form === k) } }); setIcon(x, i); x.toggleClass("is-on", this.form === k); x.onclick = () => { this.form = k; redo(); }; } widths([2, 3, 5, 8], this.width, 2, (w) => (this.width = w)); colours(INKS, this.ink, (c) => (this.ink = c)); flip("Dashes", this.dash === 1, () => (this.dash = this.dash === 1 ? undefined : 1)); flip("Dots", this.dash === 2, () => (this.dash = this.dash === 2 ? undefined : 2)); flip("Filled", this.filled, () => (this.filled = !this.filled)); }
    if (key === "add") { title(`Add after page ${this.pageNow}`); for (const [n, i, go] of this.things.adds()) row(n, false, () => { this.shut(); go(); }, i); }
    if (key === "marker") { title("Highlighter"); widths([16, 26, 40], this.broad, 0.55, (w) => (this.broad = w)); slide("Width of the highlighter", 8, 70, this.broad, (w) => (this.broad = w)); colours(MARKS, this.mark, (c) => (this.mark = c)); }
    if (key === "eraser") { title("Eraser"); for (const [t, n] of [["eraser", "Whole line"], ["part", "Only a part"]] as ["eraser" | "part", string][]) row(n, this.rubs === t, () => { this.tool = this.rubs = t; redo(); }); widths([5, 9, 18, 32], this.pref.size, 0.9, (w) => (this.pref.size = w)); flip("Only the highlighter", this.pref.only, () => (this.pref.only = !this.pref.only)); row("Clear this page", false, () => { this.shut(); this.wipePage(); }, "trash-2"); }
    if (key === "lasso") { title("Lasso"); row("Draw around it", this.pref.rope === "free", () => { this.pref.rope = "free"; redo(); }, "lasso"); row("Pull a box", this.pref.rope === "box", () => { this.pref.rope = "box"; redo(); }, "square-dashed"); m.createDiv({ cls: "bp-hint", text: "It takes" }); flip("Writing", this.pref.takeInk, () => (this.pref.takeInk = !this.pref.takeInk)); flip("Text, pictures and the rest", this.pref.takeThings, () => (this.pref.takeThings = !this.pref.takeThings)); row("Take all of this page", false, () => { this.shut(); this.all(); }, "box-select"); if (this.canPaste) row("Paste", false, () => { this.shut(); void this.paste(); }, "clipboard-paste"); }
    if (key === "tape") { title("Cover tape"); row("Pull a box", !this.pref.tapeWay, () => { this.pref.tapeWay = false; redo(); }); row("Draw by hand", this.pref.tapeWay, () => { this.pref.tapeWay = true; redo(); }); if (this.pages.some((g) => g.pdf)) flip("Snap to printed words", this.pref.snap, () => (this.pref.snap = !this.pref.snap)); colours(TAPES, this.pref.tape, (c) => (this.pref.tape = c)); row("Show or cover all here", false, () => { this.shut(); this.things.tapes(); }, "eye"); m.createDiv({ cls: "bp-hint", text: "Tap a tape to look under it." }); }
    if (key === "paper") { title("Paper"); for (const [k, n] of PAPERS) row(n, this.paper === k, () => { this.paper = k; this.again2(); this.changed(); redo(); }); }
    if (key === "layers") {
      title("Layers"); for (const l of [...this.layers].reverse()) { const d = m.createDiv({ cls: "bp-layer" }), x = d.createEl("button", { cls: "bp-row", text: l.name, attr: { "aria-pressed": String(l.id === this.layer) } }); x.toggleClass("is-on", l.id === this.layer); x.onclick = () => { this.layer = l.id; if (l.off) this.see(l, true); redo(); };
        const eye = d.createEl("button", { attr: { "aria-label": (l.off ? "Show " : "Hide ") + l.name } }); setIcon(eye, l.off ? "eye-off" : "eye"); eye.onclick = () => { this.see(l, !!l.off); redo(); };
        const out = d.createEl("button", { attr: { "aria-label": "Delete " + l.name } }); setIcon(out, "trash-2"); (out as HTMLButtonElement).disabled = this.layers.length < 2; out.onclick = () => { this.dropLayer(l); redo(); }; }
      row("Add a layer", false, () => { const was = this.layers, id = Math.max(...was.map((l) => l.id)) + 1; let n = was.length + 1; while (was.some((l) => l.name === "Layer " + n)) n++; this.layers = [...was, { id, name: "Layer " + n }]; this.layer = id; this.did([{ page: 0, a: this.pages[0].strokes, b: this.pages[0].strokes, layers: [was, this.layers] }]); redo(); }, "plus");
      m.createDiv({ cls: "bp-hint", text: "You write, erase and lasso only on the marked layer." });
    }
    if (key === "more") {
      title("More"); if (this.pages.length > 1 || this.pages[0].pdf) m.createDiv({ cls: "bp-hint", text: `Page ${this.pageNow} of ${this.pageCount}` }); for (const [t, i, f] of [...this.things.rows(), ...this.extra, ...(around_.more?.(this) ?? [])]) row(t, false, () => { this.shut(); f(); }, i); row("Fit the page", false, () => { this.placed = false; this.measure(); this.shut(); }, "maximize"); row("Finger draws", this.finger, () => { this.finger = !this.finger; redo(); }, "pointer");
      if (around_.lab) { const feel = !this.lane && this.lead === 16 ? 1 : this.lane && this.lead === 16 ? 2 : this.lane && this.lead === 22 ? 3 : 0;
      row("Pen feel: " + (feel || "own"), false, () => { const f = (feel % 3) + 1; this.lane = f > 1; this.lead = f === 3 ? 22 : 16; this.count(); redo(); }, "gauge");
      row("Look-ahead: " + (this.old ? "earlier one" : "learns your hand"), !this.old, () => { this.old = !this.old; redo(); }, "wand-sparkles");
      row("Line ahead: " + ["off", "normal", "more", "strong"][[0, 16, 22, 28].indexOf(this.lead)], this.lead > 0, () => { this.lead = this.lead === 0 ? 16 : this.lead === 16 ? 22 : this.lead === 22 ? 28 : 0; this.count(); redo(); }, "zap");
      row("Test: add 3000 strokes", false, () => { this.shut(); this.fill(); }, "waves"); row("Numbers", this.panel.isShown(), () => { this.shut(); this.numbers(); }, "activity"); }
    }
    const top = b.getBoundingClientRect().top - this.contentEl.getBoundingClientRect().top; m.setCssStyles({ top: Math.max(4, Math.min(top, this.contentEl.clientHeight - m.offsetHeight - (around_.bare ? 48 : 4))) + "px" });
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
  draw(c: CanvasRenderingContext2D, n: number, r: number[], fine = false, under?: (c: CanvasRenderingContext2D) => void) {
    const g = this.pages[n]; sheet(c, this.bare ? "blank" : g.paper ?? (g.pdf ? "blank" : this.paper), r, this.tall(n), g.bg); if (g.pdf) { const f = this.frameOf(n); if (g.frame) { c.fillStyle = "#fff"; c.fillRect(f[0], f[1], f[2], f[3]); } if (under) under(c); else this.backOf(g)?.paint(c, g.pdf, f, fine); }
    const all = g.strokes, low = this.layers[0]?.id, things = (up: boolean) => { for (const i of g.items ?? []) if (!!i.up === up && !this.lifted?.has(i)) item(c, i, this.photo); pen(c); }; things(false); if (this.layers[0]?.off) things(true);
    for (const l of this.layers) { if (!l.off) for (const s of all) if ((s.l ?? 0) === l.id && !this.lifted?.has(s) && s.box[0] <= r[2] + 2 && s.box[2] >= r[0] - 2 && s.box[1] <= r[3] + 2 && s.box[3] >= r[1] - 2) { if (s.t && this.things.later(s.t)) { c.globalAlpha = 0.16; whole(c, s); c.globalAlpha = 1; } else whole(c, s); } if (l.id === low && !l.off) things(true); }
    const { head, nums } = this.set, h = this.tall(n), say = (t: string) => t.replace(/\{title\}/g, this.file?.basename ?? "").replace(/\{page\}/g, String(n + 1)).replace(/\{pages\}/g, String(this.pages.length)); if (head || nums) { c.save(); c.fillStyle = "#777"; c.font = "17px Helvetica, Arial, sans-serif"; c.textBaseline = "alphabetic"; c.textAlign = "center"; if (head) c.fillText(say(head), W / 2, 30); if (nums) c.fillText(String(n + 1), W / 2, h - 18); c.restore(); }
  }
  /** Where a line may go: its page, and where pages touch also the next one. */
  private room(c: CanvasRenderingContext2D) { const h = this.tall(this.on), m = this.set.tight ? h : 0; c.rect(0, -m, W, h + 2 * m); }
  /** The page in front, when only one is shown. */
  private solo = 0;
  get pageNow() { if (this.set.side) return Math.min(this.solo, this.pages.length - 1) + 1; return this.pageAt((this.vh / 2 - this.y) / this.z) + 1; }
  get pageCount() { return this.pages.length; }
  goTo(n: number) { const k = Math.max(0, Math.min(this.pages.length - 1, n - 1)); this.solo = k; this.y = 12 - this.topOf(k) * this.z; this.look(); }
  /** Brings a place on a page into view, when it is not. */
  toSee(n: number, y: number, h: number) { this.solo = n; const a = this.y + (this.topOf(n) + y) * this.z, b = a + h * this.z; if (a >= 60 && b <= this.vh - 64) return; this.y += b - a > this.vh - 80 ? 60 - a : a < 60 ? 70 - a : this.vh - 72 - b; this.keep(); this.look(); }
  frameOf(n: number) { return this.pages[n].frame ?? [0, 0, W, this.tall(n)]; }
  /** Pictures on pages, loaded when first needed. */
  private photos = new Map<string, HTMLImageElement | null>();
  photo = (path: string): HTMLImageElement | null => {
    const had = this.photos.get(path); if (had !== undefined) return had?.complete && had.naturalWidth ? had : null; const f = this.app.vault.getFileByPath(path); if (!f) { this.photos.set(path, null); return null; }
    this.photos.set(path, null); void load(this.app, f).then((i) => { if (!this.photos.has(path)) return; this.photos.set(path, i); this.pages.forEach((g, n) => { if (g.items?.some((x) => x.t === "pic" && x.path === path)) this.redo(n, [0, 0, W, this.tall(n)]); }); this.calm(); }, () => {}); return null;
  };
  private calm() { if (this.id === null && performance.now() - this.lastPen > 300) this.paint(true); else { this.late = true; this.rested(); } }
  /** The PDF of a page. A notebook can use several. */
  books = new Map<string, Back | null>();
  backOf(g: Page): Back | null {
    if (!g.from) return this.back_; const had = this.books.get(g.from); if (had !== undefined) return had; const path = g.from; this.books.set(path, null);
    void Back.open(this.app, path).then((doc) => { if (!this.books.has(path)) { void doc.destroy?.(); return; } this.books.set(path, this.backFor(doc, path)); this.paint(true); }, (e: Error) => { new Notice(`${e.message}. What you wrote is still here.`, 9000); }); return null;
  }
  private backFor(doc: unknown, from?: string) { return new Back(doc, () => this.id !== null, (n) => { this.pages.forEach((g, i) => { if (g.pdf === n && g.from === from) this.redo(i, [0, 0, W, this.tall(i)]); }); this.calm(); }); }
  private drop2() { for (const b of this.books.values()) b?.close(); this.books.clear(); this.photos.clear(); }

  // ---- what is where ----
  private measure() {
    if (!this.box) return; const r = this.box.getBoundingClientRect(); if (!r.width || !r.height) return;
    this.left = r.left; this.top = r.top; const d = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (this.base.width !== w || this.base.height !== h || d !== this.dpr) { for (const c of [this.base, this.quick, this.live]) { c.width = w; c.height = h; } this.dpr = d; }
    const fitted = this.placed && this.vw > 0 && r.width !== this.vw && Math.abs(this.z - Math.min(1.6, (this.vw - 24) / W)) < 0.002; if (fitted) { const z = Math.min(1.6, (r.width - 24) / W), at = (12 - this.y) / this.z; this.z = z; this.y = 12 - at * z; } // a page as wide as its room stays so
    this.vw = r.width; this.vh = r.height;
    if (!this.placed) { this.placed = true; this.z = Math.min(1.6, (this.vw - 24) / W); this.x = (this.vw - W * this.z) / 2; this.y = 12; }
    this.look();
  }
  private keep() {
    const one = !!this.set.side; if (one) this.solo = Math.max(0, Math.min(this.solo, this.pages.length - 1));
    const w = W * this.z, h = (one ? this.tall(this.solo) : this.topOf(this.pages.length) - this.gap) * this.z, m = 12, t = one ? this.topOf(this.solo) * this.z : 0;
    this.x = w + 2 * m <= this.vw ? (this.vw - w) / 2 : Math.min(m, Math.max(this.vw - w - m, this.x));
    this.y = h + 2 * m <= this.vh ? (one ? (this.vh - h) / 2 : m) - t : Math.min(m - t, Math.max(this.vh - h - m - t, this.y));
  }
  private zoom(by: number, cx: number, cy: number) { const z = Math.min(8, Math.max(0.25, this.z * by)), k = z / this.z; this.x = cx - (cx - this.x) * k; this.y = cy - (cy - this.y) * k; this.z = z; }
  tall(n: number) { return this.pages[n]?.h ?? H; }
  topOf(n: number) { if (this.tops.length !== this.pages.length + 1) { let y = 0; this.tops = [0, ...this.pages.map((g) => (y += (g.h ?? H) + this.gap))]; } return this.tops[n]; }
  pageAt(wy: number) { if (this.set.side) return Math.max(0, Math.min(this.solo, this.pages.length - 1)); let a = 0, b = this.pages.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.topOf(m) - this.gap / 2 <= wy) a = m; else b = m - 1; } return a; }

  /** Moved or zoomed: pictures at once, sharp lines when it is quiet. */
  look() {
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
  redo(n: number, r: [number, number, number, number]) {
    this.pay(); const c = this.cache.get(n); if (!c) return; const g = c.cv.getContext("2d", { alpha: false })!, k = c.scale;
    const x = Math.floor(r[0] * k) - 1, y = Math.floor(r[1] * k) - 1, w = Math.ceil(r[2] * k) + 1 - x, h = Math.ceil(r[3] * k) + 1 - y;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.setTransform(k, 0, 0, k, 0, 0); this.draw(g, n, [r[0] - 2 / k, r[1] - 2 / k, r[2] + 2 / k, r[3] + 2 / k]);
    g.restore();
  }
  paint(sharp: boolean) {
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
    this.placeSel(); this.things.follow(); if (this.now && !this.now.k && !this.snap) { c.save(); this.aim(c, this.on); c.beginPath(); this.room(c); c.clip(); pen(c, this.now); pieces(c, this.now, 1, count(this.now)); c.restore(); }
  }
  /** What the PDF has to draw: pages on the screen, the part you zoomed into, then the next page. */
  private order(a: number, e: number) {
    const k = this.z * this.dpr, all = new Map<Back, { jobs: { n: number; scale: number; part: [number, number, number, number] | null }[]; keep: Set<number> }>(), of = (g: Page) => { const b = this.backOf(g); if (!b) return null; let o = all.get(b); if (!o) all.set(b, (o = { jobs: [], keep: new Set() })); return o; };
    if (!this.back_ && !this.books.size && !this.pages[a]?.from) return; if (this.back_) all.set(this.back_, { jobs: [], keep: new Set() }); for (const b of this.books.values()) if (b) all.set(b, { jobs: [], keep: new Set() });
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
  private settleInk(s: Stroke) { const c = this.b; if (count(s) <= this.drawn) return; c.save(); this.aim(c, this.on); c.beginPath(); this.room(c); c.clip(); pen(c, s); pieces(c, s, this.drawn, count(s)); c.restore(); this.drawn = count(s); }
  private swift(s: Stroke, ahead: number[]) {
    this.sweep(); const n = count(s), from = Math.max(1, Math.min(this.drawn, n) - 10), c = this.q, k = this.z * this.dpr, ox = this.x * this.dpr, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr; let a = 1e9, b = 1e9, d = -1e9, e = -1e9;
    const see = (x: number, y: number) => { a = Math.min(a, x); b = Math.min(b, y); d = Math.max(d, x); e = Math.max(e, y); }; for (let i = Math.max(0, from - 2); i < n; i++) see(s.p[i * 3], s.p[i * 3 + 1]); for (let i = 0; i < ahead.length; i += 2) see(ahead[i], ahead[i + 1]);
    c.save(); this.aim(c, this.on); c.beginPath(); this.room(c); c.clip(); pen(c, s); pieces(c, s, from, n); tail(c, s, ahead); c.restore(); const m = s.w * k + 4;
    this.qr = [Math.max(0, Math.floor(a * k + ox - m)), Math.max(0, Math.floor(b * k + oy - m)), Math.min(this.quick.width, Math.ceil(d * k + ox + m)), Math.min(this.quick.height, Math.ceil(e * k + oy + m))];
  }
  private wipe() { const r = this.stain; if (!r) return; this.l.setTransform(1, 0, 0, 1, 0, 0); this.l.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); this.stain = null; }
  private spot(xs: number[], ys: number[], by: number) { const w = this.live.width, h = this.live.height; this.stain = [Math.max(0, Math.floor(Math.min(...xs) - by)), Math.max(0, Math.floor(Math.min(...ys) - by)), Math.min(w, Math.ceil(Math.max(...xs) + by)), Math.min(h, Math.ceil(Math.max(...ys) + by))]; }
  private ring(cx: number, cy: number, r: number, full: boolean) {
    this.wipe(); const d = this.dpr, c = this.l; c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.arc(cx * d, cy * d, r * d, 0, 7);
    if (full) { c.fillStyle = "#111"; c.fill(); } else { c.strokeStyle = "#777"; c.lineWidth = d; c.stroke(); } this.spot([cx * d], [cy * d], r * d + 3 * d);
  }
  private tip(ahead: number[]) {
    const s = this.now!, k = this.z * this.dpr, n = s.p.length; this.wipe(); if (!n) return; if (this.lane && !s.k && !this.snap) { this.swift(s, ahead); return; } this.sweep();
    if (s.k || this.snap) { const g = this.l, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, ox = this.x * this.dpr; g.save(); this.aim(g, this.on); g.beginPath(); g.rect(0, 0, W, this.tall(this.on)); g.clip(); if (s.k) band(g, s); else { pen(g, s); whole(g, s); } g.restore(); this.spot([s.box[0] * k + ox, s.box[2] * k + ox], [s.box[1] * k + oy, s.box[3] * k + oy], 4); return; } const c = this.l; c.save(); this.aim(c, this.on); c.beginPath(); this.room(c); c.clip(); pen(c, s); tail(c, s, ahead); c.restore();
    const xs = [s.p[n - 3]], ys = [s.p[n - 2]]; if (n > 3) { xs.push(s.p[n - 6]); ys.push(s.p[n - 5]); } for (let i = 0; i < ahead.length; i += 2) { xs.push(ahead[i]); ys.push(ahead[i + 1]); }
    const oy = (this.y + this.topOf(this.on) * this.z) * this.dpr; this.spot(xs.map((x) => x * k + this.x * this.dpr), ys.map((y) => y * k + oy), s.w * k + 4);
  }

  // ---- hands ----
  private at(e: PointerEvent): [number, number] { return [(e.clientX - this.left - this.x) / this.z, (e.clientY - this.top - this.y) / this.z - this.topOf(this.on)]; }
  private draws(e: PointerEvent) { return !this.set.lock && this.tool !== "hand" && (e.pointerType === "pen" || (e.pointerType === "mouse" && e.button === 0) || (e.pointerType === "touch" && this.finger)); }
  private down(e: PointerEvent) {
    e.preventDefault(); const r = this.box.getBoundingClientRect(); this.left = r.left; this.top = r.top; const t = performance.now();
    if (!this.draws(e)) {
      if (e.pointerType !== "touch" && this.tool !== "hand" && !this.set.lock) return;
      if (this.id !== null || (t - this.lastPen < 400 && this.tool !== "hand") || e.width > 70 || e.height > 70) { this.palms++; return; }
      window.cancelAnimationFrame(this.glide); this.glide = 0; this.hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.most = Math.max(this.hands.size, this.hands.size === 1 ? 1 : this.most); if (this.hands.size === 1) { this.most = 1; this.sway = 0; this.from = { x: this.x, y: this.y, z: this.z, t }; this.moved = 0; } this.vx = this.vy = 0; this.vt = t; this.tapAt = [e.clientX, e.clientY]; this.hold(e); return;
    }
    if (this.broken !== null) { new Notice("This page could not be read, so nothing is written on it."); return; }
    if (this.id !== null) { if (e.pointerType === "touch") return; this.end(true); }
    // The hand often lands just before the pen: what it moved goes back.
    if (this.hands.size) { if (this.from && t - this.from.t < 500) { this.x = this.from.x; this.y = this.from.y; this.z = this.from.z; } this.palms += this.hands.size; this.hands.clear(); this.paint(false); }
    window.cancelAnimationFrame(this.glide); this.glide = 0; if (e.pointerType === "pen") this.lastPen = t;
    this.on = this.pageAt((e.clientY - this.top - this.y) / this.z); this.id = e.pointerId; this.kind = e.pointerType; this.seen = 0; this.hold(e);
    let [x, y] = this.at(e); this.last = [x, y]; this.shut(); this.snap = null;
    this.unselect(); this.things.drop(); const back = e.button === 5 || (e.buttons & 32) !== 0 || (e.pointerType === "pen" && e.button === 2);
    if (back || this.tool === "eraser" || this.tool === "part") { this.rubbing = this.pages[this.on].strokes; this.rub([[x, y]]); this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false); return; }
    if (this.tool === "lasso" || (this.tool === "tape" && this.pref.tapeWay)) { this.loop = [x, y]; return; }
    if (this.tool === "text" || this.tool === "tape") { this.pull = [x, y, x, y]; return; }
    if (this.guide) [x, y] = this.guide(x, y, true);
    this.live.toggleClass("is-marker", this.tool === "marker");
    const own = this.layers.find((l) => l.id === this.layer)!; if (own.off) this.see(own, true);
    const t0 = this.things.recording ? Math.round(Date.now() / 100) / 10 : undefined; this.now = this.tool === "laser" ? fresh(4, { c: LASER, b: 1 }) : this.tool === "marker" ? fresh(this.broad, { k: 1, c: this.mark === YELLOW ? undefined : this.mark, l: this.layer, t: t0 }) : fresh(this.width, { c: this.ink === INK ? (this.nib === 5 && this.tool === "pen" ? "#6b6b6b" : undefined) : this.ink, l: this.layer, b: this.tool === "pen" ? this.nib : 1, d: this.tool === "shape" ? this.dash : undefined, t: t0 });
    if (this.tool === "shape") { this.snap = "form"; put(this.now, x, y, 0.5, 0); this.drawn = 1; this.start = t; return; }
    this.rest = [e.clientX, e.clientY]; this.wait(); this.drawn = 1; this.way = [[x, y, e.timeStamp]]; this.sure = e.pointerType === "pen"; this.ahead.start([x, y, e.timeStamp]); put(this.now, x, y, this.press(e), 0); this.tip([]); this.time(e, t, 1); this.start = t; this.first = 1; this.beat = t; this.watch();
  }
  /** Half a second without moving: the line becomes what it was meant to be. */
  private wait() {
    window.clearTimeout(this.still); this.still = window.setTimeout(() => { const s = this.now; if (!s || this.snap || this.id === null) return; const f = this.pref.clean && this.tool !== "laser" ? shape(s) : null; if (!f) return; this.snap = f.line ? "line" : "shape"; this.now = even(s, f.pts); this.live.toggleClass("is-marker", !!s.k); this.paint(true); this.tip([]); }, 480);
  }
  private pull: [number, number, number, number] | null = null; private tapAt: [number, number] = [0, 0];
  private frameBox(b: number[]) { const k = this.z * this.dpr, ox = this.x * this.dpr, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, x = Math.min(b[0], b[2]) * k + ox, y = Math.min(b[1], b[3]) * k + oy, w = Math.abs(b[2] - b[0]) * k, h = Math.abs(b[3] - b[1]) * k, c = this.l; this.wipe(); c.setTransform(1, 0, 0, 1, 0, 0); c.strokeStyle = "#111"; c.lineWidth = this.dpr; c.strokeRect(x, y, w, h); this.spot([x, x + w], [y, y + h], 4 * this.dpr); }
  private start = 0; private beat = 0; private first = 0; private begin: number[] = []; private lateStart = 0;
  /** Looks for frames that came late while writing. */
  private watch() { window.requestAnimationFrame((t) => { if (!this.now) return; const by = (this.byWidth[this.now.w] ??= [0, 0]); by[1]++; if (this.first) { this.first = 0; this.begin.push(t - this.start); if (t - this.start > 25) this.lateStart++; } if (this.frames++ && t - this.beat > 25) { this.slow++; by[0]++; } if (t > this.beat) { this.gaps.push(t - this.beat); if (this.gaps.length > 2000) this.gaps.splice(0, 1000); } this.beat = t; this.watch(); }); }
  private hold(e: PointerEvent) { try { this.live.setPointerCapture(e.pointerId); } catch { /* already gone */ } }
  private press(e: PointerEvent) { if (e.pointerType !== "pen" || !(e.pressure > 0) || !this.pref.press) return 0.5; const a = (e as any).altitudeAngle; return this.nib === 5 && a < 0.9 ? Math.min(1, e.pressure + (0.9 - a) * 0.9) : e.pressure; } // a pencil held flat is broad
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) {
      if (this.hands.has(e.pointerId)) { e.preventDefault(); this.drag(e); }
      else if (this.id === null && e.pointerType !== "touch") { if (e.pointerType === "pen") this.lastPen = performance.now(); if (!this.hands.size) this.ring(e.clientX - this.left, e.clientY - this.top, this.tool === "eraser" || this.tool === "part" ? this.rubber : 2.5, this.tool === "pen"); }
      return;
    }
    e.preventDefault(); const t = performance.now(); if (e.pointerType === "pen") this.lastPen = t;
    const all = e.getCoalescedEvents?.() ?? [], list = all.length ? all : [e]; this.seen += list.length;
    if (this.rubbing) { this.rub(list.map((q) => this.at(q))); this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false); return; }
    if (this.pull) { const [x, y] = this.at(e); this.pull[2] = x; this.pull[3] = y; this.frameBox(this.pull); return; }
    if (this.loop) { if (this.tool === "lasso" && this.pref.rope === "box") { const [x, y] = this.at(e), [a, b] = this.last; this.loop = [a, b, x, b, x, y, a, y, a, b]; } else for (const q of list) this.loop.push(...this.at(q)); this.rope(); return; }
    let s = this.now; if (!s) return; let more = false;
    if (this.snap) { if (this.snap === "form") { const [x, y] = this.at(e), pts = formed(this.form, this.last[0], this.last[1], x, y); this.now = even(s, pts, ["circle", "round", "heart", "curve"].includes(this.form)); if (this.filled && !["line", "arrow", "axes", "curve", "elbow"].includes(this.form)) this.now.f = pale(this.ink); this.tip([]); return; } if (this.snap === "line") { const [x, y] = this.at(e); this.now = even(s, [[s.p[0], s.p[1]], [x, y]]); this.tip([]); } return; }
    if (Math.hypot(e.clientX - this.rest[0], e.clientY - this.rest[1]) > 6) { this.rest = [e.clientX, e.clientY]; this.wait(); }
    for (const q of list) { let [x, y] = this.at(q); if (this.guide) [x, y] = this.guide(x, y, false); more = put(s, x, y, this.press(q), Math.max(0.35 / this.z, s.w * 0.14)) || more; }
    if (more && !s.k && (!this.lane || count(s) - this.drawn > 24)) this.settleInk(s);
    for (const q of list) { let [x, y] = this.at(q); if (this.guide) [x, y] = this.guide(x, y, false); this.way.push([x, y, q.timeStamp]); this.ahead.add([x, y, q.timeStamp], this.sure); } if (this.way.length > 40) this.way.splice(0, 20);
    const end = this.way[this.way.length - 1]; const past = Math.max(0, Math.min(14, t - e.timeStamp)); this.tip(this.lead <= 0 ? [end[0], end[1]] : [end[0], end[1], ...(this.old ? expect(this.way, this.lead) : this.ahead.guess(this.lead + past))]); this.time(e, t, list.length);
  }
  private time(e: PointerEvent, t: number, _n: number) { const end = performance.now(), l = end - e.timeStamp; this.cost.push(end - t); if (l >= 0 && l < 1000) this.lag.push(l); if (this.cost.length > 4000) { this.cost.splice(0, 2000); this.lag.splice(0, 2000); } }
  private up(e: PointerEvent, cancelled: boolean) {
    if (e.pointerId === this.id) { if (cancelled) this.cut++; if (e.pointerType === "pen") this.lastPen = performance.now(); this.end(true); return; }
    if (!this.hands.delete(e.pointerId)) return;
    if (!this.hands.size && this.most === 2) { const t = performance.now(); if (!cancelled && this.sway < 12 && this.from && t - this.from.t < 300) { if (t - this.pair < 450) { this.pair = 0; this.back(); } else this.pair = t; } this.look(); return; }
    if (!this.hands.size && !cancelled && this.moved > 60 && Math.abs(this.across) > 60 && this.z * W + 24 <= this.vw + 1) { const d = this.across, u = this.along; this.across = this.along = 0; if (Math.abs(d) > 2.5 * Math.abs(u)) { this.goTo(this.pageNow + (d < 0 ? 1 : -1)); return; } }
    if (!this.hands.size && !cancelled && this.moved < 5 && performance.now() - this.vt < 400) { const n = this.pageAt((this.tapAt[1] - this.top - this.y) / this.z); this.things.tap(n, (this.tapAt[0] - this.left - this.x) / this.z, (this.tapAt[1] - this.top - this.y) / this.z - this.topOf(n), true); }
    if (!this.hands.size && !cancelled && this.moved > 8 && performance.now() - this.vt < 60 && Math.hypot(this.vx, this.vy) > 0.15) this.slide(); this.look();
  }
  /** The stroke counts from here on. A stroke that iPadOS breaks off is kept too: what you wrote is never thrown away. */
  end(user: boolean) {
    const pull = this.pull; this.pull = null; const s = this.now, r = this.rubbing, n = this.on, o = this.loop, snap = this.snap; window.clearTimeout(this.still); this.snap = null; this.id = null; this.now = null; this.rubbing = null; this.loop = null; if (this.l) this.wipe(); if (s && !s.k && !snap && s.p.length && this.lane) { this.on = n; this.settleInk(s); window.cancelAnimationFrame(this.after); this.after = window.requestAnimationFrame(() => this.sweep()); } else if (this.q) this.sweep();
    if (r) { if (r !== this.pages[n].strokes) this.did([{ page: n, a: r, b: this.pages[n].strokes }]); return; } if (pull) { if (user) this.tool === "tape" && this.pref.snap && this.pages[n].pdf ? void this.things.snapped(n, pull, this.pref.tape) : this.things.pulled(this.tool, n, pull, this.pref.tape); return; } if (o) { if (user) { if (this.tool === "tape") this.things.taped(n, o, this.pref.tape); else this.select(n, o); } return; }
    if (snap === "form" && s && s.box[2] - s.box[0] < 8 + 2 * s.w && s.box[3] - s.box[1] < 8 + 2 * s.w) { this.paint(true); return; } if (!s?.p.length) return; if (user && this.pref.scrub && !s.k && !snap && this.scrubs(n, s)) return;
    const laser = s.c === LASER && this.tool === "laser", was = this.pages[n].strokes; if (!laser) this.pages[n].strokes = [...was, s]; const c = this.b; c.save(); this.aim(c, n); c.beginPath(); this.room(c); c.clip(); pen(c, s); if (s.k || snap) whole(c, s); else tail(c, s); c.restore();
    if (laser) { window.setTimeout(() => this.calm(), 1300); return; }
    const under = this.layers.slice(this.layers.findIndex((l) => l.id === (s.l ?? 0)) + 1).some((l) => !l.off);
    if (this.cache.has(n)) this.owed.push([n, s]);
    if (under) this.fresh(n, s.box); // it lies beneath other layers
    const ms = performance.now() - this.start; if (user && ms > 150) this.rate.push((this.seen / ms) * 1000);
    if (n === this.pages.length - 1 && !this.pages[n].pdf) { this.grow(); this.look(); }
    const step: Step = [{ page: n, a: was, b: this.pages[n].strokes }];
    if (this.set.tight) for (const [to, by] of [[n - 1, this.tall(n - 1)], [n + 1, -this.tall(n)]]) if (this.pages[to] && (to < n ? s.box[1] < 0 : s.box[3] > this.tall(n))) { const a = this.pages[to].strokes, q = shift(s, (x, y) => [x, y + by], 1); this.pages[to].strokes = [...a, q]; this.owed.push([to, q]); step.push({ page: to, a, b: this.pages[to].strokes }); } // across the join: a part on each page
    this.did(step, true);
  }
  /** Always one empty page at the end, except after the last page of a PDF. */
  grow() { const g = this.pages[this.pages.length - 1]; if (!g.pdf && (g.strokes.length || g.items?.length)) this.pages.push({ strokes: [], ...(this.pages.some((q) => q.id) ? { id: fresh2() } : {}) }); }
  did(s: Step, later = false) { if (around_.wrote && this.file) around_.wrote(this, s[0].all ? this.pageNow : s[0].page + 1); this.done.push(s); if (this.done.length > 300) this.done.shift(); this.undone = []; if (later) { if (!this.since) this.since = performance.now(); this.rested(); return; } this.changed(); this.count(); }
  /** Lines that are on the screen but not yet in the picture of their page. */
  private owed: [number, Stroke][] = []; private chores = 0;
  private pay() { for (const [n, s] of this.owed.splice(0)) { const p = this.cache.get(n); if (!p) continue; const g = p.cv.getContext("2d", { alpha: false })!; g.setTransform(p.scale, 0, 0, p.scale, 0, 0); pen(g); whole(g, s); } }
  /** The next letter often starts right after the last one: what can wait, waits until the pen rests. */
  private rested() { window.clearTimeout(this.chores); this.chores = window.setTimeout(() => { if (this.id !== null || performance.now() - this.lastPen < 220) { this.rested(); return; } this.pay(); this.changed(); this.count(); if (this.late) { this.late = false; this.look(); } }, 240); }

  /** Knows how this hand moves, and so where the pen is by the time the ink is on the screen. */
  private ahead = new Ahead(first()); private sure = false; private old = false;
  private wheeled = 0; private most = 0; private sway = 0; private pair = 0; private across = 0; private along = 0;
  private drag(e: PointerEvent) {
    const h = this.hands.get(e.pointerId)!, dx = e.clientX - h.x, dy = e.clientY - h.y, t = performance.now(), two = [...this.hands.values()]; this.sway += Math.hypot(dx, dy); if (this.moved === 0) this.across = this.along = 0; this.across += dx; this.along += dy;
    if (two.length >= 2) { const o = two.find((x) => x !== h)!, was = Math.hypot(h.x - o.x, h.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (was > 10) this.zoom(now / was, (e.clientX + o.x) / 2 - this.left, (e.clientY + o.y) / 2 - this.top); this.x += dx / 2; this.y += dy / 2; this.moved = 0; }
    else { this.moved += Math.hypot(dx, dy); if (this.moved < 5) { h.x = e.clientX; h.y = e.clientY; return; } this.x += dx; this.y += dy; const dt = Math.max(1, t - this.vt); this.vx += (dx / dt - this.vx) * 0.4; this.vy += (dy / dt - this.vy) * 0.4; }
    this.vt = t; h.x = e.clientX; h.y = e.clientY; this.look();
  }
  private slide() {
    if (this.pref.eink) { this.look(); return; } // no gliding: each frame would flash
    let t = performance.now(); const go = () => { const n = performance.now(), dt = Math.min(40, n - t); t = n; const ox = this.x, oy = this.y; this.x += this.vx * dt; this.y += this.vy * dt; const f = Math.exp(-dt / 325); this.vx *= f; this.vy *= f; this.look();
      this.glide = Math.hypot(this.vx, this.vy) > 0.02 && (this.x !== ox || this.y !== oy) ? window.requestAnimationFrame(go) : 0; }; this.glide = window.requestAnimationFrame(go);
  }

  // ---- eraser, undo ----
  private get rubber() { return this.pref.size * this.z; }
  private rub(way: [number, number][]) {
    const part = this.tool === "part", n = this.on, was = this.pages[n].strokes, hit: Stroke[] = []; let list = was;
    for (const [x, y] of way) {
      const [a, b] = this.last; this.last = [x, y]; let next: Stroke[] | null = null;
      for (let i = 0; i < list.length; i++) { const s = list[i], left = (s.l ?? 0) !== this.layer || (this.pref.only && !s.k) ? null : part ? cut(s, a, b, x, y, this.pref.size) : touches(s, a, b, x, y, this.pref.size) ? [] : null; if (left) { next ??= list.slice(0, i); next.push(...left); hit.push(s); } else next?.push(s); }
      if (next) list = next;
    }
    if (hit.length) { this.pages[n].strokes = list; this.fresh(n, around(hit)); }
  }
  private fresh(n: number, box: Box) { this.redo(n, box); this.paint(true); }
  private turn(s: Step, back: boolean) {
    this.unselect(); const y = s[0]?.layers; if (y) { this.layers = back ? y[0] : y[1]; if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id; }
    const every = s[0]?.all; if (every) { this.pages = (back ? every[0] : every[1]).map((g) => ({ ...g })); this.tops = []; this.cache.clear(); this.owed = []; this.placed = true; this.things.changed(); }
    else for (const c of s) { const from = back ? c.b : c.a, to = back ? c.a : c.b, x = new Set(from), y = new Set(to); this.pages[c.page].strokes = to; const d = [...from.filter((q) => !y.has(q)), ...to.filter((q) => !x.has(q))]; if (d.length) this.redo(c.page, around(d)); }
    if (y) this.again2(); else this.paint(true); this.changed(); if (this.menuOf === "layers") this.menu("layers", true);
  }
  /** Pages have no name of their own until they change places. From then on each keeps one, so that what is tied to a page stays with it. */
  private named(old: Page[]) { if (this.pages.every((g, i) => g === old[i]) && this.pages.length === old.length) return; old.forEach((g, i) => { g.id ??= "p" + (i + 1); }); for (const g of this.pages) g.id ??= fresh2(); }
  get pageId() { return this.pages[this.pageNow - 1]?.id ?? "p" + this.pageNow; }
  /** What the plugin around asks of a page, in the words it uses for other pages too. */
  get surface() {
    const v = this; return { get currentPage() { return v.pageNow - 1; }, get pageCount() { return v.pageCount; }, goToPage: (n: number) => v.goTo(n + 1), get surfaceEl() { return v.live; }, get pageLayout() { return { boxes: v.pages.map((_, n) => ({ x: 0, y: v.topOf(n), width: W, height: v.tall(n) })) }; },
      get document() { return { pages: v.pages.map((g, n) => ({ id: g.id ?? "p" + (n + 1), bookmarked: !!g.star, backdrop: g.pdf ? { kind: "pdf", path: g.from ?? v.pdf ?? "", page: g.pdf - 1 } : { kind: g.paper ?? v.paper }, textBoxes: (g.items ?? []).flatMap((i) => ("text" in i && i.text ? [{ text: i.text }] : [])) })) }; },
      pageClientRect: (n = v.pageNow - 1) => { const g = v.pages[n]; if (!g || !v.box) return null; const r = v.box.getBoundingClientRect(), f = g.pdf && g.frame ? g.frame : [0, 0, W, v.tall(n)]; return { left: r.left + v.x + f[0] * v.z, top: r.top + v.y + (v.topOf(n) + f[1]) * v.z, width: f[2] * v.z, height: f[3] * v.z }; } };
  }
  get noteBody() { return this.pages[this.pageNow - 1]?.read ?? ""; }
  pageAction(what: string, n: number) { if (what === "bookmark") this.things.star(n); }
  get can() { return [this.done.length > 0, this.undone.length > 0]; }
  /** 1: as wide as the screen, 0: the whole page, else so many times that width. */
  fit(k: number) { const n = this.pageNow, h = this.tall(n - 1); this.z = k ? ((this.vw - 24) / W) * k : Math.min((this.vw - 24) / W, (this.vh - 24) / h); this.x = (this.vw - W * this.z) / 2; this.goTo(n); }
  /** Any change to pages, as one step back. */
  edit(go: () => void) {
    if (this.set.lock) { new Notice("This notebook is only for reading now. More, This notebook changes that."); return; } this.end(false); this.pay(); const copy = () => this.pages.map((g) => ({ ...g })), a = copy(), old = [...this.pages]; go(); this.named(old); if (!this.pages.length) this.pages = [{ strokes: [] }]; this.grow(); this.tops = []; this.cache.clear(); const b = copy(); this.paint(true); this.did([{ page: 0, a: [], b: [], all: [a, b] }]); this.look(); this.things.changed();
  }
  back() { if (this.set.lock) return; this.end(false); this.things.drop(); const s = this.done.pop(); if (!s) return; this.undone.push(s); this.turn(s, true); }
  again() { if (this.set.lock) return; this.end(false); this.things.drop(); const s = this.undone.pop(); if (!s) return; this.done.push(s); this.turn(s, false); }

  // ---- lasso ----
  quiet = (e: Event) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); };
  private rope() {
    const l = this.loop!, k = this.z * this.dpr, c = this.l, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, xs: number[] = [], ys: number[] = []; this.wipe();
    c.setTransform(1, 0, 0, 1, 0, 0); c.save(); c.setLineDash([6 * this.dpr, 5 * this.dpr]); c.lineWidth = 1.5 * this.dpr; c.strokeStyle = "#111"; c.beginPath();
    for (let i = 0; i < l.length; i += 2) { const x = l[i] * k + this.x * this.dpr, y = l[i + 1] * k + oy; xs.push(x); ys.push(y); c.lineTo(x, y); } c.stroke(); c.restore();
    this.stain = [0, 0, 0, 0]; this.stain = [Math.max(0, xs.reduce((a, b) => Math.min(a, b)) - 6), Math.max(0, ys.reduce((a, b) => Math.min(a, b)) - 6), xs.reduce((a, b) => Math.max(a, b)) + 6, ys.reduce((a, b) => Math.max(a, b)) + 6];
  }
  private select(n: number, loop: number[]) {
    const tiny = loop.length < 8, list = tiny || !this.pref.takeInk ? [] : this.pages[n].strokes.filter((s) => (s.l ?? 0) === this.layer && inside(s, loop)), things = tiny || !this.pref.takeThings ? [] : (this.pages[n].items ?? []).filter((i) => within(loop, i.x + i.w / 2, i.y + i.h / 2));
    if (list.length || things.length > 1) this.hold2(n, list, things); else this.things.tap(n, loop[0], loop[1], false, loop);
  }
  /** Everything on the page in front. */
  all() { const n = this.pageNow - 1, g = this.pages[n], l = g.strokes.filter((s) => (s.l ?? 0) === this.layer); if (l.length || g.items?.length) { this.tool = "lasso"; this.state(); this.hold2(n, l, g.items ?? []); } }
  private wipePage() { const n = this.pageNow - 1; if (this.pages[n].strokes.some((s) => (s.l ?? 0) === this.layer)) this.edit(() => { this.pages[n].strokes = this.pages[n].strokes.filter((s) => (s.l ?? 0) !== this.layer); }); }
  /** What is held gives way to something else, as one step back. add: what is held stays too. */
  private swap(strokes: Stroke[], things: Item[], to: number, add = false) {
    const s = this.sel!, out = new Set<unknown>([...s.list, ...s.things]), from = s.page, box = s.box, same = to === from && !add && strokes.length === s.list.length && things.length === s.things.length;
    const go = () => {
      const g = this.pages[from]; if (same) { const at = new Map<unknown, unknown>([...s.list.map((q, i) => [q, strokes[i]] as const), ...s.things.map((q, i) => [q, things[i]] as const)]); g.strokes = g.strokes.map((q) => (at.get(q) as Stroke) ?? q); if (s.things.length) g.items = g.items?.map((q) => (at.get(q) as Item) ?? q); return; }
      if (!add) { g.strokes = g.strokes.filter((q) => !out.has(q)); if (s.things.length) { const l = g.items?.filter((q) => !out.has(q)); g.items = l?.length ? l : undefined; } }
      const h = this.pages[to]; if (strokes.length) h.strokes = [...h.strokes, ...strokes]; if (things.length) h.items = [...(h.items ?? []), ...things];
    };
    this.unselect(); if (s.things.length || things.length) { this.edit(go); return; }
    const a = this.pages[from].strokes, c = this.pages[to].strokes; go(); const step: Step = [{ page: from, a, b: this.pages[from].strokes }]; if (to !== from) step.push({ page: to, a: c, b: this.pages[to].strokes }); if (to === this.pages.length - 1) this.grow(); this.redo(from, box); if (strokes.length) this.redo(to, around(strokes)); this.paint(true); this.did(step);
  }
  private drawn2(g: CanvasRenderingContext2D, list: Stroke[], things: Item[]) { for (const i of things) if (!i.up) item(g, i, this.photo); pen(g); for (const q of list) whole(g, q); for (const i of things) if (i.up) item(g, i, this.photo); }
  /** What is held, as a picture. */
  private shot(width: number, white: boolean) { const s = this.sel!, b = s.box, w = b[2] - b[0] + 16, h = b[3] - b[1] + 16, k = Math.min(width / w, 6), c = createEl("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext("2d")!; if (white) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); } g.setTransform(k, 0, 0, k, (8 - b[0]) * k, (8 - b[1]) * k); this.drawn2(g, s.list, s.things); return c; }
  private hold2(n: number, list: Stroke[], things: Item[] = []) {
    this.unselect(); const el = this.box.createDiv({ cls: "bp-sel" }), bar = el.createDiv({ cls: "bp-sel-bar" }), size = el.createDiv({ cls: "bp-sel-size", attr: { "aria-label": "Size" } });
    const s = (this.sel = { page: n, list, things, box: bounds(list, things), el, dx: 0, dy: 0, size: 1 });
    const b = (icon: string, name: string, go: () => void, on = bar) => { const x = on.createEl("button", { attr: { "aria-label": name } }); setIcon(x, icon); x.onclick = go; x.onpointerdown = (e) => e.stopPropagation(); };
    const change = (f: (q: Stroke) => Stroke, g: (i: Item) => Item) => { const l = s.list.map(f), t = s.things.map(g); this.swap(l, t, n); this.hold2(n, l, t); };
    b("copy", "Copy", () => { this.clip(); new Notice("Copied. Paste it on any page, with Add or Lasso, Paste."); }); b("copy-plus", "Duplicate", () => { const w = s.box[3] - s.box[1] > 60 ? 24 : 40, l = s.list.map((q) => shift(q, (x, y) => [x + 24, y + w], 1)), t = s.things.map((i) => placed(i, i.x + 24, i.y + w, 1)); this.swap(l, t, n, true); this.hold2(n, l, t); });
    b("palette", "Colour", () => { const had = bar.querySelector(".bp-swatch"); if (had) { had.remove(); return; } const d = bar.createDiv({ cls: "bp-swatch" }); for (const [name, c] of [...INKS, ...this.pref.own.map((c) => ["Own colour " + c, c])]) { const x = d.createEl("button", { attr: { "aria-label": name } }); x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: c }); x.onpointerdown = (e) => e.stopPropagation(); x.onclick = () => change((q) => ({ ...q, text: undefined, c: c === INK && !q.k ? undefined : c, ...(q.f ? { f: pale(c) } : {}) }), (i) => (i.t === "text" || i.t === "math" ? { ...i, c } : i)); } if (s.list.some(shut2)) b("paint-bucket", "Fill or empty", () => { const on = s.list.some((q) => shut2(q) && !q.f); change((q) => (shut2(q) ? { ...q, text: undefined, f: on ? pale(q.c ?? INK) : undefined } : q), (i) => i); }, d); });
    b("rotate-cw", "Turn", () => { const cx = (s.box[0] + s.box[2]) / 2, cy = (s.box[1] + s.box[3]) / 2, a = Math.PI / 12, C = Math.cos(a), S = Math.sin(a), t = (x: number, y: number): [number, number] => [cx + (x - cx) * C - (y - cy) * S, cy + (x - cx) * S + (y - cy) * C]; change((q) => shift(q, t, 1), (i) => { const [x, y] = t(i.x + i.w / 2, i.y + i.h / 2); return { ...i, x: x - i.w / 2, y: y - i.h / 2, r: ((i.r ?? 0) + a) % (Math.PI * 2) || undefined }; }); });
    b("ellipsis", "More", () => { this.shut(); const at = bar.getBoundingClientRect(), o = this.contentEl.getBoundingClientRect(), m = (this.menuEl = this.contentEl.createDiv({ cls: "bp-menu" })); const r = (t: string, i: string, go: () => void) => { const x = m.createEl("button", { cls: "bp-row" }); setIcon(x.createSpan(), i); x.createSpan({ text: t }); x.onclick = () => { this.shut(); if (this.sel === s) go(); }; };
      r("Cut", "scissors", () => { this.clip(); this.swap([], [], n); }); r("Keep as a sticker", "sticker", () => { const c = this.shot(700, false); this.unselect(); void this.things.sticker(c); }); if (around_.readInk && list.length) { r("Turn into text", "type", () => void this.words("text")); r("Turn into a formula", "sigma", () => void this.words("math")); }
      m.addClass("is-free"); m.setCssStyles({ left: Math.max(4, Math.min(o.width - m.offsetWidth - 4, at.left - o.left)) + "px", top: Math.max(4, Math.min(o.height - m.offsetHeight - 4, at.bottom - o.top + 4)) + "px" }); });
    b("trash-2", "Delete", () => this.swap([], [], n)); b("x", "Done", () => this.unselect());
    let on: { id: number; x: number; y: number; grow: boolean } | null = null;
    el.addEventListener("pointerdown", (e) => { this.quiet(e); if (on || (e.pointerType === "touch" && (e.width > 70 || performance.now() - this.lastPen < 300))) return; on = { id: e.pointerId, x: e.clientX, y: e.clientY, grow: e.target === size }; try { el.setPointerCapture(e.pointerId); } catch { /* gone */ } this.lift(); });
    el.addEventListener("pointermove", (e) => { if (on?.id !== e.pointerId) return; if (e.pointerType === "pen") this.lastPen = performance.now(); if (on.grow) { const w = (s.box[2] - s.box[0]) * this.z, h = (s.box[3] - s.box[1]) * this.z; s.size = Math.min(6, Math.max(0.2, 1 + ((e.clientX - on.x) * w + (e.clientY - on.y) * h) / (w * w + h * h))); } else { s.dx = (e.clientX - on.x) / this.z; s.dy = (e.clientY - on.y) / this.z; } this.placeSel(); });
    const drop = (e: PointerEvent) => { if (on?.id !== e.pointerId) return; on = null; this.drop(); }; el.addEventListener("pointerup", drop); el.addEventListener("pointercancel", drop);
    for (const t of ["touchstart", "touchmove"]) el.addEventListener(t, (e) => { if (!(e.target as HTMLElement).closest("button")) this.quiet(e); }, { passive: false });
    this.placeSel();
  }
  /** What is held goes into a small picture of its own, which moves without drawing the page again. */
  private lift() {
    const s = this.sel!; if (this.lifted) return; const k = Math.min(this.z * this.dpr, Math.sqrt(MOST / Math.max(1, (s.box[2] - s.box[0]) * (s.box[3] - s.box[1])))), c = s.el.createEl("canvas"); s.el.prepend(c);
    c.width = Math.max(1, Math.ceil((s.box[2] - s.box[0]) * k)); c.height = Math.max(1, Math.ceil((s.box[3] - s.box[1]) * k)); const g = c.getContext("2d")!; g.setTransform(k, 0, 0, k, -s.box[0] * k, -s.box[1] * k); this.drawn2(g, s.list, s.things);
    this.lifted = new Set<unknown>([...s.list, ...s.things]); this.fresh(s.page, s.box);
  }
  private drop() {
    const s = this.sel; if (!s || !this.lifted) return; const { dx, dy, size, box, page } = s; this.lifted = null;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(size - 1) < 0.01) { s.dx = s.dy = 0; s.size = 1; s.el.querySelector("canvas")?.remove(); this.fresh(page, box); return; }
    // Dropped on the page under its middle, and never outside the paper.
    const w = (box[2] - box[0]) * size, h = (box[3] - box[1]) * size, top = this.topOf(page) + box[1] + dy, to = this.pageAt(top + h / 2), x0 = Math.max(Math.min(0, W - w), Math.min(Math.max(0, W - w), box[0] + dx)), y0 = Math.max(Math.min(0, this.tall(to) - h), Math.min(Math.max(0, this.tall(to) - h), top - this.topOf(to)));
    const at = (x: number, y: number): [number, number] => [x0 + (x - box[0]) * size, y0 + (y - box[1]) * size], l = s.list.map((q) => shift(q, at, size)), t = s.things.map((i) => placed(i, ...at(i.x, i.y), size)); this.swap(l, t, to); this.hold2(to, l, t);
  }

  // ---- copy and paste, also between notebooks ----
  private clip() { const s = this.sel; if (!s) return; held.now = { strokes: s.list, things: s.things, box: s.box }; try { void navigator.clipboard?.writeText(MARKED).catch(() => {}); } catch { /* only inside then */ } }
  /** One thing for the next paste. */
  clipThing(i: Item) { held.now = { strokes: [], things: [i], box: [i.x, i.y, i.x + i.w, i.y + i.h] }; try { void navigator.clipboard?.writeText(MARKED).catch(() => {}); } catch { /* only inside then */ } }
  get canPaste() { return !!held.now && !this.set.lock; }
  paste() {
    const d = held.now; if (!d || this.set.lock) return; const n = this.pageNow - 1, w = d.box[2] - d.box[0], h = d.box[3] - d.box[1], mid = (this.vh / 2 - this.y) / this.z - this.topOf(n), x0 = Math.max(0, (W - w) / 2), y0 = Math.max(10, Math.min(this.tall(n) - h - 10, mid - h / 2));
    const l = d.strokes.map((q) => ({ ...shift(q, (x, y) => [x0 + x - d.box[0], y0 + y - d.box[1]], 1), l: this.layer || undefined, t: undefined, text: undefined })), t = d.things.map((i) => placed(i, x0 + i.x - d.box[0], y0 + i.y - d.box[1], 1)); this.edit(() => { const g = this.pages[n]; g.strokes = [...g.strokes, ...l]; if (t.length) g.items = [...(g.items ?? []), ...t]; }); this.tool = "lasso"; this.state(); this.hold2(n, l, t);
  }
  /** This page is in front and nobody is typing. */
  private mine(at: EventTarget | null) { const w = (this.app as any).workspace; return (!w?.activeLeaf || w.activeLeaf === (this as any).leaf) && this.box?.isConnected && !(at instanceof HTMLElement && at.closest("input, textarea, select, [contenteditable='true'], .modal-container, .prompt")) && !document.querySelector(".modal-container, .prompt"); }
  private pasted(e: ClipboardEvent) {
    const c = e.clipboardData, n = this.pageNow - 1; if (!c || this.set.lock) return; const f = [...c.files].find((f) => f.type.startsWith("image/")), t = c.getData("text/plain"); if (f) void this.things.picture(n, f).catch((x: Error) => new Notice(x.message)); else if (held.now && (!t || t === MARKED)) this.paste(); else if (t.trim() && t !== MARKED) this.things.words(n, t.trim()); else return; e.preventDefault();
  }
  private key(e: KeyboardEvent) {
    if (!this.mine(e.target) || e.altKey) return; const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, n = this.pageNow, lock = !!this.set.lock; let did = true;
    if (mod) { if (k === "z") e.shiftKey ? this.again() : this.back(); else if (k === "y") this.again(); else if (k === "a" && !lock) this.all(); else if (k === "c" && this.sel) this.clip(); else if (k === "x" && this.sel) { this.clip(); this.swap([], [], this.sel.page); } else if (k === "f" && !e.shiftKey) this.things.find(); else if (k === "=" || k === "+") { this.zoom(1.2, this.vw / 2, this.vh / 2); this.look(); } else if (k === "-") { this.zoom(1 / 1.2, this.vw / 2, this.vh / 2); this.look(); } else if (k === "0") this.fit(1); else did = false; }
    else if (k === "escape") { if (this.menuEl) this.shut(); else if (this.sel) this.unselect(); else did = false; } else if ((k === "delete" || k === "backspace") && this.sel) this.swap([], [], this.sel.page); else if (k === "pagedown" || k === "arrowright") this.goTo(n + 1); else if (k === "pageup" || k === "arrowleft") this.goTo(n - 1); else if (k === "home") this.goTo(1); else if (k === "end") this.goTo(this.pageCount); else if (k === "arrowdown" || k === "arrowup") { this.y += k === "arrowdown" ? -90 : 90; this.look(); }
    else if (!lock && !e.shiftKey && ({ p: 1, h: 1, e: 1, v: 1, t: 1, s: 1, l: 1, m: 1 } as Record<string, 1>)[k]) this.take(({ p: "pen", h: "marker", e: "eraser", v: "lasso", t: "text", s: "shape", l: "laser", m: "hand" } as Record<string, Tool>)[k]); else if (/^[1-8]$/.test(k) && this.pref.pens[+k - 1]) { const q = this.pref.pens[+k - 1]; this.nib = q.b; this.width = q.w; this.ink = q.c; this.take("pen"); } else did = false;
    if (did) { e.preventDefault(); e.stopPropagation(); }
  }
  /** The writing that is held becomes typed words or a set formula. */
  private async words(as: "text" | "math") {
    const s = this.sel; if (!s || !around_.readInk) return; const note = new Notice("Reading your handwriting …", 0);
    try { const said = (await around_.readInk(this.shot(1200, true).toDataURL("image/jpeg", 0.88), as)).trim(); note.hide(); if (!said) { new Notice("There was nothing to read."); return; } if (this.sel !== s) return; const [x, y, r, b] = s.box; this.swap([], [as === "text" ? this.things.typed(x, y, Math.max(r - x, 200), said, Math.min(40, Math.max(18, ((b - y) / said.split("\n").length) * 0.6))) : this.things.set2(x, y, said, Math.max(24, (b - y) * 0.55))], s.page); }
    catch (e) { note.hide(); new Notice((e as Error).message, 9000); }
  }
  /** A quick scribble over ink takes it away. */
  private scrubs(n: number, s: Stroke) {
    const p = s.p, w = s.box[2] - s.box[0], h = s.box[3] - s.box[1], d = w > h ? 0 : 1; let turns = 0, dir = 0, at = p[d]; for (let i = 3; i < p.length; i += 3) { const by = p[i + d] - at; if (Math.abs(by) < Math.max(w, h) * 0.25) continue; if (dir && Math.sign(by) !== dir) turns++; dir = Math.sign(by); at = p[i + d]; }
    if (turns < 5) return false; const was = this.pages[n].strokes, m = 6, out = was.filter((q) => (q.l ?? 0) === this.layer && q.box[0] >= s.box[0] - m && q.box[2] <= s.box[2] + m && q.box[1] >= s.box[1] - m - h * 0.4 && q.box[3] <= s.box[3] + m + h * 0.4 && p.some((_, i) => i % 3 === 0 && i >= 3 && touches(q, p[i - 3], p[i - 2], p[i], p[i + 1], 3))); if (!out.length) return false; const x = new Set(out); this.pages[n].strokes = was.filter((q) => !x.has(q)); this.fresh(n, around([...out, s])); this.did([{ page: n, a: was, b: this.pages[n].strokes }]); return true;
  }
  private placeSel() {
    const s = this.sel; if (!s) return; const z = this.z, y = this.y + (this.topOf(s.page) + s.box[1] + s.dy) * z, w = (s.box[2] - s.box[0]) * z * s.size, h = (s.box[3] - s.box[1]) * z * s.size, x = this.x + (s.box[0] + s.dx) * z;
    s.el.setCssStyles({ transform: `translate(${x}px,${y}px)`, width: w + "px", height: h + "px" }); const bar = s.el.querySelector(".bp-sel-bar") as HTMLElement; bar.toggleClass("is-under", y < 60); bar.setCssStyles({ left: Math.max(4 - x, Math.min(0, this.vw - x - 140)) + "px" });
  }
  unselect() { const s = this.sel; if (!s) return; this.sel = null; s.el.remove(); if (this.lifted) { this.lifted = null; this.fresh(s.page, s.box); } }

  // ---- numbers ----
  private fill() {
    if (this.broken !== null) return; this.unselect(); const n = this.pageAt((this.vh / 2 - this.y) / this.z), was = this.pages[n].strokes, add: Stroke[] = [];
    for (let i = 0; i < 3000; i++) { const s = fresh(2, { l: this.layer }), x = 50 + (i % 60) * 15, y = 60 + Math.floor(i / 60) * 26, q = i * 1.7; for (let k = 0; k < 24; k++) put(s, x + k * 0.5 + Math.sin(k * 0.9 + q) * 3, y + Math.cos(k * 0.7 + q) * 7, 0.4 + 0.3 * Math.sin(k / 4), 0); add.push(s); }
    this.pages[n].strokes = [...was, ...add]; if (n === this.pages.length - 1) this.grow(); this.redo(n, [0, 0, W, this.tall(n)]); this.paint(true); this.did([{ page: n, a: was, b: this.pages[n].strokes }]); new Notice("3000 strokes added. Now write on this page: does it still feel the same? Undo takes them away.", 8000);
  }
  private report(): string[] {
    const q = (l: number[], p: number) => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1) : "-"), has = (k: string) => (k in PointerEvent.prototype ? "yes" : "no");
    return [`Base Pen test ${this.app && (this.app as any).plugins?.manifests?.[around_.type]?.version}`, `Drawn with: ${this.kind || "-"}`, `Points in a second: ${q(this.rate, 0.5)}`, `Pen to screen, usual: ${q(this.lag, 0.5)} ms`, `Pen to screen, slowest 5%: ${q(this.lag, 0.95)} ms`, `Drawing, slowest 5%: ${q(this.cost, 0.95)} ms`,
      `Pictures in a second: ${this.gaps.length ? Math.round(1000 / Number(q(this.gaps, 0.5))) : "-"}`, `Pen feel: ${this.lane ? (this.lead === 22 ? 3 : 2) : 1}, fast lane ${this.lane ? ((this.q.getContextAttributes?.() as any)?.desynchronized ? "on" : "asked, not given") : "off"}`, `Line ahead: ${this.lead} ms`, `Late frames: ${this.slow} of ${this.frames}`, `Late starts of a line: ${this.lateStart} of ${this.begin.length}`, `Late by width: ${Object.entries(this.byWidth).map(([w, [a, b]]) => `${w}: ${a}/${b}`).join(", ") || "-"}`, `Hand touches ignored: ${this.palms}`, `Strokes broken off: ${this.cut}`, `Strokes on all pages: ${this.pages.reduce((n, g) => n + g.strokes.length, 0)}`, `In between points: ${has("getCoalescedEvents")}, expected points: ${has("getPredictedEvents")}`, `Screen: ${Math.round(this.vw)} x ${Math.round(this.vh)}, ${this.dpr}x${Platform.isMobile ? ", mobile" : ""}`];
  }
  private count() {
    if (!this.panel?.isShown()) return; const el = this.panel, t = this.report(); el.empty(); for (const x of t) el.createDiv({ text: x });
    const f = el.createDiv({ cls: "bp-foot" }); f.createEl("button", { text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.join("\n")).then(() => new Notice("Copied."), () => new Notice("Copying is not allowed here."));
    f.createEl("button", { text: "Start again" }).onclick = () => { this.lag = []; this.cost = []; this.rate = []; this.gaps = []; this.byWidth = {}; this.begin = []; this.lateStart = 0; this.slow = this.frames = this.palms = this.cut = 0; this.count(); };
  }
}

const held: { now: { strokes: Stroke[]; things: Item[]; box: Box } | null } = { now: null }, MARKED = "Copied from a notebook";
/** A closed line. */
const shut2 = (s: Stroke) => { const p = s.p, l = p.length; return !s.k && l > 12 && (!!s.f || Math.hypot(p[0] - p[l - 3], p[1] - p[l - 2]) < Math.max(6, 0.08 * Math.hypot(s.box[2] - s.box[0], s.box[3] - s.box[1]))); };
const bounds = (l: Stroke[], t: Item[]): Box => { const b = around(l); for (const i of t) { b[0] = Math.min(b[0], i.x); b[1] = Math.min(b[1], i.y); b[2] = Math.max(b[2], i.x + i.w); b[3] = Math.max(b[3], i.y + i.h); } return b; };
export const within = (l: number[], x: number, y: number) => { let odd = false; for (let a = 0, b = l.length - 2; a < l.length; b = a, a += 2) if (l[a + 1] > y !== l[b + 1] > y && x < ((l[b] - l[a]) * (y - l[a + 1])) / (l[b + 1] - l[a + 1]) + l[a]) odd = !odd; return odd; };
/** The points of a shape pulled from a to b. */
function formed(k: Form, x: number, y: number, u: number, v: number): [number, number][] {
  const cx = (x + u) / 2, cy = (y + v) / 2; if (k === "circle") { let rx = (u - x) / 2, ry = (v - y) / 2; if (Math.abs(Math.abs(rx) - Math.abs(ry)) < 0.08 * Math.abs(rx)) ry = Math.sign(ry || 1) * Math.abs(rx); return Array.from({ length: 73 }, (_, i) => [cx + rx * Math.cos((i / 36) * Math.PI), cy + ry * Math.sin((i / 36) * Math.PI)]); }
  if (k === "box") return [[x, y], [u, y], [u, v], [x, v], [x, y]]; if (k === "triangle") return [[cx, y], [u, v], [x, v], [cx, y]]; if (k === "diamond") return [[cx, y], [u, cy], [cx, v], [x, cy], [cx, y]];
  if (k === "round") { const r = Math.min(Math.abs(u - x), Math.abs(v - y)) * 0.22, a = Math.min(x, u), b = Math.min(y, v), c = Math.max(x, u), d = Math.max(y, v), out: [number, number][] = []; for (const [px, py, g] of [[c - r, b + r, -90], [c - r, d - r, 0], [a + r, d - r, 90], [a + r, b + r, 180]]) for (let i = 0; i <= 8; i++) { const t = ((g + i * 11.25) * Math.PI) / 180; out.push([px + r * Math.cos(t), py + r * Math.sin(t)]); } return [...out, out[0]]; }
  if (k === "star") return Array.from({ length: 11 }, (_, i) => { const t = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 0.4 : 1; return [cx + ((u - x) / 2) * r * Math.cos(t), cy + ((v - y) / 2) * r * Math.sin(t)]; });
  if (k === "heart") return Array.from({ length: 73 }, (_, i) => { const t = (i / 36) * Math.PI; return [cx + (((u - x) / 2) * 16 * Math.sin(t) ** 3) / 16, cy - (((v - y) / 2) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5)) / 14.5]; });
  const head = (a: number, b: number, c: number, d: number): [number, number][] => { const g = Math.atan2(d - b, c - a), l = Math.min(26, Math.hypot(c - a, d - b) * 0.4); return [[c - l * Math.cos(g - 0.45), d - l * Math.sin(g - 0.45)], [c, d], [c - l * Math.cos(g + 0.45), d - l * Math.sin(g + 0.45)]]; };
  if (k === "elbow") { const h = head(u, y, u, v); return Math.abs(v - y) < 6 ? [[x, y], [u, v]] : [[x, y], [u, y], [u, v], h[0], [u, v], h[2]]; }
  if (k === "curve") { const mx = cx + (v - y) * 0.3, my = cy - (u - x) * 0.3, l: [number, number][] = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [(1 - t) ** 2 * x + 2 * t * (1 - t) * mx + t * t * u, (1 - t) ** 2 * y + 2 * t * (1 - t) * my + t * t * v]; }), h = head(l[34][0], l[34][1], u, v), g = Math.min(26, Math.hypot(u - x, v - y) * 0.3), d = Math.atan2(v - my, u - mx); void h; return [...l, [u - g * Math.cos(d - 0.45), v - g * Math.sin(d - 0.45)], [u, v], [u - g * Math.cos(d + 0.45), v - g * Math.sin(d + 0.45)]]; }
  if (k === "axes") return [[x, y], [x, v], [u, v]]; // up and to the right
  if (Math.abs(v - y) < Math.abs(u - x) * 0.05) v = y; else if (Math.abs(u - x) < Math.abs(v - y) * 0.05) u = x; if (k === "line") return [[x, y], [u, v]]; const h = head(x, y, u, v); return [[x, y], [u, v], h[0], [u, v], h[2]];
}
const fresh2 = () => "n" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
const pale = (c: string) => "#" + [1, 3, 5].map((i) => { const v = c.length === 4 ? parseInt(c[(i + 1) / 2] + c[(i + 1) / 2], 16) : parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * 0.8).toString(16).padStart(2, "0"); }).join("");
