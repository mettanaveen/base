import { type App, type TFile, type Vault, setIcon } from "obsidian";
import { pastes, preview } from "./paste";
import { InkSurface } from "./ink";

export type Way = "text" | "pen" | "eraser";
export interface LineWants {
  hint: string; text?: string; svg?: string;
  /** The tick was tapped. False or an error: what was written stays. Without it there is no tick, everything is kept as you go. */
  add?: (text: string, svg: string | null) => Promise<unknown>;
  /** Something changed. */
  changed?: () => void;
  /** Enter adds. Otherwise it starts a new line. */
  enter?: boolean;
  /** The tick only puts the line away; everything is kept already. */
  finish?: () => void; /** width of the sheet in ink units, so it looks the same on every device */ page?: number;
  /** The buttons stay in sight, on top. Otherwise they come when the line is used. */
  open?: boolean; done?: string; tall?: number;
  /** Words with tables or lists show so while they are not typed in. */
  shows?: [App, string];
}
const ROWS = [56, 150, 320];
/** One line for typing and for writing by hand, the same size for both. A finger brings the keyboard, a pen writes. On top: keyboard, pen, eraser, more room, done. */
export class Line {
  readonly el = createDiv({ cls: "bd-line" }); readonly side: HTMLElement; readonly top: HTMLElement; readonly text: HTMLTextAreaElement;
  way: Way = "text"; private look = () => {}; private on = false; private size = 0; private ink: InkSurface | null = null; private pad: HTMLElement; private place!: HTMLElement; private marks: [Way, HTMLElement][] = []; private ok: HTMLButtonElement | null = null; private plus: HTMLButtonElement | null = null; private room: HTMLElement; private back: HTMLElement; private busy = false; private outside = (e: Event) => { if (!this.el.contains(e.target as Node)) this.rest(); };
  constructor(public want: LineWants) {
    const el = this.el; this.size = want.tall ?? 0; el.toggleClass("is-open", !!want.open);
    this.top = el.createDiv({ cls: "bd-line-top", attr: { role: "toolbar" } });
    const b = (icon: string, name: string, go: () => void, at = this.top) => { const x = at.createEl("button", { cls: "bd-icon", attr: { type: "button", "aria-label": name } }); setIcon(x, icon); x.addEventListener("mousedown", (e) => e.preventDefault()); x.onclick = go; return x; };
    this.marks = [["text", b("keyboard", "Keyboard", () => this.use("text", true))], ["pen", b("bd-nib", "Pen", () => this.use("pen"))], ["eraser", b("eraser", "Eraser", () => this.use("eraser"))]];
    this.back = b("undo-2", "Undo", () => this.ink?.undo()); this.room = b("unfold-vertical", "More room", () => { this.size = (this.size + 1) % ROWS.length; this.fit(); });
    const row = el.createDiv({ cls: "bd-line-row" });
    if (want.add) { this.plus = b("plus", "Add, and a new one", () => { if (this.blank) this.use("text", true); else void this.keep(true); }, want.open ? this.top : row); this.plus.addClass("bd-line-plus"); }
    const place = row.createDiv({ cls: "bd-line-place" });
    this.text = place.createEl("textarea", { attr: { rows: "1", placeholder: want.hint, ...(want.enter ? { enterkeyhint: "enter" } : {}) } }); this.text.value = want.text ?? ""; this.pad = place.createDiv({ cls: "bd-line-pad" }); this.pad.hide(); this.place = place;
    if (!want.enter) pastes(this.text); if (want.shows) this.look = preview(want.shows[0], this.text, () => this.want.shows![1], () => this.fit());
    this.side = (want.open ? this.top : row).createDiv({ cls: "bd-line-side" }); if (want.add || want.finish) { this.ok = b("check", want.done ?? "Done", () => (this.want.finish ? this.want.finish() : void this.keep(false)), want.open ? this.top : row); this.ok.addClass("bd-add-ok"); }
    if (want.svg) this.surface(want.svg);
    this.text.onfocus = () => this.wake(); this.text.oninput = () => { this.sync(); this.fit(); this.want.changed?.(); };
    this.text.onkeydown = (e) => { if (e.key !== "Enter" || e.isComposing || e.shiftKey || !(this.want.enter || e.metaKey || e.ctrlKey) || !this.want.add) return; e.preventDefault(); e.stopPropagation(); if (this.blank) { this.text.blur(); this.rest(); } else void this.keep(true); };
    // A pen on the resting line writes at once: the touch that woke it is its first dot.
    place.addEventListener("pointerdown", (e) => { if (e.pointerType !== "pen" || this.way !== "text" || document.activeElement === this.text) return; e.preventDefault(); e.stopPropagation(); const words = this.two || !!this.text.value.trim(); this.use("pen"); if (words) return; this.pad.querySelector("canvas")?.dispatchEvent(new PointerEvent("pointerdown", e)); }, true);
    place.addEventListener("touchstart", (e) => { if (document.activeElement !== this.text && [...e.touches].some((t) => (t as any).touchType === "stylus") && e.cancelable) e.preventDefault(); }, { passive: false, capture: true });
    if (!this.text.value && want.svg) this.use("pen"); this.sync(); this.fit(); this.look();
  }
  get blank() { return !this.text.value.trim() && this.noInk; }
  get noInk() { return !this.ink || this.ink.blank; }
  get svg() { return this.noInk ? null : this.ink!.svg(); }
  /** Puts the writing in its file, with what another device wrote there. */
  async into(vault: Vault, f: TFile) { const now = await this.surface().into(vault, f); this.fit(); return now; }
  /** The writing was put in a new file. */
  saved(svg: string) { this.ink?.saved(svg); }
  /** Other words, without moving the place where someone types. */
  put(text: string) { const t = this.text, a = t.selectionStart, b = t.selectionEnd; t.value = text; if (t === document.activeElement) t.setSelectionRange(a, b); this.sync(); this.fit(); this.look(); }
  private surface(start?: string) { this.ink ??= new InkSurface(this.pad, { start, bare: true, page: this.want.page, changed: () => { this.sync(); this.want.changed?.(); } }); return this.ink; }
  /** Brings the line to life with this tool. */
  use(w: Way, focus = false) {
    this.wake(); if (w === "eraser" && this.noInk && this.way === "text") w = "pen"; this.way = w; const pen = w !== "text"; if (pen) { this.pad.show(); this.surface().use(w === "eraser" ? "eraser" : "pen"); this.text.blur(); }
    this.el.toggleClass("is-pen", pen); this.sync(); this.fit(); if (focus) this.text.focus();
  }
  private wake() { if (this.on) return; this.on = true; this.el.addClass("is-on"); this.el.doc.addEventListener("pointerdown", this.outside, true); this.sync(); }
  /** Put down: without anything on it, it is an empty line again. */
  rest() { if (!this.on || !this.blank) return; this.on = false; this.el.removeClass("is-on"); this.el.doc.removeEventListener("pointerdown", this.outside, true); this.way = "text"; this.pad.hide(); this.el.removeClass("is-pen"); this.size = this.want.tall ?? 0; this.sync(); this.fit(); }
  private sync() { for (const [w, b] of this.marks) { b.toggleClass("is-on", w === this.way); b.setAttribute("aria-pressed", String(w === this.way)); } this.back.toggle(this.way !== "text"); if (this.ok) { this.ok.disabled = !this.want.finish && (this.blank || this.busy); if (!this.want.open) this.ok.toggle(!this.blank); } this.el.toggleClass("is-two", this.two); }
  /** Words and writing on one line stand under each other. */
  private get two() { return this.way === "text" ? !this.noInk : !!this.text.value.trim(); }
  fit() { const h = Math.max(ROWS[this.size], this.way === "text" ? 0 : Math.min(900, (this.ink?.low ?? 0) + 8)), t = this.text; if (this.two || this.way !== "text") this.pad.show(); else this.pad.hide(); this.pad.setCssStyles({ height: this.two ? Math.max(ROWS[0], this.way === "text" ? (this.ink?.low ?? 0) + 8 : h) + "px" : "" }); this.place.setCssStyles({ minHeight: h + "px" }); const low = this.two && this.way !== "text" ? ROWS[0] : h; t.setCssStyles({ height: "auto", minHeight: low + "px" }); if (t.isConnected) t.setCssStyles({ height: Math.min(Math.max(low, t.scrollHeight), 420) + "px" }); setIcon(this.room, this.size === 2 ? "fold-vertical" : "unfold-vertical"); this.room.setAttribute("aria-label", this.size === 2 ? "One line" : "More room"); }
  /** Where what is still on it is remembered once it is put away. */
  of: [object, string] | null = null;
  /** What is being added right now. */
  adding: Promise<unknown> | null = null;
  /** What is on the line is added. next: a new empty line is ready at once, for the same pen or keyboard. */
  keep(next: boolean): Promise<void> { const go = this.give(next), end = go.catch(() => {}).then(() => { if (this.adding === end) this.adding = null; }); if (this.busy) this.adding ??= end; return go; }
  private async give(next: boolean) {
    if (this.blank || this.busy || !this.want.add) return; if (next && this.way === "text") this.text.focus(); const text = this.text.value.trim(), svg = this.svg, had = this.ink; this.busy = true; this.sync();
    try { await this.want.add(text, svg); if (this.text.value.trim() === text) this.text.value = ""; if (svg && had === this.ink) had?.wipe(); this.want.changed?.(); } finally { this.busy = false; this.sync(); this.fit(); this.look(); }
    if (!next && this.blank) { this.text.blur(); this.rest(); }
  }
  stop() { this.ink?.stop(); this.el.doc.removeEventListener("pointerdown", this.outside, true); }
}
