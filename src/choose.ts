import { Modal, setIcon } from "obsidian";
import type BaseDesk from "./main";

export type Known = { icon: string; name: string };
/** Which tools stand in a bar. What is hidden is not gone: it is switched on again here. */
export class ChooseTools extends Modal {
  constructor(private p: BaseDesk, private bar: "page" | "desk", private here: Known[], private more: Known[] = []) { super(p.app); }
  onOpen() { this.modalEl.addClasses(["bd-modal", "bd-choose"]); this.titleEl.setText(this.bar === "page" ? "Choose your tools" : "Choose your left bar"); this.draw(); }
  onClose() { this.contentEl.empty(); }
  private draw() {
    const el = this.contentEl, s = this.p.settings, at = el.scrollTop; el.empty();
    const off = this.bar === "page" ? s.toolsOff : s.navOff, put = (c: object) => void this.p.set(c, false).then(() => { this.p.column.again(); this.p.eachDesk((d) => d.refresh()); this.draw(); });
    const flip = (l: string[], n: string) => l.includes(n) ? l.filter((x) => x !== n) : [...l, n];
    el.createDiv({ cls: "bd-under", text: this.bar === "page" ? "Tap to show or hide. It counts for notebooks, PDFs, notes and drawings on this device." : "Tap to show or hide. It counts on this device." });
    const list = (title: string, l: Known[], on: (n: string) => boolean, act: (n: string) => void) => {
      if (!l.length) return; if (title) el.createEl("h3", { text: title }); const box = el.createDiv({ cls: "bd-choose-list" });
      for (const k of l) { const yes = on(k.name), b = box.createEl("button", { cls: "bd-choose-one" + (yes ? " is-on" : ""), attr: { "aria-pressed": String(yes) } }); setIcon(b.createSpan(), k.icon); b.createSpan({ text: k.name }); setIcon(b.createSpan({ cls: "bd-choose-tick" }), yes ? "check" : "plus"); b.onclick = () => act(k.name); }
    };
    list("", this.here, (n) => !off.includes(n), (n) => put(this.bar === "page" ? { toolsOff: flip(off, n) } : { navOff: flip(off, n) }));
    list("Add from More", this.more, (n) => s.toolsOn.includes(n), (n) => put({ toolsOn: flip(s.toolsOn, n) }));
    const foot = el.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-button", text: "As it was" }).onclick = () => put(this.bar === "page" ? { toolsOff: [], toolsOn: [] } : { navOff: [] });
    foot.createEl("button", { cls: "bd-solid", text: "Done" }).onclick = () => this.close(); el.scrollTop = at;
  }
}
