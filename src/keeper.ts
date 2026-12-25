import { Notice, type TFile } from "obsidian";

// An iPad may end an app that is in the background without a word: what waits is written when it goes there.
const waiting = new Set<Keeper>(), busy = new Set<Keeper>();
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden) for (const k of [...waiting]) void k.now(); });

/** Something written for this file is not in it yet. */
export const unsaved = (f: TFile) => [...waiting, ...busy].some((k) => k.of === f);

/** What waits for this file is written now, before it is copied or goes away. */
export const settled = (f: TFile) => Promise.all([...new Set([...waiting, ...busy])].filter((k) => k.of === f).map((k) => k.now()));

/** Keeps something as you go: a moment after the last change, one save after the other. What fails is told once and done again. */
export class Keeper {
  private timer = 0; private running = 0; private missed = 0; private line: Promise<boolean> = Promise.resolve(true);
  constructor(private write: () => Promise<unknown>, private ms = 700, readonly of?: TFile) {}
  /** Something is not in the file yet. */
  get waits() { return this.timer > 0 || this.running > 0; }
  /** Something waits for its moment. */
  get due() { return this.timer > 0; }
  later(ms = this.ms) { waiting.add(this); window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.now(), ms); }
  /** True when it is in the file. */
  now(): Promise<boolean> {
    waiting.delete(this); window.clearTimeout(this.timer); this.timer = 0; this.running++; busy.add(this); return (this.line = this.line.then(async () => {
      try { await this.write(); this.missed = 0; return true; }
      catch (e) { console.error("Base Desk", e); if (!this.missed++) new Notice(`This could not be saved: ${(e as Error).message}. It is tried again.`, 9000); if (!this.timer) this.later(Math.min(60000, 2000 * 2 ** this.missed)); return false; }
      finally { if (!--this.running) busy.delete(this); }
    }));
  }
}
