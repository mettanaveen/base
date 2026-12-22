import { Notice, Plugin, type TFile } from "obsidian";
import { PenView, VIEW } from "./view";
const PATH = "Pen test.basepen";
export default class BasePen extends Plugin {
  async onload() {
    this.registerView(VIEW, (leaf) => new PenView(leaf)); this.registerExtensions(["basepen"], VIEW);
    const go = () => void this.openPage().catch((e) => new Notice("The pen test could not be opened: " + (e as Error).message, 8000));
    this.addRibbonIcon("pen-line", "Pen test", go); this.addCommand({ id: "open", name: "Open the pen test", callback: go });
  }
  private async openPage() {
    const v = this.app.vault, f: TFile = v.getFileByPath(PATH) ?? (await v.create(PATH, "")), had = this.app.workspace.getLeavesOfType(VIEW)[0], leaf = had ?? this.app.workspace.getLeaf("tab");
    if (!had) await leaf.openFile(f); this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }
}
