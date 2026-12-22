import { Modal, Notice, TFile, moment, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { SideFile } from "./beside";
import { Confirm } from "./modals";

/** Every recording, or only those of one PDF, notebook, note or meeting: play it, see where it was made, go there. */
export class RecordingsSheet extends Modal {
  constructor(private p: BaseDesk, private of: TFile | null = null, private go: ((page: number) => void) | null = null) { super(p.app); }
  onOpen() { this.modalEl.addClasses(["bd-modal", "bd-recs"]); this.titleEl.setText(this.of ? "Recordings in " + this.p.store.name(this.of) : "Recordings"); void this.draw().catch((e) => new Notice((e as Error).message)); }
  onClose() { this.contentEl.querySelectorAll("audio").forEach((a) => a.pause()); this.contentEl.empty(); }
  private async draw() {
    const el = this.contentEl, s = this.p.store, where = s.recorded(), of = this.of && (s.bookOf(this.of) ?? this.of), audio = (f: TFile) => /^(m4a|webm|mp3|wav|ogg|aac)$/.test(f.extension);
    const list = this.app.vault.getFiles().filter((f) => audio(f) && (!of || where.get(f.path)?.file === of)).sort((a, b) => of ? (where.get(a.path)?.page ?? 0) - (where.get(b.path)?.page ?? 0) || a.stat.ctime - b.stat.ctime : b.stat.mtime - a.stat.mtime);
    const side = of && s.sideOf(of), said = new Map<string, string>();
    if (side) for (const x of SideFile.parse(await this.app.vault.read(side))) for (const [k, w] of Object.entries(x.words ?? {})) said.set(k, w);
    el.empty(); if (!list.length) { el.createDiv({ cls: "bd-empty", text: of ? "No recordings here yet." : "No recordings yet. Use the microphone in a PDF, a notebook or a note, or Start recording in a meeting." }); return; }
    for (const f of list.slice(0, 100)) {
      const at = where.get(f.path), row = el.createDiv({ cls: "bd-recs-one" }), top = row.createDiv({ cls: "bd-recs-top" }), day = moment(/^(\d{4}-\d\d-\d\d \d{6})/.exec(f.basename)?.[1] ?? "", "YYYY-MM-DD HHmmss", true), when = (day.isValid() ? day : moment(f.stat.ctime)).format("ddd D MMM, HH:mm");
      const w = top.createDiv({ cls: "bd-row-main" }), page = at?.page ? "Page " + at.page : "";
      w.createDiv({ cls: "bd-row-title", text: of ? page || when : at ? s.name(at.file) + (page ? ", " + page.toLowerCase() : "") : f.basename }); w.createDiv({ cls: "bd-under", text: (of && !page ? "" : when + " · ") + this.size(f.stat.size) });
      if (at && (!of || page)) top.createEl("button", { cls: "bd-button", text: of ? "Go to page" : "Open" }).onclick = () => { this.close(); if (of && this.go) this.go(at.page); else if (at.page) void this.app.workspace.openLinkText(`${at.file.path}#page=${at.page}`, "", false); else void this.p.open(at.file); };
      const x = top.createEl("button", { cls: "bd-icon", attr: { "aria-label": "Move this recording to Trash" } }); setIcon(x, "trash-2"); x.onclick = () => new Confirm(this.app, "Move this recording to Trash?", "The page it was made on stays. You can put the recording back from Trash.", "Move to Trash", () => void this.p.trash([f]).then(() => this.draw()).catch((e) => new Notice((e as Error).message))).open();
      row.createEl("audio", { attr: { controls: "", preload: "metadata", src: this.app.vault.getResourcePath(f) } });
      const t = said.get(f.path); if (t) { const d = row.createEl("details"); d.createEl("summary", { text: "What was said" }); d.createDiv({ cls: "bd-recs-said", text: t.replace(/^\[(?:\d+\/)?(\d+:\d\d)\] /gm, "$1  ") }); }
    }
    if (list.length > 100) el.createDiv({ cls: "bd-under", text: `The newest 100 of ${list.length}. All are in Library, Recordings.` });
  }
  private size(n: number) { return n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.ceil(n / 1e3) + " KB"; }
}
