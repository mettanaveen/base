import { FuzzySuggestModal, Notice, Plugin, type TFile } from "obsidian";
import { empty, write } from "./ink";
import { convert, pagesOf } from "./old";
import { PenView, VIEW } from "./view";
const PATH = "Pen test.basepen";
export default class BasePen extends Plugin {
  async onload() {
    this.registerView(VIEW, (leaf) => new PenView(leaf)); this.registerExtensions(["basepen"], VIEW);
    const go = () => void this.openPage().catch((e) => new Notice("The pen test could not be opened: " + (e as Error).message, 8000));
    this.addRibbonIcon("pen-line", "Pen test", go); this.addCommand({ id: "open", name: "Open the pen test", callback: go });
    this.addCommand({ id: "pdf", name: "Write on a PDF", callback: () => new PickPdf(this, (f) => void this.onPdf(f).catch((e) => new Notice((e as Error).message, 8000))).open() });
    this.addCommand({ id: "old", name: "Open a FineNotes notebook", callback: () => new PickOld(this, (f) => void this.onOld(f).catch((e) => new Notice((e as Error).message, 10000))).open() });
  }
  private async openPage() {
    const v = this.app.vault, f: TFile = v.getFileByPath(PATH) ?? (await v.create(PATH, "")), had = this.app.workspace.getLeavesOfType(VIEW)[0], leaf = had ?? this.app.workspace.getLeaf("tab");
    if (!had) await leaf.openFile(f); this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }
  /** Makes a new file beside a FineNotes notebook. The notebook itself is only read. */
  async onOld(old: TFile) {
    const v = this.app.vault, main = await v.read(old), id = pagesOf(main), dir = `${old.parent && old.parent.path !== "/" ? old.parent.path + "/" : ""}Pages/${id}`, files = id ? v.getMarkdownFiles().filter((f) => f.path.startsWith(dir + "/")) : [];
    const got = await convert(main, await Promise.all(files.map((f) => v.read(f)))), base = old.path.replace(OLD, ""); let path = base + ".basepen"; for (let i = 2; v.getAbstractFileByPath(path); i++) path = `${base} ${i}.basepen`;
    const f = await v.create(path, write(got.doc)); await this.app.workspace.getLeaf("tab").openFile(f); new Notice(`${got.pages} ${got.pages === 1 ? "page" : "pages"} opened.${got.left.length ? ` Not shown yet: ${got.left.join(", ")}.` : ""} The old notebook is unchanged.`, got.left.length ? 15000 : 6000); return got;
  }
  /** The ink of a PDF stands beside it: Book.pdf, Book.basepen. */
  async onPdf(pdf: TFile) {
    const path = pdf.path.replace(/\.pdf$/i, "") + ".basepen", v = this.app.vault, f: TFile = v.getFileByPath(path) ?? (await v.create(path, write({ ...empty(), pdf: pdf.path }))); await this.app.workspace.getLeaf("tab").openFile(f);
  }
}
const OLD = /\.(notebook|page|ink)\.md$/i;
class PickOld extends FuzzySuggestModal<TFile> {
  constructor(p: Plugin, private go: (f: TFile) => void) { super(p.app); this.setPlaceholder("Which notebook? The old one stays as it is."); }
  getItems() { return this.app.vault.getMarkdownFiles().filter((f) => OLD.test(f.path)); } getItemText(f: TFile) { return f.path.replace(OLD, ""); } onChooseItem(f: TFile) { this.go(f); }
}
class PickPdf extends FuzzySuggestModal<TFile> {
  constructor(p: Plugin, private go: (f: TFile) => void) { super(p.app); this.setPlaceholder("Which PDF?"); }
  getItems() { return this.app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "pdf"); } getItemText(f: TFile) { return f.path; } onChooseItem(f: TFile) { this.go(f); }
}
