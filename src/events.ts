import { FuzzySuggestModal, Modal, Notice, TFile, moment, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { after, lasting, minutes, ownEnd, plus } from "./data";
import { REMINDS } from "./work";
import { Keeping, type Save, type Steps } from "./held";

/** Put a task off: tomorrow, next week or a day you pick. */
export class PostponeSheet extends Modal {
  constructor(private p: BaseDesk, private file: TFile, private done: () => void) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Postpone " + this.p.store.name(this.file));
    const go = (day: string) => { this.close(); void this.p.store.postpone(this.file, day).then(this.done, (e: Error) => new Notice(e.message, 8000)); };
    const r = this.contentEl.createDiv({ cls: "bd-chips" });
    // Putting off what is days away counts from its own day, so that it never comes closer.
    const s = this.p.store, t = s.tasks().find((x) => x.file === this.file && x.line === null), own = (s.kind(this.file) === "meeting" ? s.dayOf(this.file) : t?.date) ?? "", later = own > moment().format("YYYY-MM-DD");
    for (const [label, n] of [[later ? "A day later" : "Tomorrow", 1], [later ? "A week later" : "Next week", 7]] as [string, number][]) r.createEl("button", { cls: "bd-button", text: label }).onclick = () => go(moment(later ? own : undefined).add(n, "day").format("YYYY-MM-DD"));
    const d = r.createEl("input", { type: "date", attr: { "aria-label": "Postpone to a day", min: moment().format("YYYY-MM-DD") } });
    // A date field reports each part while it is typed, so the button says when it is meant.
    r.createEl("button", { cls: "bd-solid", text: "Move to this day" }).onclick = () => { if (d.value) go(d.value); };
  }
}

/** The day, time, end and link of a meeting that is already there. Only what is changed here is written. */
export class MeetingWhen extends Modal {
  constructor(private p: BaseDesk, private file: TFile, private done: () => void) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Day and time of " + this.p.store.name(this.file));
    const fm = this.p.store.fm(this.file), day = this.p.store.dayOf(this.file), r = this.contentEl.createDiv({ cls: "bd-form" }); r.createEl("label", { text: "Date" });
    const d = r.createEl("input", { type: "date", attr: { "aria-label": "Date" } }); d.value = day;
    const when = whenFields(this.p, this.contentEl, { time: /^\d\d:\d\d/.exec(String(fm.time ?? ""))?.[0] ?? "", end: ownEnd(fm, true), allDay: !!fm.allDay, linked: String(fm.linked ?? "") }), had = when();
    const go = () => {
      const w = when(), on = d.value || day, timed = w.time !== had.time || w.end !== had.end || w.allDay !== had.allDay; if (timed && wrongEnd(w)) return; this.close();
      if (on !== day || timed || w.linked !== had.linked) void this.p.store.props(this.file, (m) => {
        if (on !== day) m.date = on;
        // Each is written only when it was changed here, so that a move that arrived while the window was open stays.
        const all = w.allDay !== had.allDay, put = (k: string, v: string) => { if (v) m[k] = v; else delete m[k]; };
        if (all || w.time !== had.time) put("time", w.time);
        if (all || w.end !== had.end) { if (w.end && m.time && w.end <= String(m.time)) new Notice(`The time was changed meanwhile: it now starts at ${m.time}. Your end was not taken.`, 9000); else put("end", w.end); }
        if (all) { if (w.allDay) m.allDay = true; else delete m.allDay; }
        if (w.linked !== had.linked) { if (w.linked) m.linked = w.linked; else delete m.linked; }
      }).then(this.done, (e: Error) => new Notice(e.message, 8000));
    };
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" }); foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.close(); foot.createEl("button", { cls: "bd-solid", text: "Save" }).onclick = go;
  }
}

export interface When { time: string; end: string; allDay: boolean; linked: string }
const ICONS: Record<string, string> = { project: "folder", note: "file-text", thought: "feather", meeting: "audio-lines", pdf: "book-open", notebook: "notebook-pen", board: "shapes" };
/** What an event is linked to. A folder is kept by its path, a file as a link that follows it. */
export function linkOf(p: BaseDesk, value: unknown, from: string): { name: string; icon: string; file?: TFile; folder?: string } | null {
  const v = String(value ?? ""); if (!v) return null;
  if (v.startsWith("folder:")) { const d = p.app.vault.getFolderByPath(v.slice(7)); return d ? { name: d.name, icon: "folder-open", folder: d.path } : null; }
  const f = p.store.resolve(v, from); return f ? { name: p.store.name(f), icon: ICONS[p.store.kind(f) ?? ""] ?? "file", file: f } : null;
}
type Target = { value: string; label: string };
export class PickLink extends FuzzySuggestModal<Target> {
  constructor(private p: BaseDesk, private done: (value: string) => void) { super(p.app); this.setPlaceholder("Link a note, meeting, PDF, project or folder"); }
  getItems(): Target[] {
    const s = this.p.store, files = this.p.app.vault.getFiles().filter((f) => !s.hid(f.path) && (s.kind(f) ?? "") in ICONS).sort((a, b) => b.stat.mtime - a.stat.mtime);
    return [...files.map((f) => ({ value: s.link(f), label: `${s.name(f)} (${s.kind(f) === "pdf" ? "PDF" : s.kind(f)})` })), ...this.p.app.vault.getAllFolders(false).filter((d) => !s.hid(d.path)).map((d) => ({ value: "folder:" + d.path, label: d.path + " (folder)" }))];
  }
  getItemText(x: Target) { return x.label; }
  onChooseItem(x: Target) { this.done(x.value); }
}

/** The end that much later, or none when the day has no later time. */
export const later = (t: string, n: number) => { const x = plus(t, n); return x > t ? x : ""; };
/** All day, or start and end, and a link. The end follows the start, an hour later at first. */
export function whenFields(p: BaseDesk, el: HTMLElement, start: When, link = true): () => When {
  const r = el.createDiv({ cls: "bd-form bd-times" }), all = r.createEl("label", { cls: "bd-allday" }), a = all.createEl("input", { type: "checkbox", attr: { "aria-label": "All day" } }); all.appendText("All day");
  const h = r.createEl("input", { type: "time", attr: { "aria-label": "Time" } }), e = r.createEl("input", { type: "time", attr: { "aria-label": "End time" } });
  let was = start.time, linked = start.linked, over = start.end >= "24" ? lasting(start.time, start.end) : 0 /* past midnight the end field stays empty, and the length is kept */; a.checked = start.allDay; h.value = start.time; e.value = start.end || (start.time ? later(start.time, 60) : "");
  const show = () => { h.toggle(!a.checked); e.toggle(!a.checked); }; a.onchange = show; show();
  h.oninput = h.onchange = () => { if (!h.value) return; const long = over || (was && e.value > was ? minutes(e.value) - minutes(was) : 60); if (over && minutes(h.value) + long >= 1440) e.value = ""; else { e.value = over ? after(h.value, long) : later(h.value, long); over = 0; } was = h.value; };
  e.oninput = () => { over = 0; };
  const now = () => ({ time: a.checked ? "" : h.value, end: a.checked || !h.value ? "" : e.value || (over ? after(h.value, over) : ""), allDay: a.checked, linked });
  if (!link) return now;
  const l = el.createDiv({ cls: "bd-form" }); l.createEl("label", { text: "Link" });
  const say = () => {
    l.querySelectorAll("button").forEach((x) => x.remove()); const to = linkOf(p, linked, "");
    const b = l.createEl("button", { cls: "bd-button", attr: { type: "button" } }); setIcon(b.createSpan(), to?.icon ?? "link"); b.createSpan({ text: to?.name ?? "Note, meeting, PDF, project or folder" }); b.onclick = () => new PickLink(p, (v) => { linked = v; say(); }).open();
    if (linked) l.createEl("button", { cls: "bd-link", text: "No link", attr: { type: "button" } }).onclick = () => { linked = ""; say(); };
  };
  say();
  return now;
}
/** True, and says so, when the end is not after the start. */
export function wrongEnd(w: When) { const bad = !!w.time && !!w.end && w.end <= w.time; if (bad) new Notice("The end has to be after the start."); return bad; }

/** A new event of a day: a task with a time, an end and a link. */
type New = { name: string; day: string; remind: number } & When;
export class EventSheet extends Keeping<New> {
  private now!: () => New;
  constructor(private p: BaseDesk, private day: string, private done: (v: New, steps: Steps) => Save, private at?: string) { super(p.app, { key: "event " + day }, "event"); }
  protected written() { const n = this.now(); return n.name.trim() || n.linked ? n : null; }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("New event, " + moment(this.day).format("D MMMM"));
    const had = this.before(), i = this.contentEl.createEl("input", { type: "text", attr: { placeholder: "For example: Call Sam 14:30", "aria-label": "Event name" } });
    const r = this.contentEl.createDiv({ cls: "bd-form" }); r.createEl("label", { text: "Date" }); const d = r.createEl("input", { type: "date", attr: { "aria-label": "Date" } });
    i.value = had?.name ?? ""; d.value = had?.day ?? this.day;
    const when = whenFields(this.p, this.contentEl, had ?? { time: this.at ?? "09:00", end: later(this.at ?? "09:00", 60), allDay: false, linked: "" });
    const ring = this.contentEl.createDiv({ cls: "bd-form" }); ring.createEl("label", { text: "Remind" }); const m = ring.createEl("select", { cls: "dropdown", attr: { "aria-label": "Remind" } });
    for (const n of REMINDS) m.createEl("option", { value: String(n), text: n ? `${n} minutes before` : "No reminder" }); m.value = String(had?.remind ?? this.p.settings.cal?.remind ?? 0);
    const timed = () => ring.toggle(!when().allDay); this.contentEl.addEventListener("change", timed); timed();
    this.now = () => ({ name: i.value, day: d.value || this.day, ...when(), remind: Number(m.value) });
    const go = () => {
      const v = this.now(), m = v.name.trim().match(/^(.*\S)\s+(?:at )?([01]?\d|2[0-3]):([0-5]\d)$/); if (!v.name.trim()) return;
      // A time typed with the name counts, and keeps the length.
      if (m && !v.allDay) { const long = v.end > v.time ? minutes(v.end) - minutes(v.time) : 60; v.name = m[1]; v.time = m[2].padStart(2, "0") + ":" + m[3]; v.end = later(v.time, long); }
      if (!wrongEnd(v)) void this.keep((steps) => this.done({ ...v, name: v.name.trim() }, steps));
    };
    i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(); } };
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" }); foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.cancel(); foot.createEl("button", { cls: "bd-solid", text: "Add" }).onclick = go;
    i.focus();
  }
}
