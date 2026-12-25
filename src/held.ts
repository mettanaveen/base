import { type App, Modal, Notice, type TAbstractFile, TFile } from "obsidian";
import type { Store } from "./data";

/** Steps of a save that came through once are not done again when a later one failed and it is tried again. */
export class Steps {
  private had = new Map<string, { as: string | null; got: unknown }>();
  /** as: what it was made with. When that is another by now, `change` puts it right in what is there already. */
  async once<T>(key: string, as: string, make: () => Promise<T>, change?: (got: T) => Promise<unknown>): Promise<T> {
    const h = this.had.get(key), there = h && (!(h.got instanceof TFile) || h.got.vault.getFileByPath(h.got.path) === h.got);
    if (h && there && (h.as === as || change)) { if (h.as !== as) { h.as = null; await change!(h.got as T); h.as = as; } return h.got as T; }
    const got = await make(); this.had.set(key, { as, got }); return got;
  }
  /** Writing by hand, in one file. */
  ink(s: Store, svg: string) { return this.once("ink", svg, () => s.ink(svg), (f) => s.change(f, () => svg)); }
}

/** What was written in a window that was closed. In memory, with the very thing it is about, so it never shows up with another. */
export interface Held<T> { what: T; steps: Steps }
const all = new WeakMap<object, Map<string, Held<any>[]>>();
/** False: what it is about is not there any more, and the words are shown instead. */
export function hold<T>(at: object, key: string, h: Held<T>): boolean {
  const f = at as Partial<TAbstractFile>, to = f.vault && typeof f.path === "string" ? f.vault.getAbstractFileByPath(f.path) : at; // the sync may have taken a file away and put it there again
  if (!to) { tell(`“${(f.name ?? "").replace(/\.\w+$/, "")}” is not there any more. What you wrote for it:`, h.what); return false; }
  const m = all.get(to) ?? new Map<string, Held<any>[]>(); all.set(to, m); m.set(key, [...(m.get(key) ?? []), h]); return true;
}
/** Gives it back once: then the window that shows it has it. */
export function take<T>(at: object, key: string): Held<T> | undefined { return all.get(at)?.get(key)?.pop(); }
/** A file went away. When it does not come back in a moment, by Undo or by the sync, what waits for it is shown. */
export function lost(at: object) { const m = all.get(at); if (m && [...m.values()].some((l) => l.length)) window.setTimeout(() => { all.delete(at); for (const [k, l] of m) for (const h of l) hold(at, k, h); }, 8000); }
/** For one thing out of several in a file, such as a card: what waits for one that is not in it any more is shown. */
export function left(at: object, kind: string, there: string[], say: string) {
  const m = all.get(at); for (const [k, l] of [...(m ?? [])]) if (k.startsWith(kind + " ") && !there.includes(k.slice(kind.length + 1))) { m!.delete(k); for (const h of l) tell(say, h.what); }
}
/** Words that have no place any more, in a message that stays. */
export function tell(say: string, what: unknown) {
  const words: string[] = [], pics: string[] = [], look = (w: unknown) => { if (typeof w === "string") { if (w.trim()) words.push(w.trim()); } else if (w instanceof Map) w.forEach(look); else if (w && typeof w === "object") for (const [k, v] of Object.entries(w)) if (k === "svg") { if (v) pics.push(v); } else if (!["draft", "was", "a", "z"].includes(k)) look(v); };
  look(what); if (!words.length && !pics.length) return;
  const text = words.join("\n"), box = document.createDocumentFragment(), d = createDiv({ text: say }), b = createDiv({ text }); b.style.whiteSpace = "pre-wrap"; box.append(d, b);
  for (const s of pics) { const i = createEl("img", { attr: { alt: "Handwriting", src: "data:image/svg+xml;utf8," + encodeURIComponent(s.replace(/<metadata>[\s\S]*?<\/metadata>/, "")) } }); i.style.cssText = "display:block;max-width:100%;background:#fff"; box.append(i); }
  if (text) { const c = createEl("button", { cls: "bd-notice-button", text: "Copy" }); c.onclick = (e) => { e.stopPropagation(); void navigator.clipboard.writeText(text).then(() => { c.textContent = "Copied"; }, () => { c.textContent = "Copying is not allowed here"; }); }; box.append(c); }
  new Notice(box, 0);
}

/** What a window is about: a file, or the whole vault; and a name where one file has several. null: nothing is remembered. */
export type About = { at?: object | null; key?: string } | null;
/** The save of a window. A function that comes back runs after the window is closed. */
export type Save = unknown | Promise<unknown>;

/** A window to write in. It closes once what is in it is saved. Closed before that, it shows it again the next time; only Cancel throws it away. */
export abstract class Keeping<T> extends Modal {
  private steps = new Steps(); private saving: { was: string } | null = null; private gone = false; private over = false; private left: T | null = null;
  constructor(app: App, protected about: About, private kind: string) { super(app); }
  /** What would be lost, or null. */
  protected abstract written(): T | null;
  /** What was left here the last time. */
  protected before(): T | null { const h = this.about && take<T>(this.about.at ?? this.app, this.name); if (!h) return null; this.steps = h.steps; return h.what; }
  protected get name() { return `${this.kind} ${this.about?.key ?? ""}`; }
  private put = false;
  /** Nothing of it waits any more: it is saved, or was thrown away. */
  protected settled() {}
  private hold(what: T | null) { if (this.about && what !== null) { this.put = true; return hold(this.about.at ?? this.app, this.name, { what, steps: this.steps }); } if (!this.put) this.settled(); return false; }
  protected cancel() { this.over = true; this.close(); }
  /** stay: the window is for more than one thing and remains open. True when it is saved. */
  protected async keep(save: (steps: Steps) => Save, stay = false): Promise<boolean> {
    if (this.saving || this.gone) return false;
    const had = this.written(), was = JSON.stringify(had), at = this.modalEl.ownerDocument.activeElement as HTMLElement | null; this.saving = { was }; if (!stay) this.contentEl.toggleAttribute("inert", true); // not the whole window: a second tap would fall through to what is behind it, and close it
    let after: unknown, bad: Error | null = null;
    try { after = await save(this.steps); } catch (e) { console.error("Base Desk", e); bad = e as Error; }
    this.saving = null; this.contentEl.toggleAttribute("inert", false); const now = this.gone ? this.left : this.written();
    if (bad) {
      const kept = !this.gone || this.hold(this.over ? null : now ?? had); if (!this.gone && !stay && at && this.modalEl.contains(at)) at.focus();
      new Notice(`Not saved: ${bad.message.replace(/\.$/, "")}.${kept ? (this.gone ? " It is still there when you open the window again." : " It is still in the window.") : ""}`, 9000); return false;
    }
    this.steps = new Steps(); const more = now !== null && JSON.stringify(now) !== was; // written while it was being saved
    if (this.gone || !stay) { this.hold(more && !this.over ? now : null); this.over = true; if (!this.gone) this.close(); }
    if (typeof after === "function") void (async () => after())().catch((e: Error) => { console.error("Base Desk", e); new Notice(e.message, 8000); });
    return true;
  }
  onClose() {
    if (this.gone) return; this.left = this.over ? null : this.written(); this.gone = true;
    if (!this.saving) this.hold(this.left);
    this.contentEl.empty();
  }
}
