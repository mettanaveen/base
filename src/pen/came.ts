import { type Doc, type Page, type Stroke, empty, write } from "./ink";
import type { Item } from "./items";
import { inked, thing } from "./keep";

// ---- what came from another device ----
export type Mark = Stroke | Item;
const key = (x: Mark) => ("box" in x ? "s" + inked(x) : "i" + thing(x));
/** Everything drawn or typed, with its line as the file keeps it. */
const all = (d: Doc): Mark[] => { write(d); return d.pages.flatMap((g) => [...g.strokes, ...(g.items ?? [])]); };
/** Strokes and items of `after` that are not in `before`, wherever they stand. */
export function came(before: Doc, after: Doc): Set<Mark> { const had = new Set(all(before).map(key)); return new Set(all(after).filter((x) => !had.has(key(x)))); }
/** Those of `after` that are the same as a mark: pages that were read anew hold other objects. */
export function alike(after: Doc, marks: Set<Mark>): Set<Mark> { if (!marks.size) return new Set(); const has = new Set([...marks].map(key)); return new Set(all(after).filter((x) => has.has(key(x)))); }

/** A line as the file keeps it, made once: every step back holds its whole page. */
const keys = new WeakMap<Stroke, string>(), of = (s: Stroke) => { let k = keys.get(s); if (k === undefined) { if (!s.text) write({ ...empty(), pages: [{ strokes: [s] }] }); keys.set(s, (k = inked(s))); } return k; };
/** The steps back after another version came: what it brought is on both sides of each, so no step takes it away, and what it took stays gone. None when the pages are not the same ones, and none from before a change of the pages or layers. */
export function carried<S extends { page: number; a: Stroke[]; b: Stroke[]; all?: unknown; layers?: unknown }[]>(lists: S[][], was: Page[], is: Page[]): S[][] {
  const none = lists.map(() => []);
  if (was.length > is.length || was.some((g, i) => (g.id ?? "p" + (i + 1)) !== (is[i].id ?? "p" + (i + 1)) || g.pdf !== is[i].pdf)) return none;
  const old = was.map((g) => new Set(g.strokes.map(of))), now = is.map((g) => new Set(g.strokes.map(of))), moved = old.some((l, i) => [...l].some((k) => !now[i].has(k) && now.some((m) => m.has(k)))); if (moved) return none;
  const gone = was.map((g, i) => new Set(g.strokes.map(of).filter((k) => !now[i].has(k)))), come = is.map((g, i) => new Map(g.strokes.map((s) => [of(s), s] as const).filter(([k]) => !old[i]?.has(k))));
  const to = (l: Stroke[], n: number) => { const out = gone[n], more = come[n]; if (!out?.size && !more?.size) return l; const had = new Set<string>(), left = l.filter((s) => { const k = of(s); if (more?.has(k)) had.add(k); return !out?.has(k); }); return [...left, ...[...(more ?? [])].flatMap(([k, s]) => (had.has(k) ? [] : [s]))]; };
  return lists.map((l) => l.slice(l.reduce((at, s, i) => (s[0]?.all || s[0]?.layers ? i + 1 : at), 0)).map((s) => s.map((c) => ({ ...c, a: to(c.a, c.page), b: to(c.b, c.page) })) as S));
}
