import type { App, TFile } from "obsidian";
import { Keeper } from "./keeper";

/** A page as it is on the disk. n: of two the higher one is newer. name and at: the window it was written in, and the file that was about. */
export interface Page { n: number; t: number; device: string; name: string; at: string | null; svg: string; label: string }
export const draftsAt = (app: App) => `${(app as any).plugins?.manifests?.["base-desk"]?.dir ?? app.vault.configDir + "/plugins/base-desk"}/drafts`;

/** While someone writes in a window, what is there goes to the disk every few seconds and when the app goes to the background. If iPadOS ends the app, it is offered at the next start. */
export class Draft {
  /** Those of this session: they are in a window, or remembered for it. */
  static all = new Map<string, Draft>();
  private due = false; private over = false; private get: () => { svg: string; label: string } | null = () => null; private keep = new Keeper(() => this.write(), 5000);
  constructor(private app: App, private name: string, private at: () => TFile | null, readonly id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, private n = 0) { Draft.all.set(id, this); }
  /** Something changed. The first change counts the time: someone who never stops is not kept waiting. */
  later(get: () => { svg: string; label: string } | null) { this.get = get; if (this.due || this.over) return; this.due = true; this.keep.later(); }
  /** At once, when something changed. */
  now() { if (this.due) void this.keep.now(); }
  private file(n: number) { return `${draftsAt(this.app)}/${this.id}.${n % 2}.json`; }
  /** By turns in two files, so that one that is cut off leaves the one before it. */
  private async write() {
    if (this.over) return; this.due = false; const fs = this.app.vault.adapter;
    try {
      const w = this.get(); if (!w) { await this.wipe(); return; } const dir = draftsAt(this.app); if (!(await fs.exists(dir))) await fs.mkdir(dir);
      await fs.write(this.file(this.n), JSON.stringify({ n: this.n, t: Date.now(), device: (this.app.loadLocalStorage("base-desk-device") as string | null) ?? "", name: this.name, at: this.at()?.path ?? null, ...w } satisfies Page)); this.n++;
    } catch (e) { console.error("Base Desk: draft", e); this.due = true; this.keep.later(15000); } // the page is still in its window: nobody is disturbed
  }
  private async wipe() { const fs = this.app.vault.adapter; for (const n of [0, 1]) if (await fs.exists(this.file(n))) await fs.remove(this.file(n)); }
  /** The page is kept in its place, or was thrown away. */
  async done() { if (this.over) return; this.over = true; await this.keep.now(); try { await this.wipe(); Draft.all.delete(this.id); } catch (e) { console.error("Base Desk: draft", e); } }
}
