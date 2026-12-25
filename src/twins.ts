import { Notice, TFile } from "obsidian";
import type BaseDesk from "./main";
import { SideFile, due, landed, theirProps } from "./beside";
import { COPY, ownOf } from "./data";
import { joinedSheets } from "./ink";

/** Two devices changed the same small sheet or side notes before they could sync, and the sync put the other version beside ours. What is in it goes into ours; then the copy goes to Trash. Notebooks do the same in `newpen`. */
export function twins(p: BaseDesk) {
  const v = p.app.vault, root = () => p.store.root(), ours = (f: TFile) => COPY.test(f.name) && ((f.extension === "svg" && f.path.startsWith(root() + "/Ink/")) || (f.extension === "md" && f.path.startsWith(root() + "/Side notes/")));
  const bring = async (other: TFile) => {
    const own = ownOf(v, other); if (p.gone || !own || own === other || !v.getFileByPath(other.path)) return;
    const text = await v.read(other), side = other.extension === "md"; if (!text.trim()) return; if (side && !p.app.metadataCache.getFileCache(other)) throw new Error("Obsidian has not read the copy yet"); // looked at again at the next start
    if (text === (await v.read(own)) && Date.now() - other.stat.ctime < 864e5) { again.set(own.path, (again.get(own.path) ?? new Set()).add(other)); return; } // the other version of the file itself is still on its way: this copy may soon be the only place where ours is
    // Two PDFs of one name keep their own notes. Of a PDF that was renamed, the name counts under which it is here.
    let swap: [string, string] | null = null; if (side) { const to = (f: TFile) => { const l = /\[\[([^\]|]+)/.exec(String(p.store.fm(f).of ?? ""))?.[1] ?? "", g = l ? p.app.metadataCache.getFirstLinkpathDest(l, f.path) : null; return [l, g && (p.store.bookOf(g) ?? g)] as const; }, [a, x] = to(own), [b, y] = to(other); if (x && y && x !== y) return; if (!x && y && a) swap = [a, b]; }
    await p.store.change(own, (t) => { if (!side) return joinedSheets(t, text); const now = SideFile.joined(swap ? t.replace(`[[${swap[0]}`, () => `[[${swap![1]}`) : t, text); due(p.app, own.path, t, now); return now; });
    const also = side && theirProps(p.store.fm(own), p.store.fm(other)); if (also) { const t = await v.read(own); due(p.app, own.path, t, t); await p.store.props(own, also); } if (side) landed(p.app, own.path);
    if ((await v.read(other)) !== text) { look(other); return; } // it changed meanwhile
    await p.app.fileManager.trashFile(other); new Notice(`${side ? "The side notes" : "A handwritten sheet"} "${p.store.name(own)}" ${side ? "were" : "was"} written on two devices. Both are together in it now.`, 9000);
  };
  const again = new Map<string, Set<TFile>>(); p.registerEvent(v.on("modify", (f) => { const o = again.get(f.path); if (o) { again.delete(f.path); o.forEach(look); } }));
  // One after the other: there may be several copies of one file.
  let line: Promise<unknown> = Promise.resolve(); const look = (f: unknown) => { if (f instanceof TFile && ours(f)) window.setTimeout(() => { line = line.then(() => bring(f)).catch((e) => console.error("Base Desk: two versions", f.path, e)); }, 1500); };
  p.registerEvent(v.on("create", look)); v.getFiles().forEach(look);
}
