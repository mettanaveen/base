import { FuzzySuggestModal, Notice, Plugin, type TFile } from "obsidian";
import { empty, write } from "./ink";
import { PenView, VIEW } from "./view";
const PATH = "Pen test.basepen";
export default class BasePen extends Plugin {
  async onload() {
    this.registerView(VIEW, (leaf) => new PenView(leaf)); this.registerExtensions(["basepen"], VIEW);
    const go = () => void this.openPage().catch((e) => new Notice("The pen test could not be opened: " + (e as Error).message, 8000));
    this.addRibbonIcon("pen-line", "Pen test", go); this.addCommand({ id: "open", name: "Open the pen test", callback: go });
    this.addCommand({ id: "pdf", name: "Write on a PDF", callback: () => new PickPdf(this, (f) => void this.onPdf(f).catch((e) => new Notice((e as Error).message, 8000))).open() });
  }
  private async openPage() {
    const v = this.app.vault, f: TFile = v.getFileByPath(PATH) ?? (await v.create(PATH, "")), had = this.app.workspace.getLeavesOfType(VIEW)[0], leaf = had ?? this.app.workspace.getLeaf("tab");
    if (!had) await leaf.openFile(f); this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }
  /** The ink of a PDF stands beside it: Book.pdf, Book.basepen. */
  async onPdf(pdf: TFile) {
    const path = pdf.path.replace(/\.pdf$/i, "") + ".basepen", v = this.app.vault, f: TFile = v.getFileByPath(path) ?? (await v.create(path, write({ ...empty(), pdf: pdf.path }))); await this.app.workspace.getLeaf("tab").openFile(f);
  }
}
class PickPdf extends FuzzySuggestModal<TFile> {
  constructor(p: Plugin, private go: (f: TFile) => void) { super(p.app); this.setPlaceholder("Which PDF?"); }
  getItems() { return this.app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "pdf"); } getItemText(f: TFile) { return f.path; } onChooseItem(f: TFile) { this.go(f); }
}
