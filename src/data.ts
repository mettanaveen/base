import { NewPen } from "./newpen";
import { SideFile, theirProps } from "./beside";
import { joinedSheets } from "./ink";
import { read } from "./pen/ink";
import { joined, part } from "./pen/keep";
import type { PenView } from "./pen/view";
import { settled } from "./keeper";
import { nextDay, plusDays, readRule } from "./repeat";
import { App, CachedMetadata, Notice, TFile, type Vault, TextFileView, moment, normalizePath, parseYaml, TFolder } from "obsidian";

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
  event: boolean; // made as an event: it happens, it is not done late
  postponed: number; // how often it was put off to a later day
  level: Level; // how much it matters
  notes: TFile[]; // pages that belong to it
  talk: number; // comments
  labels: string[];
  waits: TFile[]; // tasks that have to be finished first
}

export const today = () => moment().format("YYYY-MM-DD");
/** Its day is over and it is still to do. An event that has passed is not late. */
export const isLate = (t: Task) => !t.done && !t.event && !!t.date && t.date < today();
export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** A time that much later, on the same day. */
export const plus = (t: string, n: number) => { const x = Math.min(23 * 60 + 59, Math.max(0, minutes(t) + n)); return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
/** The end as written, when it is a time after the start; else nothing. */
export const endOf = (start: string, end: unknown) => { const e = String(end ?? ""); return start && /^([01]\d|2[0-3]):[0-5]\d$/.test(e) && e > start ? e : ""; };
/** How many minutes it lasts, or 0. An end past midnight, left by a late move, is written from 24:00 on. */
export const lasting = (start: string, end: unknown) => { const e = String(end ?? ""); return start && /^([0-3]\d|4[0-7]):[0-5]\d$/.test(e) ? Math.max(0, minutes(e) - minutes(start)) : 0; };
/** The `end` that is ours: of an event or a meeting, and a time. Any other `end` belongs to whoever wrote it. */
export const ownEnd = (fm: Record<string, any>, meeting: boolean) => { const e = String(fm.end ?? ""); return (meeting || fm.event === true || fm.calendarEnd === true) && /^([0-3]\d|4[0-7]):[0-5]\d$/.test(e) ? e : ""; };
/** The next two days of a repeating event from today on, when the day in the file has passed untouched. The calendar and the reminders go on with these; the file stays as it is. Else none. */
export function ahead(fm: Record<string, any>, c: ReturnType<typeof taskConfig>): string[] {
  const day = String(fm[c.scheduled] || fm[c.due] || "").slice(0, 10), now = today(); if (fm.event !== true || !fm[c.recurrence] || fm[c.anchor] === "completion" || !day || day >= now) return [];
  const r = readRule(fm[c.recurrence], day), seen = new Set([fm[c.finished], fm[c.skipped], fm[c.origin]].flat().map((d) => String(d ?? "").slice(0, 10))), a = r && nextDay(r, now, seen), b = a && nextDay(r!, plusDays(a, 1), seen); return [a, b].filter((d): d is string => !!d);
}
/** A day and a clock time of it, which can be written past midnight, by the clock of this device: not every day has 24 hours. */
export const clockEnd = (day: string, t: string) => moment(day).add(Math.floor(minutes(t) / 1440), "days").hour(Math.floor(minutes(t) / 60) % 24).minute(minutes(t) % 60);
/** The end that much after the start, so that no length is lost at midnight. */
export const after = (start: string, n: number) => { const x = minutes(start) + n; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
/** Side notes in any folder of the Desk, also in one it had before its settings were reset. Those that a backup brought back beside ours count last. */
export const FAR_SIDE = /\/Side notes\/[^/]+\.md$/, far = (p: string) => +/^Restored \d{4}-\d\d-\d\d \d{4}/.test(p);
/** What stands in the brackets. A file name can have a | in it. */
const inner = (v: unknown) => String(v ?? "").replace(/^\[\[|\]\]$/g, "").trim();
const bare = (v: unknown) => String(v ?? "").replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
const tidy = (s: string) => s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
/** At most this long, and at most 190 bytes, as a disk counts them. */
export const safeName = (s: string, most = 120) => {
  let n = tidy(s).slice(0, most); while (new TextEncoder().encode(n).length > 190) n = n.slice(0, -1);
  return n.replace(/[\ud800-\udbff]$/, "").replace(/\u200d$/, "").trim(); // an emoji is never cut in half
};
/** A name too long for a file is kept whole as its title. */
const whole = (name: string) => (safeName(name) === tidy(name) ? {} : { title: name.trim() });
/** Most disks take two names that differ only in capitals for one. */
const low = (s: string) => s.normalize("NFC").toLowerCase();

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

/** The Drive sync puts the version of the other device beside ours under this name. */
export const COPY = / \(conflict \d{4}-\d\d-\d\d \d{4}[^()]*\)[^()]*(?=\.\w+$)/;
/** What it is a copy of. A copy of a copy belongs to the file itself, when that is there. */
export const ownOf = (v: Vault, f: TFile) => { const l: string[] = []; for (let at = f.path; COPY.test(at); ) l.unshift((at = at.replace(COPY, ""))); return l.map((at) => v.getFileByPath(at)).find((x) => x) ?? null; };
/** What came into a text since: runs of lines that are not in `was`, in their order and with the empty lines between them. */
export function added(was: string[], text: string): string[][] {
  const t = text.split("\n").map((l) => l.trimEnd()), a = was.filter((l) => l.trim()), at = t.flatMap((l, i) => (l.trim() ? [i] : [])), n = a.length, m = at.length, w = m + 1, had = new Set<number>();
  let s = 0; while (s < n && s < m && a[s] === t[at[s]]) had.add(at[s++]); // mostly the start is the same
  let e = 0; while (e < n - s && e < m - s && a[n - 1 - e] === t[at[m - 1 - e]]) had.add(at[m - 1 - e++]);
  const h = n - s - e, k = m - s - e; if (h * k > 4e6) { const left = new Set(a); at.forEach((i) => { if (left.has(t[i])) had.add(i); }); }
  else if (h && k) { const c = new Uint32Array((h + 1) * w); for (let i = h - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) c[i * w + j] = a[s + i] === t[at[s + j]] ? c[(i + 1) * w + j + 1] + 1 : Math.max(c[(i + 1) * w + j], c[i * w + j + 1]); for (let i = 0, j = 0; i < h && j < k; ) if (a[s + i] === t[at[s + j]]) { had.add(at[s + j]); i++; j++; } else if (c[(i + 1) * w + j] >= c[i * w + j + 1]) i++; else j++; }
  const out: string[][] = []; let run: string[] = []; const end = () => { while (run.length && !run[run.length - 1].trim()) run.pop(); if (run.length) out.push(run); run = []; }; t.forEach((l, i) => { if (had.has(i)) end(); else run.push(l); }); end(); return out;
}
/** Which lines are in a block of code that is closed, from line a on. An opening line that comes before the closing one means the first was never closed, and so does the next part of the note, also when it only looks like one (with a backslash): what is written and what is read must see the same blocks. */
export function inCode(lines: string[], a = 0): boolean[] {
  const out = lines.map(() => false), fence = (l: string) => /^\s*(`{3,}|~{3,})\s*([^`]*)$/.exec(l);
  for (let i = a; i < lines.length; i++) { const f = fence(lines[i]); if (!f) continue; for (let j = i + 1; j < lines.length; j++) { if (/^\\*## /.test(lines[j]) && !lines[j - 1].trim()) break; const g = fence(lines[j]); if (!g || g[1][0] !== f[1][0]) continue; if (g[2].trim()) break; if (g[1].length < f[1].length) continue; for (let k = i; k <= j; k++) out[k] = true; i = j; break; } }
  return out;
}
/** Where the text under the heading in line a ends. */
const until = (lines: string[], a: number) => { const code = inCode(lines, a + 1); let b = a + 1; while (b < lines.length && (code[b] || !/^#{1,2} /.test(lines[b]))) b++; return b; };
const head = (lines: string[], name: string) => { const code = inCode(lines), a = lines.findIndex((l, i) => !code[i] && l.trim() === "## " + name); return a < 0 ? lines.findIndex((l) => l.trim() === "## " + name) : a; };
/** Such a copy never stands in for the file itself while that is there. */
export const copiesLast = (a: TFile, b: TFile) => +COPY.test(a.name) - +COPY.test(b.name);

/** A list in a note, line by line: the lines above it, and for each entry all its lines (raw) and those among them that are your own. */
interface Rows<T> { top: string[]; list: { is: T; raw: string[]; own: string[] }[] }
/** The changed list as text. An entry that is the same keeps its lines as they are, and your own lines keep their place. */
function rewrite<T>(rows: Rows<T>, change: (now: T[]) => T[], write: (x: T) => string[], key: (x: T) => string): string {
  const was = rows.list.map((r) => key(r.is)), next = change(rows.list.map((r) => r.is)), keys = next.map(key), from: number[] = keys.map(() => -1), used = new Set<number>();
  const pair = (n: number, o: number) => { from[n] = o; used.add(o); };
  if (keys.length === was.length) keys.forEach((k, n) => { if (k === was[n]) pair(n, n); });
  keys.forEach((k, n) => { if (from[n] < 0) { const o = was.findIndex((w, i) => w === k && !used.has(i)); if (o >= 0) pair(n, o); } });
  const left = was.map((_, o) => o).filter((o) => !used.has(o)), fresh = from.map((o, n) => (o < 0 ? n : -1)).filter((n) => n >= 0);
  if (keys.length === was.length && left.length === fresh.length) fresh.forEach((n, i) => pair(n, left[i])); // changed, not removed
  const top = [...rows.top], own = rows.list.map((r) => r.own), raw = rows.list.map((r) => r.raw), more: string[][] = own.map(() => []);
  // One that moves to the front does not take the headings below it along: they are about those that follow.
  const first = from[0], rest = from.slice(1).filter((o) => o >= 0); if (first > 0 && rest.some((o) => o < first) && rest.every((o, i) => !i || o > rest[i - 1])) {
    const h = own[first].findIndex((l) => /^#{3,6} /.test(l)); if (h >= 0) { const cut = own[first].slice(h); own[first] = own[first].slice(0, h); raw[first] = raw[first].slice(0, raw[first].length - cut.length); more[first - 1].push("", ...cut); }
  }
  rows.list.forEach((_, o) => {
    if (used.has(o) || !own[o].some((l) => l.trim())) return; // an entry that is gone leaves your lines with the one above it
    let to = o - 1; while (to >= 0 && !used.has(to)) to--;
    const first = own[o].findIndex((l) => l.trim()), pad = /^\s*/.exec(own[o][first])![0], end = pad ? own[o].findIndex((l, i) => i > first && /^\S/.test(l)) : 0;
    (to < 0 ? top : more[to]).push(...own[o].map((l, i) => (pad && (end < 0 || i < end) && l.startsWith(pad) ? l.slice(pad.length) : l)));
  });
  const out = [...top], bare = (l?: string) => !!l?.trim() && !/^\s*[-*+] |^\s/.test(l);
  next.forEach((x, n) => { const o = from[n], same = o >= 0 && keys[n] === was[o]; if (o < 0 && bare(out[out.length - 1])) out.push(""); out.push(...(same ? raw[o] : [...write(x), ...(o < 0 ? [] : own[o])]), ...(o < 0 ? [] : more[o])); });
  return out.join("\n").trim();
}

// ---- writing in a file that is there ----
// A full disk can leave half of it, or nothing. `safely` for notebooks has a timer for each failure; the text of a note can be the beginning of another one, so here each file has one record of what it was.
const turns = new WeakMap<TFile, Promise<unknown>>(), hurt = new WeakMap<TFile, { was: string; bad: (t: string) => boolean }>();
/** One change of a file after the other, each with its reading back. */
function turn<T>(f: TFile, go: () => Promise<T>): Promise<T> { const p = (turns.get(f) ?? Promise.resolve()).then(go); turns.set(f, p.catch(() => {})); return p; }
/** Puts a file that was cut off back as it was. False: that does not work yet. */
async function back(v: Vault, f: TFile) {
  const h = hurt.get(f); if (!h) return true;
  try { await v.process(f, (t) => (h.bad(t) ? h.was : t)); if (h.bad(await v.read(f))) return false; } catch { return false; } hurt.delete(f); return true;
}
/** The same, and as long as the app is open when it does not work at once. */
async function undo(v: Vault, f: TFile, was: string, bad: (t: string) => boolean) {
  const h = { was, bad }; hurt.set(f, h); if (await back(v, f)) return;
  void (async () => { for (let ms = 2000; ; ms = Math.min(60000, ms * 2)) { await sleep(ms); if (hurt.get(f) !== h || v.getFileByPath(f.path) !== f || (await turn(f, () => back(v, f)))) return; } })();
}
async function sound(v: Vault, f: TFile) { if (!(await back(v, f))) throw new Error(`"${f.path}" was cut off while it was written, and can't be put right yet. Is the disk full?`); }
const short = (f: TFile) => new Error(`"${f.path}" could not be written whole`), busy = (f: TFile) => new Error(`"${f.path}" is being changed by something else`);
/** What was changed is in this text too: it was made from ours. Doing it again would do it twice. */
function there(was: string, now: string, is: string) {
  const count = (t: string) => { const n = new Map<string, number>(); for (const l of t.split("\n")) if (l.trim()) n.set(l, (n.get(l) ?? 0) + 1); return n; }, a = count(was), b = count(now), c = count(is);
  const all = [...new Set([...a.keys(), ...b.keys()])]; if (!all.every((l) => { const o = a.get(l) ?? 0, to = b.get(l) ?? 0, n = c.get(l) ?? 0; return to === o || (to > o ? n >= to : n <= to); })) return false;
  if (was === now || all.some((l) => a.get(l) !== b.get(l))) return true; // else only the order was changed: it has to be this one there too
  const order = (t: string) => t.split("\n").filter((l) => b.get(l) === 1 && c.get(l) === 1).join("\n"); return order(now) === order(is);
}
/** Changes a file and reads it back. When it was cut off it goes back as it was, and this fails. `how` is asked again when another version came at that moment, unless the change is in that one. */
export function change(v: Vault, f: TFile, how: (t: string) => string): Promise<string> {
  return turn(f, async () => {
    await sound(v, f); let last: { was: string; now: string } | null = null, same = false;
    for (let n = 0; n < 3; n++) {
      const old: typeof last = last, did: { was: string; now: string }[] = []; let fault: unknown = null;
      try { await v.process(f, (t) => { const now = old && there(old.was, old.now, t) ? t : how(t); did[0] = { was: t, now }; return now; }); } catch (e) { if (!did[0]) throw e; fault = e; }
      const { was, now } = (last = did[0]), is = await v.read(f).catch(() => null), bad = (t: string) => t !== was && (t === now || part(t, now) || part(t, was));
      if (is === now) return now; if (is === null || bad(is)) { await undo(v, f, was, bad); throw fault ?? short(f); } if (fault) throw fault; same = is === was;
    }
    throw same ? short(f) : busy(f);
  });
}
const TOP = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/, below = (t: string) => t.slice(TOP.exec(t)?.[0].length ?? 0).trimStart();
/** The same for the properties at the top. Obsidian writes those and does not show the text, so what is below them tells whether all of it is there. */
function changeTop(app: App, f: TFile, act: (fm: any) => void): Promise<void> {
  const v = app.vault, stamp = () => f.stat.mtime + " " + f.stat.size, text = (x: unknown) => JSON.stringify(x);
  return turn(f, async () => {
    await sound(v, f);
    for (let n = 0, tries = 0; n < 3; ) {
      const at = stamp(), was = await v.read(f), old = new Map<string, string | undefined>(); let moved = false, did = false, none = false, fault: unknown = null;
      try {
        await app.fileManager.processFrontMatter(f, (m) => {
          if (stamp() !== at && tries < 9) { moved = true; throw busy(f); } // another version since it was read: nothing is written, and it is read again
          const had = new Map(Object.entries(m).map(([k, x]) => [k, text(x)])); act(m); did = true; none = !Object.keys(m).length; for (const k of new Set([...had.keys(), ...Object.keys(m)])) if (text(m[k]) !== had.get(k)) old.set(k, had.get(k));
        });
      } catch (e) { if (moved) { tries++; continue; } if (!did) throw e; fault = e; }
      const under = below(was), whole = (t: string) => (none ? t.trimStart() === under : TOP.test(t) && below(t) === under);
      const bad = (t: string) => { const c = t.replace(/[\0\uFFFD]+$/, ""); return t !== was && !whole(t) && (part(t, was) || part(below(t), under) || (!TOP.test(t) && (c.startsWith("---") || "---".startsWith(c)))); };
      const is = await v.read(f).catch(() => null); if (is === null || bad(is)) { await undo(v, f, was, bad); throw fault ?? short(f); }
      if (fault && (is === was || !whole(is))) throw fault;
      // Everything is as before: another version took its place. When only some of it is, both were changed, and it stays.
      if (!old.size) return; let now: any = null; try { now = parseYaml(TOP.exec(is)?.[0].replace(/^---.*|---\s*$/g, "") ?? "") ?? {}; } catch { /* not readable */ } if (!now || [...old].some(([k, x]) => text(now[k]) !== x)) return; n++;
    }
    throw busy(f);
  });
}

export class Store {
  root: () => string;
  constructor(public app: App, root: () => string) { this.root = () => this.real(root()); }
  private had = "";
  /** The chosen folder, or the one that is there and differs only in capitals. */
  private real(want: string): string {
    const v = this.app.vault; if (v.getFolderByPath(want)) return want; if (this.had && low(this.had) === low(want) && v.getFolderByPath(this.had)) return this.had;
    let at = v.getRoot(); for (const part of want.split("/")) { const d = at.children.find((c): c is TFolder => c instanceof TFolder && low(c.name) === low(part)); if (!d) return want; at = d; } return (this.had = at.path);
  }

  fm(file: TFile): Record<string, any> {
    return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  }

  /** Every change to a file that is there goes through one of these, so that a full disk never leaves half of it. */
  change(f: TFile, how: (t: string) => string) { return change(this.app.vault, f, how); }
  props(f: TFile, act: (fm: any) => void) { return changeTop(this.app, f, act); }
  /** The text of a file, never of one that was cut off. */
  async text(f: TFile) { const v = this.app.vault; await turn(f, () => sound(v, f)); return v.read(f); }
  /** What is written on open pages of this file and not in it yet. It fails when that can't be saved. */
  private async settle(f: TFile, then: string) {
    const v = this.app.vault, open: TextFileView[] = []; this.app.workspace.iterateAllLeaves((l) => { if (l.view instanceof TextFileView && l.view.file === f) open.push(l.view); });
    try { if (!(await settled(f)).every(Boolean)) throw new Error("the disk did not take it"); await turn(f, () => sound(v, f)); for (const x of open) { try { x.getViewData(); } catch { continue; /* still opening: nothing is written on it */ } await ((x as PenView).allIn?.() ?? x.save()); const all = x.getViewData(); if (part(await v.read(f), all)) await this.change(f, (t) => (part(t, all) ? all : t)); /* cut off, and nobody was told */ } }
    catch (e) { throw new Error(`"${this.name(f)}" ${then}, for what was written last could not be saved: ${(e as Error).message.replace(/\.$/, "")}. Free some space and try again.`); }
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
    return this.app.vault.getMarkdownFiles().filter((x) => FAR_SIDE.test(x.path)).sort((a, b) => +b.path.startsWith(dir) - +a.path.startsWith(dir) || far(a.path) - far(b.path) || copiesLast(a, b)).find((x) => { const l = /\[\[([^\]|]+)/.exec(String(this.fm(x).of ?? ""))?.[1]; return !!l && this.app.metadataCache.getFirstLinkpathDest(l, x.path)?.path === f.path; }) ?? null;
  }

  /** An own notebook that was put among the writing on PDFs by mistake (up to 0.2.16): writing on a PDF names its book, this does not. */
  stray(f: TFile) { return /\.notebook\.md$/i.test(f.name) && f.path.startsWith(this.keptDir() + "/") && !!this.app.metadataCache.getFileCache(f) && !this.fm(f).book && !this.bookOf(f); }
  kind(file: TFile, conf = taskConfig(this.app, this.root())): Kind | null {
    if ((this.kept(file.path) && !this.stray(file)) || /(^|\/)pages\/[a-z0-9]{6,12}\/[^/]+\.md$/i.test(file.path) || /(^|\/)(p\d+|_meta)\.[a-z0-9]{6,12}\.md$/i.test(file.path)) return null; // parts of a notebook
    const p = file.path.toLowerCase();
    if (/(^|\/)(_mdbase\/|_(notebook|transcript)\.md$)/.test(file.path) || (/^_(types|contracts|schemas|settings)\//.test(file.path) && this.app.vault.getFileByPath("mdbase.yaml"))) return null; // files of TaskNotes and FineNotes. Any other name with _ is yours
    if (/(^|\/)_[^/]*templat[^/]*\//i.test(file.path)) return null; // a template is no task, and an empty one is no blank note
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
    return file.name.replace(/\.(notebook|page|ink|excalidraw)\.md$/i, "").replace(/\.(md|pdf|canvas|excalidraw|basepen)$/i, "").replace(/_/g, " ").trim() || file.basename;
  }

  resolve(link: unknown, from: string): TFile | null {
    const l = bare(link), v = this.app.vault, all = inner(link); // a whole path is that file, also with a # in its name
    return l ? (all === l ? null : v.getFileByPath(all) ?? v.getFileByPath(all + ".md")) ?? v.getFileByPath(l) ?? v.getFileByPath(l + ".md") ?? this.app.metadataCache.getFirstLinkpathDest(l, from) : null;
  }

  private named: { at: number; all: Map<string, TFile[]> } | null = null;
  /** Where a link to a project, or to the task above, leads. Links from before hold only the name, and another file can have got that since: then it is the project with that name. */
  private up(link: unknown, file: TFile): TFile | null {
    const l = bare(link), to = this.resolve(link, file.path), p = to?.path === file.path ? null : to; if (!l || (l.includes("/") && (to || !this.lost(l))) || (p && this.kind(p) === "project")) return p;
    if (!this.named || Math.abs(Date.now() - this.named.at) > 1000) { const all = new Map<string, TFile[]>(), own = this.root() + "/Projects/"; for (const f of this.all("project").sort((a, b) => +b.path.startsWith(own) - +a.path.startsWith(own) || a.path.length - b.path.length)) all.set(low(f.basename), [...(all.get(low(f.basename)) ?? []), f]); this.named = { at: Date.now(), all }; }
    const l2 = (this.named.all.get(low(l.split("/").pop()!.replace(/\.md$/i, ""))) ?? []).filter((f) => f.path !== file.path && this.app.vault.getFileByPath(f.path) === f), q = l2[0]; if (l.includes("/")) return l2.length === 1 ? q : null; if (!q) return p;
    const born = (f: TFile) => String(this.fm(f).created ?? this.fm(f)[this.conf().created] ?? moment(f.stat.ctime).format("YYYY-MM-DD")).slice(0, 10);
    return p && this.kind(p) === "task" && born(p) < born(q) ? p : q; // the link is older than the second file, so it means the first
  }

  /** What is in Trash, ours and Obsidian's. Null: not known yet, or it changed. */
  private binned: Set<string> | null = null; private binning = false; private bins = 0;
  /** Called when it is known after somebody asked. */
  onBin: () => void = () => {};
  /** Something was deleted. */
  went() { this.binned = null; this.bins++; }
  private async look() {
    const fs = this.app.vault.adapter, out = new Set<string>(), walk = async (d: string) => { const l = await fs.list(d); for (const f of l.files) { const p = low(f.replace(/^\.trash\/(Base Desk\/[^/]+\/)?/, "")); out.add(p); if (!f.startsWith(this.bin + "/")) out.add("/" + p.split("/").pop()!); } for (const x of l.folders) await walk(x); };
    if (await fs.exists(".trash")) await walk(".trash"); return out;
  }
  /** A project that this path led to is no more there, and not in Trash either: it was moved while Obsidian did not look. */
  private lost(l: string) {
    if (l.startsWith(this.conf().folder + "/")) return false; if (this.binned) { const p = low(l.replace(/\.md$/i, "") + ".md"); return !this.binned.has(p) && !this.binned.has("/" + p.split("/").pop()!); }
    if (!this.binning) { this.binning = true; const n = this.bins; void this.look().then((x) => { if (n === this.bins) this.binned = x; this.onBin(); }).catch((e) => console.error("Base Desk: Trash", e)).finally(() => { this.binning = false; }); } return false;
  }

  /** The task this one is a part of (TaskNotes writes it as its "project"). */
  parentOf(file: TFile): TFile | null {
    const fm = this.fm(file);
    for (const l of [fm[this.conf().projects]].flat().filter(Boolean)) {
      const p = this.up(l, file);
      if (p && this.kind(p) === "task") return p;
    }
    return null;
  }

  private conf() { return taskConfig(this.app, this.root()); }

  projectOf(file: TFile, depth = 0): TFile | null {
    const fm = this.fm(file);
    const list = [fm.project, fm.projects, fm[this.conf().projects]].flat().filter(Boolean);
    for (const l of list) {
      const p = this.up(l, file);
      if (!p) continue;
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
    await this.props(f, (m) => { m.areas = to; });
    for (let i = 0; i < 40 && JSON.stringify([this.fm(f).areas ?? []].flat()) !== JSON.stringify(to); i++) await sleep(50);
  }
  async addArea(name: string) {
    name = name.trim(); if (!name) return; if (this.areas().some((a) => a.toLowerCase() === name.toLowerCase())) throw new Error(`You already have an area named ${name}.`);
    await this.setAreas((a) => [...a, name]);
  }
  async setArea(f: TFile, name: string | null) {
    await this.props(f, (m) => { if (name) m.area = name; else delete m.area; });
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
    const p = this.up(this.fm(project).parent, project);
    return p && this.kind(p) === "project" ? p : null;
  }
  private moves = new Map<string, TFile>();
  /** A project or task got another name or place. Obsidian changes the links to it and may shorten them; a moment later the whole path is put back. */
  followed(f: TFile, from: string) {
    const k = this.kind(f); if (k !== "project" && k !== "task") return;
    this.moves.set(from.replace(/\.md$/, ""), f); this.tries = 0; this.soon(1500);
  }
  private moving = 0; private tries = 0;
  private soon(ms: number) { if (!this.moving) this.moving = window.setTimeout(() => { this.moving = 0; void this.relink().catch((e) => console.error("Base Desk: links to a project", e)); }, ms); }
  private async relink() {
    const moves = this.moves, v = this.app.vault, files = new Set(moves.values()), keys = new Set(["project", "projects", "parent", this.conf().projects]); this.moves = new Map(); this.named = null; const bad: TFile[] = [];
    for (const x of v.getMarkdownFiles()) {
      const put = (l: unknown): unknown => {
        if (Array.isArray(l)) return l.map(put); if (typeof l !== "string" || !l.startsWith("[[")) return l; const all = inner(l), b = moves.has(all) || v.getFileByPath(all + ".md") ? all : bare(l), old = v.getFileByPath(b + ".md") ? null : moves.get(b), is = this.resolve(l, x.path); if (!old && is && !files.has(is)) return l; /* it leads to another file of yours */ const to = old ?? this.up(l, x) ?? [...moves].find(([a]) => !b.includes("/") && a.split("/").pop() === b)?.[1];
        return to && files.has(to) && v.getFileByPath(to.path) === to && inner(this.link(to)) !== b ? this.link(to).slice(0, -2) + ((b === all ? null : /\|.*$/.exec(l)?.[0]) ?? "]]") : l;
      };
      const change = (m: Record<string, unknown>) => { for (const k of keys) if (m[k]) m[k] = put(m[k]); }, now = this.fm(x), next = { ...now }; change(next);
      if ([...keys].some((k) => JSON.stringify(now[k]) !== JSON.stringify(next[k]))) try { await this.props(x, change); } catch (e) { console.error("Base Desk: links to a project", x.path, e); bad.push(x); }
    }
    if (!bad.length) return; if (++this.tries < 6) { for (const [a, f] of moves) if (!this.moves.has(a)) this.moves.set(a, f); this.soon(2000 * 2 ** this.tries); return; }
    new Notice(`${bad.length === 1 ? `"${this.name(bad[0])}" still names` : `${bad.length} things still name`} a project by its old name. Open ${bad.length === 1 ? "it" : "them"} and choose the project again: ${bad.slice(0, 5).map((f) => f.path).join(", ")}`, 15000);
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
    await this.props(project, (fm) => { if (parent) fm.parent = this.link(parent); else delete fm.parent; });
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
          project: this.projectOf(file)?.path ?? null, line: null, raw: "", recurring: !!fm[conf.recurrence], event: fm.event === true,
          status: conf.doneValues.has(st) ? "done" : st === conf.doing ? "doing" : "todo",
          parent: this.parentOf(file)?.path ?? null, steps: [boxes.filter((i) => i.task !== " ").length, boxes.length], ink,
          time: d ? String(d).match(/T(\d\d:\d\d)/)?.[1] ?? null : null,
          who: String(fm.assigned ?? "").trim(), postponed: Number(fm.postponed) || 0,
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
        tasks.push({ status: done ? "done" : "todo", parent: null, steps: [0, 0], ink: null, due: date, time: null, who: "", postponed: 0, level: "", notes: [], talk: 0, labels: [], waits: [], file, title: m[2].replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2"), done: m[1] === "x" || m[1] === "X" || m[1] === "-",
          date, project, line: i.position.start.line, raw, recurring: false, event: false });
      }
      this.checkboxCache.set(file.path, { mtime: file.stat.mtime, file, tasks });
    }
    for (const k of this.checkboxCache.keys()) if (!alive.has(k)) this.checkboxCache.delete(k);
  }

  async toggle(t: Task) {
    if (t.line !== null) {
      let ok = false;
      await this.change(t.file, (text) => {
        const lines = text.split("\n"); ok = false;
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
    await this.props(file, (fm) => {
      fm[conf.status] = to === "done" ? conf.doneValue : to === "doing" ? conf.doing : conf.open;
      if (to === "done") { fm[conf.completed] = today(); for (const e of [fm[conf.spent] ?? []].flat()) if (e?.startTime && !e.endTime) e.endTime = new Date().toISOString(); } else delete fm[conf.completed];
      fm[conf.modified] = moment().format();
    });
  }

  /** To another day, at the same time of day. Each time that is a later day, it is counted. */
  postpone(file: TFile, day: string) { return this.setDate(file, day, true); }

  async setDate(file: TFile, date: string | null, later = false) {
    if (this.kind(file) !== "meeting") { const c = this.conf(), had = this.fm(file); if (!date && !had[c.scheduled] && had[c.due]) { new Notice("It has only a deadline, which stays. Take it off under Due.", 7000); return; } return this.props(file, (fm) => this.moveDate(fm, date, later)); }
    // A meeting keeps its day in `date`, and its time and end stay as they are.
    const day = date?.slice(0, 10), was = this.dayOf(file); if (day) await this.props(file, (fm) => { if (later && day > was) fm.postponed = (Number(fm.postponed) || 0) + 1; fm.date = day; });
  }
  /** The change that setDate makes, on properties that are being written. */
  moveDate(fm: Record<string, any>, date: string | null, later = false, meeting = false) {
    const conf = this.conf();
    // A day that is set is always the planned one; a deadline is never written over. Without a planned day, the deadline gives the time.
    const key = conf.scheduled, old = String(fm[key] || fm[conf.due] || "");
    if (!date && !fm[key]) return;
    if (later && date) { if (old && date > old.slice(0, 10)) fm.postponed = (Number(fm.postponed) || 0) + 1; date = date.slice(0, 10) + old.slice(10); }
    // A moved start takes the end with it, so it lasts as long as before.
    const a = old.match(/T(\d\d:\d\d)/)?.[1], z = date?.match(/T(\d\d:\d\d)/)?.[1], end = ownEnd(fm, meeting);
    // Without a time, before or after, an end of ours says nothing and goes.
    if (end) { if (!a || !z) { delete fm.end; delete fm.calendarEnd; } else if (a !== z && lasting(a, end)) fm.end = after(z, lasting(a, end)); }
    // One day of a repeating task put on another day: it still counts for the day the rule gave it.
    // A repeat that had only a deadline: the deadline is that day, and the next one comes from the rule.
    if (fm[conf.recurrence] && fm[conf.anchor] !== "completion" && date && old) { const was = String(fm[conf.origin] ?? old).slice(0, 10); if (was === date.slice(0, 10)) delete fm[conf.origin]; else fm[conf.origin] = was; }
    if (date) fm[key] = date; else { delete fm[key]; delete fm[conf.origin]; }
    fm[conf.modified] = moment().format();
  }

  async rename(file: TFile, name: string) {
    const n = safeName(name, Math.max(120, file.basename.length)); // a name that is long already is not cut shorter
    if (!n) return;
    const kind = this.kind(file);
    if (kind === "task") await this.props(file, (fm) => { fm[this.conf().title] = name.trim(); });
    else if (file.extension === "md") { const long = n === tidy(name) ? "" : name.trim(), had = String(this.fm(file).title ?? ""), ours = safeName(had) !== tidy(had) && [file.basename, file.basename.replace(/ \d+$/, "")].some((x) => x.replace(/^\d{4}-\d\d-\d\d( \d{4})? /, "") === safeName(had)); if (long || ours) await this.props(file, (fm) => { if (long) fm.title = long; else delete fm.title; }); }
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
    await this.settle(file, "was not copied"); const ext = file.name.match(/\.excalidraw\.md$/i) ? "excalidraw.md" : file.extension;
    const base = file.name.slice(0, -(ext.length + 1));
    const made = await this.app.vault.copy(file, await this.free(file.parent?.path === "/" ? "" : file.parent!.path, base + " copy", ext)), kind = this.kind(file);
    if (kind === "task" || kind === "meeting" || kind === "thought") await this.ownCopy(made, kind !== "thought"); return made;
  }
  /** A copy writes into its own handwriting, and starts without the calendar entry, the days done and the time spent of the first one. */
  private async ownCopy(f: TFile, dated: boolean) {
    const drawn = /\[\[([^\]|#]+\.svg)/g, inks = new Map<string, string>(), dir = this.root() + "/Ink/";
    for (const [, link] of (await this.text(f)).matchAll(drawn)) { const x = this.resolve(link, f.path); if (x?.path.startsWith(dir) && !inks.has(link)) inks.set(link, (await this.ink(await this.app.vault.read(x))).path); }
    if (inks.size) await this.change(f, (t) => t.replace(drawn, (all, link: string) => (inks.has(link) ? "[[" + inks.get(link) : all)));
    const c = this.conf(); if (dated) await this.props(f, (fm) => { for (const k of ["calendar", "calendarGoogle", "postponed", c.spent, c.finished, c.completed]) delete fm[k]; if (c.doneValues.has(String(fm[c.status]))) fm[c.status] = c.open; });
  }

  /** PDFs, and notebooks kept in a folder of books. */
  isReading(f: TFile, k = this.kind(f)) { return k === "pdf" || (k === "note" && this.fm(f).reading === true) || (k === "notebook" && /book|reading|course/i.test(f.parent?.path ?? "")); }

  /** The text under one "## Heading". A line in it that would itself be a heading that big has a backslash before it in the file. In a block of code nothing is added or taken away: what stands there in the file is the text. */
  section(text: string, name: string) {
    const lines = text.split(/\r?\n/), a = head(lines, name);
    if (a < 0) return "";
    const b = until(lines, a);
    const own = lines.slice(a + 1, b).join("\n").trim().split("\n"), code = inCode(own); return own.map((l, i) => (code[i] ? l : l.replace(/^\\(\\*#{1,2} )/, "$1"))).join("\n");
  }
  /** Change it, starting from what the file says at that moment, so nothing that arrived meanwhile is lost. */
  async changeSection(file: TFile, name: string, change: (was: string) => string) {
    await this.change(file, (text) => {
      const was = this.section(text, name), body = change(was); if (body === was) return text;
      const own = body.split("\n"), code = inCode(own), put = own.map((l, i) => (code[i] ? l : l.replace(/^(\\*#{1,2} )/, "\\$1")));
      // Every line keeps its own end. A new one gets the end that most have.
      const raw = text.replace(/\s+$/, "").split("\n"), lines = raw.map((l) => l.replace(/\r$/, "")), a = head(lines, name), nl = text.split("\r\n").length * 2 > text.split("\n").length + 1 ? "\r\n" : "\n", end = (i: number) => (i === raw.length - 1 ? nl : raw[i].endsWith("\r") ? "\r\n" : "\n"), as = (from: number, to: number) => lines.slice(from, to).map((l, i) => l + end(from + i));
      if (a < 0) return [...as(0, lines.length), ...["", "## " + name, "", ...put].map((l) => l + nl)].join("");
      const b = until(lines, a);
      const had = new Map(lines.slice(a + 1, b).map((l, i) => [l, end(a + 1 + i)])); return [...as(0, a + 1), nl, ...put.map((l) => l + (l.trim() ? had.get(l) ?? nl : nl)), nl, ...as(b, lines.length)].join("").replace(/\s+$/, "") + nl;
    });
  }
  /** Replace it, unless it changed since it was read. */
  async setSection(file: TFile, name: string, body: string, was?: string) {
    let ok = true;
    await this.changeSection(file, name, (is) => { ok = was === undefined || is === was; return ok ? body : is; });
    return ok;
  }

  // Cards are plain bullets under "## Cards"; more lines of one card are indented. What else is written there is yours, and stays.
  private cardRows(part: string) {
    const rows: Rows<string> = { top: [], list: [] }; let on = false, gap = false;
    const lines = part.split("\n"), code = inCode(lines); for (const [i, l] of lines.entries()) {
      const last = rows.list[rows.list.length - 1];
      if (/^- /.test(l) && !code[i]) { rows.list.push({ is: l.slice(2), raw: [l], own: [] }); on = true; }
      else if (on && l.trim() && (/^\s/.test(l) || !(gap || code[i] || /^([*+] |#{3,6} |\||>|\d+[.)] |`{3}|~{3})/.test(l)))) { last.is += "\n" + l.replace(/^ {2}/, ""); last.raw.push(l); }
      else { if (l.trim()) on = false; if (last) { last.raw.push(l); last.own.push(l); } else rows.top.push(l); }
      gap = !l.trim();
    }
    return rows;
  }
  cards(text: string): string[] { return this.cardRows(this.section(text, "Cards")).list.map((c) => c.is); }
  async setCards(file: TFile, change: (now: string[]) => string[]) {
    await this.changeSection(file, "Cards", (part) => rewrite(this.cardRows(part), (now) => change(now).map((c) => c.trim()).filter(Boolean), (c) => ("- " + c.replace(/\n+/g, "\n  ")).split("\n"), (c) => c.trim()));
  }

  // Decisions: one bullet each, with Why, Alternatives and Source below it. What else is written there stays too.
  private decisionRows(part: string) {
    const rows: Rows<{ day: string; text: string; why: string; other: string; source: string }> = { top: [], list: [] }; let on = false;
    for (const l of part.split("\n")) {
      const m = /^- \*\*(\d{4}-\d\d-\d\d)\*\* (.*)$/.exec(l), q = /^\s+- (Why|Alternatives|Source): (.*)$/.exec(l), last = rows.list[rows.list.length - 1], d = last?.is, key = q && (q[1] === "Why" ? "why" : q[1] === "Alternatives" ? "other" : "source");
      if (m) { rows.list.push({ is: { day: m[1], text: m[2].replace(/<br>/g, "\n"), why: "", other: "", source: "" }, raw: [l], own: [] }); on = true; }
      else if (key && on && !d[key]) { d[key] = key === "source" ? q[2].replace(/^\[\[|\]\]$/g, "").split("|")[0] : q[2].replace(/<br>/g, "\n"); last.raw.push(l); }
      else { if (/^\S/.test(l)) on = false; if (last) { last.raw.push(l); last.own.push(l); } else rows.top.push(l); }
    }
    return rows;
  }
  decisions(text: string) { return this.decisionRows(this.section(text, "Decisions")).list.map((d) => d.is); }
  async setDecisions(file: TFile, change: (now: ReturnType<Store["decisions"]>) => ReturnType<Store["decisions"]>) {
    const one = (t: string) => t.trim().replace(/\s*\n\s*/g, "<br>");
    await this.changeSection(file, "Decisions", (part) => rewrite(this.decisionRows(part), change, (d) => [`- **${d.day}** ${one(d.text)}`, ...(d.why.trim() ? [`  - Why: ${one(d.why)}`] : []), ...(d.other.trim() ? [`  - Alternatives: ${one(d.other)}`] : []), ...(d.source ? [`  - Source: [[${d.source}]]`] : [])], (d) => JSON.stringify(d)));
  }

  /** One capture that holds many things: checkboxes become tasks, other lines thoughts. The original goes to Trash. */
  async split(file: TFile): Promise<number> {
    const text = (await this.app.vault.read(file)).replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, ""), project = this.projectOf(file);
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
    const dir = await this.folder(this.root() + "/Notes"), is = this.app.vault.getFileByPath(`${dir}/${day} Daily.md`); if (is) return is;
    return this.app.vault.create(`${dir}/${day} Daily.md`, `---\ncreated: "${day}"\n---\n\n`);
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
    } else await this.props(f, (fm) => { fm.filed = true; });
  }

  // ---- trash you can take things back out of ----
  // Kept in Obsidian's own .trash folder, under the time it was thrown away and its old path.

  private get bin() { return ".trash/Base Desk"; }

  /** A notebook's ink can live in page files beside it; those go with it. */
  private async withPages(f: TFile): Promise<string[]> {
    const out = [f.path];
    const side = this.sideOf(f);
    if (side) { out.push(side.path); for (const e of this.app.metadataCache.getFileCache(side)?.embeds ?? []) { const x = this.resolve(e.link, side.path); if (x && !out.includes(x.path) && this.piece(x.path)) out.push(x.path); } } // a picture of your own stays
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
    await this.settle(f, "is not in Trash"); const all = await this.withPages(f); for (const p of all) { const x = this.app.vault.getFileByPath(p); if (x && x !== f) await this.settle(x, "is not in Trash"); }
    for (const path of all) {
      const to = `${base}/${path}`;
      const parts = to.split("/").slice(0, -1);
      for (let i = 1; i <= parts.length; i++) { const d = parts.slice(0, i).join("/"); if (!(await fs.exists(d))) await fs.mkdir(d); }
      // FineNotes takes the pages of a notebook along by itself.
      if (!(await fs.exists(path)) && (await fs.exists(to))) continue;
      try { await fs.rename(path, to); } catch (e) { if ((await fs.exists(path)) || !(await fs.exists(to))) throw e; }
    }
    this.went();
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
    for (const p of move) { const f = v.getFileByPath(p); if (f) await this.settle(f, "is not in Trash"); }
    await dir(base); await fs.write(`${base}/${FOLDER_MARK}`, name);
    for (const path of move) {
      const to = `${base}/${path}`; await dir(to.split("/").slice(0, -1).join("/"));
      if (!(await fs.exists(path)) && (await fs.exists(to))) continue;
      try { await fs.rename(path, to); } catch (e) { if ((await fs.exists(path)) || !(await fs.exists(to))) throw e; }
    }
    this.went();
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
      const usual = new Set(["position", "created", "project", ...(k === "meeting" ? ["type", "date", "time", "after", "end", "allDay"] : [])]), fm = this.fm(f);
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
      if (own.length) out.push({ when: dir.split("/").pop()!, path: own.find((p) => !/(^|\/)Pages\//.test(p) && !this.piece(p)) ?? own.find((p) => !/(^|\/)Pages\//.test(p)) ?? own[0], paths: own, dir });
    }
    return out.sort((a, b) => b.when.localeCompare(a.when));
  }

  /** In a folder for what belongs to something else: ink, side notes, small sheets, recordings. */
  private piece(p: string) { return this.kept(p) || ["Ink", "Recordings"].some((d) => p.startsWith(`${this.root()}/${d}/`)); }
  /** Puts it back. A part that is there again by now, as after a backup was brought back, is joined with the one from Trash. */
  async restore(t: { dir: string; path: string; paths: string[]; folder?: boolean }) {
    const v = this.app.vault, fs = v.adapter, both: string[] = [], moved = new Map<string, string>(), inks = new Map<string, TFile[]>(); let back = t.path;
    if (!(await fs.exists(t.dir))) throw new Error("This is not in Trash any more.");
    const left: string[] = []; for (const p of t.paths) if (await fs.exists(`${t.dir}/${p}`)) left.push(p); // the others came back before it failed the last time
    const same = async (a: string, b: string) => { const x = await fs.stat(a), y = await fs.stat(b); if (x?.type !== "file" || y?.type !== "file" || x.size !== y.size) return false; const m = new Uint8Array(await fs.readBinary(a)), n = new Uint8Array(await fs.readBinary(b)); return m.length === n.length && m.every((q, i) => q === n[i]); };
    const other = async (p: string) => { const ext = p.match(/\.(notebook|page|ink|excalidraw)\.md$/)?.[0] ?? p.match(/\.[^./]+$/)?.[0] ?? ""; let to = p; for (let i = 2; (await fs.exists(to)) || t.paths.includes(to); i++) to = p.slice(0, p.length - ext.length) + ` ${i}` + ext; return to; };
    if (t.folder) await this.folder(t.path); else if (left.length > 1 && left.includes(t.path) && !this.piece(t.path) && (await fs.exists(t.path)) && !(await same(`${t.dir}/${t.path}`, t.path))) throw new Error(`Something else is now at ${t.path}. Rename that first.`);
    // Which ink is there already, by its PDF.
    if (t.paths.some((p) => p.endsWith(".basepen"))) for (const f of v.getFiles().filter((x) => x.extension === "basepen" && x.path.startsWith(this.keptDir() + "/")).sort(copiesLast)) { const m = /"pdf":("(?:[^"\\]|\\.)*"),"pages"/.exec((await v.cachedRead(f)).slice(0, 6000)); if (m) try { const of = JSON.parse(m[1]) as string; inks.set(of, [...(inks.get(of) ?? []), f]); } catch { /* damaged: it does not say */ } }
    // A PDF that gets another name: what was written on it has to know.
    for (const p of left) if (/\.pdf$/i.test(p) && (await fs.exists(p)) && !(await same(`${t.dir}/${p}`, p))) moved.set(p, await other(p));
    for (const p of [...left].sort((a, b) => +(a === t.path) - +(b === t.path) || b.length - a.length)) {
      const from = `${t.dir}/${p}`, dir = p.split("/").slice(0, -1).join("/"); if (dir) await this.folder(dir);
      if ((await fs.exists(p)) && (await same(from, p))) { await fs.remove(from); continue; }
      const into = await this.rejoin(from, p, t.paths, moved, inks); if (into) { if (p === t.path) back = into; continue; }
      const to = moved.get(p) ?? (await fs.exists(p) ? await other(p) : p); if (to !== p && into === null) both.push(to);
      if (!(moved.size ? this.kept(p) || p.endsWith(".basepen") : p.startsWith(this.root() + "/Side notes/") && p.endsWith(".md")) || !(await this.repoint(from, to, moved, t.paths))) await fs.rename(from, to);
      if (p === t.path) back = to;
    }
    await fs.rmdir(t.dir, true); this.went();
    if (both.length) new Notice(`Something else was already in ${both.length === 1 ? "its place" : "some places"}. Both stay. From Trash came: ${both.slice(0, 5).join(", ")}${both.length > 5 ? ` and ${both.length - 5} more` : ""}.`, 15000);
    return back;
  }
  /** Ink on a PDF, side notes or a small sheet that is in the vault already: what is in the one from Trash goes into it. Gives its path; "" when nothing there belongs to the same thing; null when they can't be joined. */
  private async rejoin(from: string, p: string, paths: string[], moved: Map<string, string>, inks: Map<string, TFile[]>): Promise<string | null> {
    const v = this.app.vault, fs = v.adapter, side = p.startsWith(this.root() + "/Side notes/") && p.endsWith(".md"), sheet = p.startsWith(this.root() + "/Ink/") && p.endsWith(".svg"); if (!side && !sheet && !(p.endsWith(".basepen") && this.kept(p))) return null;
    const text = await fs.read(from), taken = await fs.exists(p), here = taken ? this.at(p) : null, join = side ? SideFile.joined : sheet ? joinedSheets : joined; let into = here, also: ReturnType<typeof theirProps> = null; const both: [string, string][] = [], say = (x: unknown) => (typeof x === "string" ? x : x instanceof Date ? x.toISOString().slice(0, 10) : JSON.stringify(x));
    try {
      if (side) {
        const head = (x: string) => parseYaml(/^---\r?\n([\s\S]*?)\r?\n---/.exec(x)?.[1] ?? "") ?? {}, link = (x: unknown) => /\[\[([^\]|#]+)/.exec(String(x ?? ""))?.[1] ?? "", fm = head(text), l = link(fm.of); if (!l) return null;
        const ours = (x: string) => paths.find((q) => q === x) ?? paths.find((q) => q.endsWith("/" + x) || q.endsWith("/" + x + ".md")), of = ours(l) ?? this.resolve(l, "")?.path ?? l, owns = (x: unknown) => { const q = link(x); return !!q && (paths.includes(q) ? q : this.resolve(q, "")?.path ?? ours(q) ?? q) === of; };
        if (moved.has(of)) return "";
        const was = here && link(head(await v.read(here)).of); if (here && !was) return null; // damaged
        into = here && owns(`[[${was}]]`) ? here : v.getMarkdownFiles().filter((x) => x !== here && x.path.startsWith(this.root() + "/Side notes/") && owns(this.fm(x).of)).sort(copiesLast)[0] ?? null; if (into) { const mine = this.fm(into); also = theirProps(mine, fm); for (const [k, x] of Object.entries(fm)) if (k !== "of" && k !== "position" && x != null && mine[k] != null && !["related", "tags", "aliases", "cssclasses"].includes(k) && ![x, mine[k]].some(Array.isArray) && say(x) !== say(mine[k])) both.push([k, say(x)]); }
      } else if (!sheet) {
        const pdf = read(text).pdf; if (!pdf) return null; if (moved.has(pdf)) return "";
        const all = inks.get(pdf) ?? []; into = here && all.includes(here) ? here : all[0] ?? null; if (here && !into) read(await v.read(here)); // damaged ink does not say whose it is
      }
      if (!into) return taken && !here ? null : "";
      join(await v.read(into), text);
    } catch (e) { console.error("Base Desk: not joined", p, e); return null; }
    const put = both.length ? text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, (t) => t.replace(/\r?\n?$/, "\n") + "\n" + both.map(([k, x]) => `From Trash, ${k}: ${x.replace(/\s+/g, " ")}\n`).join("") + "\n") : text; // a property has one value: ours stays, and the other one is written above the first page
    try { await this.change(into, (x) => join(x, put)); } catch (e) { throw new Error(`${(e as Error).message}. What is in Trash stays there.`); }
    if (also) await this.props(into, also);
    if (both.length) new Notice(`The side notes in Trash had another ${both.map(([k]) => `"${k}"`).join(", ")}. It stands at the top of "${into.path}" now.`, 15000);
    await fs.remove(from); return into.path;
  }
  /** Ink or side notes of a PDF that comes back under another name. True when a new file was made, and the one in Trash is gone. */
  private async repoint(from: string, to: string, moved: Map<string, string>, paths: string[]) {
    const v = this.app.vault, fs = v.adapter, text = await fs.read(from); let now = text;
    if (to.endsWith(".basepen")) for (const [a, b] of moved) now = now.split(JSON.stringify(a)).join(JSON.stringify(b));
    else { for (const [a, b] of moved) now = now.replace(/\[\[([^\]|#]+)/g, (l, x: string) => (x === a ? "[[" + b : l)); if (to.startsWith(this.root() + "/Side notes/")) now = now.replace(/^(of: *"?\[\[)([^\]|#]+)/m, (l, s: string, x: string) => { if (paths.includes(x) || [...moved.values()].includes(x)) return l; const a = paths.find((q) => q.endsWith("/" + x) || q.endsWith("/" + x + ".md")); return a ? s + (moved.get(a) ?? a) : l; }); } // a short name may lead to another PDF by now
    if (now === text) return false;
    try { if ((await v.read(await v.create(to, now))) !== now) throw new Error(`"${to}" could not be written whole. What is in Trash stays there.`); } catch (e) { if (await fs.exists(to)) await fs.remove(to); throw e; }
    await fs.remove(from); return true;
  }
  /** The file at a path, also when the disk does not tell capitals apart and the name there has others. */
  private at(p: string) { return this.app.vault.getFileByPath(p) ?? this.app.vault.getFiles().find((f) => f.path.toLowerCase() === p.toLowerCase()) ?? null; }
  async forget(t: { dir: string }) {
    if (!t.dir.startsWith(this.bin + "/")) throw new Error("Not in the Desk's trash.");
    await this.app.vault.adapter.rmdir(t.dir, true);
  }

  // ---- making things ----

  /** Makes a folder with those above it. Gives its path: on a disk that does not tell capitals apart that can be the one that is there. */
  async folder(path: string) {
    const v = this.app.vault; let at = "";
    for (const part of normalizePath(path).split("/").filter(Boolean)) {
      const up = at ? v.getFolderByPath(at) : v.getRoot(); at = at ? at + "/" + part : part;
      if (!v.getAbstractFileByPath(at)) await v.createFolder(at).catch((e) => {
        if (v.getAbstractFileByPath(at)) return;
        const is = up?.children.find((c) => c instanceof TFolder && low(c.name) === low(part)); if (!is) throw e;
        if (up!.path === this.root() && ["Side notes", "Kept with PDFs", "Ink", "Inbox", "History", "Quizzes", "Recordings", "Backups", "AI"].includes(part)) throw new Error(`Rename the folder "${is.path}" to "${part}" first. Its things are looked for under that name.`);
        at = is.path;
      });
    }
    return at;
  }

  /** Whether a name is in use, also with other capitals. */
  taken(path: string) { const i = path.lastIndexOf("/"), d = i > 0 ? this.app.vault.getFolderByPath(path.slice(0, i)) : this.app.vault.getRoot(), n = low(path.slice(i + 1)); return !!this.app.vault.getAbstractFileByPath(path) || !!d?.children.some((c) => low(c.name) === n); }
  async free(dir: string, name: string, ext: string) {
    dir = await this.folder(dir);
    let p = normalizePath(`${dir}/${name}.${ext}`);
    for (let i = 2; this.taken(p); i++) p = normalizePath(`${dir}/${name} ${i}.${ext}`);
    return p;
  }

  /** With the whole path: a name alone leads somewhere else as soon as another file gets it. */
  link(file: TFile) {
    const short = file.path.replace(/\.md$/, ""); return `[[${this.app.vault.getAbstractFileByPath(short) instanceof TFile ? file.path : short}]]`;
  }

  private async write(dir: string, name: string, fm: Record<string, unknown>, body: string, first?: (path: string, text: string) => void) {
    const head = Object.entries(fm).filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? "[" + v.map((x) => JSON.stringify(x)).join(", ") + "]" : JSON.stringify(v)}`);
    const at = await this.free(dir, name, "md"), text = `---\n${head.join("\n")}\n---\n\n${body}`; first?.(at, text); return this.app.vault.create(at, text);
  }

  thought(text: string, project: TFile | null, ink?: TFile) {
    const name = `${moment().format("YYYY-MM-DD HHmm")} ${safeName(text.split("\n")[0], 40) || "thought"}`;
    return this.write(this.root() + "/Thoughts", name,
      { type: "thought", created: moment().format("YYYY-MM-DDTHH:mm"), project: project && this.link(project), ink: ink && this.link(ink) },
      (ink ? `![[${ink.path}]]\n` : "") + (text.trim() ? text.trim() + "\n" : ""));
  }

  project(name: string, parent: TFile | null = null) {
    return this.write(this.root() + "/Projects", safeName(name) || "Project",
      { type: "project", created: today(), ...whole(name), parent: parent && this.link(parent) }, "## Files\n");
  }

  meeting(name: string, project: TFile | null, date = today(), after: TFile | null = null) {
    return this.write(this.root() + "/Meetings", `${date} ${safeName(name) || "Meeting"}`,
      { type: "meeting", created: moment().format("YYYY-MM-DDTHH:mm"), ...whole(name), date, project: project && this.link(project), after: after && this.link(after) },
      "## Notes\n\n\n## Tasks\n\n- [ ] \n\n## Recording\n");
  }

  note(name: string, project: TFile | null, body = "") {
    return this.write(this.root() + "/Notes", safeName(name) || "Note", { created: today(), ...whole(name), project: project && this.link(project) }, body);
  }

  /** The page that holds the side notes, footnotes and side paper of a book or notebook. */
  sideFile(of: TFile, body: string, first?: (path: string, text: string) => void) { return this.write(this.root() + "/Side notes", safeName(this.name(of)) || "Side notes", { of: `[[${of.path}]]` }, body, first); }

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
    return this.props(task, (fm) => { fm.notes = [...[fm.notes ?? []].flat(), this.link(note)]; });
  }
  unlinkNote(task: TFile, note: TFile) {
    return this.props(task, (fm) => {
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
    const c = this.conf(); return this.props(file, (fm) => { const l = [...new Set(to.map((x) => x.trim()).filter(Boolean))]; if (l.length) fm[c.labels] = l; else delete fm[c.labels]; fm[c.modified] = moment().format(); });
  }
  setWaits(file: TFile, to: TFile[]) {
    const c = this.conf(), all = this.tasks();
    const reach = (from: string, seen = new Set<string>()): boolean => { if (from === file.path) return true; if (seen.has(from)) return false; seen.add(from); return (all.find((t) => t.file.path === from)?.waits ?? []).some((w) => reach(w.path, seen)); };
    const loop = to.find((t) => reach(t.path)); if (loop) return Promise.reject(new Error(`"${this.name(loop)}" already waits for this task.`));
    return this.props(file, (fm) => { if (to.length) fm[c.waits] = to.map((t) => ({ uid: this.link(t), reltype: "FINISHTOSTART" })); else delete fm[c.waits]; fm[c.modified] = moment().format(); });
  }
  setLevel(file: TFile, to: Level) {
    return this.props(file, (fm) => { if (to) fm.priority = to; else delete fm.priority; fm[this.conf().modified] = moment().format(); });
  }
  async comment(file: TFile, who: string, words: string) {
    await this.insertUnder(file, "Comments", `- **${moment().format("YYYY-MM-DD HH:mm")}${who ? " " + who : ""}** ${words.trim().replace(/\s*\n\s*/g, "<br>")}`);
    await this.props(file, (fm) => { fm.comments = (Number(fm.comments) || 0) + 1; });
  }

  assign(file: TFile, who: string) {
    return this.props(file, (fm) => { if (who) fm.assigned = who; else delete fm.assigned; });
  }
  /** The people on a project: named on it or on one above it, or holding a task in it. */
  people(p: TFile): string[] {
    const out = new Set<string>();
    for (const x of this.trail(p)) for (const n of [this.fm(x).people ?? []].flat()) if (String(n).trim()) out.add(String(n).trim());
    for (const t of this.tasks()) if (t.project === p.path && t.who) out.add(t.who);
    return [...out];
  }
  setPeople(p: TFile, change: (now: string[]) => string[]) {
    return this.props(p, (fm) => {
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
    await this.changeSection(project, "Files", (part) => part.split("\n").filter((l) => { const m = /^\s*- \[\[([^\]|]+)[^\]]*\]\]\s*$/.exec(l); return !(m && this.app.metadataCache.getFirstLinkpathDest(m[1].split("#")[0], project.path)?.path === file.path); }).join("\n"));
  }
  async setProject(file: TFile, project: TFile | null) {
    if (this.kind(file) === "task") {
      const c = taskConfig(this.app, this.root());
      return this.props(file, (fm) => {
        if (project) fm[c.projects] = [this.link(project)]; else delete fm[c.projects];
      });
    }
    return this.props(file, (fm) => {
      if (project) fm.project = this.link(project); else delete fm.project;
    });
  }

  /** Notebooks and boards belong to other plugins, so the project's note holds the link, not their file. */
  async attach(project: TFile, file: TFile) {
    if (this.related(project).some((f) => f.path === file.path)) return;
    await this.insertUnder(project, "Files", `- ${this.link(file)}`);
  }

  async insertUnder(file: TFile, heading: string, line: string) {
    await this.change(file, (text) => {
      const raw = text.replace(/\s+$/, "").split("\n"), lines = raw.map((l) => l.replace(/\r$/, "")), nl = text.split("\r\n").length * 2 > text.split("\n").length + 1 ? "\r\n" : "\n", ends = raw.map((l, i) => (i === raw.length - 1 ? nl : l.endsWith("\r") ? "\r\n" : "\n")), all = () => lines.map((l, i) => l + ends[i]).join(""); // every line keeps its own end
      line = line.replace(/\r?\n/g, nl); const at = head(lines, heading);
      if (at < 0) return all() + `${nl}## ${heading}${nl}${line}${nl}`;
      let end = until(lines, at);
      while (end > at + 1 && !lines[end - 1].trim()) end--;
      lines.splice(end, 0, line); ends.splice(end, 0, nl);
      if (end + 1 < lines.length && lines[end + 1].trim()) { lines.splice(end + 1, 0, ""); ends.splice(end + 1, 0, nl); }
      return all();
    });
  }
}
