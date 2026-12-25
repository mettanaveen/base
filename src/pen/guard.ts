import { Notice, type TFile, type Vault, moment } from "obsidian";
import { hash } from "../diff";
import { DAY, LONG, type Place, keep, akin, holds, joined, mend, part, news, safely, torn } from "./keep";
import { read } from "./ink";

// iPadOS can end the app in the middle of a save, and then half of a notebook is there, or nothing. So what is going to be written is put down first, on this device:
// the whole notebook once, and before each save only what is different now. Each has two places, so that a new one never goes over the only good one.
interface Now { id: string; at: "a" | "b"; base: string; n: number; text: string }
/** What a save is about to write. from, to: what stays of the whole one at both ends. was: how the file looked before. fresh: the file is only now being made. */
interface Save { id: string; n: number; from: number; to: number; mid: string; long: number; was: string; fresh?: boolean }
const all = new WeakMap<Vault, Map<string, Now>>(), lines = new WeakMap<Vault, Promise<unknown>>(), BIG = 65536, SLOTS = ["ok", "n0", "n1", "a", "b"];
const mine = (v: Vault) => { let m = all.get(v); if (!m) all.set(v, (m = new Map())); return m; }, name = (dir: Place, path: string, k: string) => `${dir.dir}/save-${hash(path)}-${dir.own}.${k}.txt`;
/** Which names of ours this session uses for a notebook. What an earlier session put down there and nobody could use yet (a full disk) stays, and the next names are taken. */
const names = new WeakMap<Vault, Map<string, string>>(), using = (v: Vault) => { let m = names.get(v); if (!m) names.set(v, (m = new Map())); return m; }, SETS = ["", ..."23456789"].map((n) => (n ? "_" + n : "")), ours = (k: string, dir: Place) => SETS.some((n) => k.endsWith(`-${dir.own}${n}`));
const set = (v: Vault, dir: Place, path: string): Place => ({ ...dir, own: using(v).get(path) ?? dir.own });
async function choose(v: Vault, dir: Place, path: string) {
  if (using(v).has(path)) return; const a = v.adapter, here = (await a.exists(dir.dir)) ? (await a.list(dir.dir)).files : []; const free = SETS.find((n) => !here.some((x) => x.includes(`/save-${hash(path)}-${dir.own}${n}.`))); if (free === undefined) throw new Error("Too much is put down already"); using(v).set(path, dir.own + free);
}
const next = <T>(v: Vault, go: () => Promise<T>): Promise<T> => { const p = (lines.get(v) ?? Promise.resolve()).then(go); lines.set(v, p.catch(() => {})); return p; };
/** Enough to tell whether it is the same text, without looking at every letter of many megabytes. */
const like = (t: string) => { let h = 7; const step = Math.max(1, Math.floor(t.length / 200000)); for (let i = 0; i < t.length; i += step) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; return `${t.length} ${h} ${hash(t.slice(-2000))}`; };
const ends = (a: string, b: string) => {
  const m = Math.min(a.length, b.length), S = 4096; let i = 0, j = 0; while (i + S <= m && a.slice(i, i + S) === b.slice(i, i + S)) i += S; while (i < m && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  while (j + S <= m - i && a.slice(a.length - j - S, a.length - j) === b.slice(b.length - j - S, b.length - j)) j += S; while (j < m - i && a.charCodeAt(a.length - 1 - j) === b.charCodeAt(b.length - 1 - j)) j++; return [i, j];
};
const put = async (v: Vault, at: string, text: string) => { await v.adapter.write(at, text); if ((await v.adapter.stat(at))?.size !== new Blob([text]).size) throw new Error("There is no room for it"); };
const drop = async (v: Vault, dir: Place, path: string, ks = SLOTS) => { const a = v.adapter; for (const k of ks) { const at = name(dir, path, k); if (await a.exists(at)) await a.remove(at); } };

/** Before `text` is written over `was`. False when it could not be put down; when it takes too long, saving goes on. */
export function before(v: Vault, place: Place, path: string, was: string, text: string, fresh = false): Promise<boolean> {
  const p = next(v, async () => {
    await choose(v, place, path); const dir = set(v, place, path), m = mine(v), a = v.adapter; let s = m.get(path); if (s && !(await a.exists(name(dir, path, s.at)))) { m.delete(path); s = undefined; } const whole = async (base: string) => { const at = s?.at === "a" ? "b" : "a", id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); await a.mkdir(dir.dir); await put(v, name(dir, path, at), `${path}\n${id}\n${base}`); s = { id, at, base, n: s?.n ?? 0, text: "" }; };
    const first = !s, old = s?.id; if (!s) { await drop(v, dir, path); await whole(torn(was) ? text : was); } let [from, to] = ends(s!.base, text), mid = text.slice(from, text.length - to); if (mid.length > Math.max(BIG, s!.base.length / 4) && s!.base !== text) { await whole(text); [from, to, mid] = [text.length, 0, ""]; }
    const n = s!.n + 1; await put(v, name(dir, path, "n" + (n % 2)), `${path}\n${JSON.stringify({ id: s!.id, n, from, to, mid, long: text.length, was: like(was), ...(fresh ? { fresh } : {}) } satisfies Save)}`); m.set(path, { ...s!, n, text }); // only now: what failed is written in the same place again, and the good one stays
    if (!first && old !== s!.id) await drop(v, dir, path, [s!.at === "a" ? "b" : "a", "n" + ((n + 1) % 2)]);
    return true;
  }).catch((e) => { console.error("Base Desk: before a save", path, e); return false; });
  return Promise.race([p, new Promise<boolean>((r) => window.setTimeout(() => r(true), 3000))]);
}
/** This text was read back from the file, so it is there. What is missing in the file later was taken out on purpose, and does not come back. */
export const landed = (v: Vault, place: Place, path: string, text: string) => next(v, async () => { const s = mine(v).get(path); if (s?.text === text) await put(v, name(set(v, place, path), path, "ok"), `${path}\n${s.id} ${s.n}`); }).catch((e) => console.error("Base Desk: after a save", path, e));
/** The file is whole, and closed or under another name: nothing needs to be put down any more. */
export const done = (v: Vault, dir: Place, path: string) => next(v, async () => { mine(v).delete(path); if (!using(v).has(path)) return; await drop(v, set(v, dir, path), path); using(v).delete(path); }).catch((e) => console.error("Base Desk: after a save", path, e));

/** The notebook has another name. Its file may be cut off just now, so what is put down goes along. */
export const moved = (v: Vault, place: Place, from: string, to: string) => next(v, async () => {
  const a = v.adapter, m = mine(v), s = m.get(from), u = using(v), own = u.get(from); m.delete(to); u.delete(to);
  for (const n of SETS) await drop(v, { ...place, own: place.own + n }, to); // of one that was here before under this name: none of it may be taken for this one
  for (const n of SETS) { const dir = { ...place, own: place.own + n }; for (const k of [...SLOTS].reverse()) { const at = name(dir, from, k); if (!(await a.exists(at))) continue; const t = await a.read(at); if (t.startsWith(from + "\n")) await put(v, name(dir, to, k), to + t.slice(from.length)); }
  await drop(v, dir, from); }
  if (s) { m.delete(from); m.set(to, s); } if (own) { u.delete(from); u.set(to, own); }
}).catch((e) => console.error("Base Desk: before a save", from, to, e));

/** The notebook was deleted: what was put down for it goes too. Not at once, for the sync may delete a file and make it again, and not while the last save had not landed. */
export const deleted = (v: Vault, place: Place, path: string) => void window.setTimeout(() => void next(v, async () => {
  const a = v.adapter; if (await a.exists(path)) return;
  for (const n of SETS) {
    const dir = { ...place, own: place.own + n }, get = async (k: string) => ((await a.exists(name(dir, path, k))) ? a.read(name(dir, path, k)) : ""); let last: Save | undefined;
    for (const k of ["n0", "n1"]) { const t = await get(k); try { const s = JSON.parse(t.slice(t.indexOf("\n") + 1)) as Save; if (!last || s.n > last.n) last = s; } catch { /* none, or cut off itself */ } }
    if (!last || (await get("ok")).split("\n")[1] !== `${last.id} ${last.n}`) continue;
    await drop(v, dir, path); if (using(v).get(path) === dir.own) { using(v).delete(path); mine(v).delete(path); }
  }
}).catch((e) => console.error("Base Desk: a deleted notebook", path, e)), 5000);

/** At the start, and before a notebook opens: one that was cut off when the app ended gets what was being written. */
export const recover = (v: Vault, dir: Place, only?: string) => next(v, async () => {
  const a = v.adapter; if (only && mine(v).has(only)) return; if (!(await a.exists(dir.dir))) return;
  const here = (await a.list(dir.dir)).files, ks = [...new Set(here.map((x) => /(?:^|\/)save-(\w+-\w+)\.(?:ok|n0|n1|a|b)\.txt$/.exec(x)?.[1]).filter((x): x is string => !!x && (!only || x.startsWith(hash(only) + "-"))))], at = new Map<string, number>(); for (const x of ks) at.set(x, Math.max(0, ...(await Promise.all(here.filter((f) => f.includes(`save-${x}.`)).map(async (f) => (await a.stat(f))?.mtime ?? 0)))));
  ks.sort((x, y) => at.get(y)! - at.get(x)! || +ours(y, dir) - +ours(x, dir)); // the newest first, whichever device put it down: an older one would leave out what was written since
  for (const k of ks) try { await one(v, dir, k, here.filter((x) => x.includes(`save-${k}.`))); } catch (e) { console.error("Base Desk: a notebook that was cut off", k, e); }
});
async function one(v: Vault, dir: Place, k: string, files: string[]) {
  const a = v.adapter, age = Date.now() - Math.max(0, ...(await Promise.all(files.map(async (x) => (await a.stat(x))?.mtime ?? 0)))); let other = !ours(k, dir); if (other && age < DAY) return; other = other && age < LONG;
  const file = (x: string) => `${dir.dir}/save-${k}.${x}.txt`, gone = async () => { if (!other) for (const x of SLOTS) if (await a.exists(file(x))) await a.remove(file(x)); }, get = async (x: string) => { const at = file(x); return (await a.exists(at)) ? await a.read(at) : null; }, raws = (await Promise.all([get("n0"), get("n1")])).filter((x): x is string => x !== null), wholes: { path: string; id: string; text: string; t: number }[] = []; if (!raws.length && (await get("a")) === null && (await get("b")) === null) { await gone(); return; }
  for (const x of ["a", "b"]) { const t = await get(x), m = t && /^([^\n]*)\n([^\n]*)\n/.exec(t); if (m) { const text = t.slice(m[0].length); if (!torn(text)) wholes.push({ path: m[1], id: m[2], text, t: (await a.stat(file(x)))?.mtime ?? 0 }); } }
  const saves = raws.flatMap((x) => { try { return [JSON.parse(x.slice(x.indexOf("\n") + 1)) as Save]; } catch { return []; /* cut off itself: the one before counts */ } }).sort((x, y) => y.n - x.n), s = saves.find((x) => wholes.some((w) => w.id === x.id)) ?? null;
  const base = wholes.find((x) => x.id === s?.id) ?? wholes.sort((x, y) => y.t - x.t)[0], path = base?.path ?? raws[0]?.split("\n")[0] ?? ""; if (path && mine(v).has(path)) return; if (!base) { if (![...mine(v).keys()].some((p) => k.startsWith(hash(p) + "-"))) await gone(); return; } // cut off itself: the notebook was not touched yet
  let text = base.text, good = false; if (s && s.id === base.id) { const t = base.text.slice(0, s.from) + s.mid + (s.to ? base.text.slice(-s.to) : ""); if (t.length === s.long && !torn(t)) { text = t; good = true; } }
  const f = v.getFileByPath(path); if (!f) { if (other) return; if (good && s!.fresh && !(await a.exists(path)) && v.getFolderByPath(path.split("/").slice(0, -1).join("/") || "/")) await v.create(path, text); else if (Date.now() - base.t < 14 * 864e5) return; await gone(); return; }
  const now = await v.read(f), cut = torn, was = !!s && (await get("ok"))?.split("\n")[1] === `${s.id} ${s.n}`; // was: the last save had landed
  if (other && !cut(now)) return; // another device's copy is only for a notebook that is cut off here
  if (cut(now)) {
    if (now.trim() && !part(now, text) && news(now, text, base.text)) { let to = "", n = 1; do to = `${path.slice(0, -8)} (damaged ${moment().format("YYYY-MM-DD HHmm")}${n > 1 ? " " + n : ""}).txt`; while (n++ && (await a.exists(to))); await v.create(to, now); new Notice(`The cut-off file of "${f.basename}" is kept as "${to}".`, 0); }
    if (!(await mend(v, f, cut, () => text))) return; new Notice(`"${f.basename}" was cut off when the app was closed. It is back as it was on ${moment(base.t).format("D MMM YYYY")}${good ? ", with what was written last" : ""}.`, 9000); }
  else if (now === text) { /* it was saved */ }
  else if (good && !was && like(now) === s!.was) { await v.process(f, (t) => (t === now ? text : t)); if ((await v.read(f)) !== text) { if (!(await mend(v, f, cut, () => text))) return; } } // it ended just before that save
  else { // Another device wrote it since. When our last save had not landed and nothing of ours is in there, it was opened there while it was cut off, as an empty one. Else lines were erased on purpose: ours is an earlier version.
    const is = read(now), our = read(text);if (!holds(is, our)) { const blank = !was && !akin(is, our) && !(is.pdf && our.pdf && is.pdf !== our.pdf) && f.stat.ctime <= base.t + 1000; if (blank) await safely(v, f, (t) => joined(t, text)); else { await keep(path, text, true); if (!was) new Notice(`Not all that was written last in "${f.basename}" on this device is in it now. It is kept: open the notebook, More, This notebook, Earlier versions.`, 0); } }
  }
  await gone();
}
