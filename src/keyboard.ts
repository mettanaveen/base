import { Notice, Platform, setIcon } from "obsidian";
import type BaseDesk from "./main";

type Lang = "en" | "de";
const LETTERS: Record<Lang, string[]> = { en: ["qwertyuiop", "asdfghjkl;", "zxcvbnm,."], de: ["qwertzuiopü", "asdfghjklöä", "yxcvbnmß,."] };
const SYMBOLS = ["1234567890-=", "@#€$%&+[]{}_", "!?;:'’\"/\\~^*"];
const HIGH = 281, WIDE = 720, GAP = 6;
interface Box { x: number; y: number; w: number; h: number }
const typed = (el: unknown): el is HTMLElement => el instanceof HTMLElement && el.dataset.ownKeys === undefined && (el instanceof HTMLTextAreaElement
  || (el instanceof HTMLInputElement && ["text", "search", "url", "email", "tel", "password", "number"].includes(el.type)) || el.isContentEditable);

/** The black and white keyboard of the base app, on tablets (iPad and Android): same keys, beside the box being written in. On a phone or computer the device's own keyboard is used. */
export class Keyboard {
  private el: HTMLElement | null = null;
  private field: HTMLElement | null = null;
  private timer = 0; private held = 0;
  private shift = false; private caps = false; private symbols = false; private lastShift = 0;
  private hard = 0; // last time real keys were used
  private own: HTMLElement | null = null; // a field that asked for the tablet's own keyboard, for dictation

  constructor(private p: BaseDesk) {
    p.registerDomEvent(document, "pointerdown", (e) => {
      const t = e.target as HTMLElement | null; if (!t || this.el?.contains(t)) return;
      const f = t.closest?.<HTMLElement>("input,textarea,[contenteditable]:not([contenteditable='false'])");
      if (f && typed(f)) { this.quiet(f); this.tap = { x: e.clientX, y: e.clientY }; this.tapped = Date.now(); if (this.el && f === this.field) this.at = null; }
    }, true);
    // A tap back into the box that still has the cursor brings the keys again.
    p.registerDomEvent(document, "click", (e) => { const f = document.activeElement; if (!this.el && typed(f) && f.contains(e.target as Node)) this.open(f); }, true);
    p.registerDomEvent(document, "focusin", (e) => { if (typed(e.target)) { this.quiet(e.target); const f = e.target; if (!f.isContentEditable || this.asked(f)) this.open(f); else window.setTimeout(() => { if (document.activeElement === f && this.empty()) this.open(f); }, 400); } }, true);
    p.registerDomEvent(document, "focusout", (e) => { if (e.target === this.own) { this.own = null; this.quiet(e.target as HTMLElement); } window.setTimeout(() => { if (document.activeElement !== this.field) this.close(); }, 60); }, true);
    p.registerDomEvent(document, "keydown", (e) => { if (e.isTrusted && e.keyCode !== 229 && e.key !== "Unidentified" && !this.own && this.wanted) { this.hard = Date.now(); this.close(); } }, true);
    p.register(() => { this.close(); document.querySelectorAll("[data-bd-keys]").forEach((x) => this.loud(x as HTMLElement)); });
  }

  get wanted() { return Platform.isMobileApp && Platform.isTablet && this.p.settings.keyboard; }
  /** A page opened to read keeps its keys away until it is tapped. An empty page gets them at once. */
  private asked(f: HTMLElement) { return (!!this.tap && f.contains(document.elementFromPoint(this.tap.x, this.tap.y)) && Date.now() - this.tapped < 700); }
  private empty() { const f = this.p.app.workspace.getActiveFile(); return !!f && f.stat.size < 3; }
  /** Settings changed while a box is open. */
  refresh() { this.close(); if (!this.wanted) document.querySelectorAll("[data-bd-keys]").forEach((x) => this.loud(x as HTMLElement)); }
  private quiet(f: HTMLElement) {
    if (!this.wanted || f === this.own || f.dataset.bdKeys !== undefined) return;
    f.dataset.bdKeys = f.getAttribute("inputmode") ?? ""; f.setAttribute("inputmode", "none");
  }
  private loud(f: HTMLElement) { const was = f.dataset.bdKeys; delete f.dataset.bdKeys; if (was) f.setAttribute("inputmode", was); else f.removeAttribute("inputmode"); }

  private open(f: HTMLElement) {
    if (!this.wanted || f === this.own || Date.now() - this.hard < 120000) return;
    if (f instanceof HTMLInputElement && f.readOnly || f instanceof HTMLTextAreaElement && f.readOnly) return;
    if (f !== this.field) this.at = null;
    this.field = f; if (this.el) { this.place(); return; }
    this.shift = this.caps = this.symbols = false;
    this.el = document.body.createDiv({ cls: "bd-keys", attr: { role: "group", "aria-label": "base keyboard" } }); this.el.dataset.ignoreSwipe = "true";
    for (const t of ["pointerdown", "mousedown", "touchstart", "click"]) this.el.addEventListener(t, (e) => { e.stopPropagation(); if (t !== "click") e.preventDefault(); }, { passive: false });
    this.draw(); this.place(); this.timer = window.setInterval(() => this.place(), 150);
  }
  close() { window.clearInterval(this.timer); this.stopHold(); this.el?.remove(); this.el = null; this.field = null; this.at = null; }
  private stopHold() { window.clearTimeout(this.held); window.clearInterval(this.held); this.held = 0; }

  private get lang(): Lang { return this.p.app.loadLocalStorage("base-desk-keys") === "de" ? "de" : "en"; }
  private draw() {
    const el = this.el!; el.empty(); this.stopHold();
    const rows = this.symbols ? SYMBOLS : LETTERS[this.lang];
    // As in the app: one letter is the unit, the outer keys take what is left.
    const units = Math.max(rows[0].length + 2.6, rows[1].length + 2.6, rows[2].length + 3.6), most = Math.max(rows[0].length + 2, rows[1].length + 2, rows[2].length + 3);
    el.style.setProperty("--k", `calc((100% - ${most - 1} * var(--g)) / ${units})`);
    const row = () => el.createDiv({ cls: "bd-keys-row" });
    const key = (r: HTMLElement, name: string, icon: string, act: () => void, cls = "", again = false) => {
      const b = r.createEl("button", { cls: "bd-k " + cls, attr: { "aria-label": name, tabindex: "-1" } });
      if (icon) setIcon(b, icon); else b.setText(name);
      // On the way down, so fast typing with several fingers loses nothing.
      b.addEventListener("pointerdown", (e) => { if (e.button) return; b.addClass("is-down"); act(); if (again) { this.stopHold(); this.held = window.setTimeout(() => { this.held = window.setInterval(act, 65); }, 420); } });
      for (const t of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(t, () => { b.removeClass("is-down"); if (again) this.stopHold(); });
      return b;
    };
    const chars = (r: HTMLElement, s: string) => { for (const c of s) { const up = this.caps !== this.shift && !this.symbols, v = up ? (c === "ß" ? "ẞ" : c.toUpperCase()) : c; key(r, v, "", () => { this.insert(v); if (this.shift) { this.shift = false; this.redraw(); } }); } };
    const shift = (r: HTMLElement, cls: string) => { const b = key(r, "Shift", this.caps ? "arrow-big-up-dash" : "arrow-big-up", () => {
      const now = Date.now();
      if (this.caps) { this.caps = this.shift = false; this.lastShift = 0; } else if (this.shift && now - this.lastShift <= 450) { this.caps = true; this.shift = false; } else { this.shift = !this.shift; this.lastShift = this.shift ? now : 0; }
      this.redraw();
    }, cls + (this.shift || this.caps ? " is-on" : "")); b.disabled = this.symbols; b.setAttribute("aria-pressed", String(this.shift || this.caps)); };
    let r = row();
    key(r, "Hide keyboard", "keyboard", () => { const f = this.field; this.close(); f?.blur(); }); chars(r, rows[0]); key(r, "Backspace", "delete", () => this.erase(), "is-rest", true);
    r = row(); key(r, "Tab", "arrow-right-to-line", () => this.tab(), "is-tab"); chars(r, rows[1]); key(r, "Return", "corner-down-left", () => this.enter(), "is-rest");
    r = row(); shift(r, "is-rest"); chars(r, rows[2]); key(r, "Up", "arrow-up", () => this.move("ArrowUp"), "", true); shift(r, "");
    r = row();
    key(r, this.lang.toUpperCase(), "", () => { this.p.app.saveLocalStorage("base-desk-keys", this.lang === "en" ? "de" : "en"); this.shift = this.caps = false; this.redraw(); }).setAttribute("aria-label", this.lang === "en" ? "English. Switch to German" : "German. Switch to English");
    key(r, this.symbols ? "ABC" : "123", "", () => { this.symbols = !this.symbols; this.shift = false; this.redraw(); }, this.symbols ? "is-on" : "");
    key(r, "Dictate with the tablet's own keyboard", "mic", () => this.dictate());
    key(r, "Space", "", () => this.insert(" "), "is-rest"); key(r, "Paste", "clipboard", () => void this.paste());
    key(r, "Left", "arrow-left", () => this.move("ArrowLeft"), "", true); key(r, "Down", "arrow-down", () => this.move("ArrowDown"), "", true); key(r, "Right", "arrow-right", () => this.move("ArrowRight"), "", true);
  }
  private redraw() { window.setTimeout(() => { if (this.el) this.draw(); }, 0); }

  /** The page hears a real key first (lists, tables, menus); true when it dealt with it. */
  private press(key: string, code: number) {
    const f = document.activeElement ?? this.field; if (!f) return true;
    const make = (t: string) => { const e = new KeyboardEvent(t, { key, code: key, keyCode: code, which: code, shiftKey: this.shift, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit); (e as any).synthetic = true; return e; };
    const free = f.dispatchEvent(make("keydown")); f.dispatchEvent(make("keyup")); return !free;
  }
  private insert(s: string) { document.execCommand("insertText", false, s); }
  private erase() { if (!this.press("Backspace", 8)) document.execCommand("delete"); }
  private tab() { if (!this.press("Tab", 9) && !(this.field instanceof HTMLInputElement)) this.insert("\t"); }
  private enter() {
    const f = this.field; if (this.press("Enter", 13) || !f || document.activeElement !== f) return;
    if (f instanceof HTMLInputElement) { if (f.form) f.form.requestSubmit(); else { f.dispatchEvent(new Event("change", { bubbles: true })); f.blur(); } }
    else if (f instanceof HTMLTextAreaElement) this.insert("\n"); else document.execCommand("insertParagraph");
  }
  private move(key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight") {
    const f = this.field; if (this.press(key, { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key]) || !f) return;
    const back = key === "ArrowLeft" || key === "ArrowUp", line = key === "ArrowUp" || key === "ArrowDown";
    if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) {
      const at = f.selectionStart, end = f.selectionEnd, v = f.value; if (at === null || end === null) return;
      let to = at !== end && !line ? (back ? at : end) : Math.min(v.length, Math.max(0, (back ? at : end) + (back ? -1 : 1)));
      if (line) { const from = v.lastIndexOf("\n", at - 1) + 1, col = at - from, next = v.indexOf("\n", at); if (back) { const b = from ? v.lastIndexOf("\n", from - 2) + 1 : 0; to = from ? Math.min(b + col, from - 1) : 0; } else { const e = next < 0 ? -1 : v.indexOf("\n", next + 1); to = next < 0 ? v.length : Math.min(next + 1 + col, e < 0 ? v.length : e); } }
      f.setSelectionRange(to, to);
    } else getSelection()?.modify(this.shift ? "extend" : "move", back ? "backward" : "forward", line ? "line" : "character");
  }
  private async paste() { try { const t = await navigator.clipboard.readText(); if (t) this.insert(t); } catch { new Notice("Hold a finger on the text and choose Paste."); } }
  /** Dictation belongs to the system's keyboard, so that one is shown until this box is left. */
  private dictate() { const f = this.field; if (!f) return; this.own = f; this.close(); this.loud(f); f.focus(); new Notice("Tap the microphone on the tablet's own keyboard. Leave this box to come back to these keys."); }

  private safe(): Box {
    const css = getComputedStyle(document.body), n = (v: string) => parseFloat(css.getPropertyValue(v)) || 0, top = n("--safe-area-inset-top"), low = n("--safe-area-inset-bottom");
    return { x: 8, y: 8 + top, w: window.innerWidth - 16, h: window.innerHeight - 16 - top - low };
  }
  private caret(f: HTMLElement): DOMRect | null {
    if (!f.isContentEditable) return null;
    const s = getSelection(); if (!s?.rangeCount) return null; const g = s.getRangeAt(0).cloneRange(); g.collapse(false);
    const r = g.getClientRects()[0]; if (r) return r;
    const n = g.startContainer, e = n instanceof HTMLElement ? n : n.parentElement; return e && f.contains(e) && e !== f ? e.getBoundingClientRect() : null;
  }
  private at: Box | null = null;
  private tap: { x: number; y: number } | null = null; private tapped = 0;
  /** One fixed shape and size. It opens right under the box, or under the line that was tapped on a long page, and stays still while writing. */
  private place() {
    const f = this.field, el = this.el; if (!f || !el) return; if (!f.isConnected) { this.close(); return; }
    const s = this.safe(), v = window.visualViewport, r = (f.closest(".bd-win:has(.bd-sticky)") ?? f).getBoundingClientRect(), w = Math.min(s.w, WIDE), h = HIGH;
    const end = Math.min(s.y + s.h, v ? v.offsetTop + v.height - 8 : Infinity), mid = (x: number) => Math.min(Math.max(x - w / 2, s.x), s.x + s.w - w);
    const under = (top: number, low: number, x: number): Box | null => low + GAP >= s.y && low + GAP + h <= end ? { x: mid(x), y: low + GAP, w, h } : top - GAP - h >= s.y && top <= end ? { x: mid(x), y: top - GAP - h, w, h } : null;
    const long = r.height > 160 || (r.bottom + GAP + h > end && r.top - GAP - h < s.y);
    let to: Box | null;
    if (!long) to = under(r.top, r.bottom, r.left + r.width / 2);
    else {
      const c = this.caret(f), t = this.tap, top = c?.top ?? (t ? t.y - 14 : r.top), low = c?.bottom ?? (t ? t.y + 14 : r.top + 28), was = this.at;
      const clear = (b: Box) => low + 2 < b.y || top - 2 > b.y + h;
      const fits = !!was && was.w === w && was.x >= s.x && was.x + w <= s.x + s.w + 1 && was.y >= s.y && was.y + h <= end;
      to = fits && clear(was!) ? was : under(top, low, was?.w === w ? was.x + w / 2 : t?.x ?? c?.left ?? r.left + r.width / 2);
    }
    to ??= { x: mid(r.left + r.width / 2), y: end - h, w, h };
    this.at = to; Object.assign(el.style, { left: to.x + "px", top: to.y + "px", width: to.w + "px", height: to.h + "px" });
  }
}
