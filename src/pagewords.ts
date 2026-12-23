import { PenView, type Tool } from "./pen/view";
import { FileView, Notice, TFile, loadPdfJs } from "obsidian";
import type BaseDesk from "./main";
import { between, caretAt } from "./select";

const TYPES = ["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mouseup", "click", "dblclick", "contextmenu"];

/**
 * Select the printed words of a PDF page while writing on it. The page is a picture there, so its words are laid
 * over it, unseen. The Pencil or a mouse draws across them, a tap takes one word, and a finger still moves the page.
 */
export class PageWords {
  private root: HTMLElement; private pages = new Map<number, { el: HTMLElement; w: number }>(); private doc: any = null; private frame = 0; private dead = false; private ready = false; private was = ""; private from: { id: number; x: number; y: number; at: Range | null; went: boolean; touch: boolean } | null = null;
  constructor(private p: BaseDesk, private v: FileView, private book: TFile, private done: () => void, private first: number[] | null = null) {
    this.root = v.containerEl.createDiv({ cls: "bd-pagewords" });
    this.was = this.item(); if (this.was !== "pan") this.press("pan");
    for (const t of TYPES) window.addEventListener(t, this.hear, true); // the end of a drag can be over a handle, outside the page
    for (const t of ["touchstart", "touchmove", "touchend"]) v.containerEl.addEventListener(t, this.stylus, { capture: true, passive: false });
    void this.load().catch((e) => { console.error("Base Desk: words of the page", e); if (!this.dead) { new Notice("The words of this PDF could not be read."); this.done(); } });
  }
  private item() { if (this.v instanceof PenView) return this.v.tool === "hand" ? "pan" : this.v.tool; return this.v.containerEl.querySelector<HTMLElement>(".goodobsidian-toolbar [data-item].is-active")?.dataset.item ?? ""; }
  private press(item: string) { if (this.v instanceof PenView) { this.v.take(item === "pan" ? "hand" : (item as Tool)); return; } this.v.containerEl.querySelector<HTMLElement>(`.goodobsidian-toolbar [data-item="${item}"]`)?.click(); }
  private get surface() { return (this.v as any).surface; }
  close() {
    if (this.dead) return; this.dead = true; cancelAnimationFrame(this.frame); this.p.select.free(); this.root.remove();
    for (const t of TYPES) window.removeEventListener(t, this.hear, true);
    for (const t of ["touchstart", "touchmove", "touchend"]) this.v.containerEl.removeEventListener(t, this.stylus, true);
    if (this.was && this.was !== "pan" && this.item() === "pan") this.press(this.was);
    void this.doc?.destroy();
  }
  private async load() {
    const lib = await loadPdfJs(), doc = await lib.getDocument({ data: new Uint8Array(await this.p.app.vault.readBinary(this.book)) }).promise;
    if (this.dead) { void doc.destroy(); return; } this.doc = doc;
    const step = () => { if (this.dead) return; this.frame = requestAnimationFrame(step); this.follow(lib); }; step();
  }
  /** Where a page is on the screen. FineNotes tells it for the page in front only. */
  private box(i: number) {
    const s = this.surface, r = s.pageClientRect(), all = s.pageLayout?.boxes, c = all?.[s.currentPage], b = all?.[i]; if (!r || i === s.currentPage) return r; if (!c || !b) return null;
    const k = r.width / c.width; return { left: r.left + (b.x - c.x) * k, top: r.top + (b.y - c.y) * k, width: b.width * k, height: b.height * k };
  }
  private last = "";
  /** Keeps the words on the page as it moves and grows. */
  private follow(lib: any) {
    const s = this.surface; if (!s) return; const now = this.item(); if (now === "pan") this.ready = true; else if (now && this.ready) { this.done(); return; } // another tool was taken
    const a = s.surfaceEl.getBoundingClientRect(), host = this.v.containerEl.getBoundingClientRect(), all = s.document?.pages ?? [], at = s.currentPage ?? 0, seen: [number, any][] = [];
    for (let i = Math.max(0, at - 2); i <= Math.min(all.length - 1, at + 2); i++) { const b = all[i]?.backdrop, r = b?.kind === "pdf" && b.path === this.book.path ? this.box(i) : null; if (r && r.top < a.bottom && r.top + r.height > a.top) seen.push([i, r]); }
    const key = [a.x, a.y, a.width, a.height, host.x, host.y, ...seen.flatMap(([i, r]) => [i, r.left, r.top, r.width])].map((n) => Math.round(n * 10)).join(); if (key === this.last) return; const first = !this.last; this.last = key;
    this.root.setCssStyles({ left: a.x - host.x + "px", top: a.y - host.y + "px", width: a.width + "px", height: a.height + "px" });
    for (const [i, one] of this.pages) if (!seen.some(([n]) => n === i)) { if (Math.abs(i - at) > 3) { one.el.remove(); this.pages.delete(i); } else one.el.hide(); }
    for (const [i, r] of seen) {
      let one = this.pages.get(i); if (!one) { const n = Number(all[i].backdrop.page) + 1; one = { el: this.root.createDiv({ cls: "page", attr: { "data-page-number": String(n) } }), w: 0 }; this.pages.set(i, one); const mine = one; void this.fill(lib, mine, n).then(() => { this.last = ""; }).catch((e) => console.error("Base Desk: words of page " + n, e)); }
      one.el.show(); if (one.w) one.el.setCssStyles({ transform: `translate(${r.left - a.x}px,${r.top - a.y}px) scale(${r.width / one.w})` });
    }
    if (!first) this.p.select.moved();
    // Words that were held with the pen are held here too.
    const f = this.first, b = seen.find(([i]) => i === at)?.[1]; if (f && b && this.pages.get(at)?.w) { this.first = null; const a = this.caret({ clientX: b.left + f[0] * b.width, clientY: b.top + f[1] * b.height }), z = this.caret({ clientX: b.left + f[2] * b.width, clientY: b.top + f[3] * b.height }), r = a && z ? whole(between(a, z)) : null; if (r?.toString().trim()) this.p.select.hold(r, this.root); }
  }
  private async fill(lib: any, one: { el: HTMLElement; w: number }, n: number) {
    const page = await this.doc.getPage(n), view = page.getViewport({ scale: 1 }), items = (await page.getTextContent()).items as any[]; if (this.dead) return;
    const lay = one.el.createDiv({ cls: "textLayer" }), rows: [HTMLElement, number, number][] = [];
    for (const t of items) {
      if (!t.str) continue; const m = lib.Util.transform(view.transform, t.transform), size = Math.hypot(m[2], m[3]) || 1, turn = Math.atan2(m[1], m[0]);
      const e = lay.createSpan({ text: t.str }); e.setCssStyles({ fontSize: size + "px", left: m[4] + size * 0.8 * Math.sin(turn) + "px", top: m[5] - size * 0.8 * Math.cos(turn) + "px" }); rows.push([e, t.width, turn]);
    }
    one.el.setCssStyles({ width: view.width + "px", height: view.height + "px" }); one.w = view.width;
    const wide = rows.map(([e]) => e.offsetWidth); rows.forEach(([e, w, turn], i) => { e.style.transform = `rotate(${turn}rad) scaleX(${wide[i] ? w / wide[i] : 1})`; });
    if (!rows.length) new Notice(`Page ${n} is a scan, it has no words to select. Look up a part of the page can read it.`);
  }
  private stylus = (e: Event) => { const t = (e as TouchEvent).changedTouches?.[0] as any; if (t?.touchType === "stylus" && this.onPage(e)) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } };
  private onPage(e: Event) { const t = e.target as HTMLElement; return !!t.closest?.(".goodobsidian-surface") && this.v.containerEl.contains(t); }
  private hear = (ev: Event) => {
    const e = ev as PointerEvent, f = this.from; if (!f && (!this.onPage(e) || /^pointer(move|up|cancel)$/.test(e.type))) return;
    const touch = f ? f.touch : e.pointerType === "touch"; if (!touch) { e.stopPropagation(); if (e.type !== "pointerdown" && e.cancelable) e.preventDefault(); }
    if (e.type === "pointerdown") { this.from = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: touch ? null : this.caret(e), went: false, touch } : null; return; }
    if (!f || e.pointerId !== f.id) return;
    if (e.type === "pointermove") {
      if (!f.went && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 7) return; f.went = true; if (touch) return;
      const c = this.caret(e); f.at ??= c; if (!f.at || !c) return; const r = between(f.at, c); if (r.toString().trim()) this.p.select.hold(r, this.root, false);
    } else if (e.type === "pointerup") { this.from = null; if (!f.went) this.word(e); else if (!touch && this.p.select.held) this.p.select.hold(this.p.select.held.range, this.root); }
    else if (e.type === "pointercancel") this.from = null;
  };
  private caret(e: { clientX: number; clientY: number }) { return caretAt(e.clientX, e.clientY, this.root, this.p.select.held?.el); }
  private word(e: PointerEvent) {
    const r = this.caret(e), n = r?.startContainer; if (!r || !n) return; const t = n.textContent!, ok = /[\p{L}\p{N}'’-]/u; let a = r.startOffset, z = a;
    while (a > 0 && ok.test(t[a - 1])) a--; while (z < t.length && ok.test(t[z])) z++;
    if (a === z) return; r.setStart(n, a); r.setEnd(n, z); this.p.select.hold(r, this.root);
  }
}
/** Both ends moved out to whole words. */
function whole(r: Range) {
  const ok = /[\p{L}\p{N}'’-]/u, a = r.startContainer, z = r.endContainer; let i = r.startOffset, k = r.endOffset;
  if (a.nodeType === 3) while (i > 0 && ok.test(a.textContent![i - 1])) i--; if (z.nodeType === 3) while (k < z.textContent!.length && ok.test(z.textContent![k])) k++;
  r.setStart(a, i); r.setEnd(z, k); return r;
}
