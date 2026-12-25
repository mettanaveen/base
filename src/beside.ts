import { type App, FileView, Menu, Notice, TFile, normalizePath, setIcon } from "obsidian";
import { pastes, preview } from "./paste";
import type BaseDesk from "./main";
import { COPY, FAR_SIDE, copiesLast, far, ownOf } from "./data";
import { FINE } from "./engines";
import { InkSurface, NONE, byHand } from "./ink";
import { Keeper } from "./keeper";
import { Confirm } from "./modals";
import { W, empty, fresh, put as point, read as readInk } from "./pen/ink";
import { mend, part, safely } from "./pen/keep";

/** A note beside or below one page. The place is a share of the page, so it stays right at any size. */
export interface Note { kind: "S" | "F"; text: string; ink: string; at: [number, number] | null }
interface Page { key: string; n: number; notes: Note[]; paper: string; ruled: boolean; voice: string[]; words?: Record<string, string>; marks?: Mark[]; /** written in the file by hand, where nothing of ours goes */ more?: string }
/** Highlighted words of a PDF: their boxes as shares of the page. The PDF file is not changed. */
interface Mark { text: string; boxes: number[][] }
export interface PageOf { at: number; of: number; go: (n: number) => void }

/** Windows ends its lines with two signs. */
const plain = (t: string) => t.replace(/\r\n?/g, "\n");
const PAGE = /^## Page (\d+)(?: %%(.+?)%%)?[ \t\r]*$/m;

/** Properties that another version of side notes has and ours does not: what to do with ours, or null. Lists are put together; of one value ours stays. */
export function theirProps(here: Record<string, any>, there: Record<string, any>): ((m: any) => void) | null {
  const list = (k: string, ...l: unknown[]) => ["related", "tags", "aliases", "cssclasses"].includes(k) || l.some(Array.isArray), fresh = (k: string, x: unknown, y: unknown) => x != null && (y == null || (list(k, x, y) && [x].flat().some((z) => ![y].flat().includes(z))));
  const l = Object.entries(there).filter(([k, x]) => k !== "of" && k !== "position" && fresh(k, x, here[k])); return l.length ? (m) => { for (const [k, x] of l) if (fresh(k, x, m[k])) m[k] = m[k] == null ? x : [...new Set([m[k], x].flat())]; } : null;
}

const told = new WeakMap<BaseDesk, Set<string>>();
/** There is more on this PDF in another folder of the Desk, as after its settings were reset. Nothing is joined unasked: it may be an old copy. */
export function beside(p: BaseDesk, f: TFile, join: () => Promise<unknown>) {
  const had = told.get(p) ?? new Set(); told.set(p, had); if (had.has(f.path)) return; had.add(f.path);
  const n = new Notice(`There is more on this PDF in "${f.path}". `, 0); n.messageEl.createEl("button", { cls: "bd-notice-button", text: "Put together" }).onclick = () => { n.hide(); void join().catch((e) => { had.delete(f.path); new Notice(`This could not be put together: ${(e as Error).message}. Both are still there.`, 12000); }); };
}

// iPadOS may end the app in the middle of a write, and then half of the file is there, or nothing. So the text is put down on this device first, until it was read back.
const DUE = "base-desk-side-notes-due"; type Due = Record<string, { was: string; now: string }>;
const dues = (a: App) => { const d = a.loadLocalStorage(DUE); return (d && typeof d === "object" ? d : {}) as Due; }, hold = (a: App, d: Due) => { try { a.saveLocalStorage(DUE, Object.keys(d).length ? d : null); } catch (e) { console.error("Base Desk: side notes", e); } }; // full: it is written as before
/** This text goes into this file now. `was` is empty for a new one. */
export const due = (a: App, path: string, was: string, now: string) => hold(a, { ...dues(a), [path]: { was, now } });
export const landed = (a: App, path: string) => { const d = dues(a); if (path in d) { delete d[path]; hold(a, d); } };
/** At the start: side notes that were being written when the app ended. */
export async function finish(a: App) {
  const v = a.vault, body = (t: string) => t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, ""); for (const [path, { was, now }] of Object.entries(dues(a))) try {
    const f = v.getFileByPath(path); if (!f) { if (!was) { if (!v.getFolderByPath(path.split("/").slice(0, -1).join("/"))) continue; if ((await v.read(await v.create(path, now))) !== now) throw new Error("not written whole"); } landed(a, path); continue; } // one that was there and is gone was thrown away or renamed
    const cut = (t: string) => t === was || part(t, now) || (!!was && part(t, was)) || body(t) === t;
    const early = (t: string) => body(t) !== body(now) && body(now).startsWith(body(t).replace(/[\0\uFFFD]+$/, "").trimEnd()); const head = (t: string) => t.slice(0, t.length - body(t).length);
    await safely(v, f, (t) => { if (t === now) return t; if (cut(t)) return now; if (early(t)) return head(t) === head(was) ? now : head(t) + body(now); /* properties of another device stay */ try { return SideFile.joined(t, now); } catch { return now; } }); landed(a, path); // another device wrote there meanwhile: both
  } catch (e) { console.error("Base Desk: side notes that were being written", path, e); }
}

/** One readable Markdown page per book or notebook: "Page 2", then S1, S2, F1, the side paper and voice notes. */
export class SideFile {
  pages: Page[] = [];
  private file: TFile | null = null;
  private last = "";
  /** What is being written, and what was there before. Until all of it is in the file, half of it is no change from outside: it would take notes away here. */
  private half: { was: string; now: string } | null = null;
  private cut(t: string) { const h = this.half; return !!h && t !== h.was && (part(t, h.now) || part(t, h.was)); }
  /** Other notes were being put into the file when it was cut off. It is put right before anything else is written, or read from it. */
  private hurt: { was: string; bad: (t: string) => boolean } | null = null;
  private async heal(f: TFile) { const v = this.p.app.vault, h = this.hurt; if (!h) return; await v.process(f, (t) => (h.bad(t) ? h.was : t)); if (h.bad(await v.read(f))) throw new Error(`"${f.path}" could not be put right yet`); this.hurt = null; }
  constructor(private p: BaseDesk, private of: TFile) {}

  find(): TFile | null { return this.files().own; }
  /** The file with the notes, and others that were saved for the handwriting on this PDF, before it was known which PDF that is. */
  private files(): { own: TFile | null; more: TFile[] } {
    const v = this.p.app.vault, dir = this.p.store.root() + "/Side notes/", direct: TFile[] = [], ink: TFile[] = [], had = this.file && v.getFileByPath(this.file.path);
    const near = (f: TFile) => f.path.startsWith(dir), away: TFile[] = []; for (const f of v.getMarkdownFiles().filter((f) => near(f) || FAR_SIDE.test(f.path)).sort((a, b) => far(a.path) - far(b.path) || copiesLast(a, b))) {
      const l = /\[\[([^\]|]+)/.exec(String(this.p.store.fm(f).of ?? ""))?.[1], to = l ? this.p.app.metadataCache.getFirstLinkpathDest(l, f.path) : null;
      if (!near(f)) { if (to?.path === this.of.path) away.push(f); } else if (to?.path === this.of.path) direct.push(f); else if (to && this.p.store.bookOf(to)?.path === this.of.path) { ink.push(f); this.inks.set(f.path, to); }
    }
    this.away = direct.length || ink.length ? away.filter((f) => !far(f.path)) : []; this.file = had && (direct.includes(had) || !direct.length) ? had : direct[0] ?? ink[0] ?? away[0] ?? null; // a copy beside its own file is joined with that one first
    return { own: this.file, more: ink.filter((f) => f !== this.file && !(COPY.test(f.name) && ownOf(v, f))) };
  }
  /** The name of a new file that could not be written yet. */
  private born = "";
  private inks = new Map<string, TFile>();
  /** Handwriting knows its pages by name, a PDF by number: notes saved for the one are found on the page of the other. */
  private async pdfKeys(f: TFile, text: string): Promise<(t: string) => string> {
    const HEAD = /^## Page \d+ %%(.+?)%%/gm, ink = this.inks.get(f.path); if (ink?.extension !== "basepen" || !HEAD.test(text)) return (t) => t;
    const at = new Map<string, number>(); try { readInk(await this.p.app.vault.cachedRead(ink)).pages.forEach((g, i) => { if (g.pdf) at.set(g.id ?? "p" + (i + 1), g.pdf); }); } catch (e) { console.error("Base Desk: side notes of", ink.path, e); }
    return (t) => t.replace(/^## Page \d+ %%(.+?)%%/gm, (l, k: string) => (at.has(k) ? "## Page " + at.get(k) : l));
  }
  private async text1(f: TFile) { const t = await this.p.app.vault.read(f); return (await this.pdfKeys(f, t))(t); }
  /** All notes of this PDF, also those that still stand in another file. */
  private async all({ own, more }: { own: TFile | null; more: TFile[] }) {
    let t = own ? await this.text1(own) : ""; for (const f of more) try { t = SideFile.joined(t, await this.text1(f)); } catch (e) { console.error("Base Desk: side notes not joined", f.path, e); } return t;
  }
  /** Side notes that stand in another file go into ours; then that file goes to Trash. */
  private async gather(own: TFile, f: TFile) {
    const a = this.p.app, v = a.vault, raw = await v.read(f), text = (await this.pdfKeys(f, raw))(raw), mine = await this.pdfKeys(own, await v.read(own)); try { SideFile.joined(await v.read(own), text); } catch (e) { console.error("Base Desk: side notes not joined", f.path, e); return; }
    await safely(v, own, (t) => { const now = SideFile.joined(mine(t), text); this.hurt = { was: t, bad: (x) => x !== t && (part(x, now) || part(x, t)) }; due(a, own.path, t, now); return now; }); this.hurt = null;
    const also = theirProps(this.p.store.fm(own), this.p.store.fm(f)); if (also) {
      const was = await v.read(own), rest = (t: string) => t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, ""), cut = (t: string) => t !== was && (rest(t) === t || (rest(t) !== rest(was) && rest(was).startsWith(rest(t).replace(/[\0\uFFFD]+$/, ""))));
      this.hurt = { was, bad: cut }; due(a, own.path, was, was); try { await a.fileManager.processFrontMatter(own, also); if (cut(await v.read(own))) throw new Error(`"${own.path}" could not be written whole`); this.hurt = null; } catch (e) { await mend(v, own, cut, () => was); throw e; }
    }
    if ((await v.read(f)) === raw) await a.fileManager.trashFile(f).catch((e) => console.error("Base Desk: side notes are in twice", f.path, e));
  }
  /** Side notes on this PDF in another folder of the Desk, while ours has some too. */
  private away: TFile[] = [];
  async read() { const l = this.files(); if (l.own) this.take(await this.all(l)); for (const f of this.away) await this.offer(l.own!, f).catch((e) => console.error("Base Desk: side notes elsewhere", f.path, e)); }
  private async offer(own: TFile, f: TFile) {
    const v = this.p.app.vault, all = await v.read(own); let more = false; try { more = SideFile.joined(all, await v.read(f)) !== SideFile.joined(all, all); } catch { return; } if (!more) return;
    beside(this.p, f, async () => { await this.save(); const at = this.files().own; if (!at || v.getFileByPath(f.path) !== f) return; await this.gather(at, f); landed(this.p.app, at.path); await this.changed(at); });
  }
  /** What the file says now goes into what is open here: only what changed there since it was last read. A note changed on both sides is there twice. */
  private take(now: string) {
    const note = (n: Note) => JSON.stringify([n.kind, n.text.trim(), n.ink, n.at?.map((x) => x.toFixed(4))]), mark = (m: Mark) => JSON.stringify([m.text.replace(/\s+/g, " ").replace(/%%/g, "%"), m.boxes.map((b) => b.map((x) => x.toFixed(4)))]), was = SideFile.parse(this.last), is = SideFile.parse(now); this.last = now;
    const mix = <T extends object>(ours: T[], was: T[], is: T[], key: (x: T) => string) => {
      const had = new Set(was.map(key)), has = new Set(is.map(key)), gone = was.filter((x) => !has.has(key(x))), come = is.filter((x) => !had.has(key(x)));
      for (const g of gone) { const i = ours.findIndex((x) => key(x) === key(g)), k = come.findIndex((x) => is.indexOf(x) === was.indexOf(g)); if (i < 0) continue; if (k < 0) ours.splice(i, 1); else Object.assign(ours[i], come.splice(k, 1)[0]); }
      for (const c of come) if (!ours.some((x) => key(x) === key(c))) ours.push(c);
    };
    for (const key of new Set([...was, ...is].map((q) => q.key))) {
      const a = was.find((q) => q.key === key), none: Page = { key, n: a?.n ?? 0, notes: [], paper: "", ruled: false, voice: [] }, w = a ?? none, t = is.find((q) => q.key === key) ?? none, o = this.has(key); if (!o) { this.pages.push(t); continue; }
      mix(o.notes, w.notes, t.notes, note); const marks = (o.marks ??= []); mix(marks, w.marks ?? [], t.marks ?? [], mark); if (!marks.length) delete o.marks;
      if (t.paper !== w.paper) { if (o.paper === w.paper) o.paper = t.paper; else if (t.paper && t.paper !== o.paper && !o.notes.some((x) => x.ink === t.paper)) o.notes.push({ kind: "S", text: "Side paper from another device", ink: t.paper, at: null }); }
      if (t.more !== w.more) o.more = t.more;
      if (t.ruled !== w.ruled) o.ruled = t.ruled;
      o.voice = [...o.voice.filter((v) => t.voice.includes(v) || !w.voice.includes(v)), ...t.voice.filter((v) => !w.voice.includes(v) && !o.voice.includes(v))]; for (const [v, x] of Object.entries(t.words ?? {})) if (x !== w.words?.[v]) (o.words ??= {})[v] = x;
    }
  }
  /** True when the page was changed on another device or by hand. */
  async changed(f: TFile) {
    if (!FAR_SIDE.test(f.path)) return false; const l = this.files(); if (f !== l.own && !l.more.includes(f)) return false;
    if (this.hurt && l.own && this.hurt.bad(await this.p.app.vault.read(l.own))) return false; const now = await this.all(l); if (now === this.last || (this.half && (now === this.half.now || this.cut(now)))) return false;
    this.take(now); return true;
  }
  page(key: string, n: number): Page {
    let x = this.pages.find((q) => q.key === key);
    if (!x) this.pages.push((x = { key, n, notes: [], paper: "", ruled: false, voice: [] }));
    x.n = n; return x;
  }
  has(key: string) { return this.pages.find((q) => q.key === key); }

  private static lines(a = "", b = "") { const own = a.split("\n"); return [a, ...b.split("\n").filter((l) => l.trim() && !own.includes(l))].filter(Boolean).join("\n"); }
  /** One file with the notes of both versions. A note that differs is there twice. Of what can be there only once, ours stays. */
  static joined(ours: string, theirs: string): string {
    if (![ours, theirs].every((t) => /^of:/m.test(/^---\n([\s\S]*?)\n---(\n|$)/.exec(plain(t))?.[1] ?? ""))) throw new Error("one of the two versions is damaged: it does not say which PDF it belongs to"); // both stay, and the whole one is found
    const s = new SideFile(null!, null!), had = SideFile.parse(ours), lines = SideFile.lines; s.pages = SideFile.parse(ours); s.take(theirs);
    for (const h of had) { const o = s.has(h.key)!; o.more = lines(h.more, o.more) || undefined; if (h.words) o.words = { ...o.words, ...h.words }; }
    const top = SideFile.top(ours), head = /^---\n[\s\S]*?\n---\n?/.exec(top)?.[0] ?? "", loose = (t: string) => t.replace(/^---\n[\s\S]*?\n---\n?/, "").trim(), own = lines(loose(top), loose(SideFile.top(theirs))); return head + "\n" + (own ? own + "\n\n" : "") + s.text();
  }
  /** What stands above the first page: put there by hand, and left alone. */
  private static top(text: string) { text = plain(text); const head = /^---\n[\s\S]*?\n---\n?/.exec(text)?.[0] ?? "", rest = text.slice(head.length), at = rest.search(PAGE), own = (at < 0 ? rest : rest.slice(0, at)).trim(); return head + "\n" + (own ? own + "\n\n" : ""); }
  static parse(text: string): Page[] {
    const out: Page[] = []; let page: Page | null = null, note: Note | null = null, part = ""; const by = (p: Page, l: string) => { if (l.trim()) p.more = (p.more ? p.more + "\n" : "") + l; };
    for (const l of plain(text).replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n")) {
      const p = PAGE.exec(l), h = /^### (S\d+|F\d+|Side paper|Voice|Highlights)(?: %%(.*?)%%)?\s*$/.exec(l), img = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l);
      if (p) { out.push((page = { key: p[2] ?? p[1], n: +p[1], notes: [], paper: "", ruled: false, voice: [] })); note = null; part = ""; continue; }
      if (!page) continue;
      if (h) {
        part = h[1]; note = null;
        if (/^[SF]\d/.test(part)) { const at = /at ([\d.]+) ([\d.]+)/.exec(h[2] ?? ""); page.notes.push((note = { kind: part[0] as "S" | "F", text: "", ink: "", at: at ? [+at[1], +at[2]] : null })); }
        else if (part === "Side paper") page.ruled = /ruled/.test(h[2] ?? "");
        continue;
      }
      if (part === "Highlights") { const m = /^- (.*?) %%([\d. ;]+)%%\s*$/.exec(l); if (m) (page.marks ??= []).push({ text: m[1], boxes: m[2].split(";").map((b) => b.trim().split(" ").map(Number)).filter((b) => b.length === 4) }); else by(page, l); }
      else if (part === "Voice") { const q = /^> ?(.*)$/.exec(l), last = page.voice[page.voice.length - 1]; if (img) page.voice.push(img[1]); else if (q && last) { const w = (page.words ??= {}); w[last] = (w[last] ? w[last] + "\n" : "") + q[1]; } else by(page, l); }
      else if (part === "Side paper") { if (img && !page.paper) page.paper = img[1]; else by(page, l); }
      else if (note) { if (img && !note.ink && /\.svg$/.test(img[1])) note.ink = img[1]; else note.text += l + "\n"; }
      else by(page, l);
    }
    for (const p of out) for (const n of p.notes) n.text = n.text.trim();
    // Two parts for one page are one page: nothing of the second is left out, and what both say is there once.
    const one = new Map<string, Page>(), say = (n: Note) => JSON.stringify(n); for (const p of out) {
      const o = one.get(p.key); if (!o) { one.set(p.key, p); continue; } const had = new Set(o.notes.map(say)), marks = new Set((o.marks ?? []).map((m) => JSON.stringify(m)));
      if (!o.paper) { o.paper = p.paper; o.ruled ||= p.ruled; } else if (p.paper && p.paper !== o.paper) p.notes.push({ kind: "S", text: "Side paper from another device", ink: p.paper, at: null });
      o.notes.push(...p.notes.filter((n) => !had.has(say(n)))); o.voice.push(...p.voice.filter((v) => !o.voice.includes(v))); if (p.marks) o.marks = [...(o.marks ?? []), ...p.marks.filter((m) => !marks.has(JSON.stringify(m)))]; o.more = SideFile.lines(o.more, p.more) || undefined;
      for (const [v, w] of Object.entries(p.words ?? {})) (o.words ??= {})[v] = SideFile.lines(o.words[v], w);
    }
    return [...one.values()];
  }
  private text() {
    return this.pages.filter((p) => p.notes.length || p.paper || p.voice.length || p.marks?.length || p.more).sort((a, b) => a.n - b.n).map((p) => {
      let s = `## Page ${p.n}${p.key === String(p.n) ? "" : ` %%${p.key}%%`}\n\n${p.more ? p.more + "\n\n" : ""}`;
      for (const k of ["S", "F"] as const) p.notes.filter((n) => n.kind === k).forEach((n, i) => { s += `### ${k}${i + 1}${n.at ? ` %%at ${n.at.map((x) => x.toFixed(4)).join(" ")}%%` : ""}\n\n${n.text ? n.text + "\n\n" : ""}${n.ink ? `![[${n.ink}]]\n\n` : ""}`; });
      if (p.paper) s += `### Side paper${p.ruled ? " %%ruled%%" : ""}\n\n![[${p.paper}]]\n\n`;
      if (p.marks?.length) s += `### Highlights\n\n${p.marks.map((m) => `- ${m.text.replace(/\s+/g, " ").replace(/%%/g, "%")} %%${m.boxes.map((b) => b.map((x) => x.toFixed(4)).join(" ")).join("; ")}%%`).join("\n")}\n\n`;
      if (p.voice.length) s += `### Voice\n\n${p.voice.map((v) => `![[${v}]]` + (p.words?.[v] ? "\n\n" + p.words[v].split("\n").map((l) => "> " + l).join("\n") : "")).join("\n\n")}\n\n`;
      return s;
    }).join("");
  }
  /** Also tried again when it fails, and done at once when the app goes to the background. */
  private keeper = new Keeper(() => this.write(), 700, this.of);
  later() { this.keeper.later(); }
  save() { return this.keeper.now(); }
  private async write() {
      const v = this.p.app.vault, { own: f, more } = this.files();
      const a = this.p.app; if (!f) {
        const body = this.text(); if (!body) return; let at = "", text = ""; try { const made = await this.p.store.sideFile(this.of, body, (p, t) => { if (this.born && this.born !== p) landed(a, this.born); this.born = at = p; due(a, p, "", (text = t)); }), is = await v.read(made); if (part(is, text)) throw new Error(`"${at}" could not be written whole`); this.file = made; this.last = is; landed(a, at); this.born = ""; return; }
        catch (e) { const fs = v.adapter, half = at && (await fs.exists(at)) && part(await fs.read(at).catch(() => text), text), known = v.getFileByPath(at); if (half) await (known ? v.delete(known) : fs.remove(at)).catch(() => {}); throw e; } // else the next try gets another name
      }
      await this.heal(f); for (const x of more) await this.gather(f, x);
      const keys = await this.pdfKeys(f, await v.read(f)); let was = this.last;
      try { await safely(v, f, (t) => { const old = this.cut(t) ? this.half!.was : keys(t); if (old !== was) { this.last = was; this.take(old); } was = old; const now = SideFile.top(old) + this.text(); this.half = { was, now }; due(a, f.path, t, now); return now; }); landed(a, f.path); this.last = this.half!.now; this.half = null; }
      catch (e) { this.last = was; throw e; }
  }
}

/** Side notes, footnotes with their arrows, and side paper around one open page. */
export class Beside {
  readonly file: SideFile;
  open = { S: false, F: false, paper: false };
  private col: HTMLElement; private low: HTMLElement; private sheet: HTMLElement; private arrows: SVGSVGElement;
  private grown = new Set<Note>();
  private tools = new Map<Note, "pen" | "eraser" | "text">();
  private inks: InkSurface[] = [];
  private paperInk: InkSurface | null = null; private paperOf = ""; /** of the side paper of each page */ private undos = new Map<string, InkSurface["back"]>();
  private pointing: Note | null = null;
  private seen = ""; private drawn = ""; private frame = 0; private tick = 0; private dead = false;
  private draft = new Map<string, Note>();
  private save = () => this.file.later();

  constructor(private p: BaseDesk, private v: FileView, private of: TFile, private kind: "notebook" | "pdf" | "note" | "board", private pages: () => PageOf, private marked: () => void) {
    this.file = new SideFile(p, of);
    const host = v.containerEl;
    this.col = host.createDiv({ cls: "bd-by bd-by-side" }); this.low = host.createDiv({ cls: "bd-by bd-by-low" }); this.sheet = host.createDiv({ cls: "bd-by bd-by-paper" });
    host.addEventListener("pointerdown", (e) => { const t = e.target as HTMLElement; if (!t.closest(".bd-tools, .bd-card")) { this.onPaper = this.sheet.contains(t); if (this.inPaper) this.v.containerEl.querySelectorAll<HTMLButtonElement>('.bd-tools [aria-label="Undo"], .bd-tools [aria-label="Redo"]').forEach((x) => { x.disabled = false; }); } }, true);
    this.arrows = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.arrows.addClass("bd-by-arrows"); host.appendChild(this.arrows);
    void this.file.read().then(() => {
      if (this.dead) return;
      // A PDF or notebook opens with its notes closed: their tags are on the page. Other files have no place for a tag, so theirs show.
      const all = kind === "pdf" || kind === "notebook" ? [] : this.file.pages.flatMap((x) => x.notes);
      if (all.some((n) => n.kind === "S")) this.open.S = true;
      if (all.some((n) => n.kind === "F")) this.open.F = true;
      this.draw();
    });
    const ref = p.app.vault.on("modify", (f) => { if (f instanceof TFile) void this.file.changed(f).then((c) => { if (c && !this.dead) { this.seen = ""; this.draw(); } }); });
    const come = p.app.metadataCache.on("changed", (f) => void this.file.changed(f).then((c) => { if (c && !this.dead) { this.seen = ""; this.draw(); } })); // notes that arrive in a file of their own
    p.registerEvent(ref); p.registerEvent(come); this.off = () => { p.app.vault.offref(ref); p.app.metadataCache.offref(come); };
    const step = () => { if (this.dead) return; this.frame = requestAnimationFrame(step); this.follow(); };
    this.frame = requestAnimationFrame(step);
  }
  private off: () => void;
  drop() {
    this.dead = true; cancelAnimationFrame(this.frame); this.off(); this.stopInk(); void this.file.save();
    for (const e of [this.col, this.low, this.sheet, this.arrows]) e.remove();
    const s = this.v.containerEl.style; for (const k of ["--by-l", "--by-r", "--by-b"]) s.removeProperty(k);
  }
  private stopInk() { this.flush(); this.inks.forEach((i) => i.stop()); this.inks = []; if (this.paperInk) this.undos.set(this.paperOf, this.paperInk.back); this.paperInk?.stop(); this.paperInk = null; }

  private key(n = this.pages().at) { const b = this.kind === "notebook" && this.twin ? (this.v as any).surface?.document?.pages?.[n - 1]?.backdrop : null; if (b?.kind === "pdf") return String(b.page + 1); return this.kind === "notebook" ? String((this.v as any).surface?.document?.pages?.[n - 1]?.id ?? n) : this.kind === "note" ? "1" : String(n); }
  private here() { const n = this.pages().at; return this.file.page(this.key(n), n); }

  /** The page of the PDF the words are on; it need not be the one in front. */
  private there(on: number) { if (!on || !this.twin) return this.here(); if (this.kind === "pdf") return this.file.page(String(on), on); const i = ((this.v as any).surface?.document?.pages ?? []).findIndex((x: any) => x.backdrop?.kind === "pdf" && x.backdrop.page === on - 1); return i < 0 ? this.here() : this.file.page(String(on), i + 1); }
  flip(what: "S" | "F" | "paper") {
    this.open[what] = !this.open[what];
    if (this.open[what] && what !== "paper" && !this.here().notes.some((n) => n.kind === what)) { this.add(what); return; }
    this.draw();
  }
  add(kind: "S" | "F", text = "", at: [number, number] | null = null, on = 0) {
    const page = this.there(on), empty = page.notes.find((n) => n.kind === kind && !n.text && !n.ink && !n.at);
    const n: Note = text || !empty ? { kind, text, ink: "", at } : empty;
    if (n !== empty) page.notes.push(n);
    this.open[kind] = true; this.grown.add(n); if (text) { this.tools.set(n, "text"); this.save(); }
    this.draw();
    this.p.app.workspace.requestSaveLayout();
    window.setTimeout(() => (kind === "S" ? this.col : this.low).querySelector(".bd-by-card:last-child")?.scrollIntoView({ block: "nearest" }), 30);
    return n;
  }
  /** Mark words, or take the mark off words that have it. */
  shade(text: string, boxes: number[][], on = 0) {
    const page = this.there(on), over = (a: number[], b: number[]) => a[0] < b[0] + b[2] - 0.002 && b[0] < a[0] + a[2] - 0.002 && a[1] < b[1] + b[3] * 0.6 && b[1] < a[1] + a[3] * 0.6, was = page.marks ?? [];
    const left = was.filter((m) => !m.boxes.some((a) => boxes.some((b) => over(a, b))));
    page.marks = left.length < was.length ? left : [...was, { text, boxes }];
    this.save(); this.shaded();
  }
  /** The reader throws its pages away while scrolling, so the marks are put back when one returns. */
  private shaded() {
    if (this.kind !== "pdf") return;
    this.v.containerEl.querySelectorAll<HTMLElement>(".pdfViewer .page").forEach((el) => {
      const marks = this.file.has(el.dataset.pageNumber!)?.marks ?? [], key = marks.map((m) => m.boxes.join()).join("|"); let lay = el.querySelector<HTMLElement>(":scope > .bd-hl");
      if (!marks.length) { lay?.remove(); return; } if (lay?.dataset.key === key) return;
      lay ??= el.createDiv({ cls: "bd-hl" }); lay.empty(); lay.dataset.key = key;
      for (const m of marks) for (const [x, y, w, h] of m.boxes) lay.createDiv().style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    });
  }
  /** The page is taken when recording starts, so turning pages meanwhile does not move it. */
  async voice(path: string) { this.here().voice.push(path); await this.file.save(); }
  async spoken(path: string, words: string) { const p = this.file.pages.find((x) => x.voice.includes(path)); if (!p) return; const w = (p.words ??= {}); if (words) w[path] = words; else delete w[path]; await this.file.save(); }
  words(path: string) { return this.file.pages.find((x) => x.voice.includes(path))?.words?.[path] ?? ""; }
  /** How many recordings the whole book has. */
  allVoices() { return this.file.pages.reduce((n, p) => n + p.voice.filter((v) => this.p.app.vault.getFileByPath(v)).length, 0); }
  voices() { return this.file.has(this.key())?.voice ?? []; }
  count(kind: "S" | "F") { return this.file.has(this.key())?.notes.filter((n) => n.kind === kind && (n.text || n.ink || n.at)).length ?? 0; }

  // ---- drawing ----
  /** Follows the page being read and keeps the arrows on their words. */
  private follow() {
    if (!this.v.containerEl.isShown()) return;
    if (this.tick % 20 === 0) this.shaded();
    if (++this.tick % 12 === 0) { const k = this.key() + "|" + this.v.containerEl.clientWidth + "|" + this.v.containerEl.hasClass("bd-has-pages") + "|" + this.v.containerEl.clientHeight; if (k !== this.seen && (this.open.S || this.open.F || this.open.paper)) { const typing = this.v.containerEl.querySelector(".bd-by")?.parentElement?.querySelector(".bd-by textarea:focus"); if (!typing || !this.seen.startsWith(this.key() + "|")) this.draw(); else this.size(); } }
    this.point();
  }
  private size() {
    this.lit();
    const host = this.v.containerEl, drawer = host.querySelector<HTMLElement>(".bd-pages")?.offsetWidth ?? 0, w = host.clientWidth - 44 - drawer, h = host.clientHeight - 40, set = this.p.settings.sidePaper;
    const wide = w >= 600, below = set.below || w < 407;
    const s = this.open.S && wide ? Math.max(236, Math.min(330, w * 0.3)) : 0;
    const lowOn = this.open.F || (this.open.S && !wide);
    const f = lowOn ? Math.min(this.open.F && this.open.S && !wide ? 420 : 350, Math.max(138, h * (this.open.S && !wide && this.open.F ? 0.55 : 0.42))) : 0;
    const span = below ? Math.max(184, Math.min(Math.max(184, h - f - 174), h * set.tall)) : Math.max(204, Math.min(Math.max(204, w - s - 238), w * set.wide));
    const pw = this.open.paper && !below ? span : 0, ph = this.open.paper && below ? span : 0;
    const st = host.style, l = s + (set.left ? pw : 0), r = set.left ? 0 : pw;
    const now = `${l}|${r}|${f + ph}`;
    st.setProperty("--by-l", l + "px"); st.setProperty("--by-r", r + "px"); st.setProperty("--by-b", f + ph + "px");
    this.col.toggle(!!s); this.col.style.cssText += `;width:${s}px;left:var(--tl);top:0;bottom:calc(var(--by-foot) + ${f + ph}px)`;
    this.low.toggle(!!f); this.low.style.cssText += `;left:var(--tl);right:var(--tr);height:${f}px;bottom:calc(var(--by-foot) + ${ph}px)`;
    this.sheet.toggle(this.open.paper); this.sheet.toggleClass("is-below", below); this.sheet.toggleClass("is-left", set.left && !below);
    this.sheet.style.cssText = `display:${this.open.paper ? "" : "none"};` + (below ? `left:calc(var(--tl) + ${drawer}px);right:var(--tr);height:${ph}px;bottom:var(--by-foot)` : `${set.left ? `left:calc(var(--tl) + ${4 + drawer + s}px)` : "right:var(--tr)"};width:${pw}px;top:0;bottom:calc(var(--by-foot) + ${f}px)`);
    if (now !== this.fitted) {
      this.fitted = now;
      // The page itself takes the room that is left.
      window.setTimeout(() => { if (this.dead) return; window.dispatchEvent(new Event("resize")); if (this.kind === "pdf") { const x = (this.v as any).viewer?.child?.pdfViewer?.pdfViewer; if (x) { const at = x.currentPageNumber; x.currentScaleValue = x.currentScaleValue === "page-fit" ? "page-fit" : "page-width"; x.currentPageNumber = at; } } }, 60);
    }
    return { wide, below };
  }
  private fitted = "0|0|0";
  private draw() {
    if (this.dead) return;
    this.stopInk();
    const { wide, below } = this.size(), n = this.pages().at, page = this.here();
    this.seen = this.key() + "|" + this.v.containerEl.clientWidth + "|" + this.v.containerEl.hasClass("bd-has-pages") + "|" + this.v.containerEl.clientHeight;
    this.col.empty(); this.low.empty(); this.sheet.empty();
    if (this.open.S) this.stack(wide ? this.col : this.low, "S", page, n, wide);
    if (this.open.F) this.stack(this.low, "F", page, n, false);
    if (this.open.paper) this.paper(page, n, below);
    this.drawn = ""; this.point(); this.marked();
  }
  private icon(el: HTMLElement, icon: string, label: string, act: (e: MouseEvent) => void) {
    const b = el.createEl("button", { cls: "bd-by-i", attr: { "aria-label": label, type: "button" } }); setIcon(b, icon); b.onclick = act; return b;
  }
  private stack(into: HTMLElement, kind: "S" | "F", page: Page, n: number, beside: boolean) {
    const box = into.createDiv({ cls: "bd-by-stack" }), head = box.createDiv({ cls: "bd-by-head" });
    head.createSpan({ text: `${kind === "S" ? "Side notes" : "Footnotes"} · ${n}` });
    this.icon(head, "plus", kind === "S" ? "Add a side note" : "Add a footnote", () => this.add(kind));
    this.icon(head, "x", kind === "S" ? "Hide side notes" : "Hide footnotes", () => { this.open[kind] = false; if (this.pointing?.kind === kind) this.pointing = null; this.draw(); });
    const list = box.createDiv({ cls: "bd-by-list" });
    list.onscroll = () => { this.drawn = ""; };
    page.notes.filter((x) => x.kind === kind).forEach((x, i) => this.one(list, x, i + 1, page, beside));
  }
  private one(list: HTMLElement, x: Note, no: number, page: Page, beside: boolean) {
    const c = list.createDiv({ cls: "bd-by-card" }), row = c.createDiv({ cls: "bd-by-row" }), up = this.grown.has(x);
    c.dataset.no = x.kind + no;
    const say = () => x.text.split("\n")[0] || (x.ink ? "Handwritten note" : x.at ? "Linked note" : "Empty note");
    const b = row.createEl("button", { cls: "bd-by-open", attr: { "aria-expanded": String(up) } });
    b.createSpan({ cls: "bd-by-no", text: x.kind + no }); const name = b.createSpan({ cls: "bd-by-name", text: say() });
    if (x.at) setIcon(b.createSpan(), "arrow-up-right"); setIcon(b.createSpan(), up ? "chevron-up" : "chevron-down");
    const fold = () => { if (up) this.grown.delete(x); else this.grown.add(x); if (this.pointing === x) this.pointing = null; this.draw(); };
    b.onclick = fold;
    this.icon(row, "trash-2", "Delete note " + no, () => {
      const go = () => { page.notes.remove(x); this.forget(x); if (this.pointing === x) this.pointing = null; const ink = x.ink && this.p.app.vault.getFileByPath(x.ink); if (ink) void this.p.store.trash(ink); this.save(); this.draw(); };
      if (x.text || x.ink) new Confirm(this.p.app, "Delete this note?", "Its arrow goes too.", "Delete", go).open(); else go();
    });
    if (!up) return;
    const body = c.createDiv({ cls: "bd-by-body" + (beside ? "" : " is-wide") }), top = body.createDiv({ cls: "bd-by-top" });
    const t = top.createSpan({ cls: "bd-by-title" }); setIcon(t, "sticky-note"); t.appendText("Note " + no);
    const bar = beside ? body.createDiv({ cls: "bd-by-tools" }) : top.createDiv({ cls: "bd-by-tools" });
    const tool = this.tools.get(x) ?? (x.ink ? "pen" : x.text || !byHand() ? "text" : "pen");
    const pick = (icon: string, label: string, on: boolean, act: () => void) => { const q = this.icon(bar, icon, label, act); q.toggleClass("is-on", on); q.setAttribute("aria-pressed", String(on)); return q; };
    if (this.kind !== "note") pick("arrow-up-right", "Point an arrow to a spot on this page", this.pointing === x, () => { this.pointing = this.pointing === x ? null : x; this.draw(); });
    const choose = (w: "pen" | "eraser" | "text") => () => { this.tools.set(x, w); this.draw(); if (w === "text") this.v.containerEl.querySelector<HTMLElement>(`.bd-by-card[data-no="${x.kind}${no}"] textarea`)?.focus(); };
    pick("bd-nib", "Write by hand", tool === "pen", choose("pen")); pick("eraser", "Eraser", tool === "eraser", choose("eraser")); pick("case-sensitive", "Type", tool === "text", choose("text"));
    this.icon(top, "chevron-up", "Fold note", fold);
    if (this.pointing === x) body.createDiv({ cls: "bd-by-hint", text: "Tap the page where the arrow goes." });
    if (tool === "text") {
      const a = body.createEl("textarea", { attr: { "aria-label": "Text of note " + no, placeholder: "Type here" } }); a.value = x.text; pastes(a); preview(this.p.app, a, () => "")();
      a.oninput = () => { x.text = a.value.replace(/^(#{2,3} )/gm, "\\$1").trimEnd(); name.setText(say()); this.save(); };
      if (x.ink) { const f = this.p.app.vault.getFileByPath(x.ink); if (f) body.createEl("img", { cls: "bd-by-img", attr: { src: this.p.app.vault.getResourcePath(f), alt: "Handwriting" } }); }
      return;
    }
    const place = body.createDiv({ cls: "bd-by-ink" });
    void this.svg(x, () => x.ink).then((svg) => {
      if (this.dead || !place.isConnected) return;
      const ink: InkSurface = new InkSurface(place, { page: 720, start: svg, changed: this.keep(x, () => ink, () => x.ink, (path) => { x.ink = path; name.setText(say()); }) });
      ink.use(tool); this.inks.push(ink); place.querySelector("canvas")!.style.setProperty("--low", String(Math.ceil(ink.depth + 12))); // all of it shows, also where the sheet is low
    });
  }
  /** Of a note or page: what is written on it and not in the file yet, else the file. */
  private async svg(of: object, path: () => string) { const w = this.waits.get(of), had = w?.k.waits ? w.ink.sheet : undefined, f = path() ? this.p.app.vault.getFileByPath(path()) : null; return had ?? (f ? this.p.app.vault.read(f) : ""); }
  /** One for each drawing, whichever sheet it was made on last. It goes on when the page is closed. */
  private waits = new Map<object, { k: Keeper; ink: InkSurface; made: (path: string) => void }>();
  /** Writes one drawing a moment after the last stroke; one at a time, so nothing overtakes. What fails is done again. */
  private keep(of: object, ink: () => InkSurface, path: () => string, made: (path: string) => void) {
    return () => {
      const had = this.waits.get(of); if (had) { had.ink = ink(); had.made = made; had.k.later(); return; }
      const w = { ink: ink(), made, k: new Keeper(async () => {
        if (this.waits.get(of) !== w) return; const v = this.p.app.vault, on = w.ink, now = on.sheet, f = path() ? v.getFileByPath(path()) : null;
        if (f) await on.into(v, f); else if (now !== NONE) { const at = (await this.p.store.ink(now)).path; if (this.waits.get(of) !== w) return; w.made(at); on.saved(now); await this.file.save(); this.marked(); }
      }, 500, this.of) }; this.waits.set(of, w); w.k.later();
    };
  }
  private forget(of: object) { this.waits.delete(of); }
  /** The sheets are drawn anew from what is kept, so what waits is kept first. */
  private flush() { for (const w of this.waits.values()) if (w.k.due) void w.k.now(); }

  // ---- side paper ----
  private tool: "pen" | "eraser" = "pen"; private onPaper = false;
  /** The toolbar at the left also serves the side paper. */
  press(label: string, e: Event) {
    if (!this.open.paper) return;
    if (label === "Pen" || label === "Eraser") { this.tool = label === "Pen" ? "pen" : "eraser"; this.paperInk?.use(this.tool); this.lit(); }
    else if (this.onPaper && (label === "Undo" || label === "Redo")) { if (label === "Undo") this.paperInk?.undo(); else this.paperInk?.redo(); e.stopPropagation(); e.preventDefault(); }
  }
  get inPaper() { return this.open.paper && this.onPaper; }
  private lit() { this.v.containerEl.toggleClass("bd-paper-open", this.open.paper); this.v.containerEl.toggleClass("bd-paper-rub", this.tool === "eraser"); }
  private paper(page: Page, n: number, below: boolean) {
    const el = this.sheet, set = this.p.settings.sidePaper;
    const put = (c: Partial<typeof set>) => { void this.p.set({ sidePaper: { ...this.p.settings.sidePaper, ...c } }, false); this.draw(); };
    const grip = el.createDiv({ cls: "bd-by-grip", attr: { role: "separator", "aria-label": "Resize side paper" } });
    grip.onpointerdown = (e) => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const host = this.v.containerEl, w = host.clientWidth - 44, h = host.clientHeight - 40, from = below ? e.clientY : e.clientX, start = below ? el.offsetHeight / h : el.offsetWidth / w;
      grip.onpointermove = (m) => { const d = below ? (from - m.clientY) / h : ((from - m.clientX) * (set.left ? -1 : 1)) / w; const now = Math.max(0.15, Math.min(0.8, start + d)); this.p.settings.sidePaper = { ...this.p.settings.sidePaper, ...(below ? { tall: now } : { wide: now }) }; this.size(); };
      grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; void this.p.set({}, false); };
    };
    const head = el.createDiv({ cls: "bd-by-head" }); head.createSpan({ text: this.kind === "note" ? "Side paper" : `Side paper · p. ${n}` });
    if (!below) this.icon(head, set.left ? "arrow-right" : "arrow-left", set.left ? "Move paper right" : "Move paper left", () => put({ left: !set.left }));
    this.icon(head, set.below ? "columns-2" : "rows-2", set.below ? "Place paper beside the page" : "Place paper below the page", () => put({ below: !set.below }));
    this.icon(head, "x", "Close side paper", () => { this.open.paper = false; this.draw(); });
    const bar = el.createDiv({ cls: "bd-by-bar" });
    this.icon(bar, page.ruled ? "align-justify" : "file", page.ruled ? "Ruled paper" : "Plain paper", (e) => { const m = new Menu(); for (const [t, r] of [["Plain", false], ["Ruled", true]] as [string, boolean][]) m.addItem((i) => i.setTitle(t).setChecked(page.ruled === r).onClick(() => { page.ruled = r; this.save(); this.draw(); })); m.showAtMouseEvent(e); });
    this.icon(bar, "link", "Save as a linked page in Library", () => void this.linked(page, n));
    bar.createDiv({ cls: "bd-by-space" });
    this.icon(bar, "ellipsis", "Side paper options", (e) => {
      const m = new Menu(), clear = (gone: boolean) => { const f = page.paper && this.p.app.vault.getFileByPath(page.paper); page.paper = ""; this.forget(page); if (f) void this.p.store.trash(f); this.save(); if (gone) this.open.paper = false; this.draw(); };
      m.addItem((i) => i.setTitle("Clear the writing").setIcon("eraser").setDisabled(!page.paper).onClick(() => new Confirm(this.p.app, "Clear this paper?", "The page, its notes and linked pages stay.", "Clear", () => clear(false)).open()));
      m.addItem((i) => i.setTitle("Remove side paper").setIcon("trash-2").onClick(() => page.paper ? new Confirm(this.p.app, "Remove this side paper?", "The page, its notes and linked pages stay.", "Remove", () => clear(true)).open() : clear(true)));
      m.showAtMouseEvent(e);
    });
    const sheet = el.createDiv({ cls: "bd-by-sheet" }).createDiv({ cls: "bd-by-ink is-paper" + (page.ruled ? " is-ruled" : "") });
    void this.svg(page, () => page.paper).then((svg) => {
      if (this.dead || !sheet.isConnected) return;
      const ink: InkSurface = (this.paperInk = new InkSurface(sheet, { page: 768, start: svg, changed: this.keep(page, () => ink, () => page.paper, (path) => { page.paper = path; }) }));
      this.paperOf = page.key; const had = this.undos.get(page.key); if (had) ink.back = had; ink.use(this.tool);
    });
  }
  /** The side paper as a notebook page of its own, with a way back. The paper here stays. */
  private async linked(page: Page, n: number) {
    const ink = this.paperInk, fine = this.p.engines.get(FINE) as any;
    if (!ink || ink.blank) { new Notice("Write something on the paper first."); return; }
    const title = `${this.p.store.name(this.of)} · Side paper ${n}`;
    if (this.p.newPen?.on) {
      const k = W / 768, strokes = ink.lines.map((s) => { const q = fresh(Math.round((s.p.reduce((a, x) => a + x[2], 0) / s.p.length) * s.w * k * 100) / 100, s.t === "pencil" ? { b: 5, c: "#6b6b6b" } : { b: 1 }); for (const [x, y] of s.p) point(q, x * k, y * k, 0.5, 0); return q; });
      await this.p.newPen.page(this.of.parent?.path ?? "", title, { ...empty(), paper: page.ruled ? "lined" : "blank", pages: [{ strokes }] }).catch((e: Error) => new Notice("The notebook could not be made: " + e.message, 8000)); return;
    }
    if (!fine?.createNotebook) { new Notice("Notebooks could not start. Look in Settings, Base Desk."); return; }
    const lines = ink.lines.map((s) => ({ ...s }));
    const mark = String([...ink.svg()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)), same = this.p.app.vault.getMarkdownFiles().find((x) => String(this.p.store.fm(x).sidePaper ?? "") === mark && backOf(this.p, x).startsWith(this.of.path));
    if (same) { new Notice("Already in Library. This is it."); await this.p.openFile(same); return; }
    const f = (await fine.createNotebook(title, { type: "single", cover: "none", coverColor: "", ruling: page.ruled ? "ruled-wide" : "blank", boardRuling: "blank", paper: "white", size: "a4", landscape: false, scroll: "vertical" }, this.of.parent && !this.of.parent.isRoot() ? this.of.parent.path : undefined, undefined, undefined, false)) as TFile | null;
    if (!f) return;
    const link = this.of.path + (this.twin ? `#page=${this.key(n)}` : "");
    await this.p.store.props(f, (fm) => { fm.beside = `[[${link}]]`; fm.sidePaper = mark; const home = this.p.store.homeOf(this.of); if (home) fm.project = this.p.store.link(home); });
    // Obsidian must have read the way back before the page opens.
    for (let i = 0; i < 40 && !this.p.store.fm(f).beside; i++) await sleep(75);
    await this.p.openFile(f);
    let put = 0;
    for (let i = 0; i < 80; i++) {
      const s = (this.p.app.workspace.getMostRecentLeaf()?.view as any)?.surface, at = s?.document?.pages?.[0];
      const mine = at?.strokes?.some((q: any) => String(q.id).startsWith("bd"));
      if (mine && Date.now() - put > 900) return; // it stayed
      if (at && !mine && this.p.app.workspace.getActiveFile()?.path === f.path) {
        put = Date.now();
        const k = at.geometry.width / 768;
        const add = lines.map((l, i) => ({ id: `bd${Date.now().toString(36)}${i}`, color: "#111111", size: l.w * k * 1.2, tool: "pen", pts: l.p.flatMap((q) => [q[0] * k, q[1] * k, Math.min(1, q[2] / 1.5)]) }));
        s.applyCommand({ label: "Side paper", pageId: at.id, apply: (d: any) => { d.pages[0].strokes.push(...add); }, revert: (d: any) => { d.pages[0].strokes = d.pages[0].strokes.filter((q: any) => !add.includes(q)); } });
        (this.p.app.workspace.getMostRecentLeaf()?.view as any).requestSave?.();
      }
      await sleep(100);
    }
  }

  /** The page in front, on the screen. */
  pageBox() { return this.rect(this.pages().at); }
  private get twin() { return this.of.extension === "pdf"; }
  // ---- arrows ----
  /** Where a page is on the screen. */
  private rect(n: number): DOMRect | null {
    if (this.kind === "notebook") { const r = (this.v as any).surface?.pageClientRect?.(n - 1); return r ? new DOMRect(r.left ?? r.x, r.top ?? r.y, r.width, r.height) : null; }
    return this.v.containerEl.querySelector(`.pdfViewer .page[data-page-number="${n}"]`)?.getBoundingClientRect() ?? null;
  }
  private area() { return (this.v.containerEl.querySelector(this.kind === "notebook" ? ".goodobsidian-body, .bp-paper" : ".view-content") ?? this.v.contentEl).getBoundingClientRect(); }
  private point() {
    if (this.kind === "note") return;
    const n = this.pages().at, page = this.file.has(this.key(n)), svg = this.arrows, r = this.rect(n), host = this.v.containerEl.getBoundingClientRect();
    const list = page?.notes.filter((x) => x.at || x.text || x.ink) ?? [], marks = this.kind === "notebook" ? page?.marks ?? [] : [];
    if (!r || (!list.length && !marks.length && !this.pointing)) { if (this.drawn !== "-") { this.drawn = "-"; svg.empty(); svg.removeClass("is-pointing"); } return; }
    const a = this.area(), now = [r.x, r.y, r.width, a.x, a.y, a.width, a.height, list.length, list.map((x) => x.kind + x.at?.join()).join(), marks.map((m) => m.boxes.join()).join(), !!this.pointing, this.open.S, this.open.F].join();
    if (now === this.drawn) return;
    this.drawn = now; svg.empty(); svg.toggleClass("is-pointing", !!this.pointing);
    svg.style.cssText = `left:${a.x - host.x}px;top:${a.y - host.y}px;width:${a.width}px;height:${a.height}px`;
    svg.onclick = (e) => { if (!this.pointing) return; const q = this.rect(n)!, x = (e.clientX - q.x) / q.width, y = (e.clientY - q.y) / q.height; if (x < 0 || y < 0 || x > 1 || y > 1) return; this.pointing.at = [x, y]; this.pointing = null; this.save(); this.draw(); };
    const make = (tag: string, at: Record<string, string | number>, text = "") => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); if (text) e.textContent = text; svg.appendChild(e); };
    for (const m of marks) for (const [x, y, w, h] of m.boxes) make("rect", { x: r.x - a.x + x * r.width, y: r.y - a.y + y * r.height, width: w * r.width, height: h * r.height, class: "is-mark" });
    for (const k of ["S", "F"] as const) {
      const all = page?.notes.filter((x) => x.kind === k) ?? [];
      all.forEach((x, i) => {
        // A note that points nowhere has its tag in a row at the page's edge while closed: side notes at the top right, footnotes at the bottom left.
        if (!x.at && (this.open[k] || !(x.text || x.ink))) return;
        const no = all.slice(0, i).filter((q) => !q.at).length;
        const ex = r.x - a.x + (x.at ? x.at[0] * r.width : k === "S" ? r.width - 2 : 30 + no * 28), ey = r.y - a.y + (x.at ? x.at[1] * r.height : k === "S" ? 24 + no * 20 : r.height - 6);
        if (ex < 4 || ey < 4 || ex > a.width - 4 || ey > a.height - 4) return;
        const row = this.v.containerEl.querySelector(`.bd-by-card[data-no="${k}${i + 1}"] .bd-by-row`)?.getBoundingClientRect(), left = k === "S" && !!this.col.childElementCount && this.col.isShown();
        let sx: number, sy: number, bx: number, by: number;
        if (left) { sy = row ? row.y + row.height / 2 - a.y : -1; if (sy < 0 || sy > a.height) sy = Math.max(6, Math.min(a.height - 6, sy)); sx = 2; bx = Math.max(sx + 14, ex * 0.5); by = sy; }
        else { sx = (a.width * (i + 1)) / (all.length + 1); sy = a.height - 4; bx = sx; by = ey + Math.max(20, (sy - ey) * 0.27); }
        const t = Math.atan2(ey - by, ex - bx), tip = (d: number) => `${ex - 10 * Math.cos(t + d)} ${ey - 10 * Math.sin(t + d)}`;
        const d = `M${sx} ${sy}Q${bx} ${by} ${ex} ${ey}M${tip(-0.5)}L${ex} ${ey}L${tip(0.5)}`;
        if (this.open[k] && x.at) { make("path", { d, class: "is-under" }); make("path", { d }); }
        const mx = Math.min(a.width - 13, Math.max(13, ex - 13)), my = Math.max(11, ey - 10);
        make("rect", { x: mx - 12, y: my - 8, width: 24, height: 16, rx: 3 }); make("text", { x: mx, y: my + 3.2 }, k + (i + 1));
        // With its notes closed, the tag stays on the page and a tap on it opens them.
        if (!this.open[k]) { const tag = document.createElementNS("http://www.w3.org/2000/svg", "g"); tag.setAttribute("class", "is-tag"); tag.append(svg.lastChild!.previousSibling!, svg.lastChild!); tag.onclick = (e) => { if (this.pointing) return; e.stopPropagation(); this.open[k] = true; this.draw(); }; svg.appendChild(tag); }
      });
    }
  }
}
/** Where the words "Side paper" lead back to. */
export const backOf = (p: BaseDesk, f: TFile) => /\[\[([^\]|]+)/.exec(String(p.store.fm(f).beside ?? ""))?.[1] ?? "";
export const sidePath = (root: string, name: string) => normalizePath(`${root}/Side notes/${name}.md`);
