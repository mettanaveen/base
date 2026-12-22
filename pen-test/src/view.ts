import { Notice, Platform, TextFileView, setIcon } from "obsidian";
import { GAP, H, type Page, type Stroke, W, count, expect, fresh, pen, pieces, put, read, tail, touches, whole, write } from "./ink";

export const VIEW = "base-pen-test";
interface Step { page: number; del: [number, Stroke][]; add: Stroke[] }
interface Cache { cv: HTMLCanvasElement; scale: number }
const MOST = 9e6; // pixels in one page picture; iPadOS refuses canvases above 16.7 million
const ERASER = 9;

export class PenView extends TextFileView {
  private pages: Page[] = [{ strokes: [] }];
  private broken: string | null = null;
  private x = 0; private y = 0; private z = 1; private dpr = 1; private vw = 0; private vh = 0; private left = 0; private top = 0; private placed = false;
  private box!: HTMLElement; private base!: HTMLCanvasElement; private live!: HTMLCanvasElement; private b!: CanvasRenderingContext2D; private l!: CanvasRenderingContext2D;
  private cache = new Map<number, Cache>();
  private tool: "pen" | "eraser" = "pen"; private width = 3; private finger = false; private lead = 16; private way: [number, number, number][] = [];
  private done: Step[] = []; private undone: Step[] = [];
  // what the pen does now
  private id: number | null = null; private on = 0; private now: Stroke | null = null; private drawn = 0; private rubbing: Step | null = null; private last: [number, number] = [0, 0];
  private dirty: [number, number, number, number] | null = null;
  // fingers
  private hands = new Map<number, { x: number; y: number }>(); private from: { x: number; y: number; z: number; t: number } | null = null; private moved = 0; private vx = 0; private vy = 0; private vt = 0; private glide = 0; private lastPen = 0;
  private frame = 0; private settle = 0;
  // numbers
  private panel!: HTMLElement; private lag: number[] = []; private cost: number[] = []; private rate: number[] = []; private gaps: number[] = []; private slow = 0; private frames = 0; private palms = 0; private cut = 0; private seen = 0; private kind = "";
  private buttons: Record<string, HTMLElement> = {};

  getViewType() { return VIEW; }
  getIcon() { return "pen-line"; }

  // ---- file ----
  getViewData() { return this.broken ?? write(this.pages); }
  setViewData(data: string, clear: boolean) {
    this.end(false);
    try { this.pages = read(data); this.broken = null; }
    catch (e) { this.broken = data; this.pages = [{ strokes: [] }]; new Notice(`This page could not be read (${(e as Error).message}). It is left as it is.`, 0); }
    this.done = []; this.undone = []; this.cache.clear(); if (clear) this.placed = false; this.measure(); this.state();
  }
  clear() { this.pages = [{ strokes: [] }]; this.broken = null; this.done = []; this.undone = []; this.cache.clear(); }
  private changed() { if (this.broken === null) this.requestSave(); this.state(); }

  // ---- looks ----
  async onOpen() {
    const el = this.contentEl; el.empty(); el.addClass("bp"); el.closest(".workspace-leaf-content")?.addClass("bp-leaf");
    const bar = el.createDiv({ cls: "bp-bar", attr: { role: "toolbar", "aria-label": "Tools" } });
    const add = (key: string, icon: string, name: string, go: () => void) => { const b = bar.createEl("button", { attr: { "aria-label": name } }); setIcon(b, icon); b.onclick = go; return (this.buttons[key] = b); };
    add("pen", "pen-line", "Pen", () => { this.tool = "pen"; this.state(); });
    for (const w of [2, 3, 5]) { const b = add("w" + w, "circle", ["Thin", "Medium", "Thick"][[2, 3, 5].indexOf(w)], () => { this.width = w; this.tool = "pen"; this.state(); }); b.empty(); b.createSpan({ cls: "bp-dot" }).setCssStyles({ width: w * 2 + "px", height: w * 2 + "px" }); }
    add("eraser", "eraser", "Eraser", () => { this.tool = "eraser"; this.state(); });
    add("undo", "undo-2", "Undo", () => this.back()); add("redo", "redo-2", "Redo", () => this.again());
    add("finger", "pointer", "Finger draws", () => { this.finger = !this.finger; this.state(); });
    add("lead", "zap", "Line ahead", () => { this.lead = this.lead === 0 ? 16 : this.lead === 16 ? 28 : 0; new Notice(["Line ahead: off", "Line ahead: normal", "Line ahead: strong"][[0, 16, 28].indexOf(this.lead)], 2500); this.state(); this.count(); });
    add("fit", "maximize", "Fit the page", () => { this.placed = false; this.measure(); });
    add("fill", "waves", "Add 3000 strokes, to test a full page", () => this.fill());
    add("numbers", "activity", "Numbers", () => { this.panel.toggle(!this.panel.isShown()); this.count(); this.state(); });
    this.box = el.createDiv({ cls: "bp-paper" }); this.base = this.box.createEl("canvas"); this.live = this.box.createEl("canvas");
    this.b = this.base.getContext("2d", { alpha: false })!; this.l = this.live.getContext("2d")!;
    this.panel = el.createDiv({ cls: "bp-panel" }); this.panel.hide();
    const on = (t: string, f: (e: any) => void) => this.registerDomEvent(this.live, t as any, f, { passive: false } as any);
    on("pointerdown", (e) => this.down(e)); on("pointermove", (e) => this.move(e)); on("pointerup", (e) => this.up(e, false)); on("pointercancel", (e) => this.up(e, true)); on("lostpointercapture", (e) => this.up(e, false));
    on("pointerleave", (e: PointerEvent) => { if (this.id === null && e.pointerType !== "touch") this.wipe(); });
    // Without this the page scrolls, the text menu comes, or Obsidian pulls its side bar in while you write.
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"]) on(t, (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); });
    for (const t of ["contextmenu", "selectstart", "dragstart"]) on(t, (e) => e.preventDefault());
    on("wheel", (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY / 200), e.clientX - this.left, e.clientY - this.top); else { this.x -= e.deltaX; this.y -= e.deltaY; } this.look(); });
    this.registerDomEvent(document, "visibilitychange", () => { if (document.hidden) { this.end(false); if (this.broken === null && this.file) void this.save(); } });
    this.scope?.register(["Mod"], "z", () => { this.back(); return false; }); this.scope?.register(["Mod", "Shift"], "z", () => { this.again(); return false; });
    const o = new ResizeObserver(() => this.measure()); o.observe(this.box); this.register(() => o.disconnect());
    this.measure(); this.state();
  }
  async onClose() { this.end(false); window.cancelAnimationFrame(this.frame); window.cancelAnimationFrame(this.glide); window.clearTimeout(this.settle); this.cache.clear(); }
  onResize() { this.measure(); }
  private state() {
    const b = this.buttons; if (!b.pen) return; const mark = (k: string, on: boolean) => { b[k].toggleClass("is-on", on); b[k].setAttribute("aria-pressed", String(on)); };
    mark("pen", this.tool === "pen"); mark("eraser", this.tool === "eraser"); for (const w of [2, 3, 5]) mark("w" + w, this.tool === "pen" && this.width === w);
    mark("finger", this.finger); mark("lead", this.lead > 0); b.lead.toggleClass("is-strong", this.lead > 16); mark("numbers", this.panel.isShown()); (b.undo as HTMLButtonElement).disabled = !this.done.length; (b.redo as HTMLButtonElement).disabled = !this.undone.length;
  }

  // ---- what is where ----
  private measure() {
    if (!this.box) return; const r = this.box.getBoundingClientRect(); if (!r.width || !r.height) return;
    this.left = r.left; this.top = r.top; const d = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (this.base.width !== w || this.base.height !== h || d !== this.dpr) { for (const c of [this.base, this.live]) { c.width = w; c.height = h; } this.dpr = d; }
    this.vw = r.width; this.vh = r.height;
    if (!this.placed) { this.placed = true; this.z = Math.min(1.6, (this.vw - 24) / W); this.x = (this.vw - W * this.z) / 2; this.y = 12; }
    this.look();
  }
  private keep() {
    const w = W * this.z, h = (this.pages.length * (H + GAP) - GAP) * this.z, m = 12;
    this.x = w + 2 * m <= this.vw ? (this.vw - w) / 2 : Math.min(m, Math.max(this.vw - w - m, this.x));
    this.y = h + 2 * m <= this.vh ? m : Math.min(m, Math.max(this.vh - h - m, this.y));
  }
  private zoom(by: number, cx: number, cy: number) { const z = Math.min(8, Math.max(0.25, this.z * by)), k = z / this.z; this.x = cx - (cx - this.x) * k; this.y = cy - (cy - this.y) * k; this.z = z; }
  private topOf(n: number) { return n * (H + GAP); }
  private pageAt(wy: number) { return Math.max(0, Math.min(this.pages.length - 1, Math.floor((wy + GAP / 2) / (H + GAP)))); }

  /** Moved or zoomed: pictures at once, sharp lines when it is quiet. */
  private look() {
    this.keep(); if (!this.frame) this.frame = window.requestAnimationFrame(() => { this.frame = 0; this.paint(false); });
    window.clearTimeout(this.settle); this.settle = window.setTimeout(() => { if (this.id === null && !this.hands.size && !this.glide) this.paint(true); else this.look(); }, 140);
  }
  private want() { return Math.min(this.z * this.dpr, Math.sqrt(MOST / (W * H))); }
  private picture(n: number, sharp: boolean): Cache {
    let c = this.cache.get(n); const scale = this.want(); if (c && (!sharp || Math.abs(c.scale - scale) < 0.001)) return c;
    const cv = c?.cv ?? createEl("canvas"); cv.width = Math.round(W * scale); cv.height = Math.round(H * scale); c = { cv, scale }; this.cache.set(n, c);
    this.redo(n, [0, 0, W, H]); return c;
  }
  /** Draws one part of a page's picture again. */
  private redo(n: number, r: [number, number, number, number]) {
    const c = this.cache.get(n); if (!c) return; const g = c.cv.getContext("2d", { alpha: false })!, k = c.scale;
    const x = Math.floor(r[0] * k) - 1, y = Math.floor(r[1] * k) - 1, w = Math.ceil(r[2] * k) + 1 - x, h = Math.ceil(r[3] * k) + 1 - y;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = "#fff"; g.fillRect(x, y, w, h); g.setTransform(k, 0, 0, k, 0, 0); pen(g);
    for (const s of this.pages[n].strokes) if (s.box[0] <= r[2] + 2 && s.box[2] >= r[0] - 2 && s.box[1] <= r[3] + 2 && s.box[3] >= r[1] - 2) whole(g, s);
    g.restore();
  }
  private paint(sharp: boolean) {
    if (!this.vw || !this.b) return; const c = this.b, d = this.dpr, z = this.z;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = this.around; c.fillRect(0, 0, this.base.width, this.base.height);
    const a = this.pageAt(-this.y / z), e = this.pageAt((this.vh - this.y) / z), lines = sharp && z * d > this.want() + 0.001;
    for (const n of [...this.cache.keys()]) if (n < a - 1 || n > e + 1 || !this.pages[n]) { const x = this.cache.get(n)!; x.cv.width = x.cv.height = 0; this.cache.delete(n); }
    for (let n = a; n <= e; n++) {
      const px = this.x * d, py = (this.y + this.topOf(n) * z) * d;
      if (lines) {
        c.save(); this.aim(c, n); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.fillStyle = "#fff"; c.fillRect(0, 0, W, H); pen(c);
        const l = -this.x / z, t = -this.y / z - this.topOf(n), r = l + this.vw / z, b = t + this.vh / z;
        for (const s of this.pages[n].strokes) if (s.box[0] <= r && s.box[2] >= l && s.box[1] <= b && s.box[3] >= t) whole(c, s);
        c.restore();
      } else { const p = this.picture(n, sharp); c.drawImage(p.cv, Math.round(px), Math.round(py), Math.round(W * z * d), Math.round(H * z * d)); }
    }
    if (this.now) { c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, H); c.clip(); pen(c); pieces(c, this.now, 1, count(this.now)); c.restore(); }
  }
  private get around() { return getComputedStyle(document.body).getPropertyValue("color-scheme") === "dark" || document.body.hasClass("theme-dark") ? "#2a2a2a" : "#e9e9e9"; }
  private aim(c: CanvasRenderingContext2D, n: number) { const k = this.z * this.dpr; c.setTransform(k, 0, 0, k, this.x * this.dpr, (this.y + this.topOf(n) * this.z) * this.dpr); }

  // ---- the layer above: only the tip of the line, so it is quick to clear ----
  private wipe() { const r = this.dirty; if (!r) return; this.l.setTransform(1, 0, 0, 1, 0, 0); this.l.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); this.dirty = null; }
  private spot(xs: number[], ys: number[], by: number) { const w = this.live.width, h = this.live.height; this.dirty = [Math.max(0, Math.floor(Math.min(...xs) - by)), Math.max(0, Math.floor(Math.min(...ys) - by)), Math.min(w, Math.ceil(Math.max(...xs) + by)), Math.min(h, Math.ceil(Math.max(...ys) + by))]; }
  private ring(cx: number, cy: number, r: number, full: boolean) {
    this.wipe(); const d = this.dpr, c = this.l; c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.arc(cx * d, cy * d, r * d, 0, 7);
    if (full) { c.fillStyle = "#111"; c.fill(); } else { c.strokeStyle = "#777"; c.lineWidth = d; c.stroke(); } this.spot([cx * d], [cy * d], r * d + 3 * d);
  }
  private tip(ahead: number[]) {
    const s = this.now!, k = this.z * this.dpr, n = s.p.length; this.wipe(); if (!n) return; const c = this.l; c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, H); c.clip(); pen(c); tail(c, s, ahead); c.restore();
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
    const [x, y] = this.at(e); this.last = [x, y];
    if (this.tool === "eraser" || e.button === 5 || (e.buttons & 32) !== 0) { this.rubbing = { page: this.on, del: [], add: [] }; this.rub(x, y); this.ring(e.clientX - this.left, e.clientY - this.top, ERASER * this.z, false); return; }
    this.now = fresh(this.width); this.drawn = 1; this.way = [[x, y, e.timeStamp]]; put(this.now, x, y, this.press(e), 0); this.tip([]); this.time(e, t, 1); this.start = t; this.beat = t; this.watch();
  }
  private start = 0; private beat = 0;
  /** Looks for frames that came late while writing. */
  private watch() { window.requestAnimationFrame((t) => { if (!this.now) return; if (this.frames++ && t - this.beat > 25) this.slow++; if (t > this.beat) { this.gaps.push(t - this.beat); if (this.gaps.length > 2000) this.gaps.splice(0, 1000); } this.beat = t; this.watch(); }); }
  private hold(e: PointerEvent) { try { this.live.setPointerCapture(e.pointerId); } catch { /* already gone */ } }
  private press(e: PointerEvent) { return e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5; }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) {
      if (this.hands.has(e.pointerId)) { e.preventDefault(); this.drag(e); }
      else if (this.id === null && e.pointerType !== "touch") { if (e.pointerType === "pen") this.lastPen = performance.now(); if (!this.hands.size) this.ring(e.clientX - this.left, e.clientY - this.top, this.tool === "eraser" ? ERASER * this.z : 2.5, this.tool === "pen"); }
      return;
    }
    e.preventDefault(); const t = performance.now(); if (e.pointerType === "pen") this.lastPen = t;
    const all = e.getCoalescedEvents?.() ?? [], list = all.length ? all : [e]; this.seen += list.length;
    if (this.rubbing) { for (const q of list) { const [x, y] = this.at(q); this.rub(x, y); } this.ring(e.clientX - this.left, e.clientY - this.top, ERASER * this.z, false); return; }
    const s = this.now; if (!s) return; let more = false;
    for (const q of list) { const [x, y] = this.at(q); more = put(s, x, y, this.press(q), 0.35 / this.z) || more; }
    if (more) { const c = this.b; c.save(); this.aim(c, this.on); c.beginPath(); c.rect(0, 0, W, H); c.clip(); pen(c); pieces(c, s, this.drawn, count(s)); c.restore(); this.drawn = count(s); }
    for (const q of list) { const [x, y] = this.at(q); this.way.push([x, y, q.timeStamp]); } if (this.way.length > 40) this.way.splice(0, 20);
    this.tip(expect(this.way, this.lead)); this.time(e, t, list.length);
  }
  private time(e: PointerEvent, t: number, _n: number) { const end = performance.now(), l = end - e.timeStamp; this.cost.push(end - t); if (l >= 0 && l < 1000) this.lag.push(l); if (this.cost.length > 4000) { this.cost.splice(0, 2000); this.lag.splice(0, 2000); } }
  private up(e: PointerEvent, cancelled: boolean) {
    if (e.pointerId === this.id) { if (cancelled) this.cut++; if (e.pointerType === "pen") this.lastPen = performance.now(); this.end(true); return; }
    if (!this.hands.delete(e.pointerId)) return;
    if (!this.hands.size && !cancelled && this.moved > 8 && performance.now() - this.vt < 60 && Math.hypot(this.vx, this.vy) > 0.15) this.slide(); this.look();
  }
  /** The stroke counts from here on. A stroke that iPadOS breaks off is kept too: what you wrote is never thrown away. */
  private end(user: boolean) {
    const s = this.now, r = this.rubbing, n = this.on; this.id = null; this.now = null; this.rubbing = null; if (this.l) this.wipe();
    if (r?.del.length) { this.did(r); return; } if (!s?.p.length) return;
    this.pages[n].strokes.push(s); const c = this.b; c.save(); this.aim(c, n); c.beginPath(); c.rect(0, 0, W, H); c.clip(); pen(c); tail(c, s); c.restore();
    const p = this.cache.get(n); if (p) { const g = p.cv.getContext("2d", { alpha: false })!; g.setTransform(p.scale, 0, 0, p.scale, 0, 0); pen(g); whole(g, s); }
    const ms = performance.now() - this.start; if (user && ms > 150) this.rate.push((this.seen / ms) * 1000);
    if (n === this.pages.length - 1) { this.pages.push({ strokes: [] }); this.look(); }
    this.did({ page: n, del: [], add: [s] });
  }
  private did(s: Step) { this.done.push(s); if (this.done.length > 300) this.done.shift(); this.undone = []; this.changed(); this.count(); }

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
  private rub(x: number, y: number) {
    const r = this.rubbing!, list = this.pages[r.page].strokes, [a, b] = this.last; this.last = [x, y]; let box: [number, number, number, number] | null = null;
    for (let i = list.length - 1; i >= 0; i--) if (touches(list[i], a, b, x, y, ERASER)) { const s = list[i]; r.del.push([i, s]); list.splice(i, 1); box = box ? [Math.min(box[0], s.box[0]), Math.min(box[1], s.box[1]), Math.max(box[2], s.box[2]), Math.max(box[3], s.box[3])] : [...s.box]; }
    if (box) this.fresh(r.page, box);
  }
  private fresh(n: number, box: [number, number, number, number]) { this.redo(n, box); this.paint(true); }
  private turn(s: Step, back: boolean) {
    const list = this.pages[s.page].strokes, all = [...s.add, ...s.del.map((d) => d[1])], out = new Set(back ? s.add : s.del.map((d) => d[1]));
    if (out.size) this.pages[s.page].strokes = list.filter((x) => !out.has(x));
    // Taken out one by one, so they go back the other way round.
    if (back) for (let i = s.del.length - 1; i >= 0; i--) this.pages[s.page].strokes.splice(s.del[i][0], 0, s.del[i][1]); else this.pages[s.page].strokes.push(...s.add);
    let b: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9]; for (const x of all) b = [Math.min(b[0], x.box[0]), Math.min(b[1], x.box[1]), Math.max(b[2], x.box[2]), Math.max(b[3], x.box[3])];
    this.fresh(s.page, b); this.changed();
  }
  back() { this.end(false); const s = this.done.pop(); if (!s) return; this.undone.push(s); this.turn(s, true); }
  again() { this.end(false); const s = this.undone.pop(); if (!s) return; this.done.push(s); this.turn(s, false); }

  // ---- numbers ----
  private fill() {
    if (this.broken !== null) return; const n = this.pageAt((this.vh / 2 - this.y) / this.z), add: Stroke[] = [];
    for (let i = 0; i < 3000; i++) { const s = fresh(2), x = 50 + (i % 60) * 15, y = 60 + Math.floor(i / 60) * 26, q = i * 1.7; for (let k = 0; k < 24; k++) put(s, x + k * 0.5 + Math.sin(k * 0.9 + q) * 3, y + Math.cos(k * 0.7 + q) * 7, 0.4 + 0.3 * Math.sin(k / 4), 0); add.push(s); }
    this.pages[n].strokes.push(...add); if (n === this.pages.length - 1) this.pages.push({ strokes: [] }); this.redo(n, [0, 0, W, H]); this.paint(true); this.did({ page: n, del: [], add }); new Notice("3000 strokes added. Now write on this page: does it still feel the same? Undo takes them away.", 8000);
  }
  private report(): string[] {
    const q = (l: number[], p: number) => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1) : "-"), has = (k: string) => (k in PointerEvent.prototype ? "yes" : "no");
    return [`Base Pen test ${this.app && (this.app as any).plugins?.manifests?.[VIEW]?.version}`, `Drawn with: ${this.kind || "-"}`, `Points in a second: ${q(this.rate, 0.5)}`, `Pen to screen, usual: ${q(this.lag, 0.5)} ms`, `Pen to screen, slowest 5%: ${q(this.lag, 0.95)} ms`, `Drawing, slowest 5%: ${q(this.cost, 0.95)} ms`,
      `Pictures in a second: ${this.gaps.length ? Math.round(1000 / Number(q(this.gaps, 0.5))) : "-"}`, `Line ahead: ${this.lead} ms`, `Late frames: ${this.slow} of ${this.frames}`, `Hand touches ignored: ${this.palms}`, `Strokes broken off: ${this.cut}`, `Strokes on all pages: ${this.pages.reduce((n, g) => n + g.strokes.length, 0)}`, `In between points: ${has("getCoalescedEvents")}, expected points: ${has("getPredictedEvents")}`, `Screen: ${Math.round(this.vw)} x ${Math.round(this.vh)}, ${this.dpr}x${Platform.isMobile ? ", mobile" : ""}`];
  }
  private count() {
    if (!this.panel?.isShown()) return; const el = this.panel, t = this.report(); el.empty(); for (const x of t) el.createDiv({ text: x });
    const f = el.createDiv({ cls: "bp-foot" }); f.createEl("button", { text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.join("\n")).then(() => new Notice("Copied."), () => new Notice("Copying is not allowed here."));
    f.createEl("button", { text: "Start again" }).onclick = () => { this.lag = []; this.cost = []; this.rate = []; this.gaps = []; this.slow = this.frames = this.palms = this.cut = 0; this.count(); };
  }
}
