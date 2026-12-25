import { Notice, type TFile } from "obsidian";
import type { Store } from "./data";
import { Keeper } from "./keeper";
import { pastes, preview } from "./paste";

/** Changes one part of a note, starting from what is in it at that moment. Asked again when it changes in between. null: it stays as it is. Gives what it holds then. */
export async function inPart(s: Store, note: TFile, name: string, change: (is: string) => string | null): Promise<string> {
  for (let i = 0; ; i++) {
    const is = s.section(await s.text(note), name), to = change(is); if (to === null || (await s.setSection(note, name, to, is))) return to ?? is;
    if (i > 4) throw new Error("this page keeps changing");
  }
}
/** Saves the words of a box in their part of a note. Words of another device that came since go under ours. k.text: what the box last knew to be in the file. */
export async function together(s: Store, note: TFile, name: string, k: { text: string }, box: HTMLTextAreaElement, put: (t: string) => void) {
  let last = ""; await inPart(s, note, name, (is) => {
    let t = box.value.trim(); if (is === k.text) return (last = t);
    const had = new Set([...k.text.split("\n"), ...t.split("\n")]), more = is.split("\n").filter((x) => x.trim() && !had.has(x)).join("\n"); if (more) { put([box.value.trimEnd(), more].filter(Boolean).join("\n")); t = box.value.trim(); }
    k.text = is; return (last = t);
  });
  k.text = last;
}

/** Notes put away with their Desk before all of it was in the file. */
export const meetNotes = new WeakMap<TFile, MeetNotes>();
/** The typed notes of a meeting: a box that is saved as you type. */
export class MeetNotes {
  readonly el = createEl("textarea", { cls: "bd-meet-notes", attr: { placeholder: "Type here", "aria-label": "Notes" } });
  private keep: Keeper; private told = false;
  /** Call once the box is on the page, and after other words came in. */
  readonly look: () => void;
  constructor(private s: Store, private f: TFile, public text: string) {
    const t = this.el; t.value = text; pastes(t); this.look = preview(s.app, t, () => f.path, () => this.grow()); this.keep = new Keeper(() => this.write(), 900, f);
    t.oninput = () => { this.grow(); this.keep.later(); }; t.onblur = () => { if (this.keep.waits) void this.keep.now(); };
  }
  get waits() { return this.keep.waits; }
  /** False: something could not be saved. */
  async now() { return this.keep.waits ? this.keep.now() : true; }
  /** The Desk is closed. */
  leave() { if (!this.waits) return; meetNotes.set(this.f, this); void this.keep.now(); }
  grow() { const t = this.el; t.style.height = "auto"; t.style.height = Math.max(110, t.scrollHeight + 4) + "px"; }
  /** Other words, without moving the place where someone types; at the end it stays at the end. */
  private put(v: string, end = false) { const t = this.el, a = t.selectionStart, b = t.selectionEnd, last = end && a >= t.value.trimEnd().length; t.value = v; if (t === t.ownerDocument.activeElement) { if (last) t.setSelectionRange(v.length, v.length); else t.setSelectionRange(a, b); } this.grow(); this.look(); }
  /** The file was changed here from `was` to `now`. The box shows it, unless something else was written in it meanwhile: then it is joined with the next save. */
  show(was: string, now: string) { if (this.el.value.trim() !== was || this.text !== was) return; this.text = now; this.put(now + "\n", true); }
  private async write() {
    if (this.el.value.trim() === this.text) return;
    const f = this.s.app.vault.getFileByPath(this.f.path); if (!f) { // in Trash, or taken away by the sync: it may come back
      if (!this.told) { this.told = true; new Notice(`This meeting is not there any more. What you wrote in it:\n\n${this.el.value.trim()}`, 0); } throw new Error("the meeting is not there");
    }
    await together(this.s, f, "Notes", this, this.el, (v) => this.put(v));
  }
}
