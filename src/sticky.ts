import { Menu, Notice, TFile, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { added } from "./data";
import { InkSurface, NONE, byHand, inked } from "./ink";
import { Win } from "./window";
import { pastes, preview } from "./paste";

const COLOUR = "base-desk-sticky-paper";
const PAPERS: [string, string][] = [["White", "#ffffff"], ["Light gray", "#ececec"], ["Gray", "#d4d4d4"], ["Black", "#1a1a1a"]];

/** A small note that floats over any page: typed or written, four grays, folded by its bar. It is kept with your thoughts. */
export class Sticky {
  constructor(private p: BaseDesk) {}
  show(from: TFile | null) {
    const p = this.p, s = p.store, key = "sticky" + Date.now();
    let file: TFile | null = null, ink: InkSurface | null = null, line: Promise<unknown> = Promise.resolve(), wait = 0, pen = byHand(), locked = false, drawn = NONE, tagged = false, known: string[] = [], whole = "";
    const win = new Win(p.app, { key, title: "Sticky note", w: 280, h: 300, onClose: () => { window.clearTimeout(wait); save(); void line.then(drop); ink?.stop(); p.app.saveLocalStorage("base-desk-win-" + key, null); },
      buttons: [{ icon: "ellipsis", label: "Colour, lock, project", run: () => menu() }] });
    const el = win.body; el.addClass("bd-sticky"); const host = el.parentElement!;
    const text = el.createEl("textarea", { attr: { placeholder: "Write here", "aria-label": "Sticky note" } }), pad = el.createDiv({ cls: "bd-by-ink" }); pad.hide(); pastes(text); const look = preview(p.app, text, () => "");
    const bar = el.createDiv({ cls: "bd-sticky-bar" });
    const tap = (i: string, n: string, act: () => void) => { const b = bar.createEl("button", { cls: "bd-by-i", attr: { "aria-label": n } }); setIcon(b, i); b.onclick = act; return b; };
    const show = () => { text.toggle(!pen); pad.toggle(pen); type.toggleClass("is-on", !pen); write.toggleClass("is-on", pen); rub.toggle(pen); back.toggle(pen); if (pen && !ink) ink = new InkSurface(pad, { page: 480, changed: () => later() }); if (!pen) text.focus(); else look(); };
    const type = tap("case-sensitive", "Type", () => { pen = false; show(); }), write = tap("bd-nib", "Write by hand", () => { pen = true; show(); ink!.use("pen"); rub.removeClass("is-on"); });
    const rub = tap("eraser", "Eraser", () => { ink?.use("eraser"); rub.addClass("is-on"); write.removeClass("is-on"); }), back = tap("undo-2", "Undo", () => ink?.undo());
    // One at a time, so a quick second save cannot make a second note.
    const save = () => { line = line.then(async () => {
      const words = text.value.trim(); let svg = ink ? ink.sheet : NONE;
      if (!words && !file && !inked(svg)) return;
      // One drawing for one note, written again as it changes, with what another device put in it.
      if (svg !== drawn) {
        if (art && p.app.vault.getFileByPath(art.path)) svg = await ink!.into(p.app.vault, art);
        else if (inked(svg)) { art = await s.ink(svg); ink!.saved(svg); }
        drawn = svg; if (art) links.add(`![[${art.path}]]`);
      }
      const shown = art && inked(drawn) ? art : null;
      if (!file) { file = await s.thought(words || "Sticky note", from ? s.homeOf(from) : null, shown ?? undefined); tagged = !!shown; known = lines(words || "Sticky note"); whole = await p.app.vault.read(file); if (words) win.title(words.split("\n")[0].slice(0, 24)); return; }
      // Lines that came from another device or were written in the note itself stay, and show here too.
      let more: string[] = []; for (const l of lines(words)) tried.add(l); await s.change(file, (is) => {
        const t = whole.startsWith(is.trimEnd()) ? whole : is, head = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(t)?.[0] ?? "", link = shown ? `![[${shown.path}]]` : "", ours = (l: string) => !l.trim() || links.has(l) || (tried.has(l) && !/^\s*(`{3}|~{3})/.test(l)); // a file that is cut off says nothing new
        more = added(known, t.slice(head.length)).flatMap((r) => { if (r.every((l) => ours(l) || tried.has(l))) return []; let a = 0, z = r.length; while (ours(r[a])) a++; while (ours(r[z - 1])) z--; if (a && !r[a - 1].trim()) a--; return r.slice(a, z); }); if (!words && more[0] === "") more.shift(); const all = [...(words ? [words] : []), ...more].join("\n");
        return (whole = (head && !head.endsWith("\n") ? head + "\n" : head) + "\n" + all + (link ? `${all ? "\n\n" : ""}${link}` : "") + "\n");
      });
      known = [...lines(words), ...more]; tried.clear();
      if (tagged !== !!shown) { await s.props(file, (fm) => { if (shown) fm.ink = s.link(shown); else if (art && s.resolve(fm.ink, file!.path)?.path === art.path) delete fm.ink; }); tagged = !!shown; whole = await p.app.vault.read(file); }
      if (more.length) { const a = text.selectionStart, b = text.selectionEnd; text.value += "\n" + more.join("\n"); /* on lines of their own: the next letter may come at the end of ours */ text.setSelectionRange(a, b); look(); }
    }).catch((e) => new Notice("The sticky note could not be saved: " + (e as Error).message, 9000)); };
    let art: TFile | null = null; const links = new Set<string>(), /** Ours, though the save failed: half of it may be in the file. */ tried = new Set<string>(), lines = (t: string) => t.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
    // Emptied, it would stay in the Inbox as a blank thought.
    const drop = async () => { if (file && !text.value.trim() && !inked(drawn) && !(await p.app.vault.read(file)).replace(/^---\r?\n[\s\S]*?\r?\n---/, "").trim()) await s.trash(file); };
    const colour = (c: string) => { host.style.setProperty("--sticky", c); host.toggleClass("is-dark-note", c === "#1a1a1a"); }, last = p.app.loadLocalStorage(COLOUR) as string | null; if (last) colour(last);
    const later = () => { window.clearTimeout(wait); wait = window.setTimeout(save, 900); };
    text.oninput = later;
    const menu = () => {
      const m = new Menu();
      for (const [n, c] of PAPERS) m.addItem((i) => i.setTitle(n).setIcon("square").onClick(() => { colour(c); p.app.saveLocalStorage(COLOUR, c); }));
      m.addSeparator();
      m.addItem((i) => i.setTitle(locked ? "Unlock note" : "Lock note").setIcon(locked ? "lock-open" : "lock").onClick(() => { locked = !locked; text.readOnly = locked; pad.toggleClass("is-locked", locked); }));
      m.addItem((i) => i.setTitle("Put in a project").setIcon("folder").onClick(() => { save(); void line.then(() => { if (file) p.eachDesk((d) => d.chooseProject(file!)); }); }));
      m.addItem((i) => i.setTitle("Open as a page").setIcon("arrow-up-right").onClick(() => { save(); void line.then(() => { if (file) { win.close(); void p.openFile(file); } }); }));
      const r = host.getBoundingClientRect(); m.showAtPosition({ x: r.right - 130, y: r.top + 48 });
    };
    show();
  }
}
