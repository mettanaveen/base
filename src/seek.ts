import { Platform, type TFile, loadPdfJs } from "obsidian";
import type BaseDesk from "./main";
import { putPlaces, readTo } from "./column";
import { FINE } from "./engines";
import { type Page, type Stroke, read } from "./pen/ink";
import { convert, pagesOf } from "./pen/old";
import { PenView } from "./pen/view";

/** Without capitals and accents, so "uber" finds "Über". */
export const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** What was read in one file, page by page. at: the page of the PDF under a page of ink, 0 where there is none. */
export interface Read { sig: string; tries: number; text: string[] | null; at?: number[]; hash?: string[]; dir?: string; part?: Part }
/** The pages read so far of a file that is not finished. */
interface Part { text: string[]; hash?: string[] }
/** What a file of the search says. of: the file whose pages these are, the PDF for ink on it. */
export interface Found { text: string; pages: [number, string][] }
const MOST = 300e6, MOST_ON_MOBILE = 50e6, TRIES = 3, NOTEBOOK = /\.notebook\.md$/i;

let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open("base-desk-search", 1); r.onupgradeneeded = () => { r.result.createObjectStore("read"); }; r.onsuccess = () => { r.result.onclose = () => { db = null; }; ok(r.result); }; r.onerror = () => { db = null; no(r.error); }; }));
/** The store of this device. Where it can not be used, everything is read again after a restart. */
async function kept<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  try { const t = (await open()).transaction("read", mode), r = act(t.objectStore("read")); return await new Promise<T>((ok, no) => { t.oncomplete = () => ok(r.result as T); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { console.debug("Base Desk: search store", e); return undefined; }
}
const within = <T>(p: Promise<T>, ms: number) => new Promise<T>((ok, no) => { const t = window.setTimeout(() => no(new Error("It did not answer")), ms); p.then(ok, no).finally(() => window.clearTimeout(t)); });

/** The words of one page of a PDF as they are read. */
const line = (items: any[]) => items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join("").normalize("NFKC").replace(/-\n(?=\p{Ll})/gu, "");
/** What was typed on a page of handwriting. */
const typed = (g: Page) => [g.name, g.read, ...(g.items ?? []).flatMap((i: any) => (i.t === "table" ? i.cells.flat() : [i.text, i.tex]))].filter(Boolean).join("\n");
/** The strokes of a page as the recogniser of FineNotes takes them: its own units, a page 1024 wide, in hundredths, and pressure to 255. */
const forReading = (l: Stroke[]) => l.filter((s) => !s.k && !s.f).map((s, n) => ({ id: "s" + (n + 1), tool: "pen", shape: null, t0: null, pts: s.p.map((v, i) => Math.round(v * (i % 3 === 2 ? 255 : 102.4))) }));
const sum = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + "." + t.length; };

/**
 * The words inside PDFs and handwriting, for the search. Each file is read once, one after the other, and kept on this
 * device only. Nothing is written into a file, and handwriting is read on the device or not at all.
 */
export class Seek {
  private mem = new Map<string, Read>(); private queue = new Set<string>(); private tried = new Map<string, string>(); private busy: Promise<void> | null = null; private reader = ""; private pen = 0;
  /** Something more can be found now. */
  changed: () => void = () => {};
  constructor(private p: BaseDesk) {}
  private key(path: string) { return [(this.p.app as any).appId ?? this.p.app.vault.getName(), path]; }
  /** While the Pencil is writing, nothing is read. */
  wrote() { this.pen = Date.now(); }
  get left() { return this.queue.size; }
  private kind(f: TFile) { return f.extension === "pdf" ? "pdf" : f.extension === "basepen" ? "new" : NOTEBOOK.test(f.name) ? "old" : null; }
  private sig(f: TFile, dir?: string, all?: TFile[]) {
    const own = `${f.stat.mtime}:${f.stat.size}`; if (f.extension === "pdf") return own;
    let n = 0, at = 0, size = 0; if (dir) for (const x of all ?? this.p.app.vault.getFiles()) if (x.path.startsWith(dir)) { n++; at = Math.max(at, x.stat.mtime); size += x.stat.size; }
    return `${own}:${n}:${at}:${size}:${this.reader}`;
  }
  /** The recogniser of FineNotes, only when it is switched on and its model is already here: nothing is ever downloaded for a search. */
  private async hand(): Promise<{ id: string; read: (s: unknown[]) => Promise<string> } | null> {
    const fine = this.p.engines.get(FINE);
    if (!fine?.handwriting?.readInk || fine.settings?.handwritingOnDevice === false) return null;
    try { return (await fine.grape?.model?.file()) ? { id: String(fine.grape.id), read: (s) => fine.handwriting.readInk(s, true) } : null; } catch { return null; }
  }
  /** Looks for what is new or changed and reads it, behind the search. */
  async want() {
    this.reader = (await this.hand())?.id ?? ""; const all = this.p.app.vault.getFiles(), there = new Set<string>();
    for (const f of all) { if (!this.kind(f)) continue; there.add(f.path); const had = this.mem.get(f.path), sig = this.sig(f, had?.dir, all); if (had?.sig !== sig && this.tried.get(f.path) !== sig) this.queue.add(f.path); }
    for (const path of this.mem.keys()) if (!there.has(path)) this.mem.delete(path);
    if (this.queue.size) this.busy ??= this.work().finally(() => { this.busy = null; });
  }
  /** For tests, and for nothing that a person waits for. */
  async done() { while (this.busy) await this.busy; }
  private async rest(ms = 0) { do await sleep(ms); while (!this.p.gone && Date.now() - this.pen < 2000 && (ms = 500)); if (this.p.gone) throw new Error("Base Desk was closed"); }
  private async work() {
    for (let path = this.queue.values().next().value; path !== undefined; path = this.queue.values().next().value) {
      try { await this.rest(20); const f = this.p.app.vault.getFileByPath(path); if (f) await this.one(f); }
      catch (e) { if (this.p.gone) { this.queue.clear(); return; } console.debug("Base Desk: not read for search", path, e); }
      this.queue.delete(path); this.changed();
    }
  }
  private async one(f: TFile) {
    const key = this.key(f.path), had = await kept<Read>("readonly", (s) => s.get(key)), sig = this.sig(f, had?.dir), same = had?.sig === sig;
    if (same && (had.text || had.tries >= TRIES)) { this.mem.set(f.path, had); return; }
    this.tried.set(f.path, sig);
    // Written down before the work begins: a file that closes the app is left alone after a few times.
    const part = had?.text && had.hash ? { text: had.text, hash: had.hash } : same || had?.part?.hash ? had?.part : undefined;
    let begun: Read = { sig, tries: (same ? had.tries : 0) + 1, text: null, dir: had?.dir, part };
    const note = (r: Read) => kept("readwrite", (s) => s.put((begun = r), key)); await note(begun);
    // Further than before: this try does not count against the file.
    const further = (part: Part) => note({ ...begun, tries: 0, part });
    try {
      const kind = this.kind(f), got = kind === "pdf" ? await this.pdf(f, begun.part, further) : await this.ink(f, kind as "new" | "old", begun.part, further);
      // A page the recogniser failed on is asked for again after a restart.
      const { failed, ...rest } = got as typeof got & { failed?: boolean }, real = this.sig(f, got.dir), now: Read = { ...rest, tries: 0, sig: failed ? real + "!" : real }; this.tried.set(f.path, real); this.mem.set(f.path, now); await kept("readwrite", (s) => s.put(now, key));
    } catch (e) {
      // Closed by the person: that says nothing against the file.
      if (this.p.gone) await note({ ...begun, tries: Math.max(0, begun.tries - 1) }); else this.mem.set(f.path, begun);
      throw e;
    }
  }
  private async pdf(f: TFile, part: Part | undefined, further: (part: Part) => Promise<unknown>): Promise<{ text: string[]; dir?: string }> {
    if (f.stat.size > (Platform.isMobile ? MOST_ON_MOBILE : MOST)) return { text: [] };
    const lib = await loadPdfJs(), task = lib.getDocument({ data: new Uint8Array(await this.p.app.vault.readBinary(f)) });
    let doc: any = null;
    try {
      doc = await within<any>(task.promise, 60000); const text = [...(part?.text ?? [])];
      for (let n = text.length + 1; n <= doc.numPages; n++) {
        await this.rest(n % 4 ? 0 : 15);
        try { const page = await within<any>(doc.getPage(n), 20000); text.push(fold(line((await within<any>(page.getTextContent(), 20000)).items))); page.cleanup?.(); } catch (e) { console.debug("Base Desk: page not read", f.path, n, e); text.push(""); }
        if (n % 10 === 0 && n < doc.numPages) await further({ text: [...text] });
      }
      return { text };
    } finally { void task.destroy?.()?.catch?.(() => {}); }
  }
  private async ink(f: TFile, kind: "new" | "old", part: Part | undefined, further: (part: Part) => Promise<unknown>): Promise<{ text: string[]; at: number[]; hash: string[]; dir?: string; failed?: boolean }> {
    const v = this.p.app.vault, main = await v.cachedRead(f); let pages: Page[], tape = -1, dir: string | undefined;
    if (kind === "new") pages = read(main).pages;
    else {
      const id = pagesOf(main), up = f.parent && !f.parent.isRoot() ? f.parent.path + "/" : ""; dir = id ? `${up}Pages/${id}/` : undefined;
      const old = await convert(main, await Promise.all(v.getFiles().filter((x) => dir && x.extension === "md" && x.path.startsWith(dir)).map((x) => v.cachedRead(x))));
      pages = old.doc.pages; tape = old.doc.layers.find((l) => l.name === "Tape")?.id ?? -1;
    }
    const hand = await this.hand(), before = new Map<string, string>(part?.hash?.map((h, i) => [h, part.text[i]])), text: string[] = [], hash: string[] = []; let failed = false;
    for (const g of pages) {
      const strokes = hand ? forReading(g.strokes.filter((s) => s.l !== tape)) : [], own = fold(typed(g)); let h = sum(`${hand?.id} ${own} ${JSON.stringify(strokes)}`);
      let said = before.get(h); if (said === undefined) { said = own; if (strokes.length) { await this.rest(30); try { said = [own, fold(await within(hand!.read(strokes), 200000))].filter(Boolean).join("\n"); } catch (e) { console.debug("Base Desk: handwriting not read", f.path, e); failed = true; h = ""; } if (h) { before.set(h, said); await further({ hash: [...before.keys()], text: [...before.values()] }); } } }
      text.push(said); hash.push(h);
    }
    return { text, at: pages.map((g) => (g.pdf && !g.from ? g.pdf : 0)), hash, dir, failed };
  }
  /** What can be found, by the file that the lists show. Ink on a PDF counts for the PDF, by the PDF's pages. */
  found(): Map<string, Found> {
    const out = new Map<string, Found>(), add = (path: string, pages: [number, string][]) => { const o = out.get(path) ?? { text: "", pages: [] }; o.text += " " + pages.map((x) => x[1]).join(" "); o.pages.push(...pages); out.set(path, o); };
    for (const [path, r] of this.mem) {
      const f = this.p.app.vault.getFileByPath(path); if (!f || !r.text) continue; add(path, r.text.map((t, i) => [i + 1, t]));
      const book = f.extension === "pdf" ? null : this.p.store.bookOf(f); if (book) add(book.path, r.text.map((t, i) => [r.at?.[i] ?? 0, t]));
    }
    return out;
  }
  /** The first page with the most of the words, or 0. */
  static page(found: Found | undefined, words: string[]) {
    const by = new Map<number, string>(); for (const [n, t] of found?.pages ?? []) if (n) by.set(n, (by.get(n) ?? "") + " " + t);
    let best = 0, most = 0; for (const [n, t] of [...by].sort((a, b) => a[0] - b[0])) { const k = words.filter((w) => t.includes(w)).length; if (k > most) { best = n; most = k; } }
    return best;
  }
  /** A file that was renamed is not read again, and a deleted one is forgotten. */
  async moved(from: string, to?: string) {
    const r = await kept<Read>("readonly", (s) => s.get(this.key(from))), m = this.mem.get(from); this.mem.delete(from);
    if (to && m) this.mem.set(to, m); if (to && r) await kept("readwrite", (s) => s.put(r, this.key(to))); if (r) await kept("readwrite", (s) => s.delete(this.key(from)));
  }
  /** Opens a file at page n: of the PDF for a PDF, of the notebook for a notebook. */
  async show(f: TFile, n: number) {
    const app = this.p.app, pdf = f.extension === "pdf", of = this.mem.get(f.path)?.text?.length;
    // Where a PDF was left is where it opens, so that is told first.
    if (pdf && of) putPlaces(app, { ...readTo(app), [f.path]: [n, of] });
    await this.p.open(f);
    const mine = new Set([f.path, ...(pdf ? [(await this.p.newPen?.inkOf(f))?.path, this.p.store.twinOf(f)?.path] : [])]);
    for (let i = 0; i < 40 && !this.p.gone; i++, await sleep(150)) {
      let v: any = null; const active = (app.workspace as any).activeLeaf;
      app.workspace.iterateRootLeaves((l) => { if (mine.has((l.view as any)?.file?.path) && (!v || l === active)) v = l.view; });
      if (!v) continue;
      if (v instanceof PenView) { if (v.opening || !v.vw) continue; const k = pdf ? v.pages.findIndex((g) => g.pdf === n && !g.from) : n - 1; if (k < 0) continue; v.goTo(k + 1); return; }
      const w = v.viewer?.child?.pdfViewer?.pdfViewer; if (w) { if (!(w.pagesCount >= n)) continue; w.currentPageNumber = n; return; }
      // The old pen counts the PDF's pages from 0, and its own pages may have others between them.
      if (v.surface) { const k = pdf ? (v.doc?.pages ?? []).findIndex((g: any) => g.backdrop?.kind === "pdf" && g.backdrop.page === n - 1) : n - 1; if (k < 0) continue; v.setEphemeralState({ pageIndex: k }); return; }
    }
  }
}
