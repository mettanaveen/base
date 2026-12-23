import { type Doc, type Page, type Stroke, read, write } from "./ink";
import type { Item } from "./items";
/** Two versions of one notebook, written on two devices: everything of both. What only one of them erased comes back, for nothing may get lost. */
export function merge(a: Doc, b: Doc): Doc {
  const text = (s: Stroke) => JSON.stringify([s.k, s.c, s.l, s.d, s.b, s.f, s.w, s.p.map((n) => Math.round(n * 32))]), name = (l: Page[]) => l.map((g, i) => g.id ?? "p" + (i + 1)), an = name(a.pages), bn = name(b.pages), out = a.pages.map((g) => ({ ...g })), at = new Map(an.map((n, i) => [n, out[i]])), some = (g: Page) => g.strokes.length > 0 || !!g.items?.length;
  const sets = a.pages.map((g) => new Set([...g.strokes.map(text), ...(g.items ?? []).map((x) => JSON.stringify(x))])), holds = (g: Page) => sets.some((q) => g.strokes.every((x) => q.has(text(x))) && (g.items ?? []).every((x) => q.has(JSON.stringify(x))));
  let last: Page | null = null;
  b.pages.forEach((g, i) => {
    if (!g.id && some(g) && !g.pdf && holds(g)) return; // all of it is here already
    const mine = at.get(bn[i]), had = new Set(mine?.strokes.map(text)), things = new Set(mine?.items?.map((x) => JSON.stringify(x)));
    // A page both devices added at the same place, with nothing in common, is two pages.
    const other = mine && some(mine) && some(g) && !mine.pdf && !g.pdf && !g.strokes.some((s) => had.has(text(s))) && !(g.items ?? []).some((x) => things.has(JSON.stringify(x))) && i >= Math.min(an.length, bn.length) - 2 && !g.id;
    if (!mine || other) { if (!some(g) && !g.pdf) return;  const q = { ...g, id: other ? undefined : g.id }; out.splice(last ? out.indexOf(last) + 1 : 0, 0, q); last = q; return; }
    const s = g.strokes.filter((x) => !had.has(text(x))), t: Item[] = (g.items ?? []).filter((x) => !things.has(JSON.stringify(x))); if (s.length) mine.strokes = [...mine.strokes, ...s]; if (t.length) mine.items = [...(mine.items ?? []), ...t];
    if (g.name && !mine.name) mine.name = g.name; if (g.star) mine.star = 1; if (g.read && !mine.read) mine.read = g.read; const r = (g.recs ?? []).filter((x) => !(mine.recs ?? []).some((y) => y.path === x.path)); if (r.length) mine.recs = [...(mine.recs ?? []), ...r]; if ((g.h ?? 0) > (mine.h ?? 0) && !mine.frame) mine.h = g.h; last = mine;
  });
  const tags = [...new Set([...(a.set?.tags ?? []), ...(b.set?.tags ?? [])])];
  return { ...a, pages: out, ...(a.set || b.set ? { set: { ...b.set, ...a.set, ...(tags.length ? { tags } : {}) } } : {}), layers: [...a.layers, ...b.layers.filter((l) => !a.layers.some((x) => x.id === l.id))], pdf: a.pdf ?? b.pdf };
}

// ---- earlier versions, only on this device ----
interface Kept { path: string; t: number; text: string }
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open("base-pen-versions", 1); r.onupgradeneeded = () => { r.result.createObjectStore("v", { autoIncrement: true }).createIndex("path", "path"); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
const last = new Map<string, number>(), EVERY = 10 * 60e3, MOST = 6;
/** Every ten minutes of work one version stays, the six newest of each notebook. */
export async function keep(path: string, text: string, now = false) {
  const t = Date.now(); if (!now && t - (last.get(path) ?? 0) < EVERY) return; if (text.length < 200) return; last.set(path, t);
  const s = (await open()).transaction("v", "readwrite").objectStore("v"), r = s.index("path").openCursor(IDBKeyRange.only(path)); const had: [IDBValidKey, string][] = [];
  await new Promise<void>((ok, no) => { r.onerror = () => no(r.error); r.onsuccess = () => { const c = r.result; if (c) { had.push([c.primaryKey, (c.value as Kept).text]); c.continue(); return; } if (had[had.length - 1]?.[1] !== text) { s.add({ path, t, text } satisfies Kept); for (const [k] of had.slice(0, Math.max(0, had.length + 1 - MOST))) s.delete(k); } ok(); }; });
}
export async function versions(path: string): Promise<{ t: number; text: string }[]> { const s = (await open()).transaction("v").objectStore("v"); return new Promise((ok, no) => { const r = s.index("path").getAll(IDBKeyRange.only(path)); r.onerror = () => no(r.error); r.onsuccess = () => ok((r.result as Kept[]).sort((a, b) => b.t - a.t)); }); }
export const joined = (a: string, b: string) => write(merge(read(a), read(b)));
