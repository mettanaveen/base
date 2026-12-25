import { App, Notice, TFile, Vault, moment, setIcon, Platform } from "obsidian";
import { type About, Keeping, type Save, type Steps } from "./held";
import { Draft } from "./draft";
import { change } from "./data";

type Pt = [number, number, number]; // x, y, pressure
interface Stroke { t: "pen" | "pencil"; w: number; p: Pt[] }
const near = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/** One by one: a full sheet has more points than Math.min takes at once. */
const edges = (l: Iterable<Stroke>) => { const e = { x: Infinity, y: Infinity, r: -Infinity, b: -Infinity }; for (const s of l) for (const [x, y] of s.p) { e.x = Math.min(e.x, x); e.y = Math.min(e.y, y); e.r = Math.max(e.r, x); e.b = Math.max(e.b, y); } return e; };
/** The lines in a drawing. Of a file that was cut off: those that are whole. */
const linesOf = (svg: string): Stroke[] => {
  const t = svg.split("<metadata>")[1]?.split("</metadata>")[0]; if (!t) return []; try { return JSON.parse(t); } catch { /* cut off, or from before it could be reopened */ }
  try { return JSON.parse(t.slice(0, t.lastIndexOf("]]}") + 3) + "]"); } catch { return []; }
};
/** A sheet with nothing on it. */
export const NONE = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
export const inked = (svg: string) => svg.includes("<path") || linesOf(svg).length > 0;

function mean(s: Stroke) { return (s.p.reduce((a, p) => a + p[2], 0) / s.p.length) * s.w; }
function path({ p }: Stroke, x: number, y: number) {
  const f = (n: number) => String(+n.toFixed(1)), n = p.length;
  let d = `M${f(p[0][0] - x)} ${f(p[0][1] - y)}`;
  for (let i = 1; i < n - 1; i++) d += `Q${f(p[i][0] - x)} ${f(p[i][1] - y)} ${f((p[i][0] + p[i + 1][0]) / 2 - x)} ${f((p[i][1] + p[i + 1][1]) / 2 - y)}`;
  return d + `L${f(p[n - 1][0] - x + 0.1)} ${f(p[n - 1][1] - y)}`;
}
function draw(strokes: Stroke[]) {
  const f = (n: number) => +n.toFixed(1), b = edges(strokes), x = b.x - 6, y = b.y - 6, w = f(b.r - x + 6), h = f(b.b - y + 6);
  const lines = strokes.map((s) => `<path d="${path(s, x, y)}" stroke-width="${f(mean(s))}"${s.t === "pencil" ? ' stroke-opacity="0.5"' : ""}/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" stroke="#111" stroke-linecap="round" stroke-linejoin="round"><metadata>${JSON.stringify(strokes)}</metadata>${lines}</svg>`;
}
/** A file that ends as it should, with lines that can all be read. */
const complete = (svg: string) => { if (svg.trim() === NONE) return true; if (!svg.trimEnd().endsWith("</svg>")) return false; try { return Array.isArray(JSON.parse(svg.split("<metadata>")[1]?.split("</metadata>")[0] ?? "")); } catch { return false; } };
/** One sheet with the lines of both versions, each once. Of a damaged one nothing is guessed: that is an error, and both stay as they are. */
export function joinedSheets(a: string, b: string): string {
  if (!complete(a) || !complete(b)) throw new Error("one of the two versions is damaged or has no lines that can be changed");
  const key = (s: Stroke) => JSON.stringify(s), ours = linesOf(a), had = new Set(ours.map(key)), more = linesOf(b).filter((s) => !had.has(key(s))); return more.length ? draw([...ours, ...more]) : a;
}

type Tool = "pen" | "pencil" | "eraser" | "lasso";
const inside = (p: Pt, loop: Pt[]) => { let on = false; for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const a = loop[i], b = loop[j]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; };

interface InkOptions { start?: string; page?: number; changed?: () => void; /** no buttons of its own */ bare?: boolean } // page: width in ink units, so it looks the same on every device

/** Pen, pencil, eraser, three widths, undo and redo over a sheet of lined paper. */
export class InkSurface {
  private strokes: Stroke[] = [];
  private past: Stroke[][] = [];
  private future: Stroke[][] = [];
  private canvas: HTMLCanvasElement;
  private w = 0; private h = 0; private scale = 1;
  private penSeen = false;
  private tool: Tool = "pen";
  private picked = new Set<Stroke>();
  private loop: Pt[] = [];
  private forPicked: HTMLButtonElement[] = [];
  private width = 2;
  private size: ResizeObserver;
  private steps: Record<string, HTMLButtonElement> = {};
  readonly bar: HTMLElement;

  static canReopen(svg: string) { return svg.includes("<metadata>"); }

  constructor(el: HTMLElement, private opt: InkOptions = {}) {
    this.strokes = linesOf((this.was = opt.start ?? ""));
    const bar = (this.bar = el.createDiv({ cls: "bd-ink-tools", attr: { role: "toolbar", "aria-label": "Pen tools" } }));
    const btn = (icon: string, name: string, act: () => void) => {
      const b = bar.createEl("button", { cls: "bd-icon", attr: { "aria-label": name, type: "button" } }); setIcon(b, icon); b.onclick = act; return b;
    };
    const tools: [Tool, string, string][] = [["pen", "bd-nib", "Pen"], ["pencil", "pencil", "Pencil"], ["eraser", "eraser", "Eraser"], ["lasso", "lasso", "Lasso"]];
    const sizes: HTMLButtonElement[] = [];
    const mark = () => {
      tools.forEach(([t], i) => { on[i].toggleClass("is-on", t === this.tool); on[i].setAttribute("aria-pressed", String(t === this.tool)); });
      sizes.forEach((b, i) => { b.toggleClass("is-on", this.width === [1.2, 2, 3.6][i]); });
      this.canvas?.toggleClass("is-erasing", this.tool === "eraser"); if (this.tool !== "lasso") this.drop();
    };
    const on = tools.map(([t, icon, name]) => btn(icon, name, () => { this.tool = t; mark(); }));
    bar.createSpan({ cls: "bd-ink-gap" });
    [1.2, 2, 3.6].forEach((w, i) => { const b = bar.createEl("button", { cls: "bd-icon bd-width", attr: { "aria-label": ["Thin", "Medium", "Thick"][i], type: "button" } }); b.createSpan().style.height = w * 1.6 + "px"; b.onclick = () => { this.width = w; if (this.tool === "eraser" || this.tool === "lasso") this.tool = "pen"; mark(); }; sizes.push(b); });
    bar.createSpan({ cls: "bd-ink-gap" });
    this.steps.undo = btn("undo-2", "Undo", () => this.step(this.past, this.future));
    this.steps.redo = btn("redo-2", "Redo", () => this.step(this.future, this.past));
    // Only there while something is selected.
    this.forPicked = [btn("copy", "Copy the selection", () => {
      this.remember(); const more = [...this.picked].map((s): Stroke => ({ ...s, p: s.p.map(([x, y, f]): Pt => [x + 16, y + 16, f]) }));
      this.strokes = [...this.strokes, ...more]; this.picked = new Set(more); this.draw(); this.opt.changed?.();
    }), btn("x", "Delete the selection", () => { this.remember(); this.strokes = this.strokes.filter((s) => !this.picked.has(s)); this.drop(); this.draw(); this.opt.changed?.(); })];
    this.drop();
    this.steps.clear = btn("trash-2", "Clear the page", () => { this.remember(); this.strokes = []; this.drop(); this.draw(); this.opt.changed?.(); });
    this.canvas = el.createEl("canvas", { cls: "bd-ink-pad", attr: { "aria-description": "Write here" } });
    this.size = new ResizeObserver(() => this.fit());
    this.size.observe(this.canvas);
    if (opt.bare) bar.remove(); this.listen(); mark(); this.draw();
  }
  stop() { this.size.disconnect(); }
  /** What this sheet last knew to be in its file. */
  private was = "";
  /** What goes in a file, also of an empty sheet. */
  get sheet() { return this.blank ? NONE : this.svg(); }
  /** The sheet was put in a new file. */
  saved(svg: string) { this.was = svg; }
  /** Lines that another device put in the file since then come in. Nothing goes: a line erased there only stays here. Undo does not take them away. */
  private join(is: string) {
    const key = (s: Stroke) => JSON.stringify(s), had = new Set([...linesOf(this.was), ...this.strokes].map(key)), more = linesOf(is).filter((s) => !had.has(key(s))); if (!more.length) return;
    this.strokes = [...this.strokes, ...more]; this.past = this.past.map((l) => [...l, ...more]); this.future = this.future.map((l) => [...l, ...more]); this.draw();
  }
  /** Writes the sheet into its file, together with what another device wrote there. Gives back what the file holds now. */
  async into(vault: Vault, f: TFile): Promise<string> {
    const old = await vault.read(f); let now = "";
    if (old.includes("<path") && !linesOf(old).length) { // a picture without lines that can be changed: writing over it would lose it
      const at = `${f.path.slice(0, -4)} before ${moment().format("YYYY-MM-DD HHmmss")}.svg`; if (!vault.getAbstractFileByPath(at)) await vault.create(at, old); new Notice(`The picture that was here is kept as "${at}".`, 12000);
    }
    await change(vault, f, (is) => { if (is !== this.was) this.join(is); return (now = this.sheet); }); this.was = now; return now;
  }
  /** For places with buttons of their own. */
  use(tool: "pen" | "eraser" | "lasso") { this.tool = tool; if (tool !== "lasso") this.drop(); this.canvas.toggleClass("is-erasing", tool === "eraser"); }
  /** How far down the ink goes, in points of the screen. */
  get low() { return this.depth * this.scale; }
  /** The same in ink units. */
  get depth() { let y = 0; for (const s of this.strokes) for (const p of s.p) y = Math.max(y, p[1]); return y; }
  /** An empty sheet for the next one. */
  wipe() { this.strokes = []; this.past = []; this.future = []; this.drop(); this.draw(); }
  undo() { this.step(this.past, this.future); }
  redo() { this.step(this.future, this.past); }
  /** The steps back and forth, for the next surface of the same sheet. */
  get back() { return { sheet: this.sheet, past: this.past, future: this.future }; }
  /** Only when the sheet is as it was: else a step would take away what came since. */
  set back(s: { sheet: string; past: Stroke[][]; future: Stroke[][] }) { if (s.sheet !== this.sheet) return; this.past = s.past; this.future = s.future; this.draw(); }
  /** Nothing selected any more. */
  private drop() { const had = this.picked.size; this.picked.clear(); this.loop = []; this.forPicked.forEach((b) => b.toggle(false)); if (had) this.draw(); }
  private box() { const b = edges(this.picked); return { x: b.x - 8, y: b.y - 8, r: b.r + 8, b: b.b + 8 }; }
  get lines() { return this.strokes; }

  private remember() { this.past.push([...this.strokes]); if (this.past.length > 100) this.past.shift(); this.future = []; }
  private step(from: Stroke[][], to: Stroke[][]) { const s = from.pop(); if (!s) return; to.push(this.strokes); this.strokes = s; this.drop(); this.draw(); this.opt.changed?.(); }

  private fit() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || (r.width === this.w && r.height === this.h)) return;
    this.w = r.width; this.h = r.height; this.scale = this.opt.page ? r.width / this.opt.page : 1;
    const d = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d);
    this.canvas.getContext("2d")!.setTransform(d * this.scale, 0, 0, d * this.scale, 0, 0);
    this.draw();
  }

  private fingers() { this.canvas.style.touchAction = this.penSeen ? "pan-x pan-y" : "none"; }

  private listen() {
    const c = this.canvas;
    let now: Stroke | null = null, rubbing = false, rubbed = false, id = -1, from: Pt | null = null, shifted = false;
    const at = (e: PointerEvent): Pt => {
      const r = c.getBoundingClientRect();
      return [+((e.clientX - r.left) / this.scale).toFixed(1), +((e.clientY - r.top) / this.scale).toFixed(1), e.pointerType === "pen" ? +(0.5 + e.pressure).toFixed(2) : 1];
    };
    // A fast swipe has few points: what lies between them is rubbed out too.
    let rubAt: Pt | null = null; const rub = (p: Pt) => { const a = rubAt ?? p, n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / 6)); rubAt = p; for (let i = 1; i <= n; i++) rubOne([a[0] + ((p[0] - a[0]) * i) / n, a[1] + ((p[1] - a[1]) * i) / n, 1]); };
    const rubOne = (p: Pt) => {
      const left = this.strokes.filter((s) => !s.p.some((a, i) => near(p, a, s.p[i + 1] ?? a) < 9 + s.w));
      if (left.length === this.strokes.length) return;
      if (!rubbed) { this.remember(); rubbed = true; }
      this.strokes = left; this.draw();
    };
    c.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "pen" && !this.penSeen) { this.penSeen = true; this.fingers(); try { localStorage.setItem("base-desk-pen", "1"); } catch { /* only for this pad then */ } }
      if ((this.penSeen && e.pointerType === "touch") || id !== -1) return; // the palm
      e.preventDefault(); id = e.pointerId; c.setPointerCapture(id);
      // The other end of some pens is an eraser.
      if (this.tool === "eraser" || e.buttons & 32) { rubbing = true; rubbed = false; rubAt = null; rub(at(e)); return; }
      if (this.tool === "lasso") {
        const p = at(e), b = this.picked.size ? this.box() : null;
        if (b && p[0] >= b.x && p[0] <= b.r && p[1] >= b.y && p[1] <= b.b) { from = p; shifted = false; } else { this.drop(); this.loop = [p]; }
        return;
      }
      this.remember();
      now = { t: this.tool, w: this.width, p: [at(e)] }; this.strokes.push(now); this.dot(now, 0);
    });
    c.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const all = e.getCoalescedEvents?.() ?? [];
      for (const x of all.length ? all : [e]) { if (from) {
          const p = at(x), dx = p[0] - from[0], dy = p[1] - from[1]; if (!shifted && Math.hypot(dx, dy) < 2) continue;
          // Copies move, so that undo still has the old places.
          if (!shifted) { shifted = true; this.remember(); const copy = new Map([...this.picked].map((s) => [s, { ...s, p: s.p.map((q): Pt => [...q]) }])); this.strokes = this.strokes.map((s) => copy.get(s) ?? s); this.picked = new Set(copy.values()); }
          for (const s of this.picked) for (const q of s.p) { q[0] = +(q[0] + dx).toFixed(1); q[1] = +(q[1] + dy).toFixed(1); }
          from = p; this.draw();
        } else if (this.loop.length) { this.loop.push(at(x)); this.draw(); } else if (rubbing) rub(at(x)); else if (now) { now.p.push(at(x)); this.dot(now, now.p.length - 1); } }
    });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; const did = !!now || rubbing || shifted;
      if (this.loop.length) { this.picked = new Set(this.loop.length > 2 ? this.strokes.filter((s) => s.p.filter((p) => inside(p, this.loop)).length * 2 >= s.p.length) : []); this.loop = []; this.forPicked.forEach((b) => b.toggle(this.picked.size > 0)); }
      now = null; from = null; shifted = false; rubbing = false; id = -1; this.draw(); if (did) this.opt.changed?.(); };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
    // With a Pencil the fingers scroll. Two fingers tapped twice undo, as in FineNotes.
    c.addEventListener("touchmove", (e) => { if (id !== -1 || !this.penSeen || [...e.touches].some((t) => (t as any).touchType === "stylus")) e.preventDefault(); }, { passive: false });
    // Android gives the stroke to the scroller unless the first touch is held; it does not say which touch is a pen.
    if (Platform.isAndroidApp) c.addEventListener("touchstart", (e) => { if (id !== -1 && e.cancelable) e.preventDefault(); }, { passive: false });
    let two = 0, last = 0;
    c.addEventListener("touchstart", (e) => { two = e.touches.length === 2 && id === -1 ? Date.now() : 0; }, { passive: true });
    c.addEventListener("touchend", (e) => { if (!two || e.touches.length || Date.now() - two > 260) return; const now = Date.now(); two = 0; if (now - last < 500) { last = 0; this.undo(); } else last = now; }, { passive: true });
    try { this.penSeen = Platform.isTablet && localStorage.getItem("base-desk-pen") === "1"; } catch { /* asked again at the first stroke */ }
    this.fingers();
  }

  private dot(s: Stroke, i: number) {
    const g = this.canvas.getContext("2d")!, b = s.p[i], a = s.p[i - 1] ?? b;
    g.lineCap = "round"; g.strokeStyle = getComputedStyle(this.canvas).color; g.lineWidth = b[2] * s.w; g.globalAlpha = s.t === "pencil" ? 0.5 : 1;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0] + (a === b ? 0.01 : 0), b[1]); g.stroke(); g.globalAlpha = 1;
  }
  private draw() {
    if (!this.canvas) return;
    this.canvas.getContext("2d")!.clearRect(0, 0, this.w / this.scale, this.h / this.scale);
    for (const s of this.strokes) {
      if (s.t === "pen") { for (let i = 0; i < s.p.length; i++) this.dot(s, i); continue; }
      // One path, so the gray does not darken where pieces meet.
      const g = this.canvas.getContext("2d")!;
      g.lineCap = g.lineJoin = "round"; g.strokeStyle = getComputedStyle(this.canvas).color; g.globalAlpha = 0.5; g.lineWidth = mean(s); g.stroke(new Path2D(path(s, 0, 0))); g.globalAlpha = 1;
    }
    const g = this.canvas.getContext("2d")!; g.save(); g.setLineDash([5, 4]); g.lineWidth = 1; g.strokeStyle = getComputedStyle(this.canvas).color;
    if (this.loop.length > 1) { g.beginPath(); this.loop.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    if (this.picked.size) { const b = this.box(); g.strokeRect(b.x, b.y, b.r - b.x, b.b - b.y); }
    g.restore();
    this.steps.clear.disabled = !this.strokes.length;
    this.steps.undo.disabled = !this.past.length; this.steps.redo.disabled = !this.future.length;
  }

  get blank() { return !this.strokes.length; }
  svg() { return draw(this.strokes); }
}

/** Handwriting comes first on the iPad; a phone or a computer starts with typing. */
export const byHand = () => Platform.isTablet;

/** The same paper in its own window, for one handwritten task, thought or card. */
export class InkPad extends Keeping<{ svg: string; label: string; draft?: string }> {
  /** What is written goes to the disk as you go, until it is kept. */
  private draft: Draft | null = null; private changed = () => { (this.draft ??= new Draft(this.app, this.name, () => { const f = this.about?.at; return f instanceof TFile ? f : null; })).later(() => this.page()); };
  private page() { return this.ink.blank ? null : { svg: this.ink.svg(), label: this.label.value }; }
  private ink!: InkSurface; private label!: HTMLInputElement; private was = "";
  constructor(app: App, private heading: string, private done: (svg: string, label: string, steps: Steps) => Save, private start?: { svg: string; label: string }, about: About = {}) { super(app, about, "ink " + heading); }
  static canReopen(svg: string) { return InkSurface.canReopen(svg); }
  protected written() { const svg = this.ink.blank ? "" : this.ink.svg(), label = this.label.value; return (svg || label.trim()) && JSON.stringify([svg, label]) !== this.was ? { svg, label, ...(this.draft ? { draft: this.draft.id } : {}) } : null; }
  protected settled() { void this.draft?.done(); }
  onOpen() {
    this.modalEl.addClasses(["bd-modal", "bd-ink-modal"]);
    this.titleEl.setText(this.heading);
    const s = this.start, had = this.before(), now = had ?? s; this.draft = Draft.all.get(had?.draft ?? "") ?? null; if (s) { const l = linesOf(s.svg); this.was = JSON.stringify([l.length ? draw(l) : "", s.label]); }
    this.ink = new InkSurface(this.contentEl, { start: now?.svg, changed: () => { keep.disabled = this.ink.blank; this.changed(); } });
    const label = (this.label = this.contentEl.createEl("input", { type: "text", attr: { placeholder: "Name to find it by (optional)", "aria-label": "Name" } }));
    label.value = now?.label ?? ""; label.oninput = () => { if (this.draft || !this.ink.blank) this.changed(); };
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.cancel();
    const keep = foot.createEl("button", { cls: "bd-solid", text: "Keep" });
    keep.disabled = this.ink.blank;
    keep.onclick = () => { if (!this.ink.blank) void this.keep((steps) => this.done(this.ink.svg(), label.value.trim(), steps)); };
  }
  onClose() { if (this.ink && this.page()) this.changed(); super.onClose(); this.draft?.now(); this.ink?.stop(); }
}
