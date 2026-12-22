import { App, Platform, TFile, moment } from "obsidian";
import { Hunk, diff, hash } from "./diff";
import { Kind, Store } from "./data";

export type Act = "added" | "edited" | "wrote" | "moved" | "removed" | "restored" | "done" | "reopened" | "opened";
/** One thing that happened: what, when, where. One line of JSON in the log. */
export interface Entry {
  t: number; act: Act; p: string; k: Kind | null; n: string; dev: string;
  j?: string;        // project it belonged to at the time
  h?: string;        // fingerprint of the text after this change
  from?: string;     // old path
  pages?: number[];  // pages written on by hand
  d?: Hunk[];
}
interface Open { file: TFile; base: string; timer: number }

const QUIET = 3 * 60 * 1000;

/**
 * A log of changes, kept like git keeps commits: every version of a text is stored once
 * under its fingerprint, and each device appends to its own file, so sync never clashes.
 */
export class History {
  entries: Entry[] = [];
  private last = new Map<string, string>(); // path -> fingerprint
  private open = new Map<string, Open>();
  private pens = new Map<string, { pages: Set<number>; timer: number; since: number }>();
  private queue: Promise<unknown> = Promise.resolve();
  private seen = new Map<string, { size: number; rows: Entry[] }>();
  ready = false;
  onChange: () => void = () => {};
  /** Your name on this device, once more than one person works here. */
  person: () => string = () => "";

  constructor(private app: App, private store: Store, private device: string) {}

  private get fs() { return this.app.vault.adapter; }
  get dir() { return this.store.root() + "/History"; }
  private get where() { const w = Platform.isPhone ? "Phone" : Platform.isTablet ? "Tablet" : "Computer", n = this.person(); return n ? `${n}, ${w.toLowerCase()}` : w; }

  tracked(f: TFile, k = this.store.kind(f)): boolean {
    if (f.path.startsWith(this.dir + "/") || f.extension !== "md") return false;
    if (k === "task" || k === "thought" || k === "meeting" || k === "project") return true;
    if (k === "board") return true;
    return k === "note" && (f.path.startsWith(this.store.root() + "/") || !!this.store.projectOf(f) || this.store.linkedToProject(f));
  }

  /** The words on a board, without its drawing data. */
  private words(text: string, k: Kind | null) {
    if (k !== "board") return text;
    const m = text.match(/## Text Elements\s*\n([\s\S]*?)(?=\n%%|\n## |$)/);
    return (m?.[1] ?? "").replace(/ \^[\w-]+$/gm, "");
  }

  async load() {
    let files: string[] = [];
    try { if (await this.fs.exists(this.dir)) files = (await this.fs.list(this.dir)).files.filter((f) => f.endsWith(".jsonl")); } catch { /* first run */ }
    for (const f of files) {
      try {
        const size = (await this.fs.stat(f))?.size ?? 0;
        if (this.seen.get(f)?.size === size) continue;
        const rows: Entry[] = [];
        for (const line of (await this.fs.read(f)).split("\n")) if (line) { try { rows.push(JSON.parse(line)); } catch { /* half-synced line */ } }
        this.seen.set(f, { size, rows });
      } catch (e) { console.warn("Base Desk: history file not read", f, e); }
    }
    this.merge();
  }

  /** The same change can be noted by two synced devices; the earliest note of it counts. */
  private merge() {
    const one = new Map<string, Entry>();
    for (const e of [...this.seen.values()].flatMap((s) => s.rows)) {
      const key = e.h ? `${e.p}|${e.act}|${e.h}` + (e.act === "added" || e.act === "edited" ? "" : "|" + Math.floor(e.t / 6e4)) : `${e.p}|${e.act}|${Math.floor(e.t / 1000)}`;
      const was = one.get(key);
      if (!was || (e.act === "added" || e.act === "edited" ? e.t < was.t : false)) one.set(key, e);
    }
    this.entries = [...one.values()].sort((a, b) => b.t - a.t);
    this.last.clear();
    for (const e of this.entries) if (e.h && !this.last.has(e.p)) this.last.set(e.p, e.h);
  }

  /** Catch what changed while Obsidian was closed: another device, an AI, another app. */
  async start() {
    await this.load();
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (!this.tracked(f)) continue;
      try {
        const text = await this.app.vault.cachedRead(f), h = hash(text), was = this.last.get(f.path);
        if (was === h) continue;
        if (!was) await this.note({ act: "added", t: this.madeAt(f) }, f, text);
        else {
          const k = this.store.kind(f), old = await this.version(was);
          await this.note({ act: "edited", t: f.stat.mtime, d: old === null ? [] : diff(this.words(old, k), this.words(text, k)) }, f, text);
        }
      } catch (e) { console.warn("Base Desk: history skipped", f.path, e); }
    }
    this.ready = true;
    this.onChange();
  }

  private madeAt(f: TFile) {
    const fm = this.store.fm(f);
    const m = moment(String(fm.created ?? fm.dateCreated ?? ""), moment.ISO_8601);
    return m.isValid() ? m.valueOf() : Math.min(f.stat.ctime, f.stat.mtime);
  }

  version(h: string): Promise<string | null> { return this.fs.read(`${this.dir}/versions/${h}.txt`).catch(() => null); }

  private async note(part: Partial<Entry> & { act: Act }, f: TFile, text?: string) {
    // Just after a write Obsidian has not read the file again yet; what it was before still holds.
    const read = !!this.app.metadataCache.getFileCache(f)?.frontmatter, before = read ? undefined : this.entries.find((x) => x.p === f.path && x.k);
    const k = before?.k ?? this.store.kind(f);
    const e: Entry = { t: Date.now(), p: f.path, k, n: this.store.name(f), dev: this.where, ...part };
    const j = k === "project" ? f.path : this.store.projectOf(f)?.path ?? before?.j;
    if (j) e.j = j;
    await this.store.folder(this.dir + "/versions");
    if (text !== undefined) {
      e.h = hash(text);
      const v = `${this.dir}/versions/${e.h}.txt`;
      if (!(await this.fs.exists(v))) await this.fs.write(v, text);
      this.last.set(f.path, e.h);
    }
    if (e.d) e.d = e.d.slice(0, 20).map((x) => ({ w: x.w, add: x.add.slice(0, 40), del: x.del.slice(0, 40) }));
    await this.append(e);
  }

  private append(e: Entry) {
    const path = `${this.dir}/${moment().format("YYYY-MM")} ${this.device}.jsonl`;
    const work = this.queue.then(async () => {
      await this.store.folder(this.dir);
      const line = JSON.stringify(e) + "\n";
      if (await this.fs.exists(path)) await this.fs.append(path, line); else await this.fs.write(path, line);
      const s = this.seen.get(path) ?? { size: 0, rows: [] };
      s.rows.push(e); s.size = (await this.fs.stat(path))?.size ?? 0;
      this.seen.set(path, s);
      this.entries.push(e); this.entries.sort((a, b) => b.t - a.t);
      this.onChange();
    });
    this.queue = work.catch((err) => console.error("Base Desk: history not saved", err));
    return work;
  }

  // ---- what the vault tells us ----

  async created(f: TFile) {
    if (!this.ready) return;
    // The file's kind is only known once Obsidian has read it.
    for (let i = 0; i < 20 && f.extension === "md" && !this.app.metadataCache.getFileCache(f); i++) await sleep(100);
    if (!this.app.vault.getFileByPath(f.path) || this.last.has(f.path)) return;
    const k = this.store.kind(f);
    if (this.tracked(f, k)) await this.note({ act: "added" }, f, await this.app.vault.read(f));
    else if (k && !f.path.startsWith(this.dir + "/") && k !== "note") await this.note({ act: "added" }, f);
  }

  async changed(f: TFile) {
    if (!this.ready || !this.tracked(f)) return;
    const was = this.open.get(f.path);
    if (was) { window.clearTimeout(was.timer); was.timer = this.wait(f.path); return; }
    const h = this.last.get(f.path);
    if (!h) return; // "created" is still at work on it
    const hold: Open = { file: f, base: h, timer: this.wait(f.path) };
    this.open.set(f.path, hold);
  }

  private wait(path: string) { return window.setTimeout(() => void this.close(path), QUIET); }

  /** Several saves in one sitting become one entry. */
  private async close(path: string) {
    const o = this.open.get(path);
    if (!o) return;
    this.open.delete(path);
    window.clearTimeout(o.timer);
    if (!this.app.vault.getFileByPath(o.file.path)) return;
    const text = await this.app.vault.read(o.file);
    if (hash(text) === o.base) return;
    const k = this.store.kind(o.file), old = await this.version(o.base);
    await this.note({ act: "edited", t: o.file.stat.mtime, d: old === null ? [] : diff(this.words(old, k), this.words(text, k)) }, o.file, text);
  }

  async flush() {
    for (const p of [...this.open.keys()]) await this.close(p);
    for (const p of [...this.pens.keys()]) await this.penRest(p);
    await this.queue;
  }

  async moved(f: TFile, from: string) {
    if (!this.ready) return;
    const o = this.open.get(from);
    if (o) { this.open.delete(from); this.open.set(f.path, o); window.clearTimeout(o.timer); o.timer = this.wait(f.path); }
    const h = this.last.get(from);
    if (h) { this.last.delete(from); this.last.set(f.path, h); }
    const k = this.store.kind(f);
    if (k && (h || k !== "note")) await this.note({ act: "moved", from, ...(h ? { h } : {}) }, f);
  }

  async say(act: Act, f: TFile) {
    if (!this.ready) return;
    if (act === "opened") {
      const e = this.entries.find((x) => x.p === f.path && x.act === "opened");
      if (e && Date.now() - e.t < 36e5) return;
    }
    if (act === "removed" || act === "done" || act === "reopened") await this.close(f.path);
    const h = this.last.get(f.path);
    await this.note({ act, ...(h ? { h } : {}) }, f);
    if (act === "removed") this.last.delete(f.path);
  }

  /** Handwriting: FineNotes says which page a stroke landed on. */
  pen(path: string, page: number) {
    let s = this.pens.get(path);
    if (!s) this.pens.set(path, s = { pages: new Set(), timer: 0, since: Date.now() });
    s.pages.add(page + 1);
    window.clearTimeout(s.timer);
    s.timer = window.setTimeout(() => void this.penRest(path), QUIET);
  }
  private async penRest(path: string) {
    const s = this.pens.get(path), f = this.app.vault.getFileByPath(path);
    this.pens.delete(path);
    if (!s) return;
    window.clearTimeout(s.timer);
    if (f) await this.note({ act: "wrote", pages: [...s.pages].sort((a, b) => a - b) }, f);
  }

  // ---- reading ----

  /** Old names of a file still belong to its story. */
  forProject(project: TFile): Entry[] {
    const paths = new Set<string>(), files = new Set<string>();
    const walk = (p: TFile) => {
      if (paths.has(p.path)) return;
      paths.add(p.path); files.add(p.path);
      this.store.related(p).forEach((f) => files.add(f.path));
      this.store.children(p).forEach(walk);
    };
    walk(project);
    for (const e of this.entries) if (e.act === "moved" && e.from && files.has(e.p)) files.add(e.from);
    return this.entries.filter((e) => e.act !== "opened" && (files.has(e.p) || (e.j !== undefined && paths.has(e.j) && !this.app.vault.getFileByPath(e.p))));
  }

  forDay(day: string) { return this.entries.filter((e) => moment(e.t).format("YYYY-MM-DD") === day); }

  async bringBack(e: Entry) {
    const text = e.h ? await this.version(e.h) : null;
    if (text === null) throw new Error("That version isn't on this device yet.");
    let f = this.app.vault.getFileByPath(e.p);
    if (f) {
      this.open.has(f.path) ? await this.close(f.path) : 0;
      await this.app.vault.process(f, () => text);
      const o = this.open.get(f.path);
      if (o) { window.clearTimeout(o.timer); this.open.delete(f.path); }
    } else {
      await this.store.folder(e.p.split("/").slice(0, -1).join("/") || "/");
      f = await this.app.vault.create(e.p, text);
      this.last.set(f.path, e.h!);
    }
    await this.note({ act: "restored" }, f, text);
    window.setTimeout(() => { const o = this.open.get(f!.path); if (o) { window.clearTimeout(o.timer); this.open.delete(f!.path); } }, 300);
    return f;
  }
}
