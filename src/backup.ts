import { Notice, TFile, moment } from "obsidian";
import type BaseDesk from "./main";
import { putBack, unzip, whole } from "./bring";
import { torn } from "./pen/keep";

// Once a week all handwriting goes into one dated zip among the files, so that it reaches the other devices like everything else.
const NAME = /^Handwriting (\d{4}-\d\d-\d\d)(?: (\d+))?\.zip$/, KEEP = 4, DAYS = 7, LATE = 3, MARK = "Base Desk handwriting", OPEN = "base-desk-weekly", TOLD = "base-desk-weekly-told", TRIES = "base-desk-weekly-tries", STOP = "base-desk-weekly-stopped", LEFT = "base-desk-weekly-left-out", SOON = "base-desk-weekly-soon", SAME = "base-desk-weekly-same", HOLD = "base-desk-weekly-holds", OWN = "base-desk-weekly-own", enc = new TextEncoder();
export const backups = (p: BaseDesk) => p.store.root() + "/Backups";

/** Some names for a message. */
export const few = (names: string[]) => names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");
/** The day this device stopped trying, because two tries never ended. `again` lets it start afresh. */
export const stopped = (p: BaseDesk) => p.app.loadLocalStorage(STOP) as string | null;
export const again = (p: BaseDesk) => { for (const k of [TRIES, STOP]) p.app.saveLocalStorage(k, null); };

// Files that hold ink are known by their names, wherever they are: the folder in the settings may have been another one when they were made. The sync puts " (conflict …)" before the last ending.
const BOOK = /\.(basepen|excalidraw|finetemplate)$|\.(notebook|page|ink|practice|note|excalidraw)( \([^/]*)?\.md$|(^|\/)pages\/[a-z0-9]{6,12}\/[^/]+\.md$|(^|\/)(p\d+|_meta)\.[a-z0-9]{6,12}( \([^/]*)?\.md$/i;
/** Sheets, as `Store.ink`, the sheet of a day and the sheets of a meeting name them, also with more behind it. */
const SHEET = /(^|\/)(\d{4}-\d\d-\d\d (\d{6}|scratch)|\d[\d.]{9,} page \d+)(?!\w)[^/]*\.svg$/i, BESIDE = /(^|\/)(Kept with PDFs\/.*|Side notes\/[^/]*)\.md$/;
const isInk = (p: BaseDesk, path: string) => BOOK.test(path) || SHEET.test(path) || path.startsWith(p.store.root() + "/Ink/");
/** A note that shows a sheet, a notebook or a drawing, also one that is not here yet. */
const shows = (p: BaseDesk, f: TFile) => (p.app.metadataCache.getFileCache(f)?.embeds ?? []).some((e) => { const l = e.link.split(/[#|]/)[0]; if (!/\.(svg|basepen|excalidraw|notebook|page|ink|practice|note)(\.md)?$/i.test(l)) return false; const at = p.store.resolve(l, f.path)?.path ?? (/\.(svg|basepen|md)$/i.test(l) ? l : l + ".md"); return isInk(p, at); });
/** Notebooks of both pens with their parts, drawings, handwritten notes, notes that show handwriting, and what is written beside other pages. Not the PDFs, pictures and recordings: writing never changes them. */
export function written(p: BaseDesk, f: TFile) {
  if (isInk(p, f.path)) return true; if (f.extension !== "md") return false; if (p.store.kept(f.path) || BESIDE.test(f.path)) return true;
  const m = p.store.fm(f); return !!m["excalidraw-plugin"] || m.goodobsidian === true || m.inkedmark === true || !!m.ink || shows(p, f);
}
/** All of it, with the sheets that were moved or renamed: the note they belong to still knows them. */
export function handwriting(p: BaseDesk): TFile[] {
  const all = new Set(p.app.vault.getFiles().filter((f) => written(p, f))); for (const f of [...all]) if (f.extension === "md") { const to = p.store.fm(f).ink, i = to ? p.store.resolve(to, f.path) : null; if (i) all.add(i); } return [...all];
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b: Uint8Array, c: number) => { for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return c; };
/** Packs one file after the other. `rest` is waited for between small pieces, so that nothing long happens while someone writes. */
export async function zip(files: { path: string; at: number; get: () => Promise<ArrayBuffer | null> }[], rest: () => Promise<void> = async () => {}): Promise<Blob> {
  if (files.length > 65000) throw new Error("There are too many files for one zip.");
  const out: BlobPart[] = [], list: BlobPart[] = []; let at = 0, size = 0, n = 0;
  for (const f of files) {
    await rest(); const got = await f.get(); if (!got) continue; const raw = new Uint8Array(got), name = enc.encode(f.path); let sum = -1; for (let i = 0; i < raw.length; i += 1 << 20) { if (i) await rest(); sum = crc(raw.subarray(i, i + (1 << 20)), sum); }
    let body = raw, how = 0; if (typeof CompressionStream !== "undefined") try { const small = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw" as CompressionFormat))).arrayBuffer()); if (small.length < raw.length) { body = small; how = 8; } } catch { /* an older iPad: it goes in as it is */ }
    const d = moment(Math.max(f.at, Date.UTC(1980, 0, 2))), h = new DataView(new ArrayBuffer(26)); // what both headers share: version, UTF-8 names, method, time, day, sum, sizes, length of the name
    [20, 0x800, how, (d.hour() << 11) | (d.minute() << 5) | (d.second() >> 1), ((d.year() - 1980) << 9) | ((d.month() + 1) << 5) | d.date()].forEach((v, i) => h.setUint16(i * 2, v, true)); h.setUint32(10, ~sum >>> 0, true); h.setUint32(14, body.length, true); h.setUint32(18, raw.length, true); h.setUint16(22, name.length, true);
    out.push(new Uint8Array([80, 75, 3, 4]), h.buffer, name, body as BufferSource);
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true); list.push(new Uint8Array([80, 75, 1, 2, 20, 0]), h.buffer, tail.buffer, name); at += 30 + name.length + body.length; size += 46 + name.length; n++;
    if (at > 600e6) throw new Error("There is more handwriting than fits in one file. Copy the vault folder on a computer instead");
  }
  const end = new DataView(new ArrayBuffer(22)), mark = enc.encode(MARK); end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, size, true); end.setUint32(16, at, true); end.setUint16(20, mark.length, true);
  return new Blob([...out, ...list, end.buffer, mark], { type: "application/zip" });
}

/** The backups that are here, the newest first. A second one of the same day has a number behind the day. */
export const made = (p: BaseDesk): { f: TFile; day: string }[] => (p.app.vault.getFolderByPath(backups(p))?.children ?? []).flatMap((f) => { const m = f instanceof TFile ? NAME.exec(f.name) : null; return m && moment(m[1], "YYYY-MM-DD", true).isValid() ? [{ f: f as TFile, day: m[1], n: +(m[2] ?? 1) }] : []; }).sort((a, b) => b.day.localeCompare(a.day) || b.n - a.n);

/** What the last backup holds by name and size. Nothing when it cannot be read: then a new one is due. */
export async function held(p: BaseDesk, f: TFile): Promise<Map<string, number>> { try { const z = await unzip(await p.app.vault.readBinary(f)); return new Map(z.names.map((n) => [n, z.about(n).size])); } catch (e) { console.error("Base Desk: last weekly backup", f.path, e); return new Map(); } }
/** One number for these files and these backups, so that nothing is read again as long as nothing changed. */
const same = (zips: Zip[], files: TFile[]) => crc(enc.encode([...zips.map((z) => z.f.path + "|" + z.key), ...files.map((f) => `${f.path}|${f.stat.size}|${f.stat.mtime}`).sort()].join("\n")), -1);

/** A backup, and what this device found in it. `ok`: every file in it is whole. `has`: one number for each name, with one for what is in the file. That one is odd when the file was in this vault at some time. `cut`: those of which it holds only a piece, because the file itself was cut off by then. */
interface Zip { f: TFile; day: string; key: string; ok: boolean; has: Map<number, number>; cut: Set<number> }
const nameOf = (path: string) => ~crc(enc.encode(path.normalize("NFC")), -1) >>> 0, inkOf = (sum: number, size: number) => ((sum ^ Math.imul(size, 0x9e3779b1)) & ~1) >>> 0;
const inside = (z: { names: string[]; about: (n: string) => { size: number; sum: number } }) => new Map(z.names.map((n) => { const a = z.about(n); return [nameOf(n), inkOf(a.sum, a.size)]; }));
/** What a backup holds, or null when something in it is not whole. */
async function look(data: ArrayBuffer, rest: () => Promise<void> = async () => {}) {
  let z: Awaited<ReturnType<typeof peek>>; try { z = await peek(data); if (z.lost > 0) return null; } catch { return null; }
  const old = typeof DecompressionStream === "undefined"; // an older iPad cannot open what is packed: there the names have to do
  const cut = new Set<number>(); for (const n of z.names) {
    await rest(); const got = await z.get(n); if (got) { if (!got.byteLength || (n.endsWith(".basepen") && torn(new TextDecoder().decode(got)))) cut.add(nameOf(n)); continue; }
    try { if (!old || z.about(n).name !== n) return null; } catch { return null; }
  } return { has: inside(z), cut };
}
const sound = async (data: ArrayBuffer) => !!(await look(data));
/** What was found is kept on this device, so that each backup is read once and not every few hours. It is read again when its size or time changes. */
type Kept = Record<string, [key: string, ok: 0 | 1, has: string, cut?: number[]]>;
const keyOf = (f: TFile) => `${f.stat.size}|${f.stat.mtime}`;
const known = (p: BaseDesk, all: { f: TFile; day: string }[]) => {
  const had = (p.app.loadLocalStorage(HOLD) as Kept | null) ?? {};
  return all.map(({ f, day }): Zip | { f: TFile; day: string; key: null } => { const k = had[f.path]; if (!k || k[0] !== keyOf(f) || !k[3]) return { f, day, key: null }; const n = new Uint32Array(Uint8Array.from(atob(k[2]), (c) => c.charCodeAt(0)).buffer), has: Zip["has"] = new Map(); for (let i = 0; i < n.length; i += 2) has.set(n[i], n[i + 1]); return { f, day, key: k[0], ok: !!k[1], has, cut: new Set(k[3]) }; });
};
const keep = (p: BaseDesk, zips: Zip[]) => {
  const all: Kept = {}; for (const z of zips) if (z.key) { let t = ""; for (const b of new Uint8Array(Uint32Array.from([...z.has].flat()).buffer)) t += String.fromCharCode(b); all[z.f.path] = [z.key, z.ok ? 1 : 0, btoa(t), [...z.cut]]; }
  try { p.app.saveLocalStorage(HOLD, all); } catch (e) { console.error("Base Desk: weekly backup", e); } // no room: they are read again next time
};
/** Notes in each backup which of its files are here now. True when that was new. */
const mark = (zips: Zip[], here: Set<number>) => { let news = false; for (const z of zips) for (const [n, v] of z.has) if (!(v & 1) && here.has(n)) { z.has.set(n, v | 1); news = true; } return news; };
const today = (p: BaseDesk) => new Set(p.app.vault.getFiles().map((f) => nameOf(f.path)));

/** Is a new one due? "read" means: only the files themselves can tell. */
function due(p: BaseDesk, zips: Zip[], files: TFile[], day: string): boolean | "read" {
  const age = (d: string) => moment(day).diff(moment(d), "days"), own = p.app.loadLocalStorage(OWN) as string | null, since = own && own <= day ? age(own) : Infinity; if (!since) return false;
  if (zips.some((z) => !z.ok && age(z.day) < LATE)) return false; // it may still be arriving
  const good = zips.filter((z) => z.ok), week = good.filter((z) => age(z.day) < DAYS), before = (z: Zip, f: TFile) => f.stat.mtime < moment(z.day).valueOf();
  // Another device was first this week. That is enough, unless something was here before that and it does not have it.
  if (week.length) return since >= DAYS && files.some((f) => before(week[0], f) && !week.some((z) => z.has.has(nameOf(f.path))));
  if (!good.length || p.app.loadLocalStorage(LEFT) || files.some((f) => !before(good[0], f) || !good.some((z) => z.has.has(nameOf(f.path))))) return true;
  return p.app.loadLocalStorage(SAME) === same(zips, files) ? false : "read";
}
/** Makes one when the last is a week old and something was written since, or came late from another device. Also when the last came from a device that does not have all that is here. Older ones go only after the new one was read back whole. */
export async function weekly(p: BaseDesk, rest: () => Promise<void> = async () => {}): Promise<boolean> {
  const { vault } = p.app, day = moment().format("YYYY-MM-DD"), count = (n: number) => p.app.saveLocalStorage(TRIES, n); let tries = (p.app.loadLocalStorage(TRIES) as number | null) ?? 0, half = p.app.loadLocalStorage(OPEN) as string | null;
  // Obsidian was closed in the middle of the last one. It goes, unless it is whole: written to the end, or put there by another device.
  const settle = async () => { const f = vault.getFileByPath(half!); if (f) { count(tries + 1); let ok: boolean; try { ok = await sound(await vault.readBinary(f)); } finally { count(tries); } if (!ok) { await vault.delete(f); p.app.saveLocalStorage(OWN, null); } } half = null; p.app.saveLocalStorage(OPEN, null); };
  if (half && tries < 3) await settle();
  const all = () => known(p, made(p).filter((x) => x.day <= day && x.f.path !== half)); let zips = all();
  /** With what an older backup has and is still here, also when it does not look like handwriting any more. */
  const now = () => { const ink = new Set(handwriting(p)), had = new Set(zips.flatMap((z) => (z.key ? [...z.has.keys()] : []))); if (had.size) for (const f of vault.getFiles()) if (had.has(nameOf(f.path))) ink.add(f); return [...ink]; };
  let files = now(); if (!files.length) return false; const read = (x: typeof zips): x is Zip[] => x.every((z) => z.key !== null);
  if (read(zips)) { if (mark(zips, today(p))) keep(p, zips); if (!due(p, zips, files, day)) return false; }
  // A try counts from the start of the packing until it ends, well or not, but not while it waits for the pen. One that never ends had perhaps too little memory.
  if (tries >= 2) {
    const since = stopped(p); if (!since) { p.app.saveLocalStorage(STOP, day); new Notice("The weekly backup of your handwriting was cut off twice on this device, perhaps because there is too little memory. It is tried again in four weeks. To try now, turn it off and on in All tools, Backup.", 0); return false; }
    if (Math.abs(moment(day).diff(moment(since), "days")) < 28) return false; again(p); tries = 1; if (half) { await settle(); zips = all(); }
  }
  const wait = async () => { count(tries); await rest(); count(tries + 1); };
  count(tries + 1); try {
    // One after the other, so that only one is in the memory at a time.
    const seen: Zip[] = []; for (const z of zips) seen.push(z.key !== null ? z : await meet(p, z.f, z.day, wait)); mark(seen, today(p)); keep(p, seen); zips = seen; files = now();
    const is = due(p, seen, files, day); if (!is) return false; if (is === "read" && !(await changed(p, seen, files, wait))) { p.app.saveLocalStorage(SAME, same(seen, files)); return false; }
    return await make(p, files, day, seen, wait);
  } finally { again(p); }
}
/** Reads one backup. One that cannot be read now is not whole now, and is tried again next time. */
async function meet(p: BaseDesk, f: TFile, day: string, rest: () => Promise<void>): Promise<Zip> {
  const key = keyOf(f); await rest(); let data: ArrayBuffer; try { data = await p.app.vault.readBinary(f); } catch (e) { console.error("Base Desk: weekly backup", f.path, e); return { f, day, key: "", ok: false, has: new Map(), cut: new Set() }; }
  const has = await look(data, rest); return { f, day, key, ok: !!has, has: has?.has ?? new Map(), cut: has?.cut ?? new Set() };
}
/** Is one of these files different in the last backup that has it? The time and the size of a file do not always tell. */
async function changed(p: BaseDesk, zips: Zip[], files: TFile[], rest: () => Promise<void>) {
  for (const f of files) {
    const n = nameOf(f.path), had = zips.find((z) => z.ok && z.has.has(n))?.has.get(n); if (had === undefined) return true;
    await rest(); let raw: Uint8Array; try { raw = new Uint8Array(await p.app.vault.readBinary(f)); } catch (e) { console.error("Base Desk: weekly backup", f.path, e); continue; } if (inkOf(~crc(raw, -1) >>> 0, raw.length) !== (had & ~1) >>> 0) return true;
  }
  return false;
}
/** The older ones go: all but the last four whole ones, and twice as many while something could not be read. One stays longer when it is the last that has a file, or has it whole, which is still here, or which was never here and may be on another device. */
async function tidy(p: BaseDesk, zips: Zip[], day: string, most: number) {
  const { vault } = p.app, here = today(p), gone = new Set<number>(), had = new Set<number>(), good = new Set<number>(); mark(zips, here); for (const z of zips) for (const [n, v] of z.has) if (v & 1 && !here.has(n)) gone.add(n);
  let n = 0; const drop = new Set<Zip>(), left = (z: Zip) => vault.getFileByPath(z.f.path) === z.f && keyOf(z.f) === z.key; // not one that the sync changes at this moment
  for (const z of zips) {
    if (!z.ok) { if (n < KEEP || moment(day).diff(moment(z.day), "days") < KEEP * DAYS || !left(z)) continue; try { if (await sound(await vault.readBinary(z.f))) { z.key = ""; continue; } } catch { continue; } } // a broken one counts for nothing, and has four weeks to arrive whole
    else if (!left(z)) continue; else if (n < most || [...z.has.keys()].some((x) => !gone.has(x) && (!had.has(x) || (!z.cut.has(x) && !good.has(x))))) { n++; for (const x of z.has.keys()) { had.add(x); if (!z.cut.has(x)) good.add(x); } continue; }
    try { await vault.delete(z.f); drop.add(z); } catch (e) { console.error("Base Desk: weekly backup", z.f.path, e); }
  }
  keep(p, zips.filter((z) => !drop.has(z)));
}
async function make(p: BaseDesk, files: TFile[], day: string, zips: Zip[], rest: () => Promise<void>): Promise<boolean> {
  const { vault } = p.app, out: string[] = [], first = `${backups(p)}/Handwriting ${day}`, ours = () => made(p).filter((x) => x.day === day).length, was = ours();
  const get = async (f: TFile) => { if (!vault.getFileByPath(f.path)) return null; try { return await vault.readBinary(f); } catch (e) { console.error("Base Desk: weekly backup", f.path, e); if (vault.getFileByPath(f.path)) out.push(f.path); return null; } }; // perhaps the sync has listed it, and it is not here yet
  const all = await (await zip(files.map((f) => ({ path: f.path, at: f.stat.mtime, get: () => get(f) })), rest)).arrayBuffer(); if (out.length === files.length) throw new Error("none of the files could be read"); await rest();
  await p.store.folder(backups(p)); if (ours() > was) return false; // one came from another device meanwhile
  let path = first + ".zip"; for (let i = 2; await vault.adapter.exists(path); i++) path = `${first} ${i}.zip`;
  p.app.saveLocalStorage(OPEN, path);
  try { await whole(p, path, all); } catch (e) { if (!(await vault.adapter.exists(path))) p.app.saveLocalStorage(OPEN, null); throw e; } // what is there now is looked at next time
  p.app.saveLocalStorage(LEFT, out.length ? "1" : null); p.app.saveLocalStorage(OWN, day); p.app.saveLocalStorage(OPEN, null);
  if (out.length) new Notice(`The weekly backup is made, but without what could not be read: ${few(out)}. Older backups are kept until it is in one again.`, 12000); // they may hold the last copy
  const f = vault.getFileByPath(path); const is = f && await look(all, rest); if (f && is) await tidy(p, [{ f, day, key: keyOf(f), ok: true, ...is }, ...zips], day, out.length ? 2 * KEEP : KEEP);
  return true;
}

/** Something to wait for that lasts as long as someone writes: a moment when nobody does. It fails when `gone` says so. */
export function quiet(gone: () => boolean, on: (type: "pointerdown" | "pointerup" | "pointercancel", f: () => void) => void) {
  let down = false, at = 0; for (const [t, d] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]] as const) on(t, () => { down = d; at = Date.now(); });
  return async () => { await sleep(0); while (!gone() && (down ? Date.now() - at < 60000 : Date.now() - at < 5000)) await sleep(1000); if (gone()) throw new Error("Base Desk was closed"); };
}
/** Looks a while after the start, when the sync had its turn, and again every few hours. Sooner where Obsidian was closed before the last look. Never while someone writes. */
export function watch(p: BaseDesk) {
  let busy = false; const rest = quiet(() => p.gone, (t, f) => p.registerDomEvent(document, t, f, { capture: true, passive: true }));
  const go = async () => {
    p.app.saveLocalStorage(SOON, null); if (busy || p.gone || !p.settings.weekly) return; busy = true;
    try { await rest(); await weekly(p, rest); }
    catch (e) { console.error("Base Desk: weekly backup", e); const day = moment().format("YYYY-MM-DD"); if (!p.gone && p.app.loadLocalStorage(TOLD) !== day) { p.app.saveLocalStorage(TOLD, day); new Notice(`The weekly backup of your handwriting was not made: ${(e as Error).message}. It is tried again later.`, 9000); } }
    finally { busy = false; }
  };
  const soon = p.app.loadLocalStorage(SOON); p.app.saveLocalStorage(SOON, "1"); const first = window.setTimeout(() => void go(), (soon ? 2 : 10) * 60e3); p.register(() => window.clearTimeout(first)); p.registerInterval(window.setInterval(() => void go(), 3 * 36e5));
}

/** A handwriting zip and its files, one by one: null for one that is damaged. */
export async function peek(data: ArrayBuffer) {
  const end = new TextDecoder().decode(data.slice(-MARK.length)); if (end !== MARK) throw new Error("This is not a Base Desk backup.");
  const z = await unzip(data, 4e9); if (!z.names.length) throw new Error("The list of files in this backup is damaged, so nothing can be brought back from it. Try another one.");
  return { names: z.names, lost: z.count - z.names.length, about: z.about, get: async (n: string) => { try { const a = z.about(n); if (a.name !== n) return null; const got = await z.bytes(n); return got && got.byteLength === a.size && ~crc(new Uint8Array(got), -1) >>> 0 === a.sum ? got : null; } catch { return null; } } };
}
/** The whole files in a handwriting zip, for `putBack`, and the names of the damaged ones. */
export async function opened(data: ArrayBuffer): Promise<{ files: [string, ArrayBuffer][]; damaged: string[] }> {
  const z = await peek(data), files: [string, ArrayBuffer][] = [], damaged: string[] = []; for (const n of z.names) { const got = await z.get(n); if (got) files.push([n, got]); else damaged.push(n); }
  for (let i = 0; i < z.lost; i++) damaged.push("a file whose name is lost"); return { files, damaged };
}
export async function bringBack(p: BaseDesk, data: ArrayBuffer) { const { files, damaged } = await opened(data); return { ...await putBack(p, files), damaged }; }
