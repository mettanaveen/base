import { Menu, Notice, TFile, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { InkSurface, byHand } from "./ink";
import { Win } from "./window";

const PAPERS: [string, string][] = [["White", "#ffffff"], ["Light gray", "#ececec"], ["Gray", "#d4d4d4"], ["Black", "#1a1a1a"]];

/** A small note that floats over any page: typed or written, four grays, folded by its bar. It is kept with your thoughts. */
export class Sticky {
  constructor(private p: BaseDesk) {}
  show(from: TFile | null) {
    const p = this.p, s = p.store, key = "sticky" + Date.now();
    let file: TFile | null = null, ink: InkSurface | null = null, line: Promise<unknown> = Promise.resolve(), wait = 0, pen = byHand(), locked = false, drawn = "";
    const win = new Win(p.app, { key, title: "Sticky note", w: 280, h: 300, onClose: () => { window.clearTimeout(wait); save(); ink?.stop(); p.app.saveLocalStorage("base-desk-win-" + key, null); },
      buttons: [{ icon: "ellipsis", label: "Colour, lock, project", run: () => menu() }] });
    const el = win.body; el.addClass("bd-sticky"); const host = el.parentElement!;
    const text = el.createEl("textarea", { attr: { placeholder: "Write here", "aria-label": "Sticky note" } }), pad = el.createDiv({ cls: "bd-by-ink" }); pad.hide();
    const bar = el.createDiv({ cls: "bd-sticky-bar" });
    const tap = (i: string, n: string, act: () => void) => { const b = bar.createEl("button", { cls: "bd-by-i", attr: { "aria-label": n } }); setIcon(b, i); b.onclick = act; return b; };
    const show = () => { text.toggle(!pen); pad.toggle(pen); type.toggleClass("is-on", !pen); write.toggleClass("is-on", pen); rub.toggle(pen); back.toggle(pen); if (pen && !ink) ink = new InkSurface(pad, { page: 480, changed: () => later() }); if (!pen) text.focus(); };
    const type = tap("case-sensitive", "Type", () => { pen = false; show(); }), write = tap("bd-nib", "Write by hand", () => { pen = true; show(); ink!.use("pen"); rub.removeClass("is-on"); });
    const rub = tap("eraser", "Eraser", () => { ink?.use("eraser"); rub.addClass("is-on"); write.removeClass("is-on"); }), back = tap("undo-2", "Undo", () => ink?.undo());
    // One at a time, so a quick second save cannot make a second note.
    const save = () => { line = line.then(async () => {
      const words = text.value.trim(), svg = ink && !ink.blank ? ink.svg() : "", old = svg !== drawn;
      if (!words && !svg && !file) return;
      const f = old && svg ? await s.ink(svg) : null; if (old) { drawn = svg; if (f) art = f; }
      if (!file) { file = await s.thought(words || "Sticky note", from ? s.homeOf(from) : null, art ?? undefined); if (words) win.title(words.split("\n")[0].slice(0, 24)); }
      else await p.app.vault.process(file, (t) => (/^---\n[\s\S]*?\n---\n?/.exec(t)?.[0] ?? "") + "\n" + words + (art ? `${words ? "\n\n" : ""}![[${art.path}]]` : "") + "\n");
    }).catch((e) => new Notice("The sticky note could not be saved: " + (e as Error).message, 9000)); };
    let art: TFile | null = null;
    const later = () => { window.clearTimeout(wait); wait = window.setTimeout(save, 900); };
    text.oninput = later;
    const menu = () => {
      const m = new Menu();
      for (const [n, c] of PAPERS) m.addItem((i) => i.setTitle(n).setIcon("square").onClick(() => { host.style.setProperty("--sticky", c); host.toggleClass("is-dark-note", c === "#1a1a1a"); }));
      m.addSeparator();
      m.addItem((i) => i.setTitle(locked ? "Unlock note" : "Lock note").setIcon(locked ? "lock-open" : "lock").onClick(() => { locked = !locked; text.readOnly = locked; pad.toggleClass("is-locked", locked); }));
      m.addItem((i) => i.setTitle("Put in a project").setIcon("folder").onClick(() => { save(); void line.then(() => { if (file) p.eachDesk((d) => d.chooseProject(file!)); }); }));
      m.addItem((i) => i.setTitle("Open as a page").setIcon("arrow-up-right").onClick(() => { save(); void line.then(() => { if (file) { win.close(); void p.openFile(file); } }); }));
      const r = host.getBoundingClientRect(); m.showAtPosition({ x: r.right - 130, y: r.top + 48 });
    };
    show();
  }
}
