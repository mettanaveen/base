import type BaseDesk from "./main";
import { putPlaces, readTo } from "./column";

type Mark = { v: any; t: number };
type Marks = Record<string, Mark>;
type Due = Record<string, { v: any; t: number; from: any }>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), plain = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
/** What a file of ours says, or null when it is empty, cut in half or something else. */
export const said = (t: string): Record<string, any> | null => { try { const x = JSON.parse(t); return plain(x) ? x : null; } catch { return null; } };
/** Only what has the kind it should have: a damaged setting counts as not there. */
export const fit = (x: Record<string, any>, like: Record<string, any>) => Object.fromEntries(Object.entries(x).filter(([k, v]) => !(k in like) || like[k] === null || (v !== null && typeof v === typeof like[k] && Array.isArray(v) === Array.isArray(like[k]))));
/** One setting, changed here and on another device since both had the same. What was changed on one side counts; on both sides, both, and here goes first. What the other one does not mention stays. */
export function mix(had: any, here: any, there: any): any {
  if (there === undefined || same(there, had) || same(there, here)) return here; const rest = same(here, had); if (here === undefined) return rest ? there : undefined;
  if (plain(here) && plain(there)) return rest ? { ...here, ...there } : Object.fromEntries([...new Set([...Object.keys(here), ...Object.keys(there)])].map((k) => [k, mix(had?.[k], here[k], there[k])]).filter(([, v]) => v !== undefined));
  if (rest || !Array.isArray(here) || !Array.isArray(there)) return rest ? there : here;
  const id = (x: any) => String(x?.url ?? x?.name ?? JSON.stringify(x)), ids = (l: any) => new Set((Array.isArray(l) ? l : []).map(id)), h = ids(had), a = ids(here), b = ids(there);
  return [...here.filter((x) => !h.has(id(x)) || b.has(id(x))), ...there.filter((x) => !h.has(id(x)) && !a.has(id(x)))];
}
/** The folder, and when it was chosen. A device whose settings were reset says "Base" and never chose it. */
export interface Place { root: string; chosen?: { to: string; at: number } }
const since = (x: Place, first: string) => (x.chosen ? x.chosen.at + (x.chosen.to === x.root ? 0 : 1) : x.root === first ? 0 : 1); // another name than the one chosen: an older version changed it later
/** Whether the folder the other settings name counts, and not ours. */
export const newer = (here: Place, there: Place, first: string) => here.root.toLowerCase() !== there.root.toLowerCase() && since(there, first) >= since(here, first);

const DUE = "base-desk-shared-due";
/**
 * Bookmarks, how far a PDF was read, room for side notes and hidden folders, on every device. Each device writes only its own small file,
 * so two devices never write the same one; the newest change of each thing counts.
 */
export class Shared {
  private mine: Marks = {}; private timer = 0; private at = ""; private owed = false; private still = false; private busy: Promise<void> = Promise.resolve();
  /** What was there when we last looked, and what the user changed since our file was written. That is kept on this device, so it is there also when the app is closed at once. */
  private last: Record<string, any>; private due: Due;
  constructor(private p: BaseDesk, private device: string) { this.last = this.now(); const d = p.app.loadLocalStorage(DUE); this.due = plain(d) ? d as Due : {}; }
  private get fs() { return this.p.app.vault.adapter; }
  private get dir() { return this.p.history.dir; }
  private get file() { return `${this.dir}/shared-${this.device}.json`; }
  isOurs(path: string) { return path.startsWith(this.dir + "/shared-") && path !== this.file; }

  private now(): Record<string, any> {
    const s = this.p.settings, out: Record<string, any> = {};
    for (const [f, l] of Object.entries(s.marks ?? {})) if (l?.length) out["mark:" + f] = l; for (const f of s.margins ?? []) out["room:" + f] = 1; for (const f of s.hidden ?? []) out["hide:" + f] = 1;
    for (const [f, x] of Object.entries(readTo(this.p.app))) out["read:" + f] = x; return out;
  }
  /** Something here changed: note what, and when. */
  note(ms = 800) { if (this.still) return; this.gather(); if (!this.at) return; window.clearTimeout(this.timer); const go = () => void this.run(() => this.write()); if (ms) this.timer = window.setTimeout(go, ms); else go(); }
  private run(f: () => Promise<void>) { return (this.busy = this.busy.then(f).catch((e) => console.error("Base Desk: shared marks", e))); }
  private hold() { try { this.p.app.saveLocalStorage(DUE, Object.keys(this.due).length ? this.due : null); } catch { /* full: it is still in memory */ } }
  /** What was changed here since the last look. Only that can take something away; settings that were reset cannot. */
  private gather() {
    const now = this.now(); let on = false;
    for (const k of new Set([...Object.keys(now), ...Object.keys(this.last)])) if (!same(now[k], this.last[k])) { this.due[k] = { v: now[k] ?? null, t: Date.now(), from: (k in this.due ? this.due[k].from : this.last[k]) ?? null }; on = true; }
    this.last = now; if (on) this.hold();
  }
  /** Puts those changes into what all devices know. Of bookmarks only the pages that were changed. */
  private settle() {
    for (const [k, d] of Object.entries(this.due)) {
      const o = this.mine[k]; let v = d.v; if (k.startsWith("mark:")) { const from: number[] = d.from ?? [], now: number[] = d.v ?? [], had: number[] = o ? o.v ?? [] : from; v = [...new Set([...had.filter((n) => !from.includes(n) || now.includes(n)), ...now.filter((n) => !from.includes(n))])].sort((a, b) => a - b); if (!v.length) v = null; }
      if (!same(v, o?.v)) { this.mine[k] = { v, t: Math.max(d.t, (o?.t ?? 0) + 1) }; this.owed = true; }
    }
  }
  private async write() {
    if (this.at !== this.dir) return this.first(); this.gather(); this.settle(); const done = { ...this.due };
    if (this.owed) { await this.p.store.folder(this.dir); const text = JSON.stringify(this.mine); await this.fs.write(this.file, text); if ((await this.fs.read(this.file)) !== text) throw new Error("not written whole"); this.owed = JSON.stringify(this.mine) !== text; }
    let on = false; for (const k in done) if (this.due[k] === done[k]) { delete this.due[k]; on = true; } if (on) this.hold();
  }
  /** The first time in this folder: our file counts, and from the settings only what is new comes in. What is missing there was not deleted: they may have been reset, or be older. */
  private async first(): Promise<void> {
    const dir = this.dir, got = (await this.fs.exists(this.file)) ? said(await this.fs.read(this.file)) : {}, had: Record<string, any> = got ?? {}; if (dir !== this.dir) return this.first();
    for (const [k, m] of Object.entries(had)) if (typeof m?.t === "number" && !(this.mine[k]?.t >= m.t)) this.mine[k] = m;
    if (!got) await this.others(this.mine); // ours was cut off: the settings may be the only place where the last bookmarks are, and they are put together with what the others know
    this.gather(); this.settle(); for (const [k, v] of Object.entries(this.now())) if (!this.mine[k]) this.mine[k] = { v, t: got ? 1 : Date.now() }; else if (!got && k.startsWith("mark:")) this.due[k] ??= { v, t: Date.now(), from: [] }; else if (k.startsWith("read:") && !same(v, this.mine[k].v)) this.mine[k] = { v, t: Date.now() };
    if (!got) this.settle(); this.at = dir; this.owed = !same(this.mine, had); await this.write();
  }
  /** What the other devices wrote, the newest of each. */
  private async others(all: Marks) {
    if (!(await this.fs.exists(this.dir))) return;
    for (const f of (await this.fs.list(this.dir)).files) if (/\/shared-[^/]+\.json$/.test(f) && f !== this.file) {
      let x: Marks | null; try { x = said(await this.fs.read(f)); } catch { continue; } if (!x) continue; // half-synced: read again next time
      for (const [k, m] of Object.entries(x)) { const o = all[k]; if (!m || typeof m.t !== "number") continue; if (!o || m.t > o.t) all[k] = m; else if (m.t === o.t && k.startsWith("mark:") && Array.isArray(m.v) && Array.isArray(o.v)) all[k] = { v: [...new Set([...o.v, ...m.v])].sort((a, b) => a - b), t: o.t }; }
    }
  }
  load() { return this.run(async () => {
    await this.write(); if (!(await this.fs.exists(this.dir))) return;
    const all: Marks = { ...this.mine }; await this.others(all);
    if (this.at !== this.dir) return; this.mine = all; this.gather(); this.settle(); if (this.owed) this.note(); // changed while the files were read
    const flatly = () => JSON.stringify(Object.entries(this.now()).filter(([k]) => !k.startsWith("read:"))), was = flatly(), of = (kind: string) => Object.entries(this.mine).filter(([k, m]) => k.startsWith(kind) && m.v).map(([k, m]) => [k.slice(kind.length), m.v] as [string, any]);
    const marks = Object.fromEntries(of("mark:")), margins = of("room:").map(([f]) => f), hidden = of("hide:").map(([f]) => f);
    const read = Object.fromEntries(of("read:")) as Record<string, [number, number]>; putPlaces(this.p.app, { ...Object.fromEntries(Object.entries(readTo(this.p.app)).filter(([f]) => f in read).map(([f]) => [f, read[f]])), ...read });
    this.last = this.now(); const old = this.p.settings; // the order here stays, so that nothing jumps
    const keep = (a: string[], b: string[]) => [...a.filter((x) => b.includes(x)), ...b.filter((x) => !a.includes(x))];
    const next = JSON.stringify([...Object.entries(marks).map(([f, v]) => ["mark:" + f, v]), ...margins.map((f) => ["room:" + f, 1]), ...hidden.map((f) => ["hide:" + f, 1])]);
    const flat = (x: string) => JSON.stringify((JSON.parse(x) as [string, any][]).sort((a, b) => a[0].localeCompare(b[0]))); if (flat(next) === flat(was)) return;
    this.still = true; const done = this.p.set({ marks, margins: keep(old.margins, margins), hidden: keep(old.hidden, hidden) }); this.last = this.now(); this.still = false; await done;
  }); }
  stop() { window.clearTimeout(this.timer); }
}
