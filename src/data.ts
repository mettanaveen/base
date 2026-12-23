import { NewPen } from "./newpen";
import { App, CachedMetadata, TFile, moment, normalizePath, TFolder } from "obsidian";

export type Kind = "project" | "thought" | "meeting" | "task" | "board" | "notebook" | "pdf" | "note" | "audio" | "image";
export type Status = "todo" | "doing" | "done";

export type Level = "" | "urgent" | "high" | "normal" | "low";
export const LEVELS: [Level, string][] = [["urgent", "Urgent"], ["high", "High"], ["normal", "Normal"], ["low", "Low"]];

export interface Task {
  file: TFile;
  title: string;
  done: boolean;
  date: string | null; // YYYY-MM-DD
  project: string | null; // project path
  line: number | null; // set for a checkbox inside a note
  raw: string;
  recurring: boolean;
  status: Status;
  parent: string | null; // the task it is a step of
  steps: [number, number]; // finished, all
  ink: TFile | null; // written by hand
  due: string | null;
  time: string | null; // HH:mm
  who: string; // the person it is for
  level: Level; // how much it matters
  notes: TFile[]; // pages that belong to it
  talk: number; // comments
  labels: string[];
  waits: TFile[]; // tasks that have to be finished first
}

export const today = () => moment().format("YYYY-MM-DD");
const bare = (v: unknown) => String(v ?? "").replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
export const safeName = (s: string) =>
  s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 60).trim();

/** What TaskNotes was set to, for when it is not running. */
let kept: any = null;
export async function readTaskSettings(app: App) { try { const at = `${app.vault.configDir}/plugins/tasknotes/data.json`; kept = (await app.vault.adapter.exists(at)) ? JSON.parse(await app.vault.adapter.read(at)) : null; } catch (e) { console.warn("Base Desk: earlier task settings not read", e); } }

/** TaskNotes keeps its own field names; use whatever it is set to. */
export function taskConfig(app: App, root: string) {
  const s = (app as any).plugins?.plugins?.tasknotes?.settings ?? kept;
  const map = s?.fieldMapping ?? {};
  const f = (k: string, d: string) => (typeof map[k] === "string" && map[k] ? map[k] : d);
  const statuses: any[] = s?.customStatuses ?? [];
  const folder = typeof s?.tasksFolder === "string" && !s.tasksFolder.includes("{") ? s.tasksFolder : "";
  return {
    folder: folder || (s ? "TaskNotes/Tasks" : root + "/Tasks"),
    tag: String(s?.taskTag || "task").replace(/^#/, ""),
    byProperty: s?.taskIdentificationMethod === "property" && s?.taskPropertyName
      ? { name: String(s.taskPropertyName), value: s.taskPropertyValue as unknown } : null,
    title: f("title", "title"),
    status: f("status", "status"),
    due: f("due", "due"),
    scheduled: f("scheduled", "scheduled"),
    projects: f("projects", "projects"),
    created: f("dateCreated", "dateCreated"),
    modified: f("dateModified", "dateModified"),
    completed: f("completedDate", "completedDate"),
    recurrence: f("recurrence", "recurrence"),
    anchor: f("recurrenceAnchor", "recurrence_anchor"), finished: f("completeInstances", "complete_instances"), skipped: f("skippedInstances", "skipped_instances"), origin: f("recurrenceOriginalDate", "recurrence_original_date"), spent: f("timeEntries", "timeEntries"), estimate: f("timeEstimate", "timeEstimate"), reminders: f("reminders", "reminders"), saved: s,
    labels: f("contexts", "contexts"), waits: f("blockedBy", "blockedBy"),
    open: String(s?.defaultTaskStatus || "open"),
    doing: String(statuses.find((x) => /progress|doing|active/i.test(String(x.value)))?.value ?? "in-progress"),
    doneValue: String(statuses.find((x) => x.isCompleted)?.value ?? "done"),
    doneValues: new Set<string>(statuses.length ? statuses.filter((x) => x.isCompleted).map((x) => String(x.value)) : ["done"]),
  };
}

/** In the trash: the name of a folder that was thrown away whole. */
const FOLDER_MARK = ".base-desk-folder";

export class Store {
  constructor(public app: App, public root: () => string) {}

  fm(file: TFile): Record<string, any> {
    return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  }

  /** Writing, recordings, linked pages and side notes that belong to a PDF are kept here and shown only with it. */
  keptDir() { return this.root() + "/Kept with PDFs"; }
  kept(path: string) { return path.startsWith(this.keptDir() + "/") || path.startsWith(this.root() + "/Side notes/") || path.startsWith(this.root() + "/Quizzes/"); }
  /** The notebook that holds the writing on a PDF, and back. Set by the plugin. */
  twinOf: (pdf: TFile) => TFile | null = () => null;
  bookOf: (f: TFile) => TFile | null = () => null;
  /** In a folder that was hidden from the lists. Its tasks and projects go on as before. */
  hid: (path: string) => boolean = () => false;
  /** The PDF of a notebook that is older than Base Desk; it is shown only with that PDF. */
  older: (f: TFile) => TFile | null = () => null;
  /** A notebook lives in a folder of its own. */
  ownDir(f: TFile) { const d = f.parent; return d && !d.isRoot() && /\.(notebook|page|ink)\.md$/i.test(f.name) && d.name === f.name.replace(/\.(notebook|page|ink)\.md$/i, "") ? d : null; }
  /** A side page that belongs to another page: shown with it, not on its own. */
  /** A page kept behind its book. A side paper saved as a linked page is a document of its own. */
  part(f: TFile) { const m = this.fm(f); return !!m.beside && !m.sidePaper; }
  /** Side papers of this page that were saved as documents. */
  papersOf(f: TFile) { return this.app.vault.getMarkdownFiles().filter((x) => { const m = this.fm(x); return !!m.sidePaper && !!m.beside && this.resolve(String(m.beside).replace(/^\[\[|\]\]$/g, "").split(/[#|]/)[0], x.path)?.path === f.path; }); }
  /** The folder a thing stands in on the shelf. */
  shelfDir(f: TFile) {
    let at = f.parent; // a PDF or picture inside a notebook's own folder stands where the notebook stands
    for (let d = f.parent; d && !d.isRoot(); d = d.parent) if (["notebook", "page", "ink"].some((k) => this.app.vault.getFileByPath(`${d!.path}/${d!.name}.${k}.md`))) at = d.parent;
    const p = at?.path ?? ""; return p === "/" ? "" : p;
  }
  /** The page that holds the side notes of a file. */
  sideOf(f: TFile) {
    const dir = this.root() + "/Side notes/";
    return this.app.vault.getMarkdownFiles().find((x) => { if (!x.path.startsWith(dir)) return false; const l = /\[\[([^\]|]+)/.exec(String(this.fm(x).of ?? ""))?.[1]; return !!l && this.app.metadataCache.getFirstLinkpathDest(l, x.path)?.path === f.path; }) ?? null;
  }

  /** An own notebook that was put among the writing on PDFs by mistake (up to 0.2.16): writing on a PDF names its book, this does not. */
  stray(f: TFile) { return /\.notebook\.md$/i.test(f.name) && f.path.startsWith(this.keptDir() + "/") && !!this.app.metadataCache.getFileCache(f) && !this.fm(f).book && !this.bookOf(f); }
  kind(file: TFile, conf = taskConfig(this.app, this.root())): Kind | null {
    if ((this.kept(file.path) && !this.stray(file)) || /(^|\/)pages\/[a-z0-9]{6,12}\/[^/]+\.md$/i.test(file.path) || /(^|\/)(p\d+|_meta)\.[a-z0-9]{6,12}\.md$/i.test(file.path)) return null; // parts of a notebook
    const p = file.path.toLowerCase();
    if (p.startsWith("_") || p.includes("/_")) return null; // other plugins' own files
    if (p.startsWith(this.root().toLowerCase() + "/history/") || p.startsWith(this.root().toLowerCase() + "/ink/")) return null;
    if (p === this.areasPath().toLowerCase()) return null; // the list of areas
    if (file.extension === "pdf") return "pdf";
    if (/^(m4a|webm|mp3|wav|ogg|aac)$/.test(file.extension)) return "audio";
    if (/^(png|jpe?g|webp|gif|heic|svg)$/.test(file.extension)) return "image";
    if (file.extension === "canvas" || file.extension === "excalidraw" || p.endsWith(".excalidraw.md")) return "board";
    if (file.extension === "basepen") return "notebook";
    if (file.extension !== "md") return null;
    if (p.endsWith(".notebook.md") && this.older(file)) return null;
    if (p.endsWith(".notebook.md") || p.endsWith(".page.md") || p.endsWith(".ink.md")) return "notebook";
    const cache = this.app.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter;
    if (!fm) return "note";
    if (fm["excalidraw-plugin"]) return "board";
    if (this.isTask(fm, conf)) return "task";
    if (fm.type === "project" || fm.type === "thought" || fm.type === "meeting") return fm.type;
    return "note";
  }

  private isTask(fm: Record<string, any>, conf: ReturnType<typeof taskConfig>) {
    if (conf.byProperty) {
      const v = fm[conf.byProperty.name];
      return v !== undefined && (!conf.byProperty.value || String(v) === String(conf.byProperty.value));
    }
    const tags = Array.isArray(fm.tags) ? fm.tags : typeof fm.tags === "string" ? fm.tags.split(/[,\s]+/) : [];
    return tags.some((t: unknown) => String(t).replace(/^#/, "") === conf.tag);
  }

  all(kind: Kind): TFile[] {
    const conf = taskConfig(this.app, this.root());
    return this.app.vault.getFiles().filter((f) => this.kind(f, conf) === kind).sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  name(file: TFile): string {
    file = this.bookOf(file) ?? file;
    const kind = this.kind(file);
    if (kind === "thought" || kind === "meeting") return file.basename.replace(/^\d{4}-\d\d-\d\d( \d{4})? (?=\S)/, "");
    if (kind === "audio" || kind === "image") return file.basename;
    if (kind === "task") return String(this.fm(file)[taskConfig(this.app, this.root()).title] ?? file.basename);
    return file.name.replace(/\.(notebook|page|ink|excalidraw)\.md$/i, "").replace(/\.(md|pdf|canvas|excalidraw|basepen)$/i, "").replace(/_/g, " ");
  }

  resolve(link: unknown, from: string): TFile | null {
    const l = bare(link);
    return l ? this.app.metadataCache.getFirstLinkpathDest(l, from) : null;
  }

  /** The task this one is a part of (TaskNotes writes it as its "project"). */
  parentOf(file: TFile): TFile | null {
    const fm = this.fm(file);
    for (const l of [fm[this.conf().projects]].flat().filter(Boolean)) {
      const p = this.resolve(l, file.path);
      if (p && p.path !== file.path && this.kind(p) === "task") return p;
    }
    return null;
  }

  private conf() { return taskConfig(this.app, this.root()); }

  projectOf(file: TFile, depth = 0): TFile | null {
    const fm = this.fm(file);
    const list = [fm.project, fm.projects, fm[this.conf().projects]].flat().filter(Boolean);
    for (const l of list) {
      const p = this.resolve(l, file.path);
      if (!p || p.path === file.path) continue;
      if (this.kind(p) === "task") { const up = depth < 12 ? this.projectOf(p, depth + 1) : null; if (up) return up; continue; }
      return p;
    }
    return null;
  }

  // ---- areas: a level above projects ----

  areasPath() { return this.root() + "/Areas.md"; }
  /** In your order, then any a project names that the list does not have yet. */
  areas(): string[] {
    const f = this.app.vault.getFileByPath(this.areasPath()), out: string[] = [], add = (x: unknown) => { const n = String(x ?? "").trim(); if (n && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n); };
    if (f) [this.fm(f).areas ?? []].flat().forEach(add);
    this.all("project").forEach((p) => add(this.fm(p).area)); return out;
  }
  /** A project inside another is in the area of the top one; a page is in the area of its project, or its own. */
  areaOf(f: TFile): string {
    const own = (x: TFile) => String(this.fm(x).area ?? "").trim(), home = this.kind(f) === "project" ? f : this.homeOf(f), name = home ? own(this.trail(home)[0]) : own(f);
    return name && (this.areas().find((a) => a.toLowerCase() === name.toLowerCase()) ?? name);
  }
  async setAreas(change: (now: string[]) => string[]) {
    const now = this.areas(), path = this.areasPath(), to = change([...now]); let f = this.app.vault.getFileByPath(path);
    if (!f) { await this.folder(this.root()); f = await this.app.vault.create(path, "The order of your areas in Base Desk. Change them there, under Projects.\n"); }
    await this.app.fileManager.processFrontMatter(f, (m) => { m.areas = to; });
    for (let i = 0; i < 40 && JSON.stringify([this.fm(f).areas ?? []].flat()) !== JSON.stringify(to); i++) await sleep(50);
  }
  async addArea(name: string) {
    name = name.trim(); if (!name) return; if (this.areas().some((a) => a.toLowerCase() === name.toLowerCase())) throw new Error(`You already have an area named ${name}.`);
    await this.setAreas((a) => [...a, name]);
  }
  async setArea(f: TFile, name: string | null) {
    await this.app.fileManager.processFrontMatter(f, (m) => { if (name) m.area = name; else delete m.area; });
    for (let i = 0; i < 40 && String(this.fm(f).area ?? "") !== (name ?? ""); i++) await sleep(50);
  }
  /** Another name, or none: then the area goes and what was in it stays. */
  async renameArea(from: string, to: string | null) {
    to = to?.trim() || null; const same = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.toLowerCase();
    if (to && !same(to, from) && this.areas().some((a) => same(a, to!))) throw new Error(`You already have an area named ${to}.`);
    for (const f of this.app.vault.getMarkdownFiles()) if (this.fm(f).area !== undefined && same(this.fm(f).area, from)) await this.setArea(f, to);
    await this.setAreas((a) => a.flatMap((x) => (same(x, from) ? (to ? [to] : []) : [x])));
  }

  // ---- projects inside projects ----

  above(project: TFile): TFile | null {
    const p = this.resolve(this.fm(project).parent, project.path);
    return p && p.path !== project.path && this.kind(p) === "project" ? p : null;
  }
  children(project: TFile) { return this.all("project").filter((p) => this.above(p)?.path === project.path); }
  /** From the top project down to this one. */
  trail(project: TFile) {
    const out = [project];
    for (let p = this.above(project); p && !out.includes(p); p = this.above(p)) out.unshift(p);
    return out;
  }
  async setAbove(project: TFile, parent: TFile | null) {
    if (parent && this.trail(parent).some((p) => p.path === project.path)) throw new Error("A project can't go inside itself.");
    await this.app.fileManager.processFrontMatter(project, (fm) => { if (parent) fm.parent = this.link(parent); else delete fm.parent; });
  }

  private linkedCache: { links: unknown; at: number; set: Set<string> } | null = null;
  /** Whether some project's note points at this file. */
  linkedToProject(file: TFile) {
    if (!this.linkedCache || Date.now() - this.linkedCache.at > 2000) {
      const set = new Set<string>();
      for (const p of this.all("project")) for (const to of Object.keys(this.app.metadataCache.resolvedLinks[p.path] ?? {})) set.add(to);
      this.linkedCache = { links: null, at: Date.now(), set };
    }
    return this.linkedCache.set.has(file.path);
  }
  /** The project a file is in, also when only the project's note says so. */
  homeOf(file: TFile): TFile | null {
    return this.projectOf(file) ?? (this.linkedToProject(file)
      ? this.all("project").find((p) => this.app.metadataCache.resolvedLinks[p.path]?.[file.path]) ?? null : null);
  }

  /** Everything tied to a project: files it links to, and files that link to it. */
  related(project: TFile): TFile[] {
    const links = this.app.metadataCache.resolvedLinks;
    const out = new Set<string>(Object.keys(links[project.path] ?? {}));
    for (const [from, to] of Object.entries(links)) if (to[project.path]) out.add(from);
    for (const f of this.app.vault.getMarkdownFiles()) if (this.projectOf(f)?.path === project.path) out.add(f.path);
    out.delete(project.path);
    for (const p of this.all("project")) out.delete(p.path); // subprojects have their own place
    return [...out].map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => !!f)
      .sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  tasks(): Task[] {
    const conf = taskConfig(this.app, this.root());
    const out: Task[] = [];
    const root = this.root() + "/";
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file);
      const fm = cache?.frontmatter;
      if (fm && this.kind(file, conf) === "task") {
        const d = fm[conf.scheduled] || fm[conf.due];
        const st = String(fm[conf.status]);
        const boxes = cache?.listItems?.filter((i) => i.task !== undefined) ?? [];
        const ink = fm.ink ? this.resolve(fm.ink, file.path) : null;
        out.push({
          file, title: String(fm[conf.title] ?? file.basename),
          done: conf.doneValues.has(String(fm[conf.status])),
          date: d ? String(d).slice(0, 10) : null,
          project: this.projectOf(file)?.path ?? null, line: null, raw: "", recurring: !!fm[conf.recurrence],
          status: conf.doneValues.has(st) ? "done" : st === conf.doing ? "doing" : "todo",
          parent: this.parentOf(file)?.path ?? null, steps: [boxes.filter((i) => i.task !== " ").length, boxes.length], ink,
          time: d ? String(d).match(/T(\d\d:\d\d)/)?.[1] ?? null : null,
          who: String(fm.assigned ?? "").trim(),
          due: fm[conf.due] ? String(fm[conf.due]).slice(0, 10) : null,
          level: (LEVELS.find(([k]) => k === String(fm.priority ?? "").toLowerCase())?.[0] ?? ""),
          notes: this.notesOf(file), talk: Number(fm.comments) || 0,
          labels: [fm[conf.labels] ?? []].flat().map((x: unknown) => String(x).replace(/^@/, "").trim()).filter(Boolean), waits: this.waitsOf(file, fm[conf.waits]),
        });
      }
    }
    for (const c of this.checkboxCache.values()) if (c.file.path.startsWith(root)) out.push(...c.tasks);
    return out.sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9") || a.title.localeCompare(b.title));
  }

  /** Checkboxes written in thoughts, meetings and projects count as tasks too. */
  private checkboxCache = new Map<string, { mtime: number; file: TFile; tasks: Task[] }>();
  async readCheckboxes() {
    const root = this.root() + "/";
    const alive = new Set<string>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(root)) continue;
      const cache: CachedMetadata | null = this.app.metadataCache.getFileCache(file);
      const items = cache?.listItems?.filter((i) => i.task !== undefined) ?? [];
      if (!items.length) continue;
      const kind = this.kind(file);
      if (kind !== "thought" && kind !== "meeting" && kind !== "project") continue;
      alive.add(file.path);
      if (this.checkboxCache.get(file.path)?.mtime === file.stat.mtime) continue;
      const lines = (await this.app.vault.cachedRead(file)).split("\n");
      const project = kind === "project" ? file.path : this.projectOf(file)?.path ?? null;
      const tasks: Task[] = [];
      for (const i of items) {
        const raw = lines[i.position.start.line] ?? "";
        const m = raw.match(/^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]\s+(.*\S)/);
        if (!m) continue;
        const date = m[2].match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null;
        const done = /[xX-]/.test(m[1]);
        tasks.push({ status: done ? "done" : "todo", parent: null, steps: [0, 0], ink: null, due: date, time: null, who: "", level: "", notes: [], talk: 0, labels: [], waits: [], file, title: m[2].replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2"), done: m[1] === "x" || m[1] === "X" || m[1] === "-",
          date, project, line: i.position.start.line, raw, recurring: false });
      }
      this.checkboxCache.set(file.path, { mtime: file.stat.mtime, file, tasks });
    }
    for (const k of this.checkboxCache.keys()) if (!alive.has(k)) this.checkboxCache.delete(k);
  }

  async toggle(t: Task) {
    if (t.line !== null) {
      let ok = false;
      await this.app.vault.process(t.file, (text) => {
        const lines = text.split("\n");
        let n = t.line!;
        if (lines[n] !== t.raw) n = lines.indexOf(t.raw);
        if (n < 0) return text;
        ok = true;
        lines[n] = lines[n].replace(/\[(.)\]/, t.done ? "[ ]" : "[x]");
        return lines.join("\n");
      });
      if (!ok) throw new Error("That line changed. Open the note and tick it there.");
      return;
    }
    await this.setStatus(t.file, t.done ? "todo" : "done");
  }

  async setStatus(file: TFile, to: Status) {
    const conf = this.conf();
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      fm[conf.status] = to === "done" ? conf.doneValue : to === "doing" ? conf.doing : conf.open;
      if (to === "done") { fm[conf.completed] = today(); for (const e of [fm[conf.spent] ?? []].flat()) if (e?.startTime && !e.endTime) e.endTime = new Date().toISOString(); } else delete fm[conf.completed];
      fm[conf.modified] = moment().format();
    });
  }

  async setDate(file: TFile, date: string | null) {
    const conf = this.conf();
    await this.app.fileManager.processFrontMatter(file, (fm) => {
      // Move the date the task really uses, so it never ends up with two.
      const key = !fm[conf.scheduled] && fm[conf.due] ? conf.due : conf.scheduled;
      // One day of a repeating task put on another day: it still counts for the day the rule gave it.
      if (fm[conf.recurrence] && fm[conf.anchor] !== "completion" && date && fm[key]) { const was = String(fm[conf.origin] ?? fm[key]).slice(0, 10); if (was === date.slice(0, 10)) delete fm[conf.origin]; else fm[conf.origin] = was; }
      if (date) fm[key] = date; else { delete fm[conf.scheduled]; delete fm[conf.due]; delete fm[conf.origin]; }
      fm[conf.modified] = moment().format();
    });
  }

  async rename(file: TFile, name: string) {
    const n = safeName(name);
    if (!n) return;
    if (this.kind(file) === "task") await this.app.fileManager.processFrontMatter(file, (fm) => { fm[this.conf().title] = name.trim(); });
    const kind = this.kind(file);
    const keep = kind === "thought" || kind === "meeting" ? file.basename.match(/^\d{4}-\d\d-\d\d( \d{4})? /)?.[0] ?? "" : "";
    const ext = file.name.match(/\.(notebook|page|ink|excalidraw)\.md$/i)?.[0].slice(1) ?? file.extension;
    const dir = file.parent?.path && file.parent.path !== "/" ? file.parent.path : "";
    const want = normalizePath(`${dir}/${keep}${n}.${ext}`);
    if (want === file.path) return;
    const at = want.toLowerCase() === file.path.toLowerCase() ? want : await this.free(dir, keep + n, ext);
    await this.app.fileManager.renameFile(file, at);
  }

  async duplicate(file: TFile) {
    if (this.kind(file) === "notebook" && file.extension !== "basepen") throw new Error("Open Notebooks (FineNotes) to copy a notebook, so its pages are copied too.");
    const ext = file.name.match(/\.excalidraw\.md$/i) ? "excalidraw.md" : file.extension;
    const base = file.name.slice(0, -(ext.length + 1));
    return this.app.vault.copy(file, await this.free(file.parent?.path === "/" ? "" : file.parent!.path, base + " copy", ext));
  }

  /** PDFs, and notebooks kept in a folder of books. */
  isReading(f: TFile, k = this.kind(f)) { return k === "pdf" || (k === "note" && this.fm(f).reading === true) || (k === "notebook" && /book|reading|course/i.test(f.parent?.path ?? "")); }

  /** The text under one "## Heading". */
  section(text: string, name: string) {
    const lines = text.split("\n"), a = lines.findIndex((l) => l.trim() === "## " + name);
    if (a < 0) return "";
    let b = a + 1;
    while (b < lines.length && !/^#{1,2} /.test(lines[b])) b++;
    return lines.slice(a + 1, b).join("\n").trim();
  }
  /** Replace it, unless it changed since it was read. */
  async setSection(file: TFile, name: string, body: string, was?: string) {
    let ok = true;
    await this.app.vault.process(file, (text) => {
      if (was !== undefined && this.section(text, name) !== was) { ok = false; return text; }
      const lines = text.replace(/\s+$/, "").split("\n"), a = lines.findIndex((l) => l.trim() === "## " + name);
      if (a < 0) return lines.join("\n") + `\n\n## ${name}\n\n${body}\n`;
      let b = a + 1;
      while (b < lines.length && !/^#{1,2} /.test(lines[b])) b++;
      return [...lines.slice(0, a + 1), "", body, "", ...lines.slice(b)].join("\n").replace(/\s+$/, "") + "\n";
    });
    return ok;
  }

  // Cards are plain bullets under "## Cards"; more lines of one card are indented.
  cards(text: string): string[] {
    const out: string[] = [];
    for (const l of this.section(text, "Cards").split("\n")) { if (/^- /.test(l)) out.push(l.slice(2)); else if (out.length && l.trim()) out[out.length - 1] += "\n" + l.replace(/^ {2}/, ""); }
    return out;
  }
  async setCards(file: TFile, change: (now: string[]) => string[]) {
    const now = this.cards(await this.app.vault.read(file)), next = change(now).map((c) => c.trim()).filter(Boolean);
    await this.setSection(file, "Cards", next.map((c) => "- " + c.replace(/\n+/g, "\n  ")).join("\n"));
  }

  // Decisions: one bullet each, with Why, Alternatives and Source below it.
  decisions(text: string) {
    const out: { day: string; text: string; why: string; other: string; source: string }[] = [];
    for (const l of this.section(text, "Decisions").split("\n")) {
      const m = /^- \*\*(\d{4}-\d\d-\d\d)\*\* (.*)$/.exec(l), q = /^\s+- (Why|Alternatives|Source): (.*)$/.exec(l), d = out[out.length - 1];
      if (m) out.push({ day: m[1], text: m[2].replace(/<br>/g, "\n"), why: "", other: "", source: "" });
      else if (q && d) { if (q[1] === "Why") d.why = q[2].replace(/<br>/g, "\n"); else if (q[1] === "Alternatives") d.other = q[2].replace(/<br>/g, "\n"); else d.source = q[2].replace(/^\[\[|\]\]$/g, "").split("|")[0]; }
    }
    return out;
  }
  async setDecisions(file: TFile, change: (now: ReturnType<Store["decisions"]>) => ReturnType<Store["decisions"]>) {
    const one = (t: string) => t.trim().replace(/\s*\n\s*/g, "<br>"), now = change(this.decisions(await this.app.vault.read(file)));
    await this.setSection(file, "Decisions", now.map((d) => `- **${d.day}** ${one(d.text)}${d.why.trim() ? `\n  - Why: ${one(d.why)}` : ""}${d.other.trim() ? `\n  - Alternatives: ${one(d.other)}` : ""}${d.source ? `\n  - Source: [[${d.source}]]` : ""}`).join("\n"));
  }

  /** One capture that holds many things: checkboxes become tasks, other lines thoughts. The original goes to Trash. */
  async split(file: TFile): Promise<number> {
    const text = (await this.app.vault.read(file)).replace(/^---\n[\s\S]*?\n---\n?/, ""), project = this.projectOf(file);
    const rows = text.split("\n").map((l) => l.trim()).filter((l) => l && !/^#{1,6}\s|^---$/.test(l));
    for (const l of rows) {
      const box = l.match(/^[-*]\s+\[ \]\s+(.*)$/);
      if (box) { const d = box[1].match(/\b\d{4}-\d\d-\d\d\b/)?.[0] ?? null; await this.task(d ? box[1].replace(d, "").trim() || box[1] : box[1], d, project); }
      else await this.thought(l.replace(/^(?:[-*+]|\d+[.)])\s+/, ""), project);
    }
    if (rows.length) await this.trash(file);
    return rows.length;
  }

  async dailyNote(day: string) {
    const path = normalizePath(`${this.root()}/Notes/${day} Daily.md`);
    const had = this.app.vault.getFileByPath(path);
    if (had) return had;
    await this.folder(this.root() + "/Notes");
    return this.app.vault.create(path, `---\ncreated: "${day}"\n---\n\n`);
  }

  /** Thoughts and tasks nobody has given a place yet, and anything imported. */
  inbox(): TFile[] {
    const conf = this.conf(), box = this.root() + "/Inbox/";
    return this.app.vault.getFiles().filter((f) => {
      if (f.path.startsWith(box)) return true;
      const k = this.kind(f, conf);
      if (k === "thought") return !this.fm(f).filed && !this.projectOf(f);
      if (k !== "task") return false;
      const fm = this.fm(f);
      return !conf.doneValues.has(String(fm[conf.status])) && !fm[conf.scheduled] && !fm[conf.due] && !this.projectOf(f) && !this.parentOf(f);
    }).sort((a, b) => b.stat.ctime - a.stat.ctime);
  }
  async file(f: TFile) {
    if (f.path.startsWith(this.root() + "/Inbox/")) {
      const dir = this.root() + "/Files";
      await this.app.fileManager.renameFile(f, await this.free(dir, f.basename, f.extension));
    } else await this.app.fileManager.processFrontMatter(f, (fm) => { fm.filed = true; });
  }

  // ---- trash you can take things back out of ----
  // Kept in Obsidian's own .trash folder, under the time it was thrown away and its old path.

  private get bin() { return ".trash/Base Desk"; }

  /** A notebook's ink can live in page files beside it; those go with it. */
  private async withPages(f: TFile): Promise<string[]> {
    const out = [f.path];
    const side = this.sideOf(f);
    if (side) { out.push(side.path); for (const e of this.app.metadataCache.getFileCache(side)?.embeds ?? []) { const x = this.resolve(e.link, side.path); if (x && !out.includes(x.path)) out.push(x.path); } }
    if (f.extension === "pdf") {
      const under = (d: TFolder) => { for (const c of d.children) if (c instanceof TFile) { if (!out.includes(c.path)) out.push(c.path); } else if (c instanceof TFolder) under(c); };
      const twin = this.twinOf(f), dirs = [twin && (this.kept(twin.path) || this.ownDir(twin)) ? twin.parent : null];
      for (const x of this.app.vault.getMarkdownFiles()) if (x.path.startsWith(this.keptDir() + "/")) { const l = /\[\[([^\]|#]+)/.exec(String(this.fm(x).beside ?? ""))?.[1]; if (l && this.app.metadataCache.getFirstLinkpathDest(l, x.path)?.path === f.path) dirs.push(x.parent); }
      for (const d of dirs) if (d && d.path !== this.keptDir()) under(d);
      for (const x of await NewPen.mark(this.app, this.keptDir(), f.path)) if (!out.includes(x)) out.push(x);
      return out;
    }
    if (this.kind(f) !== "notebook" || f.extension === "basepen") return out;
    const text = await this.app.vault.cachedRead(f);
    const dir = f.parent?.path && f.parent.path !== "/" ? f.parent.path + "/Pages" : "Pages";
    const pages = this.app.vault.getFolderByPath(dir);
    for (const c of pages?.children ?? []) if (text.includes(c.name)) out.push(c.path);
    return out;
  }

  async trash(f: TFile) {
    const twin = f.extension === "pdf" ? this.twinOf(f) : null, own = this.ownDir(f) ?? (twin && this.ownDir(twin)), fs = this.app.vault.adapter, base = `${this.bin}/${moment().format("YYYYMMDD-HHmmss-SSS")}`;
    for (const path of await this.withPages(f)) {
      const to = `${base}/${path}`;
      const parts = to.split("/").slice(0, -1);
      for (let i = 1; i <= parts.length; i++) { const d = parts.slice(0, i).join("/"); if (!(await fs.exists(d))) await fs.mkdir(d); }
      // FineNotes takes the pages of a notebook along by itself.
      if (!(await fs.exists(path)) && (await fs.exists(to))) continue;
      try { await fs.rename(path, to); } catch (e) { if ((await fs.exists(path)) || !(await fs.exists(to))) throw e; }
    }
    // The folder a notebook had for itself, once nothing is left in it.
    if (own && (await this.bare(own.path))) { const left = this.app.vault.getFolderByPath(own.path); if (left) await this.app.vault.delete(left, true); }
  }
  /** Not one file in it, also no hidden one. */
  private async bare(d: string): Promise<boolean> { const fs = this.app.vault.adapter; if (!(await fs.exists(d))) return false; const l = await fs.list(d); if (l.files.length) return false; for (const x of l.folders) if (!(await this.bare(x))) return false; return true; }

  /** A whole folder with all that is in it, as one thing in the trash. Writing on its PDFs goes along. */
  async trashFolder(d: TFolder) {
    const v = this.app.vault, fs = v.adapter, base = `${this.bin}/${moment().format("YYYYMMDD-HHmmss-SSS")}`, name = d.path, move = new Set<string>();
    if (d.isRoot() || name === this.root() || this.root().startsWith(name + "/")) throw new Error("This folder holds what Base Desk needs.");
    const walk = async (at: string): Promise<string[]> => { const l = await fs.list(at), out = [...l.files]; for (const x of l.folders) out.push(...(await walk(x))); return out; };
    for (const f of v.getFiles()) if (f.path.startsWith(name + "/")) for (const p of await this.withPages(f)) move.add(p);
    for (const p of await walk(name)) move.add(p); // also files Obsidian does not show
    const dir = async (p: string) => { const parts = p.split("/"); for (let i = 1; i <= parts.length; i++) { const x = parts.slice(0, i).join("/"); if (!(await fs.exists(x))) await fs.mkdir(x); } };
    await dir(base); await fs.write(`${base}/${FOLDER_MARK}`, name);
    for (const path of move) {
      const to = `${base}/${path}`; await dir(to.split("/").slice(0, -1).join("/"));
      if (!(await fs.exists(path)) && (await fs.exists(to))) continue;
      try { await fs.rename(path, to); } catch (e) { if ((await fs.exists(path)) || !(await fs.exists(to))) throw e; }
    }
    // Only an empty folder is really removed.
    if ((await fs.exists(name)) && (await walk(name)).length) throw new Error(`Some files in "${name}" could not be moved to Trash. The folder stays.`);
    const left = v.getFolderByPath(name); if (left) await v.delete(left, true); else if (await fs.exists(name)) await fs.rmdir(name, true);
  }

  /** Unzipped downloads of Base Desk: a folder with a "base-desk" folder that holds the plugin. Obsidian does not use them. */
  downloads(): TFolder[] {
    const out = new Set<TFolder>();
    for (const f of this.app.vault.getFiles()) if (/(^|\/)base-desk\/manifest\.json$/.test(f.path)) { const own = f.parent!, up = own.parent; const d = up && !up.isRoot() && /^base-desk[-\d. ]*$/i.test(up.name) ? up : own; if (!this.root().startsWith(d.path + "/") && d.path !== this.root()) out.add(d); }
    return [...out];
  }
  /** Folders with nothing in them, also no hidden files. The ones that Base Desk or a notebook needs are left out. */
  async hollow(): Promise<TFolder[]> {
    const v = this.app.vault, own = v.getFiles().map((f) => this.ownDir(f)?.path).filter((x): x is string => !!x), out: TFolder[] = [];
    for (const d of v.getAllFolders(false).sort((a, b) => a.path.length - b.path.length)) {
      const p = d.path; if (p === this.root() || p.startsWith(this.root() + "/") || this.root().startsWith(p + "/") || p === "FineNotes inbox" || own.some((o) => p === o || p.startsWith(o + "/")) || out.some((o) => p.startsWith(o.path + "/"))) continue;
      if (await this.bare(p)) out.push(d);
    }
    return out;
  }

  /** Nothing was ever written or drawn in it. Only sure cases: anything that cannot be read, or that something points to, counts as not blank. */
  async isBlank(f: TFile): Promise<boolean> {
    try {
      const text = await this.app.vault.read(f), k = this.kind(f), body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
      if (f.extension === "canvas") { const c = text.trim() ? JSON.parse(text) : {}; return !(c.nodes ?? []).length && !(c.edges ?? []).length; }
      if (/\.excalidraw\.md$/i.test(f.name) || f.extension === "excalidraw") {
        const ea = (window as any).ExcalidrawAutomate?.getAPI?.(); if (!ea?.getSceneFromFile) return false;
        try { const s = await ea.getSceneFromFile(f); return Array.isArray(s?.elements) && !s.elements.some((x: any) => !x.isDeleted); } finally { ea.destroy?.(); }
      }
      if (f.extension === "basepen") return NewPen.blank(text);
      if (f.extension !== "md") return false;
      if (/\.(notebook|page)\.md$/i.test(f.name)) return !(await this.used(f, body));
      if (k !== "note" && k !== "meeting") return false;
      const usual = new Set(["position", "created", "project", ...(k === "meeting" ? ["type", "date", "time", "after"] : [])]), fm = this.fm(f);
      if (Object.keys(fm).some((x) => !usual.has(x) && fm[x] !== null && fm[x] !== "")) return false;
      return !(k === "meeting" ? body.replace(/^## .*$/gm, "").replace(/^\s*- \[ \]\s*$/gm, "") : body).trim();
    } catch { return false; }
  }
  /** Whether a notebook holds a stroke, words, a picture, a recording, or pages that came from a PDF. */
  private async used(f: TFile, body: string): Promise<boolean> {
    if (body.replace(/%%[\s\S]*?%%/g, "").replace(/^# .*$/gm, "").trim()) return true;
    const texts = [body], own = this.ownDir(f), id = /device-pages=([a-z0-9]+)/.exec(body)?.[1], pages = `${f.parent && !f.parent.isRoot() ? f.parent.path + "/" : ""}Pages/`;
    for (const x of this.app.vault.getFiles()) {
      if (id && x.path.startsWith(`${pages}${id}/`) && x.extension === "md") texts.push(await this.app.vault.read(x));
      else if (own && x !== f && x.path.startsWith(own.path + "/")) return true; // a picture, a recording, an export
    }
    const holds = new Set(["strokes", "images", "textBoxes", "tables", "graphs", "equations", "comments", "spots", "sections", "regions", "chapters", "links", "tasks", "connectors", "recordings", "practice", "bookmarked"]), book = this.kept(f.path);
    const walk = (x: any): boolean => {
      if (!x || typeof x !== "object") return false;
      if (x.kind === "pdf" && typeof x.path === "string" && !book) return true;
      return Object.entries(x).some(([k, v]) => k === "folders" ? false : holds.has(k) ? (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.keys(v).length > 0 : !!v) : walk(v));
    };
    for (const t of texts) {
      const packed = /v2[^:%\n]*:([A-Za-z0-9+/=\s]+)%%/.exec(t)?.[1]; if (!packed) return true;
      const raw = Uint8Array.from(atob(packed.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
      if (walk(JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))).text()))) return true;
    }
    return false;
  }
  /** Something else points to it: a task, a side note, another page. A project's own list of files does not count. */
  pointed(f: TFile): boolean {
    const c = this.app.metadataCache;
    return this.app.vault.getMarkdownFiles().some((x) => { if (x === f) return false; const m = c.getFileCache(x); if (!m) return false; const own = this.kind(x) === "project";
      return [...(own ? [] : m.links ?? []), ...(m.embeds ?? []), ...(m.frontmatterLinks ?? [])].some((l) => c.getFirstLinkpathDest(l.link.split("#")[0], x.path) === f); });
  }
  isShown(f: TFile): boolean {
    let on = false; const ws = this.app.workspace;
    ws.iterateAllLeaves((l) => { const side = l.getRoot(); if (side === ws.leftSplit || side === ws.rightSplit || !(l as any).containerEl?.offsetParent) return; /* a tab behind the Desk was left */ /* outline and links only follow a page */ if ((l.view as any).file === f || (l.view as any).item === f.path || (l.getViewState().state as any)?.file === f.path) on = true; });
    return on;
  }
  /** Blank notes, notebooks and drawings that nothing points to and that are not open or just made. */
  async blanks(): Promise<TFile[]> {
    const out: TFile[] = [];
    for (const f of this.app.vault.getFiles()) {
      const k = this.kind(f); if ((k !== "note" && k !== "board" && k !== "notebook") || Date.now() - f.stat.ctime < 6e5 || (k === "note" && (f.stat.size > 400 || this.fm(f).project)) || f.stat.size > 60000) continue;
      if ((await this.isBlank(f)) && !this.isShown(f) && !this.pointed(f)) out.push(f);
    }
    return out;
  }
  /** Where each recording was made: the PDF, notebook, note or meeting, and the page in it. */
  recorded(): Map<string, { file: TFile; page: number }> {
    const out = new Map<string, { file: TFile; page: number }>(), c = this.app.metadataCache, side = this.root() + "/Side notes/";
    for (const x of this.app.vault.getMarkdownFiles()) {
      const m = c.getFileCache(x); if (!m?.embeds?.length || (this.kept(x.path) && !x.path.startsWith(side))) continue;
      for (const e of m.embeds) {
        const a = /\.(m4a|webm|mp3|wav|ogg|aac)$/i.test(e.link) ? this.resolve(e.link, x.path) : null; if (!a) continue;
        if (!x.path.startsWith(side)) { out.set(a.path, { file: x, page: 0 }); continue; }
        const of = this.resolve(/\[\[([^\]|]+)/.exec(String(this.fm(x).of ?? ""))?.[1] ?? "", x.path); if (!of) continue;
        const h = [...(m.headings ?? [])].reverse().find((h) => h.level === 2 && h.position.start.offset < e.position.start.offset); out.set(a.path, { file: this.bookOf(of) ?? of, page: +(/^Page (\d+)/.exec(h?.heading ?? "")?.[1] ?? 0) });
      }
    }
    return out;
  }

  async trashed(): Promise<{ when: string; path: string; paths: string[]; dir: string; folder?: boolean }[]> {
    const fs = this.app.vault.adapter;
    if (!(await fs.exists(this.bin))) return [];
    const out = [];
    for (const dir of (await fs.list(this.bin)).folders) {
      const paths: string[] = [];
      const walk = async (d: string) => { const l = await fs.list(d); paths.push(...l.files); for (const x of l.folders) await walk(x); };
      await walk(dir);
      const all = paths.map((p) => p.slice(dir.length + 1)).sort((a, b) => a.length - b.length), own = all.filter((p) => p !== FOLDER_MARK);
      if (own.length < all.length) { out.push({ when: dir.split("/").pop()!, path: (await fs.read(`${dir}/${FOLDER_MARK}`)).trim(), paths: own, dir, folder: true }); continue; }
      if (own.length) out.push({ when: dir.split("/").pop()!, path: own.find((p) => !/(^|\/)Pages\//.test(p)) ?? own[0], paths: own, dir });
    }
    return out.sort((a, b) => b.when.localeCompare(a.when));
  }

  async restore(t: { dir: string; path: string; paths: string[]; folder?: boolean }) {
    const fs = this.app.vault.adapter;
    if (t.folder) await this.folder(t.path); else if (t.paths.length > 1 && (await fs.exists(t.path))) throw new Error(`Something else is now at ${t.path}. Rename that first.`);
    let back = t.path;
    for (const p of [...t.paths].sort((a, b) => b.length - a.length)) {
      let to = p;
      const dir = p.split("/").slice(0, -1).join("/");
      if (dir) await this.folder(dir);
      if (await fs.exists(p)) {
        const ext = p.match(/\.(notebook|excalidraw)\.md$/)?.[0] ?? p.match(/\.[^./]+$/)?.[0] ?? "";
        for (let i = 2; await fs.exists(to); i++) to = p.slice(0, p.length - ext.length) + ` ${i}` + ext;
      }
      await fs.rename(`${t.dir}/${p}`, to);
      if (p === t.path) back = to;
    }
    await fs.rmdir(t.dir, true);
    return back;
  }
  async forget(t: { dir: string }) {
    if (!t.dir.startsWith(this.bin + "/")) throw new Error("Not in the Desk's trash.");
    await this.app.vault.adapter.rmdir(t.dir, true);
  }

  // ---- making things ----

  async folder(path: string) {
    let at = "";
    for (const part of normalizePath(path).split("/").filter(Boolean)) {
      at = at ? at + "/" + part : part;
      if (!this.app.vault.getAbstractFileByPath(at)) await this.app.vault.createFolder(at).catch((e) => {
        if (!this.app.vault.getAbstractFileByPath(at)) throw e;
      });
    }
  }

  async free(dir: string, name: string, ext: string) {
    await this.folder(dir);
    let p = normalizePath(`${dir}/${name}.${ext}`);
    for (let i = 2; this.app.vault.getAbstractFileByPath(p); i++) p = normalizePath(`${dir}/${name} ${i}.${ext}`);
    return p;
  }

  link(file: TFile) {
    return `[[${this.app.metadataCache.fileToLinktext(file, "", file.extension === "md")}]]`;
  }

  private async write(dir: string, name: string, fm: Record<string, unknown>, body: string) {
    const head = Object.entries(fm).filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? "[" + v.map((x) => JSON.stringify(x)).join(", ") + "]" : JSON.stringify(v)}`);
    return this.app.vault.create(await this.free(dir, name, "md"), `---\n${head.join("\n")}\n---\n\n${body}`);
  }

  thought(text: string, project: TFile | null, ink?: TFile) {
    const name = `${moment().format("YYYY-MM-DD HHmm")} ${safeName(text.split("\n")[0]).slice(0, 40).trim() || "thought"}`;
    return this.write(this.root() + "/Thoughts", name,
      { type: "thought", created: moment().format("YYYY-MM-DDTHH:mm"), project: project && this.link(project), ink: ink && this.link(ink) },
      (ink ? `![[${ink.path}]]\n` : "") + (text.trim() ? text.trim() + "\n" : ""));
  }

  project(name: string, parent: TFile | null = null) {
    return this.write(this.root() + "/Projects", safeName(name) || "Project",
      { type: "project", created: today(), parent: parent && this.link(parent) }, "## Files\n");
  }

  meeting(name: string, project: TFile | null, date = today(), after: TFile | null = null) {
    return this.write(this.root() + "/Meetings", `${date} ${safeName(name) || "Meeting"}`,
      { type: "meeting", created: moment().format("YYYY-MM-DDTHH:mm"), date, project: project && this.link(project), after: after && this.link(after) },
      "## Notes\n\n\n## Tasks\n\n- [ ] \n\n## Recording\n");
  }

  note(name: string, project: TFile | null, body = "") {
    return this.write(this.root() + "/Notes", safeName(name) || "Note", { created: today(), project: project && this.link(project) }, body);
  }

  /** The page that holds the side notes, footnotes and side paper of a book or notebook. */
  sideFile(of: TFile, body: string) { return this.write(this.root() + "/Side notes", safeName(this.name(of)) || "Side notes", { of: `[[${of.path}]]` }, body); }

  /** The day a meeting is on. */
  dayOf(f: TFile) { return String(this.fm(f).date ?? "").slice(0, 10) || (f.basename.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? String(this.fm(f).created ?? "").slice(0, 10)); }

  /** Every day a meeting took place: its own, and each day a recording was added. */
  daysOf(f: TFile) {
    const more = (this.app.metadataCache.getFileCache(f)?.embeds ?? []).map((e) => /(\d{4}-\d\d-\d\d) \d{6} part/.exec(e.link)?.[1]).filter((x): x is string => !!x);
    const added = [this.fm(f).days ?? []].flat().map((d) => String(d).slice(0, 10)).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d));
    return [...new Set([this.dayOf(f), ...added, ...more])].sort();
  }
  async ink(svg: string) {
    return this.app.vault.create(await this.free(this.root() + "/Ink", moment().format("YYYY-MM-DD HHmmss"), "svg"), svg);
  }

  task(title: string, date: string | null, project: TFile | null, extra: { ink?: TFile; from?: TFile; parent?: TFile; body?: string } = {}) {
    const c = taskConfig(this.app, this.root());
    const now = moment().format();
    const fm: Record<string, unknown> = {
      [c.title]: title, [c.status]: c.open, [c.scheduled]: date,
      [c.projects]: extra.parent ? [this.link(extra.parent)] : project ? [this.link(project)] : null, [c.created]: now, [c.modified]: now,
      ink: extra.ink && this.link(extra.ink), from: extra.from && this.link(extra.from),
    };
    if (c.byProperty) fm[c.byProperty.name] = c.byProperty.value || true; else fm.tags = [c.tag];
    return this.write(c.folder, safeName(title) || "Task", fm, (extra.ink ? `![[${extra.ink.path}]]\n` : "") + (extra.body ?? ""));
  }

  // ---- pages that belong to a task ----

  /** The pages linked to a task, and the one it was made from. */
  notesOf(task: TFile): TFile[] {
    const fm = this.fm(task), out = new Map<string, TFile>();
    for (const l of [fm.notes ?? [], fm.from ?? []].flat()) { const f = this.resolve(l, task.path); if (f) out.set(f.path, f); }
    return [...out.values()];
  }
  tasksOf(note: TFile) { return this.tasks().filter((t) => t.notes.some((f) => f.path === note.path) || (t.line !== null && t.file.path === note.path)); }
  linkNote(task: TFile, note: TFile) {
    if (this.notesOf(task).some((f) => f.path === note.path)) return Promise.resolve();
    return this.app.fileManager.processFrontMatter(task, (fm) => { fm.notes = [...[fm.notes ?? []].flat(), this.link(note)]; });
  }
  unlinkNote(task: TFile, note: TFile) {
    return this.app.fileManager.processFrontMatter(task, (fm) => {
      const left = [fm.notes ?? []].flat().filter((l: unknown) => this.resolve(l, task.path)?.path !== note.path);
      if (left.length) fm.notes = left; else delete fm.notes;
      if (fm.from && this.resolve(fm.from, task.path)?.path === note.path) delete fm.from;
    });
  }
  /** TaskNotes keeps what a task waits for as links, plain or with the kind of dependency. */
  private waitsOf(file: TFile, v: unknown) {
    return [v ?? []].flat().map((x: any) => this.resolve(typeof x === "object" && x ? x.uid : x, file.path)).filter((x): x is TFile => !!x && x.path !== file.path);
  }
  setLabels(file: TFile, to: string[]) {
    const c = this.conf(); return this.app.fileManager.processFrontMatter(file, (fm) => { const l = [...new Set(to.map((x) => x.trim()).filter(Boolean))]; if (l.length) fm[c.labels] = l; else delete fm[c.labels]; fm[c.modified] = moment().format(); });
  }
  setWaits(file: TFile, to: TFile[]) {
    const c = this.conf(), all = this.tasks();
    const reach = (from: string, seen = new Set<string>()): boolean => { if (from === file.path) return true; if (seen.has(from)) return false; seen.add(from); return (all.find((t) => t.file.path === from)?.waits ?? []).some((w) => reach(w.path, seen)); };
    const loop = to.find((t) => reach(t.path)); if (loop) return Promise.reject(new Error(`"${this.name(loop)}" already waits for this task.`));
    return this.app.fileManager.processFrontMatter(file, (fm) => { if (to.length) fm[c.waits] = to.map((t) => ({ uid: this.link(t), reltype: "FINISHTOSTART" })); else delete fm[c.waits]; fm[c.modified] = moment().format(); });
  }
  setLevel(file: TFile, to: Level) {
    return this.app.fileManager.processFrontMatter(file, (fm) => { if (to) fm.priority = to; else delete fm.priority; fm[this.conf().modified] = moment().format(); });
  }
  async comment(file: TFile, who: string, words: string) {
    await this.insertUnder(file, "Comments", `- **${moment().format("YYYY-MM-DD HH:mm")}${who ? " " + who : ""}** ${words.trim().replace(/\s*\n\s*/g, "<br>")}`);
    await this.app.fileManager.processFrontMatter(file, (fm) => { fm.comments = (Number(fm.comments) || 0) + 1; });
  }

  assign(file: TFile, who: string) {
    return this.app.fileManager.processFrontMatter(file, (fm) => { if (who) fm.assigned = who; else delete fm.assigned; });
  }
  /** The people on a project: named on it or on one above it, or holding a task in it. */
  people(p: TFile): string[] {
    const out = new Set<string>();
    for (const x of this.trail(p)) for (const n of [this.fm(x).people ?? []].flat()) if (String(n).trim()) out.add(String(n).trim());
    for (const t of this.tasks()) if (t.project === p.path && t.who) out.add(t.who);
    return [...out];
  }
  setPeople(p: TFile, change: (now: string[]) => string[]) {
    return this.app.fileManager.processFrontMatter(p, (fm) => {
      const now = change([fm.people ?? []].flat().map(String));
      if (now.length) fm.people = [...new Set(now)]; else delete fm.people;
    });
  }

  /** Everything inside: projects in projects, their tasks, and subtasks. Pages are not counted; they stay. */
  inside(f: TFile): TFile[] {
    const all = this.tasks().filter((t) => t.line === null), out = new Map<string, TFile>();
    const task = (path: string) => { for (const t of all) if (t.parent === path && !out.has(t.file.path)) { out.set(t.file.path, t.file); task(t.file.path); } };
    const project = (p: TFile) => { for (const t of all) if (t.project === p.path && !t.parent && !out.has(t.file.path)) { out.set(t.file.path, t.file); task(t.file.path); } for (const c of this.children(p)) if (!out.has(c.path)) { out.set(c.path, c); project(c); } };
    if (this.kind(f) === "project") project(f); else if (this.kind(f) === "task") task(f.path);
    out.delete(f.path); return [...out.values()];
  }
  /** Move a task, project or page: into a project, under a task, or out to the top. It leaves its old place. */
  async moveTo(file: TFile, to: TFile | null) {
    const kind = this.kind(file);
    if (kind === "project") return this.setAbove(file, to);
    if (kind === "task") { if (to && (to.path === file.path || this.inside(file).some((x) => x.path === to.path))) throw new Error("A task can't go inside itself."); return this.setProject(file, to); }
    for (const p of this.all("project")) if (p.path !== to?.path) await this.detach(p, file);
    if (kind === "thought" || kind === "meeting" || kind === "note") await this.setProject(file, to); else if (to) await this.attach(to, file);
  }
  /** Takes a page off a project's list of files. The page itself stays. */
  async detach(project: TFile, file: TFile) {
    const links = this.app.metadataCache.getFileCache(project)?.links ?? []; if (!links.some((l) => this.resolve(l.link, project.path)?.path === file.path)) return;
    const text = await this.app.vault.read(project), part = this.section(text, "Files");
    const left = part.split("\n").filter((l) => { const m = /^\s*- \[\[([^\]|]+)[^\]]*\]\]\s*$/.exec(l); return !(m && this.app.metadataCache.getFirstLinkpathDest(m[1].split("#")[0], project.path)?.path === file.path); }).join("\n");
    if (left !== part) await this.setSection(project, "Files", left);
  }
  async setProject(file: TFile, project: TFile | null) {
    if (this.kind(file) === "task") {
      const c = taskConfig(this.app, this.root());
      return this.app.fileManager.processFrontMatter(file, (fm) => {
        if (project) fm[c.projects] = [this.link(project)]; else delete fm[c.projects];
      });
    }
    return this.app.fileManager.processFrontMatter(file, (fm) => {
      if (project) fm.project = this.link(project); else delete fm.project;
    });
  }

  /** Notebooks and boards belong to other plugins, so the project's note holds the link, not their file. */
  async attach(project: TFile, file: TFile) {
    if (this.related(project).some((f) => f.path === file.path)) return;
    await this.insertUnder(project, "Files", `- ${this.link(file)}`);
  }

  async insertUnder(file: TFile, heading: string, line: string) {
    await this.app.vault.process(file, (text) => {
      const lines = text.replace(/\s+$/, "").split("\n");
      const at = lines.findIndex((l) => l.trim() === "## " + heading);
      if (at < 0) return lines.join("\n") + `\n\n## ${heading}\n${line}\n`;
      let end = at + 1;
      while (end < lines.length && !/^#{1,2} /.test(lines[end])) end++;
      while (end > at + 1 && !lines[end - 1].trim()) end--;
      lines.splice(end, 0, line);
      if (end + 1 < lines.length && lines[end + 1].trim()) lines.splice(end + 1, 0, "");
      return lines.join("\n") + "\n";
    });
  }
}
