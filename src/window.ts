import { App, Platform, setIcon } from "obsidian";

export interface Place { x: number; y: number; w: number; h: number; min?: boolean; full?: boolean }
export interface WinOptions { key: string; title: string; w: number; h: number; /** part of a phone's height */ tall?: number; onClose?: () => void; buttons?: { icon: string; label: string; run: () => void }[] }

const open = new Map<string, Win>();
let keyboard = 0;

/** The part of the screen that is free: less the on-screen keyboard. */
function room() {
  const vv = window.visualViewport;
  return { w: window.innerWidth, h: Math.min(vv?.height ?? window.innerHeight, window.screen.height - keyboard, window.innerHeight) };
}

/** A small window over the page: move it by its bar, size it from its corner, fold it, fill the screen. */
export class Win {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  private place: Place;
  private off: (() => void)[] = [];
  private full!: HTMLButtonElement;
  private name: HTMLElement;

  static get(key: string) { return open.get(key) ?? null; }
  static closeAll() { for (const w of [...open.values()]) w.close(); }

  constructor(private app: App, private o: WinOptions) {
    open.get(o.key)?.close();
    open.set(o.key, this);
    const r = room(), n = open.size - 1;
    const kept = app.loadLocalStorage("base-desk-win-" + o.key) as Place | null;
    // Beside the windows already open, where there is room; else a step lower, so each can be reached.
    const others = [...open.values()].filter((x) => x !== this).map((x) => x.el.getBoundingClientRect()).filter((b) => b.height > 60);
    const over = (x: number, y: number) => others.reduce((a, b) => a + Math.max(0, Math.min(x + o.w, b.right) - Math.max(x, b.left)) * Math.max(0, Math.min(y + o.h, b.bottom) - Math.max(y, b.top)), 0) / (o.w * o.h);
    let x = r.w - o.w - 24, y = 72; if (others.length) { let best = 0.35; for (let at = x; at >= 88; at -= 20) { const c = over(at, y) + 0; if (c < best - 0.001) { best = c; x = at; } if (!c) break; } if (best === 0.35) { x -= n * 28; y += n * 28; } }
    this.place = { x, y, w: o.w, h: o.h, ...(kept ?? {}), min: false };
    this.el = document.body.createDiv({ cls: "bd-win", attr: { role: "dialog", "aria-label": o.title } });
    this.el.dataset.ignoreSwipe = "true";
    const bar = this.el.createDiv({ cls: "bd-win-bar" });
    this.name = bar.createSpan({ cls: "bd-win-title", text: o.title });
    for (const b of o.buttons ?? []) this.button(bar, b.icon, b.label, b.run);
    this.button(bar, "minus", "Fold", () => { this.place.min = !this.place.min; this.lay(); });
    this.full = this.button(bar, "maximize", "Fill the screen", () => { this.place.full = !this.place.full; this.place.min = false; this.lay(); this.keep(); });
    this.button(bar, "x", "Close", () => this.close());
    this.body = this.el.createDiv({ cls: "bd-win-body" });
    const grip = this.el.createDiv({ cls: "bd-win-grip", attr: { "aria-hidden": "true" } });
    setIcon(grip, "move-diagonal-2");
    this.drag(bar, (p, dx, dy) => { this.place.x = p.x + dx; this.place.y = p.y + dy; });
    this.drag(grip, (p, dx, dy) => { this.place.w = p.w + dx; this.place.h = p.h + dy; });
    // Typing and drawing here must not reach the page or Obsidian's swipes behind it.
    for (const t of ["touchstart", "touchmove", "touchend"] as const) this.el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    this.el.addEventListener("pointerdown", () => this.front(), true);
    this.el.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) { e.stopPropagation(); this.close(); } });
    const lay = () => this.lay();
    const up = (e: Event) => { keyboard = (e as any).keyboardHeight ?? 0; lay(); }, down = () => { keyboard = 0; lay(); };
    window.addEventListener("resize", lay); window.visualViewport?.addEventListener("resize", lay);
    window.addEventListener("keyboardWillShow", up); window.addEventListener("keyboardWillHide", down);
    this.off.push(() => {
      window.removeEventListener("resize", lay); window.visualViewport?.removeEventListener("resize", lay);
      window.removeEventListener("keyboardWillShow", up); window.removeEventListener("keyboardWillHide", down);
    });
    this.lay(); this.front();
  }

  title(t: string) { this.name.setText(t); }
  /** Bring it forward, unfolded. */
  show() { this.place.min = false; this.lay(); this.front(); }
  front() { for (const w of open.values()) w.el.toggleClass("is-front", w === this); }
  close() {
    if (open.get(this.o.key) !== this) return;
    open.delete(this.o.key);
    this.off.forEach((f) => f());
    this.o.onClose?.();
    this.el.remove();
  }

  private button(bar: HTMLElement, icon: string, label: string, run: () => void) {
    const b = bar.createEl("button", { cls: "bd-icon", attr: { "aria-label": label } });
    setIcon(b, icon); b.onclick = run; return b;
  }
  private keep() { const { min: _, ...p } = this.place; this.app.saveLocalStorage("base-desk-win-" + this.o.key, p); }

  private drag(on: HTMLElement, move: (from: Place, dx: number, dy: number) => void) {
    on.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button") || this.place.full || Platform.isPhone) return;
      e.preventDefault();
      const from = { ...this.place }, x = e.clientX, y = e.clientY;
      on.setPointerCapture(e.pointerId); this.el.addClass("is-moving");
      const go = (m: PointerEvent) => { move(from, m.clientX - x, m.clientY - y); this.lay(); };
      const end = () => { on.removeEventListener("pointermove", go); on.removeEventListener("pointerup", end); on.removeEventListener("pointercancel", end); this.el.removeClass("is-moving"); this.keep(); };
      on.addEventListener("pointermove", go); on.addEventListener("pointerup", end); on.addEventListener("pointercancel", end);
    });
  }

  private lay() {
    const r = room(), p = this.place, s = this.el.style, phone = r.w < 640;
    this.el.toggleClass("is-folded", !!p.min); this.el.toggleClass("is-full", !!p.full); this.el.toggleClass("is-sheet", phone);
    setIcon(this.full, p.full ? "minimize" : "maximize"); this.full.setAttribute("aria-label", p.full ? "Back to a small window" : "Fill the screen");
    s.right = s.bottom = "auto";
    if (phone || p.full) {
      // On a phone it is a sheet from the bottom edge.
      const h = p.min ? 49 : p.full ? r.h : Math.min(r.h, Math.max(this.o.tall ? 620 : 320, Math.round(r.h * (this.o.tall ?? 0.62))));
      s.left = "0px"; s.width = r.w + "px"; s.height = h + "px"; s.top = r.h - h + "px";
      return;
    }
    p.w = Math.max(300, Math.min(p.w, r.w - 16)); p.h = Math.max(240, p.h);
    const h = p.min ? 49 : Math.min(p.h, r.h - 16);
    p.x = Math.max(8, Math.min(p.x, r.w - p.w - 8));
    const y = Math.max(Platform.isMobile ? 28 : 8, Math.min(p.y, r.h - h - 8)); // clear of the tablet's clock
    s.left = p.x + "px"; s.top = y + "px"; s.width = p.w + "px"; s.height = h + "px";
  }
}
