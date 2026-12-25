import { Notice, type TFile } from "obsidian";
import type BaseDesk from "./main";
import { InkPad } from "./ink";
import { type Held, Steps, hold, take } from "./held";
import { Draft, type Page, draftsAt } from "./draft";

/** After a start: pages written by hand that were not kept when Obsidian was closed show again where they were written, and a notice offers them. */
export async function offer(p: BaseDesk) {
  const { vault } = p.app, fs = vault.adapter, dir = draftsAt(p.app); if (!(await fs.exists(dir))) return;
  const files = (await fs.list(dir)).files.map((f) => f.split("/").pop()!), mine = p.app.loadLocalStorage("base-desk-device") as string | null;
  for (const id of new Set(files.map((f) => f.split(".")[0]))) {
    if (Draft.all.has(id)) continue; let best: Page | null = null;
    for (const f of files.filter((x) => x.startsWith(id + "."))) try { const d = JSON.parse(await fs.read(`${dir}/${f}`)) as Page; if (typeof d.svg === "string" && (!best || d.n > best.n)) best = d; } catch (e) { console.error("Base Desk: draft", f, e); } // cut off: the one before it counts
    if (!best || Draft.all.has(id) || (best.device !== (mine ?? "") && Date.now() - best.t < 7 * 864e5)) continue; // settings that are synced bring the drafts of the other devices: they are offered there
    const at = best.at ? vault.getFileByPath(best.at) : null, d = new Draft(p.app, best.name, () => at, id, best.n + 1), home = at ?? p.app, name = best.at && !at ? HERE : best.name;
    hold(home, name, { what: { svg: best.svg, label: best.label ?? "", draft: d.id }, steps: new Steps() });
    const n = new Notice("A page written by hand was not kept when Obsidian was closed. ", 0);
    n.messageEl.createEl("button", { cls: "bd-notice-button", text: "Open it" }).onclick = () => {
      n.hide(); const h = take(home, name) as Held<unknown> | undefined; if (!h) { new Notice("It was opened already."); return; } // where it was written
      const project = at && p.store.kind(at) === "project" ? at : null; hold(project ?? p.app, HERE, h); write(p, project);
    };
  }
}
const HERE = "ink Write by hand ";
/** Write by hand: a thought, in a project or in Inbox. */
export function write(p: BaseDesk, project: TFile | null) {
  new InkPad(p.app, "Write by hand", async (svg, label, steps) => {
    await p.store.thought(label || "Handwritten", project, await steps.ink(p.store, svg)); new Notice(project ? "Kept in this project." : "Kept in Inbox.");
  }, undefined, { at: project }).open();
}
