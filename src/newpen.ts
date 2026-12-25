import { type App, Component, type MarkdownView, Notice, Platform, TFile, moment, normalizePath } from "obsidian";
import { FINE } from "./engines";
import { Keeping } from "./held";
import type BaseDesk from "./main";
import { type Doc, empty, read, write } from "./pen/ink";
import { convert, pagesOf } from "./pen/old";
import { Back } from "./pen/pdf";
import { before, deleted, done, landed, moved, recover } from "./pen/guard";
import { beside } from "./beside";
import { far } from "./data";
import { type Place, adopt, akin, aside, followed, holds, joined, keep, mend, replaces, renamed, restore, safely, torn } from "./pen/keep";
import { thumb } from "./pen/thumb";
import { PenView, around_ } from "./pen/view";

/** The Drive sync puts the version of the other device beside ours under this name. */
const TWO = / \(conflict \d{4}-\d\d-\d\d \d{4}[^()]*\)[^()]*(?=\.basepen$)/;
const TYPE = "base-desk-pen", OLD = /\.(notebook|page|ink)\.md$/i;
/** Something is on its pages. A file that cannot be read counts as written on. */
const drawn = (t: string) => { try { return read(t).pages.some((g) => g.strokes.length || g.items?.length || g.recs?.length); } catch { return true; } };
/** Our own pen. It is a choice: until it is switched on, everything is written as before. */
export class NewPen {
  private old: Promise<void> = Promise.resolve();
  constructor(private p: BaseDesk) {
    const OWN = "base-desk-own-names"; if (!p.app.loadLocalStorage(OWN)) this.old = adopt(p.app.vault, this.dir).then(() => p.app.saveLocalStorage(OWN, true)).catch((e) => console.error("Base Desk: files with the old names", e));
    around_.type = TYPE; around_.lab = false; Object.defineProperty(around_, "bare", { get: () => p.settings.leftBar }); around_.back = () => void p.openDesk();
    around_.more = (v) => around_.bare ? [] : [["Go to a page", "book-open", () => p.goToPage(v.pageNow, v.pageCount, (n) => v.goTo(n))], ["This file", "file-cog", () => { if (v.file) p.fileMenu(v, v.file); }]];
    around_.before = (f, was, text) => before(p.app.vault, this.dir, f.path, was, text); around_.landed = (f, text) => void landed(p.app.vault, this.dir, f.path, text); around_.mend = (f) => this.old.then(() => recover(p.app.vault, this.dir, f.path)).catch((e) => console.error("Base Desk: a notebook that was cut off", f.path, e)); around_.done = (v, f) => { if (!this.others(v, f)) void this.over(f); };
    around_.wrote = (v, n) => { const f = v.file; if (f) p.history.pen(this.bookOf(f)?.path ?? f.path, n - 1); };
    const shown = (p.app as any).embedRegistry; try { shown?.registerExtension("basepen", (at: { containerEl: HTMLElement }, f: TFile, sub: string) => new Shown(p, at.containerEl, f, sub)); p.register(() => shown?.unregisterExtension?.("basepen")); } catch { /* another plugin shows them */ }
    p.app.workspace.onLayoutReady(() => { const look = (f: unknown) => { if (f instanceof TFile && f.extension === "basepen" && TWO.test(f.name)) this.look(f); }, moved = (f: { path: string }, from?: unknown) => { for (const [at, l] of [...this.waits]) if (l.includes(f.path) || l.includes(String(from))) { this.waits.delete(at); look(p.app.vault.getFileByPath(at)); } }; p.registerEvent(p.app.vault.on("create", (f) => { look(f); moved(f); })); p.registerEvent(p.app.vault.on("modify", moved)); p.registerEvent(p.app.vault.on("delete", (f) => { this.went.add(f.path); moved(f); })); p.registerEvent(p.app.vault.on("rename", (f, from) => { this.went.add(from); moved(f, from); })); this.line = this.old.then(() => restore(p.app.vault, this.dir)).then(() => recover(p.app.vault, this.dir)).catch((e) => console.error("Base Desk: a notebook that was cut off", e)); p.app.vault.getFiles().forEach(look); });
    // Ink that comes from another device while this one is open: which PDF it is on is known at once.
    p.app.workspace.onLayoutReady(() => { const v = p.app.vault, seen = (f: unknown) => { if (f instanceof TFile && this.kept(f)) void this.see(f).catch((e) => console.error("Base Desk: ink on PDFs", e)); else if (f instanceof TFile && f.extension === "pdf") void this.came(f.path).catch((e) => console.error("Base Desk: a renamed PDF", e)); }; p.registerEvent(v.on("create", seen)); const ink = (f: unknown) => { if (f instanceof TFile && f.extension === "basepen") seen(f); }; p.registerEvent(v.on("modify", ink)); p.registerEvent(v.on("rename", ink)); p.registerEvent(v.on("delete", (f) => { if (f instanceof TFile && f.extension === "pdf") seen(f); })); });
    around_.other = (a, b) => this.differs(a, b); around_.apart = (f, to, text, a, b, had) => { const p = this.parts.then(() => this.aside(f, to, text, a, b, had)); this.parts = p.catch(() => {}); return p; };
    around_.link = (v, n) => { const f = v.file!; return `[[${p.app.metadataCache.fileToLinktext(f, "", false)}#page=${n}|${f.basename}, page ${n}]]`; };
    around_.readInk = async (picture, as) => { const t = await p.ai.chat([{ who: "me", text: as === "math" ? "Write the formula in this picture as LaTeX. Only the LaTeX, without dollar signs or anything else." : "Write down the handwriting in this picture as plain text, line by line, in its own language. Only the text, nothing else.", pieces: [{ name: "Writing", image: picture }] }], "You read handwriting exactly. You never add or explain anything."); return as === "math" ? t.replace(/^\s*(?:```\w*|\$+|\\\[)|(?:```|\$+|\\\])\s*$/g, "").trim() : t; };
    p.registerView(TYPE, (leaf) => { const v = new PenView(leaf); v.things.extra = () => [["Writing to text", "scan-text", () => void this.toText(v)]]; return v; });
    p.app.workspace.onLayoutReady(() => void this.learn().catch((e) => console.error("Base Desk: ink on PDFs", e)));
    // The separate pen test opens these files itself where it is installed, so it goes first.
    const take = () => { try { p.registerExtensions(["basepen"], TYPE); } catch { /* the pen test has them */ } };
    if ((p.app as any).plugins?.manifests?.["base-pen-test"]) p.app.workspace.onLayoutReady(() => window.setTimeout(() => { if (!p.gone) take(); }, 2000)); else take();
    p.registerEvent(p.app.workspace.on("file-menu", (m, f) => { if (f instanceof TFile) for (const [t, i, go] of this.offers(f)) m.addItem((x) => x.setTitle(t).setIcon(i).onClick(go)); }));
    p.registerEvent(p.app.vault.on("rename", (f, from) => { if (f instanceof TFile && /^(pdf|png|jpe?g|webp|gif|svg|m4a|webm|mp3|wav|ogg|aac)$/i.test(f.extension)) void this.follow(from, f.path); }));
    p.registerEvent(p.app.vault.on("rename", (f, from) => { if (!(f instanceof TFile) || f.extension === "basepen") void renamed(from, f.path); if (f instanceof TFile && f.extension === "basepen") void moved(p.app.vault, this.dir, from, f.path); if (f instanceof TFile && f.extension === "basepen") this.line = this.line.then(() => followed(p.app.vault, this.dir, from, f.path)).catch((e) => console.error("Base Desk: a renamed notebook", f.path, e)); }));
    p.registerEvent(p.app.vault.on("delete", (f) => { if (f instanceof TFile && f.extension === "basepen") deleted(p.app.vault, this.dir, f.path); }));
  }
  /** Which PDF each ink file belongs to. */
  private of = new Map<string, string>();
  private async learn() { const v = this.p.app.vault, dir = this.p.store.keptDir() + "/"; for (const f of v.getFiles()) if (f.extension === "basepen" && f.path.startsWith(dir)) this.note(f, await v.cachedRead(f)); this.p.column?.again(); }
  private note(f: TFile, text: string) { const m = /"pdf":("(?:[^"\\]|\\.)*"),"pages"/.exec(text.slice(0, 6000)); if (m) this.of.set(f.path, JSON.parse(m[1]) as string); }
  private kept(f: TFile) { return f.extension === "basepen" && f.path.startsWith(this.p.store.keptDir() + "/"); }
  private others(v: PenView | null, f: TFile) { return this.p.app.workspace.getLeavesOfType(TYPE).some((l) => l.view !== v && (l.view as PenView).file === f); }
  private async over(f: TFile) { const v = this.p.app.vault; if (torn(await v.read(f).catch(() => ""))) return; await done(v, this.dir, f.path); }
  /** A change of a notebook that may be closed: also that is there when the app ends in the middle. */
  private async change(f: TFile, how: (t: string) => string) { const v = this.p.app.vault, t = await v.read(f), now = how(t); if (now !== t && !torn(now)) /* a cut-off one never takes the place of the good one that is put down */ for (let i = 0; i < 4 && !(await before(v, this.dir, f.path, t, now)); i++) await new Promise((r) => window.setTimeout(r, 1000 * 2 ** i)); const is = await safely(v, f, how); void landed(v, this.dir, f.path, is); if (now !== t && !this.others(null, f)) await this.over(f); return is; }
  private shown(path: string) { return this.p.app.workspace.getLeavesOfType(TYPE).map((l) => l.view as PenView).find((w) => w.file?.path === path); }
  /** Reads which PDF this ink is on. An open notebook knows it once it has read what arrived, so saving does not read the file again. */
  private async see(f: TFile) {
    if (this.shown(f.path)) await new Promise((ok) => window.setTimeout(ok, 1500)); const was = this.of.get(f.path), now = this.shown(f.path)?.pdf; if (now) this.of.set(f.path, now); else this.note(f, await this.p.app.vault.cachedRead(f));
    if (this.of.get(f.path) !== was && this.shown(f.path)) this.p.column?.again();
  }
  /** Ink whose PDF has another name on the other device, and that one was not here yet: [name here, name there]. */
  private later = new Map<string, [string, string][]>();
  /** A PDF came or went. */
  private async came(path: string) {
    const v = this.p.app.vault; for (const [at, l] of [...this.later]) { const f = v.getFileByPath(at); if (!f) this.later.delete(at); else if (l.some((x) => x.includes(path))) await this.rename(f, l); }
    if ([...this.of].some(([at, b]) => b === path && this.shown(at))) this.p.column?.again();
  }
  /** The names of PDFs that differ in two versions of one notebook: ours first. */
  private static differ(a: Doc, b: Doc): [string, string][] {
    const out = new Map<string, string>(), add = (x?: string, y?: string) => { if (x && y && x !== y) out.set(x, y); }, by = new Map(b.pages.filter((g) => g.id).map((g) => [g.id, g])); add(a.pdf, b.pdf); for (const g of a.pages) { const o = g.id && by.get(g.id); if (o && o.pdf === g.pdf) add(g.from, o.from); } return [...out];
  }
  /** Where the PDF is not here under our name but under the other one, the other one counts. */
  private async rename(f: TFile, l: [string, string][]) {
    const v = this.p.app.vault, here = (p: string) => !!v.getFileByPath(p), now = l.filter(([a, b]) => !here(a) && here(b)), rest = l.filter((x) => !now.includes(x));
    if (now.length) { const t = await this.change(f, (t) => NewPen.named(t, now)); if (this.kept(f)) { this.note(f, t); if (this.shown(f.path)) this.p.column?.again(); } }
    if (rest.length) this.later.set(f.path, rest); else this.later.delete(f.path);
  }
  /** Which ink of a PDF counts. Where both pens wrote, that of the pen that is switched on, and the other one is a button away. A new one with nothing in it hides no old ink. */
  async pick(pdf: TFile): Promise<TFile | null> {
    const mine = await this.inkOf(pdf), old = this.p.store.twinOf(pdf); if (!mine || !old) return mine ?? old; if (!this.p.engines.get(FINE)) return mine;
    if (!drawn(await this.p.app.vault.cachedRead(mine))) return old;
    const on = this.p.settings.newPen, other = on ? old : mine, n = new Notice(`This PDF also has ink in the ${on ? "old" : "new"} pen. `, 8000); n.messageEl?.createEl("button", { cls: "bd-notice-button", text: "Open that" }).addEventListener("click", () => { n.hide(); void this.p.openFile(other); }); return on ? mine : old;
  }
  bookOf(f: TFile): TFile | null { const b = this.of.get(f.path); return b ? this.p.app.vault.getFileByPath(b) : null; }
  /** Reads the handwriting of the page in front. The words are kept with the page, so Find knows them. */
  async toText(v: PenView) {
    const n = v.pageNow - 1, f = v.file, at = v.things.spot(n), land = v.things.land(n), key = v.pages[n]?.id ?? "p" + (n + 1), note = new Notice("Reading your handwriting …", 0);
    try {
      const pic = (await v.things.image(n, 1400)).toDataURL("image/jpeg", 0.85), said = (await this.p.ai.chat([{ who: "me", text: "Write down the handwriting on this page as plain text, line by line, in its own language. Only the text, nothing else.", pieces: [{ name: "Page", image: pic }] }], "You read handwriting exactly. You never add or explain anything.")).trim(); note.hide();
      if (!said) { new Notice("There was nothing to read."); return; } const i = at(); if (i >= 0) v.edit(() => { v.pages[i].read = said; }); const put = i >= 0 ? v.things.land(i) : land;
      new Said(this.p.app, f, key, said, (text) => { const h = Math.min(900, Math.ceil(text.length / 46 + text.split("\n").length) * 28), k = put(); v.edit(() => v.pages.splice(k + 1, 0, { strokes: [], items: [{ t: "text", x: 80, y: 80, w: 840, h, size: 22, text, up: 1 }] })); v.goTo(k + 2); }).open();
    } catch (e) { note.hide(); new Notice((e as Error).message, 9000); }
  }
  /** Copies that are not joined yet, and the files that decide it: when one of those changes, comes or goes, the copy is looked at again. */
  private waits = new Map<string, string[]>();
  /** PDFs that went away while the app was open: renamed, when the same ink is under another name. */
  private went = new Set<string>();
  private get dir(): Place { return { dir: this.p.manifest.dir ?? this.p.app.vault.configDir + "/plugins/base-desk", own: this.p.device }; }
  /** One after the other: there may be several copies of one notebook. */
  private line: Promise<unknown> = Promise.resolve();
  private look(f: TFile) { window.setTimeout(() => { this.line = this.line.then(() => this.bring(f)).catch((e) => console.error("Base Desk: two versions", f.path, e)); }, 1500); }
  private static named(t: string, l: [string, string][]) { return l.reduce((t, [a, b]) => t.split(JSON.stringify(a)).join(JSON.stringify(b)), t); }
  /** Two paths with one and the same PDF, as just after a rename. */
  private async same(a: TFile, b: TFile) {
    if (a.stat.size !== b.stat.size) return false; // read one after the other, for a book can be big
    const sum = async (f: TFile) => { const b = await this.p.app.vault.readBinary(f), n = b.byteLength >> 2, w = new Int32Array(b, 0, n); let x = 7, y = 11; const add = (c: number) => { x = Math.imul(x ^ c, 2654435761) ^ (x >>> 15); y = Math.imul(y ^ c, 1597334677) ^ (y >>> 13); }; for (let i = 0; i < n; i++) add(w[i]); for (const c of new Uint8Array(b, n * 4)) add(c); return x + " " + y; };
    return (await sum(a)) === (await sum(b));
  }
  /** Two devices wrote in the same notebook: what is in the other version goes into ours, then that copy goes to Trash. */
  private async bring(other: TFile) {
    const v = this.p.app.vault, l: string[] = []; for (let at = other.path; TWO.test(at); ) l.unshift((at = at.replace(TWO, ""))); // a copy of a copy goes into the notebook itself
    const own = l.map((at) => v.getFileByPath(at)).find((f) => f); if (this.p.gone || !own || v.getFileByPath(other.path) !== other) return; await this.into(other, own);
  }
  private async into(other: TFile, own: TFile): Promise<void> {
    const v = this.p.app.vault, here = (p: string) => v.getFileByPath(p), raw = await v.read(other), young = Date.now() - other.stat.ctime < 864e5; if (!raw.trim()) return; const theirs = read(raw); await restore(v, this.dir, own.path); const ours = await v.read(own); if (torn(ours)) throw new Error("the notebook here is damaged");
    if (raw === ours && young) { this.waits.set(other.path, [own.path]); return; } // the other version of the file itself is still on its way: this copy may soon be the only place where ours is
    const a = read(ours), x = a.pdf && here(a.pdf), y = theirs.pdf && here(theirs.pdf); if (a.pdf && theirs.pdf && a.pdf !== theirs.pdf) {
      const one = x && y ? await this.same(x, y) : null, kin = akin(a, theirs); if (one === false || (one && !kin && !young)) return this.apart(other, own, theirs.pdf);
      if (!kin && !this.went.has(x ? theirs.pdf : a.pdf)) { this.waits.set(other.path, [own.path, a.pdf, theirs.pdf]); return; } // renamed, or another PDF that is still on its way: nobody can say yet
    }
    // A PDF that was renamed on one of the two: joined under our name for it, then the name counts under which it is here.
    const names: [string, string][] = []; for (const [m, n] of NewPen.differ(a, theirs)) { const x = here(m), y = here(n); if (!x || !y || (await this.same(x, y))) names.push([m, n]); }
    const text = NewPen.named(raw, names.filter(([m, n]) => !here(m) || !here(n)).map(([m, n]) => [n, m])), now = names.filter(([m, n]) => !here(m) && here(n)), done = await aside(v, this.dir, own.path, ours), open = this.shown(own.path); if (replaces(a, read(text))) await keep(own.path, ours, true).catch((e) => console.error("Base Desk: earlier versions", e));
    const disk = () => v.adapter.read(own.path); try { if (open) {
      await open.join(text); const full = open.getViewData(); if (torn(await disk()) && !(await mend(v, own, torn, () => (open.file === own && !open.opening ? open.getViewData() : full)))) throw new Error("the joined notebook was not written whole");
      const is = await disk(); if (!holds(read(is), read(text))) await open.join(is); // the sync wrote there just now
      if (!holds(read(await disk()), read(text))) throw new Error("the joined notebook is not in its file yet");
    } else await safely(v, own, (t) => NewPen.named(joined(t, text), now)); } catch (e) { void this.tidy(disk, a, done); throw e; }
    if (names.length) await this.rename(own, names); if (!torn(await disk())) await done(); if ((await v.read(other)) !== raw || !holds(read(await disk()), theirs)) { this.look(other); return; }
    await this.p.app.fileManager.trashFile(other); new Notice(`${this.p.store.name(own)} was written on two devices. Both are together in it now.`, 9000);
  }
  /** A join that failed: once the notebook is whole again with all that was in it, what was put down before is not needed, and must not come back later. */
  private async tidy(disk: () => Promise<string>, had: Doc, done: () => Promise<void>) {
    for (let ms = 0; !this.p.gone; ms = Math.min(60000, ms * 2 || 2000)) { if (ms) await new Promise((r) => window.setTimeout(r, ms)); const t = await disk().catch(() => null); if (t === null) return; if (!torn(t)) { if (holds(read(t), had)) await done(); return; } }
  }
  /** Ink of another PDF came in the file of an open notebook. A PDF that was only renamed is still the same one. */
  private async differs(a: Doc, b: Doc) { const v = this.p.app.vault, x = v.getFileByPath(a.pdf!), y = v.getFileByPath(b.pdf!); return !x ? false : y ? !(await this.same(x, y)) : !akin(a, b); }
  /** One parting after the other: a notebook can be open twice, and both have ink for the same file. */
  private parts: Promise<unknown> = Promise.resolve(); private parted = new Map<string, TFile>();
  /** The file that has the ink of this PDF already: made a moment ago for another tab, or there before. A damaged one is left alone. */
  private async ownInk(f: TFile, pdf: string, made?: TFile): Promise<TFile | null> {
    const v = this.p.app.vault, all = this.kept(f) ? (await NewPen.mark(this.p.app, this.p.store.keptDir(), pdf)).sort().filter((x) => x !== f.path && !TWO.test(x)).map((x) => v.getFileByPath(x)) : [];
    for (const x of [made, ...all]) if (x && x !== f && v.getFileByPath(x.path) === x) try { if (read(await v.read(x)).pdf === pdf) return x; } catch { /* damaged */ } return null;
  }
  /** What is written here goes into a file of its own. The one it was in belongs to the other PDF now. */
  private async aside(f: TFile, to: TFile | null, text: string, mine: string, theirs: string, had: string): Promise<TFile> {
    const v = this.p.app.vault, name = mine.split("/").pop()!, key = f.path + "\n" + mine; if (to && v.getFileByPath(to.path) === to) { await this.change(to, (t) => (t === had ? text : joined(t, text))); return to; }
    const own = await this.ownInk(f, mine, this.parted.get(key)); if (own) { await this.change(own, (t) => joined(t, text)); this.parted.set(key, own); this.of.set(own.path, mine); this.of.set(f.path, theirs); this.p.column?.again(); return own; }
    const at = await this.free(f.parent?.path ?? "", name.replace(/\.pdf$/i, "")); let made: TFile | null = null; await before(v, this.dir, at, "", text, true); try { made = await v.create(at, text); if ((await v.read(made)) !== text) throw new Error("it was not written whole"); }
    catch (e) { const half = v.getFileByPath(at); if (half) await v.delete(half).catch(() => {}); else if (await v.adapter.exists(at).catch(() => false)) await v.adapter.remove(at).catch(() => {}); void done(v, this.dir, at); throw e; } void done(v, this.dir, at); // free() chose a name nobody had
    this.parted.set(key, made); this.of.set(made.path, mine); this.of.set(f.path, theirs); if (!v.getFileByPath(theirs)) this.later.set(made.path, [[mine, theirs]]); this.p.column?.again(); new Notice(`Two PDFs named "${name}" were written on. Each keeps its own ink.`, 9000); return made;
  }
  /** Two PDFs of one name, each written on: the copy becomes the ink of its own PDF, or goes into that when it is there. */
  private async apart(other: TFile, own: TFile, pdf: string) {
    const a = this.p.app, at = this.kept(own) ? (await NewPen.mark(a, this.p.store.keptDir(), pdf)).sort().find((x) => x !== own.path && !TWO.test(x)) : "", had = at && a.vault.getFileByPath(at); if (had) return this.into(other, had);
    const from = other.path, to = await this.free(own.parent?.path ?? "", pdf.split("/").pop()!.replace(/\.pdf$/i, "")); await a.fileManager.renameFile(other, to); this.of.delete(from); this.of.set(to, pdf); this.p.column?.again(); new Notice(`Two PDFs named "${pdf.split("/").pop()}" were written on. Each keeps its own ink.`, 9000);
  }
  /** Writing by hand in the middle of a typed note: a small page of its own, shown where the cursor is. */
  async sketch(m: MarkdownView) {
    const n = m.file; if (!n) return; const a = this.p.app, at = await a.fileManager.getAvailablePathForAttachment(`${n.basename}, by hand.basepen`, n.path), f = await a.vault.create(at, write({ ...empty(), pages: [{ strokes: [], h: 700 }], set: { } })), e = m.editor, c = e.getCursor();
    e.replaceSelection(`${c.ch ? "\n\n" : ""}![[${f.path}]]\n`); await m.save(); await this.p.openFile(f);
  }
  /** Everything to find a notebook by: its tags, page names, typed words and handwriting that was read. */
  static words(text: string): string {
    const out: string[] = [], say = (q: string) => { try { return JSON.parse(q) as string; } catch { return ""; } };
    for (const m of text.matchAll(/"tags":\[([^\]]*)\]/g)) for (const t of m[1].match(/"(?:[^"\\]|\\.)*"/g) ?? []) out.push("#" + say(t));
    for (const m of text.matchAll(/"(?:text|read|name|tex)":("(?:[^"\\]|\\.)*")/g)) out.push(say(m[1])); for (const m of text.matchAll(/"cells":\[((?:\[(?:"(?:[^"\\]|\\.)*",?)*\],?)*)\]/g)) for (const c of m[1].match(/"(?:[^"\\]|\\.)*"/g) ?? []) out.push(say(c)); return out.filter((t) => !/^Layer \d+$/.test(t)).join("\n");
  }
  get on() { return this.p.settings.newPen; }
  /** What can be done with a file while the new pen is on. */
  offers(f: TFile): [string, string, () => void][] {
    if (!this.on) return []; const run = (w: () => Promise<unknown>) => () => void w().catch((e) => { console.error("Base Desk: new pen", e); new Notice((e as Error).message.replace(/\.?$/, "."), 10000); });
    if (f.extension === "pdf") return [["Write with the new pen", "pen-line", run(() => this.pdf(f))]];
    return OLD.test(f.name) ? [["Open a copy in the new pen", "pen-line", run(() => this.copy(f))]] : [];
  }
  private async free(dir: string, name: string) { const at = (n: number) => `${dir && dir !== "/" ? dir + "/" : ""}${name}${n > 1 ? " " + n : ""}.basepen`; let n = 1; while (this.p.store.taken(at(n))) n++; return at(n); }
  /** A notebook with this in it, in that folder. The very same one is opened, not made twice. */
  async page(dir: string, name: string, d: Doc) {
    const v = this.p.app.vault, text = write(d), had = v.getFileByPath(`${dir && dir !== "/" ? dir + "/" : ""}${name}.basepen`); await this.p.openFile(had && (await v.read(had)) === text ? had : await v.create(await this.free(dir, name), text));
  }
  /** What the new pen wrote on this PDF. */
  async inkOf(book: TFile): Promise<TFile | null> {
    const l = await NewPen.mark(this.p.app, this.p.store.keptDir(), book.path), at = l.find((x) => !TWO.test(x)) ?? l[0]; return at ? this.p.app.vault.getFileByPath(at) : null;
  }
  async make(): Promise<TFile> {
    const set = (this.p.engines.get(FINE) as any)?.settings?.newNotebookFolder, own = typeof set === "string" && set.trim() ? normalizePath(set) : "", up = this.p.app.fileManager.getNewFileParent(""), dir = own || (up.isRoot() || this.p.store.kept(up.path + "/x") ? "" : up.path); // where notebooks went before
    if (own) await this.p.store.folder(own); const f = await this.p.app.vault.create(await this.free(dir, "Notebook " + moment().format("YYYY-MM-DD HHmm")), write({ ...empty(), paper: "blank" })); await this.p.openFile(f); return f;
  }
  /** Ink on this PDF in a folder the Desk had before, while there is some in ours too. */
  private async more(book: TFile, had: TFile) {
    const v = this.p.app.vault; if (!this.kept(had)) return; for (const p of await NewPen.elsewhere(this.p.app, this.p.store.keptDir(), book.path)) {
      const f = v.getFileByPath(p); if (!f || far(p) || TWO.test(p)) continue; try { const d = read(await v.read(f)); if (d.pdf !== book.path || holds(read(await v.read(had)), d)) continue; } catch { continue; /* damaged */ }
      beside(this.p, f, () => { const p = this.line.then(async () => { if (v.getFileByPath(f.path) === f && v.getFileByPath(had.path) === had) await this.into(f, had); }); this.line = p.catch(() => {}); return p; });
    }
  }
  /** The ink on a PDF is a file of its own, out of sight. The PDF is never changed. */
  async pdf(book: TFile, open: (f: TFile) => Promise<unknown> = (f) => this.p.openFile(f)): Promise<TFile> {
    const v = this.p.app.vault, s = this.p.store, dir = s.keptDir(), had = await this.inkOf(book); if (had) { this.of.set(had.path, book.path); await open(had); void this.more(book, had).catch((e) => console.error("Base Desk: ink elsewhere", e)); return had; }
    const twin = s.twinOf(book); if (twin && OLD.test(twin.name)) return this.copy(twin); // what was written on it with the old pen comes along
    await s.folder(dir); const f = await v.create(await this.free(dir, book.basename), write({ ...empty(), pdf: book.path, ...(await this.marked(book)) })); this.of.set(f.path, book.path); await open(f); return f;
  }
  /** Bookmarks of a PDF come along as stars, so its pages are made at once. */
  private async marked(book: TFile): Promise<Partial<Doc>> {
    const marks = this.p.settings.marks?.[book.path]; if (!marks?.length) return {};
    try { const doc = await Back.open(this.p.app, book.path); try { const pages = await Back.pages(doc); return { pages: pages.map((g, i) => (marks.includes(i + 1) ? { ...g, star: 1 as const } : g)), set: { leaves: pages.length } }; } finally { void (doc as any).destroy?.(); } } catch (e) { console.error("Base Desk: bookmarks", e); return {}; }
  }
  /** A copy of an old notebook. It lies outside the folder of the old one, so nothing that happens to that touches it. */
  async copy(old: TFile): Promise<TFile> {
    const v = this.p.app.vault, main = await v.read(old), id = pagesOf(main), up = old.parent && !old.parent.isRoot() ? old.parent.path + "/" : "", files = id ? v.getFiles().filter((f) => f.extension === "md" && f.path.startsWith(`${up}Pages/${id}/`)) : [];
    const got = await convert(main, await Promise.all(files.map((f) => v.read(f)))), book = this.p.store.bookOf(old), own = this.p.store.ownDir(old)?.parent ?? old.parent, dir = book ? this.p.store.keptDir() : own && !own.isRoot() && !this.p.store.kept(own.path + "/x") ? own.path : "";
    if (book) { got.doc.pdf = book.path; await this.p.store.folder(dir); }
    const f = await v.create(await this.free(dir, (book?.basename ?? old.name.replace(OLD, "")) + " (new pen)"), write(got.doc)); if (book) this.of.set(f.path, book.path); await this.p.openFile(f);
    new Notice(`Copied: ${got.pages} ${got.pages === 1 ? "page" : "pages"}. The old notebook stays as it is.${got.left.length ? ` Not in the copy: ${got.left.join(", ")}.` : ""}`, got.left.length ? 15000 : 6000); return f;
  }
  /** A PDF or picture got another name: the pages that show it follow. */
  private async follow(from: string, to: string) {
    const a = JSON.stringify(from), b = JSON.stringify(to); for (const l of this.p.app.workspace.getLeavesOfType(TYPE)) (l.view as PenView).follow?.(from, to); for (const f of this.p.app.vault.getFiles()) if (f.extension === "basepen") try { if (this.of.get(f.path) === from) this.of.set(f.path, to); if (!(await this.p.app.vault.cachedRead(f)).includes(a)) continue; await this.change(f, (t) => t.split(a).join(b)); } catch (e) { this.shown(f.path)?.changed(); console.error("Base Desk: a renamed PDF", f.path, e); }
  }
  /** The files the new pen wrote on a PDF. They go along when it goes to Trash. */
  static async mark(app: App, dir: string, book: string): Promise<string[]> { const l = await NewPen.on(app, (p) => p.startsWith(dir + "/"), book); return l.length ? l : (await NewPen.elsewhere(app, dir, book)); }
  /** Ink on this PDF in a folder the Desk had before, as when its settings were reset. */
  static elsewhere(app: App, dir: string, book: string) { return NewPen.on(app, (p) => /\/Kept with PDFs\/[^/]+$/.test(p) && !p.startsWith(dir + "/"), book).then((l) => l.sort((a, b) => far(a) - far(b) || a.localeCompare(b))); }
  private static on(app: App, at: (p: string) => boolean, book: string) { return Promise.all(app.vault.getFiles().filter((f) => f.extension === "basepen" && at(f.path)).map(async (f) => (await app.vault.cachedRead(f)).slice(0, 4000).includes(`"pdf":${JSON.stringify(book)}`) ? f.path : "")).then((l) => l.filter(Boolean)); }
  static blank(text: string) { try { const d = read(text); return d.pages.every((g) => !g.strokes.length && !g.items?.length); } catch { return false; } }
}
/** Pages written by hand, inside a typed note. A tap opens them to write on. */
class Shown extends Component {
  constructor(private p: BaseDesk, private el: HTMLElement, private file: TFile, private sub: string) { super(); }
  onload() { this.el.addClass("bd-pen-shown"); this.registerEvent(this.p.app.vault.on("modify", (f) => { if (f === this.file) void this.loadFile(); })); this.registerDomEvent(this.el, "click", (e) => { e.preventDefault(); e.stopPropagation(); void this.p.openFile(this.file); }); }
  async loadFile() {
    try { const d = read(await this.p.app.vault.cachedRead(this.file)), one = +(/page=(\d+)/.exec(this.sub ?? "")?.[1] ?? 0), list = one ? [one] : d.pages.map((g, i) => (g.strokes.length || g.items?.length || g.pdf ? i + 1 : 0)).filter(Boolean).slice(0, 20), made: HTMLElement[] = []; for (const n of list) { const s = await thumb(this.p.app, d, n, 1400, true); if (s) made.push(createEl("img", { attr: { src: s, alt: `${this.file.basename}, page ${n}` } })); }
      this.el.empty(); if (made.length) this.el.append(...made); else this.el.createDiv({ cls: "bd-under", text: "Tap to write by hand" }); } catch { this.el.setText("This page could not be shown."); }
  }
}
/** What was read, to put right. Words that were changed are there again the next time this page is read. */
class Said extends Keeping<{ said: string; text: string }> {
  private t!: HTMLTextAreaElement;
  constructor(app: App, at: TFile | null, key: string, private said: string, private page: (text: string) => void) { super(app, { at, key }, "said"); }
  protected written() { return this.t.value !== this.said && this.t.value.trim() ? { said: this.said, text: this.t.value } : null; }
  onOpen() {
    this.titleEl.setText("Your writing as text"); this.modalEl.addClass("bd-modal"); const had = this.before(), t = (this.t = this.contentEl.createEl("textarea", { cls: "bd-said" })); t.value = !had ? this.said : had.said === this.said ? had.text : had.text + "\n\n" + this.said; t.rows = 12; t.style.width = "100%";
    const f = this.contentEl.createDiv({ cls: "bd-modal-foot" }); f.createEl("button", { cls: "bd-button", text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.value).then(() => new Notice("Copied.")); f.createEl("button", { cls: "bd-solid", text: "Put on a new page" }).onclick = () => void this.keep(() => this.page(t.value));
  }
}
