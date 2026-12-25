import { Notice, type TFile, type Vault, moment } from "obsidian";
import { type Doc, H, type Page, type Paper, type Stroke, read, write } from "./ink";
import type { Item } from "./items";

// ---- two versions of one notebook ----
// Lines are compared as the file keeps them (merge writes both first): else a line from before saving differs from itself after it.
export const inked = (s: Stroke) => (s.t ? s.text!.replace(`"t":${s.t},`, "") : s.text!);
export const thing = (x: Item) => JSON.stringify(x.was ? { ...x, was: undefined } : x);
/** b takes the place of a: it remembers that, so that a version which still has a does not bring it back. */
export function changed(a: Item, b: Item) { if (a !== b && thing(a) !== thing(b)) b.was = [...(a.was ?? []), hash(thing(a))].slice(-20); }
const things = (d: Doc) => d.pages.flatMap((g) => g.items ?? []);
/** Every form of a thing in a version, and the longest history it has there. */
const forms = (d: Doc) => { const m = new Map<string, string[]>(); for (const x of things(d)) { const h = hash(thing(x)), had = m.get(h); if (!had || (x.was?.length ?? 0) > had.length) m.set(h, x.was ?? []); } return m; };
/** The forms of a that b has a newer form of. Changed and changed back, each remembers the other: then the longer history counts, and with equal ones both stay. */
function outdated(a: Map<string, string[]>, b: Map<string, string[]>) { const out = new Set<string>(); for (const [y, was] of b) for (const x of was) { const own = a.get(x); if (own && !b.has(x) && (!own.includes(y) || was.length > own.length)) out.add(x); } return out; }
/** b has a newer form of something in a. */
export const replaces = (a: Doc, b: Doc) => outdated(forms(a), forms(b)).size > 0;
/** A step back or again puts another form of a thing in place of the one there now: that is a change too, or a join would bring the other one again. */
export function restored(now: Page[], to: Page[]): Page[] {
  const a = now.flatMap((g) => g.items ?? []); if (!a.some((x) => x.was)) return to; const there = new Set(to.flatMap((g) => g.items ?? []).map(thing)), here = new Set(a.map(thing)), late = a.filter((x) => x.was && !there.has(thing(x))); if (!late.length) return to;
  return to.map((g) => { let n = false; const items = g.items?.map((x) => { if (here.has(thing(x))) return x; const h = hash(thing(x)), y = late.find((l) => l.was!.includes(h)); if (!y) return x; const c = { ...x }; changed(y, c); n = true; return c; }); return n ? { ...g, items } : g; });
}
const least = <T>(a: T | undefined, b: T | undefined): T | undefined => (a === undefined ? b : b === undefined ? a : JSON.stringify(b) < JSON.stringify(a) ? b : a);
/** What is in both, once, and what is in one of them. It comes out in the same order whichever is given first, and adding what is in it already changes nothing. */
function both<T>(a: T[], b: T[], key: (x: T) => string): T[] {
  const left = (of: T[], from: T[]) => { const n = new Map<string, number>(); for (const x of from) { const k = key(x); n.set(k, (n.get(k) ?? 0) + 1); } return of.filter((x) => { const k = key(x), c = n.get(k) ?? 0; if (c) n.set(k, c - 1); return !c; }); };
  const more = left(a, b), other = left(b, a); if (!other.length && more.length) return a; if (!more.length && other.length) return b;
  return a.map(key).join("\n") <= b.map(key).join("\n") ? [...a, ...other] : [...b, ...more];
}
const words = (a: string | undefined, b: string | undefined, by: string) => (!a || !b ? a || b : both(a.split(by), b.split(by), (x) => x).join(by));
/** One page of both. */
function one(a: Page, b: Page): Page {
  const long = new Map<string, Item>(); for (const x of [...(a.items ?? []), ...(b.items ?? [])]) { const k = thing(x), had = long.get(k); if (!had || (x.was?.length ?? 0) > (had.was?.length ?? 0) || (x.was?.length === had.was?.length && JSON.stringify(x.was) < JSON.stringify(had.was))) long.set(k, x); }
  const items = both(a.items ?? [], b.items ?? [], thing).map((x) => long.get(thing(x))!), recs = both(a.recs ?? [], b.recs ?? [], (r) => JSON.stringify([r.path, r.at, r.len])), name = words(a.name, b.name, " · "), said = words(a.read, b.read, "\n"), from = least(a.from, b.from), paper = least(a.paper, b.paper), bg = least(a.bg, b.bg);
  const tall = !a.frame === !b.frame ? [a, b] : a.frame ? [a] : [b], frame = least(a.frame, b.frame), h = tall.some((g) => g.h) ? Math.max(...tall.map((g) => g.h ?? H)) : 0; // room beside a page belongs to its size
  return { strokes: both(a.strokes, b.strokes, inked), ...(h ? { h } : {}), ...(a.pdf ? { pdf: a.pdf } : {}), ...(from ? { from } : {}), ...(frame ? { frame } : {}), ...(paper ? { paper } : {}), ...(bg ? { bg } : {}), ...(items.length ? { items } : {}), ...(name ? { name } : {}), ...(a.star || b.star ? { star: 1 } : {}), ...(said ? { read: said } : {}), ...(recs.length ? { recs } : {}) };
}
/** A page while two versions are compared. own: its name is in the file, not only its place. to: the page of the other version it belongs to. */
interface Card { g: Page; name: string; own: boolean; has: Set<string>; to?: Card; out?: Sheet }
interface Sheet { g: Page; of: Card[]; key: string }
const PLACE = /^p\d+$/, drawn = (g: Page) => g.strokes.length > 0 || !!g.items?.length, bare = (g: Page) => !drawn(g) && !g.pdf && !g.name && !g.read && !g.star && !g.recs?.length;
const hash = (t: string) => { let a = 7, b = 11; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761) ^ (a >>> 15); b = Math.imul(b ^ c, 1597334677) ^ (b >>> 13); } return "j" + (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** What a page is, whatever its name and the order of what is on it. */
const looks = (g: Page, has: Iterable<string>) => JSON.stringify([g.h ?? H, g.pdf, g.from, g.frame, g.paper, g.bg, g.name, g.read, g.star, g.recs, ...[...has].sort()]);
const cards = (l: Page[]): Card[] => {
  const ids = new Set(l.map((g) => g.id)), seen = new Set<string>(); return l.map((g, i) => {
    const own = !!g.id && !seen.has(g.id), place = "p" + (i + 1), has = new Set([...g.strokes.map(inked), ...(g.items ?? []).map(thing)]); let name = own ? g.id! : ids.has(place) ? hash(looks(g, has)) : place; while (seen.has(name)) name += "a"; seen.add(name); return { g, name, own, has }; });
};
/** The names a page can have, best first: one that was made for it, then one from its place. */
const names = (l: Card[]) => l.map((c): [string, string] => [`${c.own ? 0 : 1}${PLACE.test(c.name) ? 1 : 0}${c.name.padStart(16)}`, c.name]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1]);

/** Finds the pages that are the same page in both. */
function pair(p: Card[], q: Card[], board: boolean) {
  const tie = (a: Card, b: Card) => { if (!a.to && !b.to) { a.to = b; b.to = a; } }, leaf = (a: Card, b: Card) => (a.g.pdf ?? 0) === (b.g.pdf ?? 0), named = (a: Card, b: Card) => a.name === b.name;
  if (board) p.forEach((a, i) => { if (q[i] && leaf(a, q[i])) tie(a, q[i]); });
  // By what is on them. Two new pages from one template have that in common, so they need half. All of one page in the other counts most, then the name.
  const where = new Map<string, Card[]>(), same: { a: Card; b: Card; n: number }[] = []; for (const b of q) for (const x of b.has) where.set(x, [...(where.get(x) ?? []), b]);
  for (const a of p) { const n = new Map<Card, number>(); for (const x of a.has) for (const b of where.get(x) ?? []) n.set(b, (n.get(b) ?? 0) + 1); for (const [b, k] of n) if (leaf(a, b) && (named(a, b) || !a.own || !b.own || PLACE.test(a.name) || PLACE.test(b.name) || k * 2 >= Math.min(a.has.size, b.has.size))) same.push({ a, b, n: (k === Math.min(a.has.size, b.has.size) ? 2e9 : 0) + (named(a, b) ? 1e9 : 0) + k }); }
  for (const s of same.sort((x, y) => (x.n === y.n ? 0 : y.n - x.n))) tie(s.a, s.b);
  // Pages with only a name, a recording and such: when one says all the other does.
  const says = (c: Card) => !c.to && !c.g.pdf && !drawn(c.g) && !bare(c.g), all = (a: Card, b: Card) => { const t = looks(one(a.g, b.g), []); return t === looks(a.g, []) || t === looks(b.g, []); };
  for (const own of [true, false]) for (const a of p) if (says(a)) { const b = q.find((c) => says(c) && (!own || named(a, c)) && all(a, c)); if (b) tie(a, b); }
  // By name or place, unless both were written on: then they are two pages. Ink on one page of a PDF belongs together.
  const by = new Map(q.map((b) => [b.name, b])); for (const a of p) { const b = by.get(a.name); if (b && leaf(a, b) && (a.g.pdf ? a.g.from === b.g.from || (a.own && b.own) : !drawn(a.g) || !drawn(b.g))) tie(a, b); }
  for (const a of p) if (a.g.pdf && !a.to) { const b = q.find((c) => !c.to && leaf(a, c) && a.g.from === c.g.from); if (b) tie(a, b); }
  // The empty page at the end. Any other empty page only when one of the two never had a name of its own (j: made by hash).
  const a = p[p.length - 1], b = q[q.length - 1]; if (a && b && !a.g.pdf && !b.g.pdf && !drawn(a.g) && !drawn(b.g)) tie(a, b);
  for (const c of p) if (!c.to && bare(c.g)) { const d = q.find((e) => !e.to && bare(e.g) && [c, e].some((o) => !o.own || o.name[0] === "j")); if (d) tie(c, d); }
}
/**
 * Two versions of one notebook, written on two devices: everything of both. What only one of them erased comes back, for nothing may get lost.
 * Whichever device does it, the pages come out the same, with the same names, and joining again changes nothing. Of a PDF, a's path counts.
 */
export function merge(a: Doc, b: Doc): Doc {
  if (write(a) === write(b)) return a;
  // What the other version has a newer form of goes first: a page that holds only that is then an empty one, and pairs as one.
  const fa = forms(a), fb = forms(b), old = new Set([...outdated(fa, fb), ...outdated(fb, fa)]), now = (d: Doc): Doc => (old.size ? { ...d, pages: d.pages.map((g) => { const l = g.items?.filter((i) => !old.has(hash(thing(i)))); return l && l.length < g.items!.length ? { ...g, items: l.length ? l : undefined } : g; }) } : d);
  a = now(a); b = now(b); const ta = write(a), tb = write(b), [x, y] = ta < tb ? [a, b] : [b, a], p = cards(x.pages), q = cards(y.pages); pair(p, q, !!(a.set?.board || b.set?.board));
  const pdf = (l: Card[]) => l.some((c) => c.g.pdf), late = pdf(p) !== pdf(q), all: Sheet[] = [], held: [Card, Card][] = [];
  /** Not a page of its own: all of it is on another page already, or it is empty and only the other version has its PDF. */
  const spare = (c: Card, other: Card[]) => { if (c.own || c.g.pdf) return false; if (bare(c.g)) return late && pdf(other); const by = drawn(c.g) ? other.find((o) => !o.g.pdf && [...c.has].every((t) => o.has.has(t))) : undefined; if (by) held.push([c, by]); return !!by; };
  for (const [l, other] of [[p, q], [q, p]]) for (const c of l) { if (c.out || (!c.to && spare(c, other))) continue; c.out = { g: c.to ? one(c.g, c.to.g) : { ...c.g }, of: c.to ? [c, c.to] : [c], key: "" }; if (c.to) c.to.out = c.out; all.push(c.out); }
  const ours = new Set(a.pages); for (const s of all) { const g = s.of.find((c) => ours.has(c.g))?.g; if (g?.from) s.g.from = g.from; }
  for (const [c, o] of held) { const s = o.out!; s.g = one(s.g, { ...c.g, strokes: [], items: undefined }); }
  // Every page keeps a name from now on, so that the next version finds it, and the side notes on it.
  const used = new Set<string>(), rank = (s: Sheet) => (s.of.length > 1 && s.of[0].name === s.of[1].name ? 0 : s.of.some((c) => c.own) ? 1 : 2); for (const s of all) s.key = looks(s.g, new Set(s.of.flatMap((c) => [...c.has])));
  for (const s of all.sort((m, n) => rank(m) - rank(n) || (m.key < n.key ? -1 : m.key > n.key ? 1 : 0))) { let id = names(s.of).find((n) => !used.has(n)) ?? hash(s.key); while (used.has(id)) id += "a"; used.add(id); s.g.id = id; }
  // Of two orders the one in which pages were moved counts: there a later page stands where the other still has an earlier one. A page only the other version has goes behind the one it follows there.
  const order = (l: Card[]) => l.filter((c) => c.to).map(({ out }) => (PLACE.test(out!.g.id!) ? "1" + (1e9 - +out!.g.id!.slice(1)) : "0" + out!.g.id!.padStart(24))).join(), [first, second] = order(q) < order(p) ? [q, p] : [p, q], out = first.flatMap((c) => c.out ?? []);
  let last: Sheet | null = null, put = false; for (const c of second) {
    if (!c.out) continue; if (c.to) { last = c.out; put = false; continue; }
    let i = last ? out.indexOf(last) + 1 : 0; if (!put) while (i < out.length && out[i].of.length < 2 && !(i === out.length - 1 && bare(out[i].g))) i++; out.splice(i, 0, (last = c.out)); put = true;
  }
  const leaves = Math.max(a.set?.leaves ?? 0, b.set?.leaves ?? 0), { head: _, tags: __, leaves: ___, ...set } = { nums: undefined, tight: undefined, lock: undefined, side: undefined, leaves: undefined, ...a.set, ...b.set }, head = words(a.set?.head, b.set?.head, " · "), tags = both(a.set?.tags ?? [], b.set?.tags ?? [], (t) => t), paper = (["blank", a.paper, b.paper] as Paper[]).filter((t, i) => !i || t !== "blank").sort((m, n) => (m === "blank" ? 1 : n === "blank" ? -1 : m < n ? -1 : 1))[0];
  const layers = both(a.layers, b.layers, (l) => String(l.id)).map(({ id }) => { const m = a.layers.find((l) => l.id === id), n = b.layers.find((l) => l.id === id); return { id, name: words(m?.name, n?.name, " · ") ?? "Layer", ...((m ?? n)!.off && (n ?? m)!.off ? { off: 1 as const } : {}) }; });
  return { ...a, pages: out.map((s) => s.g), paper, layers, pdf: a.pdf ?? b.pdf, ...(a.set || b.set ? { set: { ...(head ? { head } : {}), ...set, ...(tags.length ? { tags } : {}), ...(leaves ? { leaves } : {}) } } : {}) };
}

/** What is drawn or typed in a notebook, wherever it stands. */
const bits = (d: Doc) => { write(d); return new Set(d.pages.flatMap((g) => [...g.strokes.map(inked), ...(g.items ?? []).map(thing)])); };
/** Some of it is in both: they were one notebook once. */
export const akin = (a: Doc, b: Doc) => { const has = bits(a); return [...bits(b)].some((x) => has.has(x)); };
/** All that is in b is in a. */
export const holds = (a: Doc, b: Doc) => { const has = bits(a), old = outdated(forms(b), forms(a)); return [...bits(b)].every((x) => has.has(x) || old.has(hash(x))); };

// ---- writing so that nothing is lost ----
/** The file cannot be a whole notebook. */
export const torn = (t: string) => { try { return !t.trim() || !read(t); } catch { return true; } };
/** Where things are put down before a notebook is written. That folder can sync, so each device has names of its own there, and touches only those. */
export interface Place { dir: string; own: string }
/** What another device put down is removed after 90 days: it may lie in a drawer for a whole semester break, and at its next start it still needs it. By then the notebook has long come to the other devices. */
export const LONG = 90 * 864e5;
/** Only when the notebook is still cut off here a day later, another device takes what is in there too: no save takes that long, and perhaps the first one never starts again. */
export const DAY = 864e5;
/** Once after the update: what has a name without a device, as it was before, gets ours. Later such a file comes from a device without the update, and is for that one. */
export async function adopt(v: Vault, { dir, own }: Place) {
  const a = v.adapter; if (!(await a.exists(dir))) return; for (const at of (await a.list(dir)).files) { const m = /^(.*\/)?((?:save|join)-\w+)((?:\.(?:ok|n0|n1|a|b))?\.txt)$/.exec(at); if (!m) continue; const to = `${m[1] ?? ""}${m[2]}-${own}${m[3]}`; if (!(await a.exists(to))) await a.rename(at, to); }
}
/** Before a notebook is joined it is put down here, so that it is there also when the app is closed in the middle of writing. On a full disk this fails first, and the notebook is not touched. Gives what to do when all is well. */
export async function aside(v: Vault, { dir, own }: Place, path: string, text: string) {
  const a = v.adapter, at = `${dir}/join-${hash(path)}-${own}.txt`, all = path + "\n" + text, gone = async () => { if ((await a.read(at).catch(() => all)) === all) await a.remove(at).catch(() => a.write(at, "")).catch(() => {}); }; // empty counts as gone, and one of a later join stays
  await a.mkdir(dir);
  try { await a.write(at, all); if ((await a.read(at)) !== all) throw new Error("There is no room to join the notebook"); } catch (e) { await a.remove(at).catch(() => {}); throw e; } return gone;
}
/** All that is written in quotes in a notebook, whole or cut off: lines, words, names. */
const written = (t: string) => [...t.matchAll(/("id":)?"((?:[^"\\]|\\.)*)("|\\?$)/g)].filter((m) => !m[1] && m[2].length > 2);
/** A cut-off notebook has something that is in none of these. Its last word may be cut off itself: then the beginning of one of theirs is enough. */
export function news(cut: string, ...known: string[]) {
  const l = written(cut.replace(/[\0\uFFFD]+$/, "")), has = new Set<string>(); for (const k of known) for (const m of written(k)) has.add(m[2]);
  const open = l.length && l[l.length - 1][3] !== '"' ? l.pop()![2] : null; if (l.some((m) => !has.has(m[2]))) return true;
  if (open !== null) { for (const x of has) if (x.startsWith(open)) return false; return true; } return false;
}
/** At the start, and before the next join (only: then a failure stops that join, for it would write over what is put down here): a notebook that was cut off while it was joined goes back as it was. What was written since then counts more: it is never replaced without a trace. */
export async function restore(v: Vault, { dir, own }: Place, only?: string) {
  const a = v.adapter; if (!(await a.exists(dir))) return; for (const at of only ? [`${dir}/join-${hash(only)}-${own}.txt`] : (await a.list(dir)).files.filter((x) => /(^|\/)join-\w+-\w+\.txt$/.test(x))) try { if (!only || (await a.exists(at))) await back(v, at, !at.endsWith(`-${own}.txt`)); } catch (e) { if (only) throw e; console.error("Base Desk: a notebook that was cut off", at, e); }
}
/** The notebook has another name: what is put down for it is found under that one. */
export async function followed(v: Vault, { dir, own }: Place, from: string, to: string) {
  const a = v.adapter, at = (p: string) => `${dir}/join-${hash(p)}-${own}.txt`; if (!(await a.exists(at(from)))) return; const all = await a.read(at(from)); if (!all.startsWith(from + "\n")) return;
  const now = to + all.slice(from.length); await a.write(at(to), now); if ((await a.read(at(to))) !== now) throw new Error("There is no room for it"); await a.remove(at(from));
}
async function back(v: Vault, at: string, other = false) {
  const age = Date.now() - ((await v.adapter.stat(at))?.mtime ?? 0); if (other && age < DAY) return; other = other && age < LONG;
  const a = v.adapter, rid = () => a.remove(at).catch(() => a.write(at, "")).catch((e) => console.error("Base Desk: can't be removed", at, e)); // nothing in it is needed any more, so this stops no join: empty counts as gone
  const all = await a.read(at), i = all.indexOf("\n"), f = v.getFileByPath(all.slice(0, i)), was = all.slice(i + 1); if (i < 0 || torn(was)) { if (!other) await rid(); return; } // this one was cut off itself, or is emptied: the notebook needs nothing from it
  if (!f) { if (age > LONG) await rid(); return; } const now = await v.read(f), t = (await a.stat(at))?.mtime ?? 0, day = moment(t).format("D MMM YYYY, HH:mm"), old = read(was);
  if (torn(now)) {
    const known = [was, ...(await Promise.all((f.parent?.children ?? []).filter((x): x is TFile => x !== f && "stat" in x && x.path.endsWith(".basepen") && x.name.startsWith(f.basename + " (conflict ")).map(async (x) => { const t = await v.read(x); try { return write(read(t)); } catch { return t; } })))], own = news(now, ...known); let to = "";
    if (own) { let n = 1; do to = `${f.path.slice(0, -8)} (damaged ${moment().format("YYYY-MM-DD HHmm")}${n > 1 ? " " + n : ""}).txt`; while (n++ && (await a.exists(to))); try { await v.create(to, now); if ((await a.read(to)) !== now) throw new Error("There is no room for the cut-off file"); } catch (e) { await a.remove(to).catch(() => {}); throw e; } }
    const good = await mend(v, f, torn, () => was); new Notice(`"${f.basename}" was cut off while it was saved. ${good ? "It is back" : "It is put back"} as it was on ${day}.${own ? ` The cut-off file is kept as "${to}".` : ""}`, 0); if (good && !other) await rid(); return;
  }
  if (other) return;
  const is = read(now); if (!holds(is, old)) {
    // Nothing of it is there: it was opened empty and written on. Else something was taken out since, or it is another notebook by now.
    if (!akin(is, old) && !(is.pdf && old.pdf && is.pdf !== old.pdf) && f.stat.ctime <= t + 1000) { await keep(f.path, now, true); await safely(v, f, (x) => joined(x, was)); }
    else { await keep(f.path, was, true); new Notice(`"${f.basename}" does not have all any more that was in it on ${day}. That version is kept: open the notebook, More, This notebook, Earlier versions.`, 0); }
  }
  await rid();
}
/** Only the first part of what was to be written. A cut can go through a letter or leave empty bytes behind. */
export const part = (t: string, all: string) => t !== all && all.startsWith(t.replace(/[\0\uFFFD]+$/, ""));
/** Puts a damaged file right. When that does not work either, it is tried again as long as the app is open. */
export async function mend(v: Vault, f: TFile, bad: (t: string) => boolean, good: () => string): Promise<boolean> {
  const go = async () => { try { await v.process(f, (t) => (bad(t) ? good() : t)); return !bad(await v.read(f)); } catch { return false; } }; if (await go()) return true;
  void (async () => { for (let ms = 2000; ; ms = Math.min(60000, ms * 2)) { await new Promise((r) => window.setTimeout(r, ms)); if (!v.getFileByPath(f.path) || (await go())) return; } })(); return false;
}
/** Changes a file and reads it back. Cut off on the way, it goes back as it was. When another version came in at that moment, the change is made in that one. */
export async function safely(v: Vault, f: TFile, change: (t: string) => string): Promise<string> {
  for (let n = 0; n < 3; n++) {
    let was = "", now = ""; try { await v.process(f, (t) => { was = t; return (now = change(t)); }); const is = await v.read(f); if (is === now) return now; if (part(is, now)) throw new Error(`"${f.path}" could not be written whole`); }
    catch (e) { if (now && now !== was) await mend(v, f, (t) => t !== was && (part(t, now) || part(t, was)), () => was); throw e; }
  }
  throw new Error(`"${f.path}" is being changed by something else`);
}

// ---- earlier versions, only on this device ----
interface Kept { path: string; t: number; text: string }
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open("base-pen-versions", 1); r.onupgradeneeded = () => { r.result.createObjectStore("v", { autoIncrement: true }).createIndex("path", "path"); }; r.onsuccess = () => { r.result.onclose = () => { db = null; }; ok(r.result); }; r.onerror = () => { db = null; no(r.error); }; }));
const last = new Map<string, number>(), EVERY = 10 * 60e3, MOST = 6;
/** A change to what is kept. It counts when all of it is on the disk: a full device takes every request and gives up only at the end. */
async function change(go: (s: IDBObjectStore) => void) { const d = await open(); return new Promise<void>((ok, no) => { const x = d.transaction("v", "readwrite"); x.oncomplete = () => ok(); x.onabort = () => no(x.error ?? new Error("Nothing was kept")); go(x.objectStore("v")); }); }
/** On a full device the oldest version of every other notebook goes, then the oldest of this one, but never an only one, and then it is tried again. */
async function sure(path: string, go: (s: IDBObjectStore) => void) {
  for (let n = 0; ; n++) try { await change(go); return; } catch (e) { const what = (e as Error).name; if (what === "InvalidStateError" && !n) db = null; else if (what !== "QuotaExceededError" || n > 48 || !(await room(path))) throw e; }
}
async function room(path: string) {
  let any = false, at: IDBValidKey = "", first: IDBValidKey = 0, n = 0, own = null as IDBValidKey | null;
  await change((s) => { const r = s.index("path").openKeyCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; if (c.key !== at) { at = c.key; first = c.primaryKey; n = 1; } else if (++n === 2) { if (at === path) own = first; else { s.delete(first); any = true; } } c.continue(); }; });
  if (!any && own !== null) { const k: IDBValidKey = own; await change((s) => void s.delete(k)); any = true; } return any;
}
/** One after the other, so that a version kept just before a rename goes along with it. A rename that did not work is done first the next time. */
let line: Promise<unknown> = Promise.resolve(); const owed: [string, string][] = [];
/** Storage that does not answer holds up nothing: after this time the next one has its turn, with a new connection. */
const WAIT = 10000, answer = <T>(go: () => Promise<T>) => { let t = 0; return Promise.race([go(), new Promise<never>((_, no) => { t = window.setTimeout(() => { db = null; no(new Error("The storage of this device does not answer")); }, WAIT); })]).finally(() => window.clearTimeout(t)); };
function next<T>(go: () => Promise<T>): Promise<T> { const p = line.then(() => answer(follow)).catch((e) => console.error("Base Pen: earlier versions", e)).then(() => answer(go)); line = p.catch(() => {}); return p; }
async function follow() {
  while (owed.length) {
    const [from, to] = owed[0]; try {
      await sure(from, (s) => { for (const q of [IDBKeyRange.only(from), IDBKeyRange.bound(from + "/", from + "0", false, true)]) { const r = s.index("path").openCursor(q); r.onsuccess = () => { const c = r.result; if (!c) return; const v = c.value as Kept; try { c.delete(); s.add({ ...v, path: to + v.path.slice(from.length) } satisfies Kept, [Date.now(), v.t, seq++]); /* as the newest: of a deleted notebook with that name the versions go first */ } catch (e) { console.error("Base Pen: earlier versions", e); s.transaction.abort(); return; } c.continue(); }; } });
    } catch (e) { console.error("Base Pen: earlier versions of " + from, e); return; }
    owed.shift(); for (const [p, t] of [...last]) if (p === from || p.startsWith(from + "/")) { last.delete(p); last.set(to + p.slice(from.length), t); }
  }
}
/** A notebook, or a folder with notebooks in it, has another name: its versions go along. */
export function renamed(from: string, to: string) { line = line.then(() => { owed.push([from, to]); }); return next(async () => {}); }
/** The key of a version says where it stands and when it was kept, so that which to keep needs no version read. Those from before have a number, and count as oldest. */
let seq = 0; const when = (k: IDBValidKey) => (Array.isArray(k) ? (k[1] as number) : 0);
/** Which go, of the keys from oldest to newest: all but the six newest, the last of each hour today and the last of each of the last seven days. */
function old(keys: IDBValidKey[], now: number) {
  const today = new Date(now).toDateString(), seen = new Set<string>(); return [...keys].reverse().filter((k, i) => { const t = when(k), day = new Date(t).toDateString(), by = day === today ? "h" + new Date(t).getHours() : now - t < 7 * 864e5 ? day : "", had = !by || seen.has(by); seen.add(by); return i >= MOST && had; });
}
/** Every ten minutes of work one version stays. now: at once. It fails when nothing was kept. Only the newest one is read, for each can be many megabytes. */
export async function keep(path: string, text: string, now = false) {
  const t = Date.now(); if (!now && text.length < 200) return; return next(async () => {
    if (!now && t - (last.get(path) ?? 0) < EVERY) return;
    await sure(path, (s) => { const r = s.index("path").getAllKeys(IDBKeyRange.only(path)); r.onsuccess = () => { const had = r.result, put = () => { const key = [t, t, seq++]; for (const k of old([...had, key], t)) s.delete(k); s.add({ path, t, text } satisfies Kept, key); }; if (!had.length) { put(); return; } const n = s.get(had[had.length - 1]); n.onsuccess = () => { if ((n.result as Kept | undefined)?.text !== text) put(); }; }; });
    last.set(path, t);
  });
}
/** When each version was kept, the newest first. They are read one by one, so that never all of them are in memory. */
export const kept = (path: string) => next(async () => { const d = await open(); return new Promise<{ k: IDBValidKey; t: number }[]>((ok, no) => { const l: { k: IDBValidKey; t: number }[] = [], r = d.transaction("v").objectStore("v").index("path").openCursor(IDBKeyRange.only(path)); r.onerror = () => no(r.error); r.onsuccess = () => { const c = r.result; if (!c) { ok(l.reverse()); return; } l.push({ k: c.primaryKey, t: (c.value as Kept).t }); c.continue(); }; }); });
export const version = (k: IDBValidKey) => next(async () => { const d = await open(); return new Promise<string | null>((ok, no) => { const r = d.transaction("v").objectStore("v").get(k); r.onerror = () => no(r.error); r.onsuccess = () => ok((r.result as Kept | undefined)?.text ?? null); }); });
/** All of them with their text, for the tests. */
export async function versions(path: string): Promise<{ t: number; text: string }[]> { return Promise.all((await kept(path)).map(async ({ k, t }) => ({ t, text: (await version(k)) ?? "" }))); }
export const joined = (a: string, b: string) => write(merge(read(a), read(b)));
