import { App, Modal, setIcon, Platform } from "obsidian";

type Pt = [number, number, number]; // x, y, pressure
interface Stroke { t: "pen" | "pencil"; w: number; p: Pt[] }
const near = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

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
    try { this.strokes = JSON.parse(opt.start?.match(/<metadata>([\s\S]*?)<\/metadata>/)?.[1] ?? "[]"); } catch { /* ink from before it could be reopened */ }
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
  /** For places with buttons of their own. */
  use(tool: "pen" | "eraser" | "lasso") { this.tool = tool; if (tool !== "lasso") this.drop(); this.canvas.toggleClass("is-erasing", tool === "eraser"); }
  /** How far down the ink goes, in points of the screen. */
  get low() { let y = 0; for (const s of this.strokes) for (const p of s.p) y = Math.max(y, p[1]); return y * this.scale; }
  /** An empty sheet for the next one. */
  wipe() { this.strokes = []; this.past = []; this.future = []; this.drop(); this.draw(); }
  undo() { this.step(this.past, this.future); }
  redo() { this.step(this.future, this.past); }
  /** Nothing selected any more. */
  private drop() { const had = this.picked.size; this.picked.clear(); this.loop = []; this.forPicked.forEach((b) => b.toggle(false)); if (had) this.draw(); }
  private box() { const a = [...this.picked].flatMap((s) => s.p), x = a.map((p) => p[0]), y = a.map((p) => p[1]); return { x: Math.min(...x) - 8, y: Math.min(...y) - 8, r: Math.max(...x) + 8, b: Math.max(...y) + 8 }; }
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
      g.lineCap = g.lineJoin = "round"; g.strokeStyle = getComputedStyle(this.canvas).color; g.globalAlpha = 0.5; g.lineWidth = this.mean(s); g.stroke(new Path2D(this.path(s, 0, 0))); g.globalAlpha = 1;
    }
    const g = this.canvas.getContext("2d")!; g.save(); g.setLineDash([5, 4]); g.lineWidth = 1; g.strokeStyle = getComputedStyle(this.canvas).color;
    if (this.loop.length > 1) { g.beginPath(); this.loop.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    if (this.picked.size) { const b = this.box(); g.strokeRect(b.x, b.y, b.r - b.x, b.b - b.y); }
    g.restore();
    this.steps.clear.disabled = !this.strokes.length;
    this.steps.undo.disabled = !this.past.length; this.steps.redo.disabled = !this.future.length;
  }

  private mean(s: Stroke) { return (s.p.reduce((a, p) => a + p[2], 0) / s.p.length) * s.w; }
  private path({ p }: Stroke, x: number, y: number) {
    const f = (n: number) => String(+n.toFixed(1)), n = p.length;
    let d = `M${f(p[0][0] - x)} ${f(p[0][1] - y)}`;
    for (let i = 1; i < n - 1; i++) d += `Q${f(p[i][0] - x)} ${f(p[i][1] - y)} ${f((p[i][0] + p[i + 1][0]) / 2 - x)} ${f((p[i][1] + p[i + 1][1]) / 2 - y)}`;
    return d + `L${f(p[n - 1][0] - x + 0.1)} ${f(p[n - 1][1] - y)}`;
  }
  get blank() { return !this.strokes.length; }
  svg() {
    const all = this.strokes.flatMap((s) => s.p), f = (n: number) => +n.toFixed(1);
    const x = Math.min(...all.map((p) => p[0])) - 6, y = Math.min(...all.map((p) => p[1])) - 6;
    const w = f(Math.max(...all.map((p) => p[0])) - x + 6), h = f(Math.max(...all.map((p) => p[1])) - y + 6);
    const lines = this.strokes.map((s) => `<path d="${this.path(s, x, y)}" stroke-width="${f(this.mean(s))}"${s.t === "pencil" ? ' stroke-opacity="0.5"' : ""}/>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" stroke="#111" stroke-linecap="round" stroke-linejoin="round"><metadata>${JSON.stringify(this.strokes)}</metadata>${lines}</svg>`;
  }
}

/** Handwriting comes first on the iPad; a phone or a computer starts with typing. */
export const byHand = () => Platform.isTablet;

/** The same paper in its own window, for one handwritten task, thought or card. */
export class InkPad extends Modal {
  private ink!: InkSurface;
  constructor(app: App, private heading: string, private done: (svg: string, label: string) => void, private start?: { svg: string; label: string }) { super(app); }
  static canReopen(svg: string) { return InkSurface.canReopen(svg); }
  onOpen() {
    this.modalEl.addClasses(["bd-modal", "bd-ink-modal"]);
    this.titleEl.setText(this.heading);
    this.ink = new InkSurface(this.contentEl, { start: this.start?.svg, changed: () => { keep.disabled = this.ink.blank; } });
    const label = this.contentEl.createEl("input", { type: "text", attr: { placeholder: "Name to find it by (optional)", "aria-label": "Name" } });
    label.value = this.start?.label ?? "";
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.close();
    const keep = foot.createEl("button", { cls: "bd-solid", text: "Keep" });
    keep.disabled = this.ink.blank;
    keep.onclick = () => { if (this.ink.blank) return; const svg = this.ink.svg(); this.close(); this.done(svg, label.value.trim()); };
  }
  onClose() { this.ink?.stop(); this.contentEl.empty(); }
}
