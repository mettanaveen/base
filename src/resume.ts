import { MarkdownView, type App, type TFile, type View } from "obsidian";
import { PenView } from "./pen/view";

/** Where each page was left, on this device only: nothing of it goes into a file. A notebook keeps its page and how far down it, a typed note its top line and cursor. A PDF keeps its own page (column.ts). */
export interface Place { page?: number; y: number; line?: number; ch?: number }
const KEY = "base-desk-stopped";
const all = (app: App) => (app.loadLocalStorage(KEY) as Record<string, Place> | null) ?? {};
export const placeOf = (app: App, path: string): Place | null => all(app)[path] ?? null;
const put = (app: App, path: string, p: Place | null, to = path) => { const a = all(app); if (!p && !a[path]) return; delete a[path]; if (p) a[to] = p; app.saveLocalStorage(KEY, Object.fromEntries(Object.entries(a).slice(-200))); };
export const placeMoved = (app: App, from: string, to: string) => put(app, from, placeOf(app, from), to);
export const placeGone = (app: App, path: string) => put(app, path, null);
/** Said under the cover. Nothing for the very beginning. */
export const placeSays = (p: Place | null) => !p ? "" : p.page ? (p.page > 1 || p.y > 40 ? "page " + p.page : "") : p.y >= 1 || p.line ? "line " + (Math.floor(p.y) + 1) : "";

function read(v: View): Place | null {
  if ((v as any).containerEl.isShown?.() === false) return null; // a page in a hidden tab has no position to read
  if (v instanceof PenView) { if (v.opening || v.broken !== null || !v.vw) return null; const n = v.pageNow; return { page: n, y: Math.round(-v.y / v.z - v.topOf(n - 1)) }; }
  if (!(v instanceof MarkdownView)) return null;
  const y = (v as any).currentMode?.getScroll?.(), c = (v as any).editor?.getCursor?.();
  return typeof y === "number" && Number.isFinite(y) ? { y: Math.round(y * 100) / 100, line: c?.line ?? 0, ch: c?.ch ?? 0 } : null;
}
/** What a page showed when it was first seen. A page only just opened, at its top, does not take the place of where it was left. */
const seen = new WeakMap<View, { path: string; at: string; wrote: unknown }>();
export function keepPlaces(app: App) {
  app.workspace.iterateRootLeaves((l) => {
    const v = l.view as any, f = v?.file as TFile | undefined, p = f && read(v); if (!f || !p) return;
    const at = JSON.stringify(p), was = seen.get(v), same = was?.path === f.path, w = (v.wroteOn ?? null) as [number] | null;
    const wrote = !!w && (!same || w !== was!.wrote), moved = same && was!.at !== at;
    seen.set(v, { path: f.path, at, wrote: w });
    if (!wrote && !moved) return;
    // Written on a page other than the one in the middle: that page is kept, with the screen where it is.
    const q = wrote ? { page: w![0], y: Math.round(-v.y / v.z - v.topOf(w![0] - 1)) } : p;
    if (JSON.stringify(placeOf(app, f.path)) !== JSON.stringify(q)) put(app, f.path, q);
  });
}
let retry = 0;
export const stopGoingBack = () => window.clearTimeout(retry);
/** Back to the place, once the page is on the screen. A page that is shorter now ends where it ends. */
export function goBack(app: App, path: string, p: Place, tries = 30) {
  stopGoingBack();
  let v: any = null; const active = (app.workspace as any).activeLeaf;
  app.workspace.iterateRootLeaves((l) => { if ((l.view as any)?.file?.path === path && (!v || l === active)) v = l.view; });
  if (!v || !read(v)) { if (tries) retry = window.setTimeout(() => goBack(app, path, p, tries - 1), 100); return; }
  if (v instanceof PenView && p.page) { v.goTo(p.page); if (p.page <= v.pageCount) { v.y = -(v.topOf(p.page - 1) + p.y) * v.z; v.look(); } }
  else if (v instanceof MarkdownView && !p.page) { const e = (v as any).editor; if (e && p.line! < e.lineCount()) e.setCursor({ line: p.line, ch: p.ch }); (v as any).currentMode.applyScroll(p.y); }
}
