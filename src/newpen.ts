import { type App, Component, type MarkdownView, Modal, Notice, Platform, TFile, moment, normalizePath } from "obsidian";
import { FINE } from "./engines";
import type BaseDesk from "./main";
import { empty, read, write } from "./pen/ink";
import { convert, pagesOf } from "./pen/old";
import { joined } from "./pen/keep";
import { thumb } from "./pen/thumb";
import { PenView, around_ } from "./pen/view";

/** The Drive sync puts the version of the other device beside ours under this name. */
const TWO = / \(conflict \d{4}-\d\d-\d\d \d{4}[^()]*\)[^()]*(?=\.basepen$)/;
const TYPE = "base-desk-pen", OLD = /\.(notebook|page|ink)\.md$/i;
/** Our own pen. It is a choice: until it is switched on, everything is written as before. */
export class NewPen {
  constructor(private p: BaseDesk) {
    around_.type = TYPE; around_.lab = false; Object.defineProperty(around_, "bare", { get: () => p.settings.leftBar }); around_.back = () => void p.openDesk();
    around_.more = (v) => around_.bare ? [] : [["Go to a page", "book-open", () => p.goToPage(v.pageNow, v.pageCount, (n) => v.goTo(n))], ["This file", "file-cog", () => { if (v.file) p.fileMenu(v, v.file); }]];
    around_.wrote = (v, n) => { const f = v.file; if (f) p.history.pen(this.bookOf(f)?.path ?? f.path, n); };
    const shown = (p.app as any).embedRegistry; try { shown?.registerExtension("basepen", (at: { containerEl: HTMLElement }, f: TFile, sub: string) => new Shown(p, at.containerEl, f, sub)); p.register(() => shown?.unregisterExtension?.("basepen")); } catch { /* another plugin shows them */ }
    p.app.workspace.onLayoutReady(() => { const look = (f: unknown) => { if (f instanceof TFile && f.extension === "basepen" && TWO.test(f.name)) window.setTimeout(() => void this.bring(f).catch((e) => console.error("Base Desk: two versions", e)), 1500); }; p.registerEvent(p.app.vault.on("create", look)); p.app.vault.getFiles().forEach(look); });
    around_.link = (v, n) => { const f = v.file!; return `[[${p.app.metadataCache.fileToLinktext(f, "", false)}#page=${n}|${f.basename}, page ${n}]]`; };
    around_.readInk = async (picture, as) => { const t = await p.ai.chat([{ who: "me", text: as === "math" ? "Write the formula in this picture as LaTeX. Only the LaTeX, without dollar signs or anything else." : "Write down the handwriting in this picture as plain text, line by line, in its own language. Only the text, nothing else.", pieces: [{ name: "Writing", image: picture }] }], "You read handwriting exactly. You never add or explain anything."); return as === "math" ? t.replace(/^\s*(?:```\w*|\$+|\\\[)|(?:```|\$+|\\\])\s*$/g, "").trim() : t; };
    p.registerView(TYPE, (leaf) => { const v = new PenView(leaf); v.things.extra = () => [["Writing to text", "scan-text", () => void this.toText(v)]]; return v; });
    p.app.workspace.onLayoutReady(() => void this.learn().catch((e) => console.error("Base Desk: ink on PDFs", e)));
    // The separate pen test opens these files itself where it is installed, so it goes first.
    const take = () => { try { p.registerExtensions(["basepen"], TYPE); } catch { /* the pen test has them */ } };
    if ((p.app as any).plugins?.manifests?.["base-pen-test"]) p.app.workspace.onLayoutReady(() => window.setTimeout(() => { if (!p.gone) take(); }, 2000)); else take();
    p.registerEvent(p.app.workspace.on("file-menu", (m, f) => { if (f instanceof TFile) for (const [t, i, go] of this.offers(f)) m.addItem((x) => x.setTitle(t).setIcon(i).onClick(go)); }));
    p.registerEvent(p.app.vault.on("rename", (f, from) => { if (f instanceof TFile && /^(pdf|png|jpe?g|webp|gif|svg|m4a|webm|mp3|wav|ogg|aac)$/i.test(f.extension)) void this.follow(from, f.path); }));
  }
  /** Which PDF each ink file belongs to. */
  private of = new Map<string, string>();
  private async learn() { const v = this.p.app.vault, dir = this.p.store.keptDir() + "/"; for (const f of v.getFiles()) if (f.extension === "basepen" && f.path.startsWith(dir)) this.note(f, await v.cachedRead(f)); this.p.column?.again(); }
  private note(f: TFile, text: string) { const m = /"pdf":("(?:[^"\\]|\\.)*"),"pages"/.exec(text.slice(0, 6000)); if (m) this.of.set(f.path, JSON.parse(m[1]) as string); }
  bookOf(f: TFile): TFile | null { const b = this.of.get(f.path); return b ? this.p.app.vault.getFileByPath(b) : null; }
  /** Reads the handwriting of the page in front. The words are kept with the page, so Find knows them. */
  async toText(v: PenView) {
    const n = v.pageNow - 1, note = new Notice("Reading your handwriting …", 0);
    try {
      const pic = (await v.things.image(n, 1400)).toDataURL("image/jpeg", 0.85), said = (await this.p.ai.chat([{ who: "me", text: "Write down the handwriting on this page as plain text, line by line, in its own language. Only the text, nothing else.", pieces: [{ name: "Page", image: pic }] }], "You read handwriting exactly. You never add or explain anything.")).trim(); note.hide();
      const g = v.pages[n]; if (!said || !g) { new Notice("There was nothing to read."); return; } v.edit(() => { v.pages[n].read = said; }); new Said(this.p.app, said, () => { const h = Math.min(900, Math.ceil(said.length / 46 + said.split("\n").length) * 28); v.edit(() => v.pages.splice(n + 1, 0, { strokes: [], items: [{ t: "text", x: 80, y: 80, w: 840, h, size: 22, text: said, up: 1 }] })); v.goTo(n + 2); }).open();
    } catch (e) { note.hide(); new Notice((e as Error).message, 9000); }
  }
  /** Two devices wrote in the same notebook: what is in the other version goes into ours, then that copy goes to Trash. */
  private async bring(other: TFile) {
    const v = this.p.app.vault, own = v.getFileByPath(other.path.replace(TWO, "")); if (!own || own === other || !v.getFileByPath(other.path)) return; const text = await v.read(other); if (!text.trim()) return; read(text);
    const open = this.p.app.workspace.getLeavesOfType(TYPE).map((l) => l.view as PenView).find((w) => w.file?.path === own.path); if (open) await open.join(text); else await v.process(own, (t) => joined(t, text));
    await this.p.app.fileManager.trashFile(other); new Notice(`${this.p.store.name(own)} was written on two devices. Both are together in it now.`, 9000);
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
    for (const m of text.matchAll(/"(?:text|read|name|tex)":("(?:[^"\\]|\\.)*")/g)) out.push(say(m[1])); return out.filter((t) => !/^Layer \d+$/.test(t)).join("\n");
  }
  get on() { return this.p.settings.newPen; }
  /** What can be done with a file while the new pen is on. */
  offers(f: TFile): [string, string, () => void][] {
    if (!this.on) return []; const run = (w: () => Promise<unknown>) => () => void w().catch((e) => { console.error("Base Desk: new pen", e); new Notice((e as Error).message + ".", 10000); });
    if (f.extension === "pdf") return [["Write with the new pen", "pen-line", run(() => this.pdf(f))]];
    return OLD.test(f.name) ? [["Open a copy in the new pen", "pen-line", run(() => this.copy(f))]] : [];
  }
  private async free(dir: string, name: string) { const v = this.p.app.vault, at = (n: number) => `${dir && dir !== "/" ? dir + "/" : ""}${name}${n > 1 ? " " + n : ""}.basepen`; let n = 1; while (v.getAbstractFileByPath(at(n))) n++; return at(n); }
  /** What the new pen wrote on this PDF. */
  async inkOf(book: TFile): Promise<TFile | null> {
    const [at] = await NewPen.mark(this.p.app, this.p.store.keptDir(), book.path); return at ? this.p.app.vault.getFileByPath(at) : null;
  }
  async make(): Promise<TFile> {
    const set = (this.p.engines.get(FINE) as any)?.settings?.newNotebookFolder, own = typeof set === "string" && set.trim() ? normalizePath(set) : "", up = this.p.app.fileManager.getNewFileParent(""), dir = own || (up.isRoot() || this.p.store.kept(up.path + "/x") ? "" : up.path); // where notebooks went before
    if (own) await this.p.store.folder(own); const f = await this.p.app.vault.create(await this.free(dir, "Notebook " + moment().format("YYYY-MM-DD HHmm")), write({ ...empty(), paper: "blank" })); await this.p.openFile(f); return f;
  }
  /** The ink on a PDF is a file of its own, out of sight. The PDF is never changed. */
  async pdf(book: TFile): Promise<TFile> {
    const v = this.p.app.vault, s = this.p.store, dir = s.keptDir(), had = await this.inkOf(book); if (had) { await this.p.openFile(had); return had; }
    const twin = s.twinOf(book); if (twin && OLD.test(twin.name)) return this.copy(twin); // what was written on it with the old pen comes along
    await s.folder(dir); const f = await v.create(await this.free(dir, book.basename), write({ ...empty(), pdf: book.path })); this.of.set(f.path, book.path); await this.p.openFile(f); return f;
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
    const a = JSON.stringify(from), b = JSON.stringify(to); for (const f of this.p.app.vault.getFiles()) if (f.extension === "basepen" && (await this.p.app.vault.cachedRead(f)).includes(a)) { await this.p.app.vault.process(f, (t) => t.split(a).join(b)); if (this.of.get(f.path) === from) this.of.set(f.path, to); }
  }
  /** The files the new pen wrote on a PDF. They go along when it goes to Trash. */
  static mark(app: App, dir: string, book: string) { return Promise.all(app.vault.getFiles().filter((f) => f.extension === "basepen" && f.path.startsWith(dir + "/")).map(async (f) => (await app.vault.cachedRead(f)).slice(0, 4000).includes(`"pdf":${JSON.stringify(book)}`) ? f.path : "")).then((l) => l.filter(Boolean)); }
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
class Said extends Modal {
  constructor(app: App, private text: string, private page: () => void) { super(app); }
  onOpen() { this.titleEl.setText("Your writing as text"); this.modalEl.addClass("bd-modal"); const t = this.contentEl.createEl("textarea", { cls: "bd-said" }); t.value = this.text; t.rows = 12; t.style.width = "100%"; const f = this.contentEl.createDiv({ cls: "bd-modal-foot" }); f.createEl("button", { cls: "bd-button", text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.value).then(() => new Notice("Copied.")); f.createEl("button", { cls: "bd-solid", text: "Put on a new page" }).onclick = () => { this.close(); this.page(); }; }
}
