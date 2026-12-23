import { QUICK, QUICK_DAY, TimeSheet, mins, repeatPicker, sayRemind, type Remind } from "./work";
import { sayRule } from "./repeat";
import { App, FuzzySuggestModal, Menu, Modal, Notice, TFile, moment, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { Status, LEVELS } from "./data";
import type { Task } from "./data";
import { InkPad, byHand } from "./ink";
import { Line, type LineWants } from "./line";

export class Pick extends FuzzySuggestModal<TFile> {
  constructor(app: App, private items: TFile[], private label: (f: TFile) => string, hint: string, private done: (f: TFile) => void) { super(app); this.setPlaceholder(hint); }
  getItems() { return this.items; }
  getItemText(f: TFile) { return this.label(f); }
  onChooseItem(f: TFile) { this.done(f); }
}

/** A button that does not take the keyboard away from the box you type in. */
export const stay = (b: HTMLElement) => { b.addEventListener("mousedown", (e) => e.preventDefault()); return b; };
/** For windows that make one thing: makes it, says so, and stays open for the next one. */
const another = (foot: HTMLElement, field: HTMLInputElement | HTMLTextAreaElement, add: () => string | null) => {
  const b = foot.createEl("button", { cls: "bd-button", text: "Add another", attr: { type: "button" } }), said = createDiv({ cls: "bd-just", attr: { role: "status" } }); foot.before(said); foot.prepend(b); stay(b);
  b.onclick = () => { const n = add(); field.focus(); if (!n) return; const r = createDiv({ cls: "bd-just-row" }); setIcon(r.createSpan(), "check"); r.createSpan({ cls: "bd-row-title", text: n }); r.createSpan({ cls: "bd-row-note", text: "Added" }); said.prepend(r); while (said.childElementCount > 5) said.lastElementChild!.remove(); field.value = ""; };
};
export class Ask extends Modal {
  constructor(app: App, private heading: string, private hint: string, private yes: string, private done: (s: string) => void, private start = "", private more = false) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText(this.heading);
    const f = this.contentEl.createEl("form");
    const i = f.createEl("input", { type: "text", attr: { placeholder: this.hint, "aria-label": this.hint } });
    i.value = this.start;
    if (this.more) { const foot = f.createDiv({ cls: "bd-modal-foot" }); another(foot, i, () => { const v = i.value.trim(); if (v) this.done(v); return v || null; }); foot.createEl("button", { cls: "bd-solid", text: this.yes, type: "submit" }); } else f.createEl("button", { cls: "bd-solid", text: this.yes, type: "submit" });
    f.onsubmit = (e) => { e.preventDefault(); const v = i.value.trim(); if (!v) { if (this.more) this.close(); return; } this.close(); this.done(v); };
    i.focus(); i.select();
  }
}

/** A sticky card. */
export class CardSheet extends Modal {
  constructor(app: App, private start: string, private done: (s: string) => void, private more = false) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText(this.start ? "Card" : "New card");
    const t = this.contentEl.createEl("textarea", { cls: "bd-card-text", attr: { rows: "6", placeholder: "One idea", "aria-label": "Card" } });
    t.value = this.start;
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    if (this.more) another(foot, t, () => { const v = t.value.trim(); if (v) this.done(v); return v.split("\n")[0] || null; }); foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.close();
    foot.createEl("button", { cls: "bd-solid", text: "Keep" }).onclick = () => { const v = t.value.trim(); if (!v) return; this.close(); this.done(v); };
    t.focus();
  }
}

export interface ProjectFacts { name: string; goal: string; start: string; due: string; status: string }
/** Name, goal and dates of a project. */
export class ProjectSheet extends Modal {
  constructor(app: App, private heading: string, private was: ProjectFacts, private yes: string, private done: (p: ProjectFacts, more?: boolean) => void, private more = false) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText(this.heading);
    const f = this.contentEl.createEl("form", { cls: "bd-stack" });
    const field = (label: string, el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) => { el.value = v; el.setAttribute("aria-label", label); return el; };
    const row = (label: string) => { const r = f.createDiv({ cls: "bd-form" }); r.createEl("label", { text: label }); return r; };
    const name = field("Name", row("Name").createEl("input", { type: "text" }), this.was.name);
    const goal = field("Goal", row("Goal").createEl("input", { type: "text", attr: { placeholder: "What should be true when it's finished?" } }), this.was.goal);
    const start = field("Starts", row("Starts").createEl("input", { type: "date" }), this.was.start);
    const due = field("Due", row("Due").createEl("input", { type: "date" }), this.was.due);
    const st = row("Status").createEl("select");
    for (const [v, l] of [["active", "Active"], ["paused", "Paused"], ["done", "Done"]]) st.createEl("option", { value: v, text: l });
    field("Status", st, this.was.status || "active");
    const foot = f.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-solid", text: this.yes, type: "submit" });
    const all = () => ({ name: name.value.trim(), goal: goal.value.trim(), start: start.value, due: due.value, status: st.value });
    if (this.more) another(foot, name as HTMLInputElement, () => { const v = all(); if (!v.name) return null; this.done(v, true); goal.value = start.value = due.value = ""; return v.name; });
    f.onsubmit = (e) => { e.preventDefault(); if (!name.value.trim()) return; this.close(); this.done(all()); };
    name.focus();
  }
}

type Spot = { to: TFile | null | "new"; name: string };
/** Where something should go: any project or subproject, for a task also another task, or out of all of them. */
export class MoveSheet extends FuzzySuggestModal<Spot> {
  private list: Spot[];
  constructor(private p: BaseDesk, private files: TFile[], private done: () => void) {
    super(p.app); const s = p.store, kinds = new Set(files.map((f) => s.kind(f))), own = new Set(files.flatMap((f) => [f.path, ...s.inside(f).map((x) => x.path)]));
    const path = (f: TFile) => s.trail(f).map((x) => s.name(x)).join(" / "), tasks = kinds.size === 1 && kinds.has("task");
    this.list = [{ to: null, name: kinds.has("project") ? "Top level" : "No project" }, ...s.all("project").filter((f) => !own.has(f.path)).map((f) => ({ to: f, name: path(f) })).sort((a, b) => a.name.localeCompare(b.name)), { to: "new", name: "New project" },
      ...(tasks ? s.tasks().filter((t) => t.line === null && !t.done && !own.has(t.file.path)).map((t) => ({ to: t.file, name: "Under the task: " + t.title })) : [])];
    this.setPlaceholder(files.length === 1 ? `Move "${s.name(files[0])}" to` : `Move ${files.length} things to`);
  }
  getItems() { return this.list; }
  getItemText(x: Spot) { return x.name; }
  onChooseItem(x: Spot) {
    const go = async (to: TFile | null) => { try { for (const f of this.files) await this.p.store.moveTo(f, to); new Notice(to ? "Moved to " + this.p.store.name(to) + "." : "Moved out."); } catch (e) { new Notice((e as Error).message, 8000); } this.done(); };
    if (x.to === "new") new Ask(this.app, "New project", "Name", "Make and move", (n) => void this.p.store.project(n).then(go)).open(); else void go(x.to);
  }
}
/** Trash, asking first what should happen to the things inside. */
export function trashAsk(p: BaseDesk, f: TFile, done: () => void) {
  const s = p.store, kids = s.inside(f), end = (list: TFile[]) => void p.trash(list).then(done);
  if (!kids.length) { end([f]); return; }
  const m = new Modal(p.app); m.modalEl.addClass("bd-modal"); m.titleEl.setText(`Move "${s.name(f)}" to Trash?`);
  const pr = kids.filter((k) => s.kind(k) === "project").length, ta = kids.length - pr, say = [pr ? `${pr} ${pr === 1 ? "project" : "projects"}` : "", ta ? `${ta} ${ta === 1 ? "task" : "tasks"}` : ""].filter(Boolean).join(" and ");
  m.contentEl.createEl("p", { text: `It has ${say} inside. Pages and files stay either way, and Trash can bring everything back.` });
  const foot = m.contentEl.createDiv({ cls: "bd-modal-foot" }), b = (t: string, cls: string, act: () => void) => { foot.createEl("button", { cls, text: t }).onclick = () => { m.close(); act(); }; };
  b("Cancel", "bd-button", () => {});
  b("Keep what is inside", "bd-button", () => void (async () => {
    const up = s.kind(f) === "project" ? s.above(f) : s.parentOf(f) ?? s.projectOf(f), near = s.kind(f) === "project" ? [...s.children(f), ...s.tasks().filter((t) => t.line === null && !t.parent && t.project === f.path).map((t) => t.file)] : s.tasks().filter((t) => t.parent === f.path).map((t) => t.file);
    for (const k of near) await s.moveTo(k, up); end([f]);
  })().catch((e) => new Notice((e as Error).message, 8000)));
  b("Trash all of it", "bd-solid", () => end([...kids, f])); m.open();
}

export interface Decision { day: string; text: string; why: string; other: string; source: string }
/** What was decided, why, what else was possible, and where it comes from. */
export class DecisionSheet extends Modal {
  constructor(private p: BaseDesk, private was: Decision, private done: (d: Decision) => void) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText(this.was.text ? "Decision" : "New decision");
    const f = this.contentEl.createEl("form", { cls: "bd-stack" }), d = { ...this.was };
    const area = (label: string, k: "text" | "why" | "other", hint: string) => { const r = f.createDiv({ cls: "bd-form" }); r.createEl("label", { text: label }); const t = r.createEl("textarea", { attr: { rows: k === "text" ? "2" : "3", placeholder: hint, "aria-label": label } }); t.value = d[k]; t.oninput = () => { d[k] = t.value; ok.disabled = !d.text.trim(); }; return t; };
    const foot = createDiv({ cls: "bd-modal-foot" }), ok = foot.createEl("button", { cls: "bd-solid", text: "Keep", type: "submit" }); ok.disabled = !d.text.trim();
    const first = area("Decision", "text", "What was decided?"); area("Why", "why", "The reason"); area("Alternatives", "other", "What else was considered?");
    const r = f.createDiv({ cls: "bd-form" }); r.createEl("label", { text: "Source" }); const src = r.createEl("button", { cls: "bd-button", type: "button", text: d.source || "Choose a note or file" });
    src.onclick = () => new Pick(this.app, this.app.vault.getFiles().filter((x) => { const k = this.p.store.kind(x); return !this.p.store.hid(x.path) && k && k !== "task" && k !== "project" && k !== "image"; }).sort((a, b) => b.stat.mtime - a.stat.mtime), (x) => this.p.store.name(x), "Where does it come from?", (x) => { d.source = x.path; src.setText(this.p.store.name(x)); }).open();
    f.appendChild(foot); f.onsubmit = (e) => { e.preventDefault(); this.close(); this.done(d); }; first.focus();
  }
}

export class MeetingAsk extends Modal {
  constructor(app: App, private day: string, private recent: { name: string; day: string; go: () => void }[], private done: (name: string, day: string, time: string, more?: boolean) => void) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("New meeting");
    const i = this.contentEl.createEl("input", { type: "text", attr: { placeholder: "What is it about?", "aria-label": "Meeting name" } });
    const r = this.contentEl.createDiv({ cls: "bd-form" });
    const d = r.createEl("input", { type: "date", attr: { "aria-label": "Date" } }), h = r.createEl("input", { type: "time", attr: { "aria-label": "Time" } });
    d.value = this.day; h.value = moment().format("HH:mm");
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    const go = () => { this.close(); this.done(i.value.trim() || "Meeting", d.value || this.day, h.value); };
    another(foot, i, () => { const n = i.value.trim(); if (n) this.done(n, d.value || this.day, h.value, true); return n || null; });
    foot.createEl("button", { cls: "bd-solid", text: "Create" }).onclick = go; i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(); } };
    if (this.recent.length) {
      this.contentEl.createEl("h3", { cls: "bd-goon", text: "Or go on with one, on the same page" });
      for (const m of this.recent) { const b = this.contentEl.createEl("button", { cls: "bd-place-row" }); setIcon(b.createSpan(), "mic"); const t = b.createDiv(); t.createDiv({ text: m.name }); t.createDiv({ cls: "bd-under", text: "Last on " + m.day }); b.onclick = () => { this.close(); m.go(); }; }
    }
    this.contentEl.createDiv({ cls: "bd-empty", text: "Write, add tasks, or tap Start recording on the page. Ask people before you record them." });
    i.focus();
  }
}

export class Confirm extends Modal {
  constructor(app: App, private heading: string, private text: string, private yes: string, private done: () => void) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText(this.heading);
    this.contentEl.createEl("p", { text: this.text });
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.close();
    foot.createEl("button", { cls: "bd-solid", text: this.yes }).onclick = () => { this.close(); this.done(); };
  }
}

/** Nothing an AI suggests becomes a task until it is ticked here. */
export class AcceptTasks extends Modal {
  constructor(app: App, private rows: string[], private done: (rows: string[]) => void) { super(app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Add which tasks?");
    const on = this.rows.map((r) => {
      const l = this.contentEl.createEl("label", { cls: "bd-check" }), c = l.createEl("input", { type: "checkbox" });
      c.checked = true; l.createSpan({ text: r }); return c;
    });
    const foot = this.contentEl.createDiv({ cls: "bd-modal-foot" });
    foot.createEl("button", { cls: "bd-button", text: "Cancel" }).onclick = () => this.close();
    foot.createEl("button", { cls: "bd-solid", text: "Add" }).onclick = () => { this.close(); this.done(this.rows.filter((_, i) => on[i].checked)); };
  }
}

/** Everything about one task: name, status, date and time, project, steps, where it came from. */
export class TaskSheet extends Modal {
  constructor(private p: BaseDesk, private file: TFile) { super(p.app); }
  /** Open parts of the sheet: how it repeats, and a time for a reminder. */
  private repeats = false; private picks = false;
  private ring(change: (now: Remind[]) => Remind[]) { try { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); } catch { /* only inside the app then */ } this.run(() => this.p.work.remind(this.file, change)); }
  private run(w: () => Promise<unknown>) {
    void w().then(() => sleep(150)).then(() => { if (this.modalEl.isConnected) { const at = this.modalEl.scrollTop, at2 = this.contentEl.scrollTop; this.draw(); this.modalEl.scrollTop = at; this.contentEl.scrollTop = at2; } }).catch((e) => new Notice((e as Error).message));
  }
  onOpen() { this.modalEl.addClasses(["bd-modal", "bd-task-sheet"]); this.draw(); }

  /** The line that was used last gets the keyboard back after the sheet is drawn again. Lines outlive a redraw. */
  private next = ""; private lines = new Map<string, Line>(); private linesOf = "";
  private line(key: string, want: LineWants) { let l = this.lines.get(key); if (!l) this.lines.set(key, (l = new Line(want))); else l.want = want; return l; }
  private again(hint: string) { const l = this.lines.get(hint); if (l && document.activeElement === l.text) this.next = hint; this.run(async () => {}); }
  /** The task's own paper: words in its note, writing as a picture. Kept as you go. */
  private sheet: { file: TFile; text: string; svg: string; ink: TFile | null; wait: number; line: Line; save: () => Promise<void> } | null = null;
  private drop() { const k = this.sheet; this.sheet = null; if (k?.wait) void k.save(); k?.line.stop(); for (const l of this.lines.values()) l.stop(); this.lines.clear(); }
  private paper(at: HTMLElement, t: Task) {
    if (this.sheet?.file.path === this.file.path) { at.append(this.sheet.line.el); this.sheet.line.fit(); return; } const s = this.p.store, file = this.file;
    void (async () => {
      const text = s.section(await this.app.vault.read(file), "Notes"), svg = t.ink ? await this.app.vault.read(t.ink) : "", old = svg.includes("<path") && !InkPad.canReopen(svg); if (!at.isConnected || this.file !== file) return;
      if (old || (t.ink && !byHand())) at.createDiv({ cls: "bd-ink" }).createEl("img", { attr: { src: this.app.vault.getResourcePath(t.ink!), alt: t.title } }); // writing from before it could be changed, or a phone: shown above
      const line = new Line({ hint: "Type or write here", text, svg: svg.includes("<path") && !old ? svg : undefined, open: true, changed: () => { window.clearTimeout(k.wait); k.wait = window.setTimeout(() => void k.save(), 700); }, finish: () => this.close() });
      if (t.ink && !byHand()) line.use("text");
      const k = (this.sheet = { file, text, svg, ink: old ? null : t.ink, wait: 0, line, save: async () => {
        window.clearTimeout(k.wait); k.wait = 0; const now = line.text.value.trim(), ink = line.svg;
        try {
          if (now !== k.text) { if (!(await s.setSection(k.file, "Notes", now, k.text))) throw new Error("This task changed somewhere else. Copy what you wrote, then open it again."); k.text = now; }
          if (ink && ink !== k.svg) { k.svg = ink; if (k.ink) await this.app.vault.modify(k.ink, ink); else { k.ink = await s.ink(ink); const f = k.ink; await this.app.fileManager.processFrontMatter(k.file, (fm) => { fm.ink = s.link(f); }); } }
          else if (!ink && k.ink && k.svg.includes("<path")) { k.svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'; await this.app.vault.modify(k.ink, k.svg); k.ink = null; await this.app.fileManager.processFrontMatter(k.file, (fm) => { delete fm.ink; }); }
        } catch (e) { new Notice((e as Error).message, 9000); }
      } }); at.append(line.el); line.fit();
    })();
  }
  onClose() { this.drop(); this.contentEl.empty(); }
  private draw() {
    const s = this.p.store, t = s.tasks().find((x) => x.file.path === this.file.path && x.line === null), el = this.contentEl;
    el.empty();
    if (!t) { this.close(); return; } if (this.linesOf !== this.file.path) { this.drop(); this.linesOf = this.file.path; }
    this.titleEl.empty();
    const name = this.titleEl.createEl("input", { type: "text", cls: "bd-title-input", attr: { "aria-label": "Task" } });
    name.value = t.title;
    name.onchange = () => { if (name.value.trim()) this.run(() => s.rename(this.file, name.value)); };
    this.paper(el.createDiv({ cls: "bd-task-paper" }), t);

    const seg = el.createDiv({ cls: "bd-seg", attr: { role: "group", "aria-label": "Status" } });
    for (const [k, l] of [["todo", "To do"], ["doing", "Doing"], ["done", "Done"]] as [Status, string][]) {
      const b = seg.createEl("button", { text: l, attr: { "aria-pressed": String(t.status === k) } });
      b.toggleClass("is-on", t.status === k);
      b.onclick = () => { if (t.recurring && k === "done" && !t.done) { this.run(() => this.p.finishDay(this.file)); return; } this.run(() => s.setStatus(this.file, k)); };
    }
    const when = el.createDiv({ cls: "bd-form" });
    when.createEl("label", { text: "When" });
    const d = when.createEl("input", { type: "date", attr: { "aria-label": "Date" } }), h = when.createEl("input", { type: "time", attr: { "aria-label": "Time" } });
    d.value = t.date ?? ""; h.value = t.time ?? "";
    const at = (day: string) => day + (h.value ? "T" + h.value : "");
    d.onchange = h.onchange = () => this.run(() => s.setDate(this.file, d.value ? at(d.value) : null));
    for (const [l, n] of [["Today", 0], ["Tomorrow", 1], ["In a week", 7]] as [string, number][])
      when.createEl("button", { cls: "bd-link", text: l }).onclick = () => this.run(() => s.setDate(this.file, at(moment().add(n, "day").format("YYYY-MM-DD"))));

    const w = this.p.work, rep = w.of(this.file), rr = el.createDiv({ cls: "bd-form" }); rr.createEl("label", { text: "Repeat" });
    const rb = rr.createEl("button", { cls: "bd-button bd-repeat-open", attr: { "aria-expanded": String(this.repeats) } }); setIcon(rb.createSpan(), "repeat"); rb.createSpan({ text: sayRule(rep.rule, rep.after, t.date ?? undefined) }); rb.onclick = () => { this.repeats = !this.repeats; this.draw(); };
    if (this.repeats) repeatPicker(this.p, el, this.file, t.date ?? "", (x) => this.run(x));

    const bell = el.createDiv({ cls: "bd-form" }); bell.createEl("label", { text: "Remind" });
    for (const r of w.reminders(this.file)) { const say = sayRemind(r, !!t.time), b = bell.createEl("button", { cls: "bd-chip is-on", attr: { "aria-label": `Reminder: ${say}. Take off` } }); setIcon(b.createSpan(), "bell"); b.appendText(say); setIcon(b.createSpan(), "x"); b.onclick = () => this.run(() => w.remind(this.file, (l) => l.filter((x) => x.id !== r.id))); }
    const add2 = bell.createEl("button", { cls: "bd-link", text: "Add a reminder" }); add2.onclick = (e) => { const m = new Menu(); if (t.date) for (const [l, n] of t.time ? QUICK : QUICK_DAY) m.addItem((i) => i.setTitle(l).setIcon("bell").onClick(() => { const r = w.relative(this.file, n); this.ring((x) => [...x.filter((y) => y.offset !== r.offset), r]); })); m.addItem((i) => i.setTitle("Pick a day and time").setIcon("calendar-clock").onClick(() => { this.picks = true; this.draw(); })); m.showAtMouseEvent(e); };
    if (this.picks) { const f = bell.createDiv({ cls: "bd-form" }), i = f.createEl("input", { type: "datetime-local", attr: { "aria-label": "Remind me on" } }); i.value = moment(t.date && t.date > moment().format("YYYY-MM-DD") ? t.date + "T09:00" : moment().add(1, "hour").startOf("hour").toDate()).format("YYYY-MM-DDTHH:mm"); f.createEl("button", { cls: "bd-solid", text: "Set" }).onclick = () => { if (!i.value) return; this.picks = false; this.ring((x) => [...x, { id: "rem_" + Date.now(), type: "absolute", absoluteTime: moment(i.value).format("YYYY-MM-DDTHH:mm:ss") }]); }; f.createEl("button", { cls: "bd-link", text: "Cancel" }).onclick = () => { this.picks = false; this.draw(); }; }

    // "When" is the day you do it; the deadline can be another one.
    if (s.fm(this.file)[w.conf().scheduled]) { const du = el.createDiv({ cls: "bd-form" }); du.createEl("label", { text: "Due" }); const i = du.createEl("input", { type: "date", attr: { "aria-label": "Has to be done by" } }); i.value = t.due ?? ""; i.toggleClass("is-empty", !t.due); i.onchange = () => this.run(() => w.setDue(this.file, i.value)); if (t.due) { if (t.due < moment().format("YYYY-MM-DD") && !t.done) du.createSpan({ cls: "bd-row-note is-late", text: "Late" }); du.createEl("button", { cls: "bd-link", text: "No deadline" }).onclick = () => this.run(() => w.setDue(this.file, "")); } }

    const extra = el.createDiv({ cls: "bd-form" }), running = w.runs(this.file), used = w.total(this.file), est = w.estimate(this.file); extra.createEl("label", { text: "Time" });
    const tb = extra.createEl("button", { cls: "bd-button" + (running ? " is-on" : "") }); setIcon(tb.createSpan(), running ? "square" : "play"); tb.appendText(running ? "Stop timer" : "Start timer"); tb.onclick = () => this.run(() => this.p.timer(this.file));
    extra.createEl("button", { cls: "bd-link", text: "Focus" }).onclick = () => { this.close(); void this.p.focus(this.file); };
    extra.createEl("button", { cls: "bd-link", text: used >= 1 ? `${mins(used)} spent` : "Time log" }).onclick = () => { const x = new TimeSheet(this.p, this.file), shut = x.onClose.bind(x); x.onClose = () => { shut(); window.setTimeout(() => { if (this.modalEl.isConnected) this.draw(); }, 200); }; x.open(); };
    extra.createEl("button", { cls: "bd-link", text: est ? `${mins(est)} planned` : "Plan the time" }).onclick = (e) => { const m = new Menu(); for (const n of [15, 30, 45, 60, 90, 120, 240, 480]) m.addItem((i) => i.setTitle(mins(n)).setChecked(est === n).onClick(() => this.run(() => w.setEstimate(this.file, n)))); if (est) m.addItem((i) => i.setTitle("No plan").onClick(() => this.run(() => w.setEstimate(this.file, 0)))); m.showAtMouseEvent(e); };
    if (this.p.oldTasks) extra.createEl("button", { cls: "bd-link", text: "In TaskNotes" }).onclick = () => { this.close(); void this.p.taskDetails(this.file); };
    const where = el.createDiv({ cls: "bd-form" });
    where.createEl("label", { text: "Project" });
    const up = t.parent ? this.app.vault.getFileByPath(t.parent) : null, pr = t.project ? this.app.vault.getFileByPath(t.project) : null;
    const path = (f: TFile) => s.trail(f).map((x) => s.name(x)).join(" / ");
    where.createEl("button", { cls: "bd-button", text: up ? "Part of " + s.name(up) : pr ? path(pr) : "None" }).onclick = () =>
      new MoveSheet(this.p, [this.file], () => window.setTimeout(() => this.draw(), 250)).open();
    if (pr && !up) where.createEl("button", { cls: "bd-link", text: "Take out" }).onclick = () => this.run(() => s.setProject(this.file, null));
    const names = [...new Set([...(pr ? s.people(pr) : []), ...(this.p.me ? [this.p.me] : []), ...(t.who ? [t.who] : [])])];
    const whose = el.createDiv({ cls: "bd-form" });
    whose.createEl("label", { text: "Who" });
    for (const n of names) {
      const b = whose.createEl("button", { cls: "bd-chip", text: n, attr: { "aria-pressed": String(n === t.who) } }); b.toggleClass("is-on", n === t.who);
      b.onclick = () => this.run(() => s.assign(this.file, n === t.who ? "" : n));
    }
    whose.createEl("button", { cls: "bd-link", text: names.length ? "Someone else" : "Give it to someone" }).onclick = () => new Ask(this.app, "Who is this for?", "Name", "Assign", (n) => this.run(() => s.assign(this.file, n))).open();
    const how = el.createDiv({ cls: "bd-form" });
    how.createEl("label", { text: "Priority" });
    for (const [k, l] of LEVELS) {
      const b = how.createEl("button", { cls: "bd-chip bd-level is-" + k, attr: { "aria-pressed": String(t.level === k) } }); setIcon(b.createSpan(), "flag"); b.appendText(l); b.toggleClass("is-on", t.level === k);
      b.onclick = () => this.run(() => s.setLevel(this.file, t.level === k ? "" : k));
    }

    const tagged = el.createDiv({ cls: "bd-form" }); tagged.createEl("label", { text: "Labels" });
    const known = [...new Set(s.tasks().flatMap((x) => x.labels))].sort(), shown = [...new Set([...t.labels, ...known])].slice(0, 12);
    for (const n of shown) { const on = t.labels.includes(n), b = tagged.createEl("button", { cls: "bd-chip", text: n, attr: { "aria-pressed": String(on) } }); b.toggleClass("is-on", on); b.onclick = () => this.run(() => s.setLabels(this.file, on ? t.labels.filter((x) => x !== n) : [...t.labels, n])); }
    tagged.createEl("button", { cls: "bd-link", text: "New label" }).onclick = () => new Ask(this.app, "New label", "Name", "Add", (n) => this.run(() => s.setLabels(this.file, [...t.labels, n]))).open();
    const wait = el.createDiv({ cls: "bd-form" }); wait.createEl("label", { text: "Waits for" });
    for (const w of t.waits) { const done = s.tasks().find((x) => x.file.path === w.path)?.done, b = wait.createEl("button", { cls: "bd-chip", attr: { "aria-label": `Waits for ${s.name(w)}. Take off` } }); setIcon(b.createSpan(), done ? "circle-check" : "circle"); b.appendText(s.name(w)); b.onclick = () => this.run(() => s.setWaits(this.file, t.waits.filter((x) => x.path !== w.path))); }
    wait.createEl("button", { cls: "bd-link", text: t.waits.length ? "Another task" : "Choose a task" }).onclick = () => { const all = s.tasks().filter((x) => x.line === null && !x.done && x.file.path !== this.file.path && !t.waits.some((w) => w.path === x.file.path)).sort((a, b) => Number(b.project === t.project) - Number(a.project === t.project)).map((x) => x.file); new Pick(this.app, all, (f) => s.name(f), "Which task has to be finished first?", (f) => this.run(() => s.setWaits(this.file, [...t.waits, f]))).open(); };

    const part = (name: string, count: string) => { const h = el.createDiv({ cls: "bd-section" }); h.createEl("h3", { text: name }); if (count) h.createSpan({ cls: "bd-count", text: count }); return el.createDiv({ cls: "bd-rows" }); };
    const add = (at: HTMLElement, hint: string, act: (v: string, svg: string | null) => Promise<unknown>) => {
      const f = at.createDiv({ cls: "bd-add" }), l = this.line(hint, { hint, enter: true, add: async (v, svg) => { try { await act(v.replace(/\s*\n\s*/g, " "), svg); } catch (e) { new Notice((e as Error).message, 9000); throw e; } this.again(hint); } }); f.append(l.el); l.fit(); if (this.next === hint) { this.next = ""; if (l.way === "text") l.text.focus(); }
    };
    const drawn = async (v: string, svg: string | null) => (svg ? `![[${(await s.ink(svg)).path}]]${v ? " " + v : ""}` : v), show = (at: HTMLElement, v: string) => { const m = /^!\[\[([^\]|]+\.svg)\]\]\s*(.*)$/s.exec(v), f = m && this.app.vault.getFileByPath(m[1]); if (f) at.createDiv({ cls: "bd-ink" }).createEl("img", { attr: { src: this.app.vault.getResourcePath(f), alt: "Handwriting" } }); const w = f ? m![2] : v; if (w) at.createSpan({ text: w.replace(/<br>/g, "\n") }); };

    const kids = s.tasks().filter((x) => x.parent === this.file.path), sub = part("Subtasks", kids.length ? `${kids.filter((k) => k.done).length}/${kids.length}` : "");
    for (const k of kids) {
      const r = sub.createDiv({ cls: "bd-row bd-task" + (k.done ? " is-done" : "") });
      const c = r.createEl("button", { cls: "bd-icon", attr: { "aria-label": (k.done ? "Reopen " : "Finish ") + k.title } }); setIcon(c, k.done ? "circle-check" : k.status === "doing" ? "circle-dot" : "circle");
      c.onclick = () => this.run(() => s.setStatus(k.file, k.done ? "todo" : "done"));
      const b = r.createEl("button", { cls: "bd-row-main" }); b.createSpan({ cls: "bd-row-title", text: k.title });
      const bits = [k.who, k.date ? moment(k.date).format("D MMM") : ""].filter(Boolean).join(" · "); if (bits) b.createSpan({ cls: "bd-row-note", text: bits });
      b.onclick = () => { this.file = k.file; this.draw(); };
    }
    add(sub, "Add a subtask", async (v, svg) => s.task(v || "Handwritten " + moment().format("D MMM HH.mm"), null, null, { parent: this.file, ...(svg ? { ink: await s.ink(svg) } : {}) }));

    // Notes, notebooks, PDFs and drawings this task is about.
    const notes = part("Notes and files", t.notes.length ? String(t.notes.length) : "");
    for (const f of t.notes) {
      const r = notes.createDiv({ cls: "bd-row" }), b = r.createEl("button", { cls: "bd-row-main" }), k = s.kind(f);
      setIcon(b.createSpan({ cls: "bd-row-icon" }), k === "notebook" ? "notebook-pen" : k === "board" ? "shapes" : k === "pdf" ? "book-open" : k === "meeting" ? "audio-lines" : "file-text"); b.createSpan({ cls: "bd-row-title", text: s.name(f) });
      b.onclick = () => { this.close(); void this.p.open(f); };
      const x = r.createEl("button", { cls: "bd-icon", attr: { "aria-label": "Unlink " + s.name(f) } }); setIcon(x, "unlink"); x.onclick = () => this.run(() => s.unlinkNote(this.file, f));
    }
    const more = notes.createDiv({ cls: "bd-form" });
    more.createEl("button", { cls: "bd-link", text: "Link a note or file" }).onclick = () => {
      const all = this.app.vault.getFiles().filter((f) => { const k = s.kind(f); return !s.hid(f.path) && k && k !== "task" && k !== "project" && k !== "image"; }).sort((a, b) => b.stat.mtime - a.stat.mtime);
      new Pick(this.app, all, (f) => s.name(f), "Which note or file?", (f) => this.run(() => s.linkNote(this.file, f))).open();
    };
    more.createEl("button", { cls: "bd-link", text: "New note" }).onclick = () => new Ask(this.app, "New note for this task", "Name", "Make", (n) => this.run(async () => { await s.linkNote(this.file, await s.note(n, pr)); new Notice("Made and linked."); }), t.title).open();

    const check = part("Checklist", t.steps[1] ? `${t.steps[0]}/${t.steps[1]}` : ""), talk = part("Comments", t.talk ? String(t.talk) : "");
    void this.app.vault.cachedRead(this.file).then((text) => {
      text.split("\n").forEach((raw, n) => {
        const m = raw.match(/^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(.*\S)/);
        if (!m) return;
        const done = m[1] !== " ", r = check.createDiv({ cls: "bd-row bd-task" + (done ? " is-done" : "") });
        const c = r.createEl("button", { cls: "bd-icon", attr: { "aria-label": (done ? "Reopen " : "Finish ") + m[2] } });
        setIcon(c, done ? "square-check" : "square");
        c.onclick = () => this.run(() => s.toggle({ ...t, line: n, raw, done }));
        show(r.createSpan({ cls: "bd-row-title" }), m[2]);
      });
      add(check, "Add to the checklist", async (v, svg) => s.insertUnder(this.file, "Checklist", `- [ ] ${await drawn(v, svg)}`));
      for (const l of s.section(text, "Comments").split("\n")) {
        const m = l.match(/^- \*\*(\d{4}-\d\d-\d\d \d\d:\d\d) ?(.*?)\*\* (.*)$/); if (!m) continue;
        const c = talk.createDiv({ cls: "bd-comment" }); c.createDiv({ cls: "bd-under", text: [m[2] || "You", moment(m[1]).format("D MMM, HH:mm")].join(" · ") }); show(c.createDiv(), m[3]);
      }
      add(talk, "Write a comment", async (v, svg) => s.comment(this.file, this.p.me, await drawn(v, svg)));
    });
    const foot = el.createDiv({ cls: "bd-modal-foot" });
    const act = (l: string, w: () => void) => { foot.createEl("button", { cls: "bd-button", text: l }).onclick = w; };
    act("Trash", () => { this.close(); trashAsk(this.p, this.file, () => this.p.eachDesk((d) => void d.render())); });
    act("Move to", () => new MoveSheet(this.p, [this.file], () => window.setTimeout(() => this.draw(), 250)).open());
    act("Duplicate", () => this.run(() => s.duplicate(this.file)));
    act("Open the note", () => { this.close(); void this.p.openFile(this.file); });
  }
}

export interface Tool { id: string; name: string; icon: string; group: string; run: () => void }
export class ToolBox extends Modal {
  constructor(private p: BaseDesk, private tools: Tool[]) { super(p.app); }
  onOpen() { this.modalEl.addClasses(["bd-modal", "bd-toolbox"]); this.titleEl.setText("All tools"); this.draw(); }
  private draw() {
    this.contentEl.empty();
    this.contentEl.createEl("p", { cls: "bd-empty", text: "Tap to open. The pin puts a tool on Home." });
    for (const g of [...new Set(this.tools.map((t) => t.group))]) {
      this.contentEl.createEl("h3", { text: g });
      const box = this.contentEl.createDiv({ cls: "bd-toolgrid" });
      for (const t of this.tools.filter((x) => x.group === g)) {
        const on = this.p.settings.tools.includes(t.id), c = box.createDiv({ cls: "bd-toolcell" });
        const b = c.createEl("button", { cls: "bd-tool" });
        setIcon(b.createSpan(), t.icon); b.createSpan({ text: t.name });
        b.onclick = () => { this.close(); t.run(); };
        const pin = c.createEl("button", { cls: "bd-pin" + (on ? " is-on" : ""), attr: { "aria-label": (on ? "Take off Home: " : "Put on Home: ") + t.name, "aria-pressed": String(on) } });
        setIcon(pin, "pin");
        pin.onclick = () => void this.p.set({ tools: on ? this.p.settings.tools.filter((x) => x !== t.id) : [...this.p.settings.tools, t.id] }).then(() => this.draw());
      }
    }
  }
}

/** Everything the packed parts and Obsidian can do right now, by name. */
export class PickCommand extends FuzzySuggestModal<{ id: string; name: string }> {
  constructor(p: { app: App }) { super(p.app); this.modalEl.addClass("bd-modal"); this.setPlaceholder("Search every command"); this.limit = 400; }
  getItems() { return ((this.app as any).commands.listCommands() as { id: string; name: string }[]).slice().sort((a, b) => a.name.localeCompare(b.name)); }
  getItemText(c: { name: string }) { return c.name; }
  onChooseItem(c: { id: string }) { window.setTimeout(() => (this.app as any).commands.executeCommandById(c.id), 30); }
}
