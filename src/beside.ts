import { FileView, Menu, Notice, TFile, debounce, normalizePath, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { FINE } from "./engines";
import { InkSurface, byHand } from "./ink";
import { Confirm } from "./modals";

/** A note beside or below one page. The place is a share of the page, so it stays right at any size. */
export interface Note { kind: "S" | "F"; text: string; ink: string; at: [number, number] | null }
interface Page { key: string; n: number; notes: Note[]; paper: string; ruled: boolean; voice: string[]; words?: Record<string, string>; marks?: Mark[] }
/** Highlighted words of a PDF: their boxes as shares of the page. The PDF file is not changed. */
interface Mark { text: string; boxes: number[][] }
export interface PageOf { at: number; of: number; go: (n: number) => void }

const NONE = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

/** One readable Markdown page per book or notebook: "Page 2", then S1, S2, F1, the side paper and voice notes. */
export class SideFile {
  pages: Page[] = [];
  private file: TFile | null = null;
  private saving: Promise<void> = Promise.resolve();
  private last = "";
  constructor(private p: BaseDesk, private of: TFile) {}

  find(): TFile | null {
    if (this.file && this.p.app.vault.getFileByPath(this.file.path)) return this.file;
    const dir = this.p.store.root() + "/Side notes/";
    for (const f of this.p.app.vault.getMarkdownFiles()) {
      if (!f.path.startsWith(dir)) continue;
      const l = /\[\[([^\]|]+)/.exec(String(this.p.store.fm(f).of ?? ""))?.[1];
      if (l && this.p.app.metadataCache.getFirstLinkpathDest(l, f.path)?.path === this.of.path) return (this.file = f);
    }
    return null;
  }
  async read() {
    const f = this.find();
    this.pages = f ? SideFile.parse((this.last = await this.p.app.vault.read(f))) : [];
  }
  /** True when the page was changed on another device or by hand. */
  async changed(f: TFile) {
    if (f.path !== this.find()?.path) return false;
    const now = await this.p.app.vault.read(f);
    if (now === this.last) return false;
    this.last = now; this.pages = SideFile.parse(now); return true;
  }
  page(key: string, n: number): Page {
    let x = this.pages.find((q) => q.key === key);
    if (!x) this.pages.push((x = { key, n, notes: [], paper: "", ruled: false, voice: [] }));
    x.n = n; return x;
  }
  has(key: string) { return this.pages.find((q) => q.key === key); }

  static parse(text: string): Page[] {
    const out: Page[] = []; let page: Page | null = null, note: Note | null = null, part = "";
    for (const l of text.replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n")) {
      const p = /^## Page (\d+)(?: %%(.+?)%%)?\s*$/.exec(l), h = /^### (S\d+|F\d+|Side paper|Voice|Highlights)(?: %%(.*?)%%)?\s*$/.exec(l), img = /^!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l);
      if (p) { out.push((page = { key: p[2] ?? p[1], n: +p[1], notes: [], paper: "", ruled: false, voice: [] })); note = null; part = ""; continue; }
      if (!page) continue;
      if (h) {
        part = h[1]; note = null;
        if (/^[SF]\d/.test(part)) { const at = /at ([\d.]+) ([\d.]+)/.exec(h[2] ?? ""); page.notes.push((note = { kind: part[0] as "S" | "F", text: "", ink: "", at: at ? [+at[1], +at[2]] : null })); }
        else if (part === "Side paper") page.ruled = /ruled/.test(h[2] ?? "");
        continue;
      }
      if (part === "Highlights") { const m = /^- (.*?) %%([\d. ;]+)%%\s*$/.exec(l); if (m) (page.marks ??= []).push({ text: m[1], boxes: m[2].split(";").map((b) => b.trim().split(" ").map(Number)).filter((b) => b.length === 4) }); }
      else if (part === "Voice") { const q = /^> ?(.*)$/.exec(l), last = page.voice[page.voice.length - 1]; if (img) page.voice.push(img[1]); else if (q && last) { const w = (page.words ??= {}); w[last] = (w[last] ? w[last] + "\n" : "") + q[1]; } }
      else if (part === "Side paper") { if (img) page.paper = img[1]; }
      else if (note) { if (img && !note.ink && /\.svg$/.test(img[1])) note.ink = img[1]; else note.text += l + "\n"; }
    }
    for (const p of out) for (const n of p.notes) n.text = n.text.trim();
    return out;
  }
  private text() {
    return this.pages.filter((p) => p.notes.length || p.paper || p.voice.length || p.marks?.length).sort((a, b) => a.n - b.n).map((p) => {
      let s = `## Page ${p.n}${p.key === String(p.n) ? "" : ` %%${p.key}%%`}\n\n`;
      for (const k of ["S", "F"] as const) p.notes.filter((n) => n.kind === k).forEach((n, i) => { s += `### ${k}${i + 1}${n.at ? ` %%at ${n.at.map((x) => x.toFixed(4)).join(" ")}%%` : ""}\n\n${n.text ? n.text + "\n\n" : ""}${n.ink ? `![[${n.ink}]]\n\n` : ""}`; });
      if (p.paper) s += `### Side paper${p.ruled ? " %%ruled%%" : ""}\n\n![[${p.paper}]]\n\n`;
      if (p.marks?.length) s += `### Highlights\n\n${p.marks.map((m) => `- ${m.text.replace(/\s+/g, " ").replace(/%%/g, "%")} %%${m.boxes.map((b) => b.map((x) => x.toFixed(4)).join(" ")).join("; ")}%%`).join("\n")}\n\n`;
      if (p.voice.length) s += `### Voice\n\n${p.voice.map((v) => `![[${v}]]` + (p.words?.[v] ? "\n\n" + p.words[v].split("\n").map((l) => "> " + l).join("\n") : "")).join("\n\n")}\n\n`;
      return s;
    }).join("");
  }
  save() {
    this.saving = this.saving.then(async () => {
      const v = this.p.app.vault, f = this.find(), body = this.text();
      if (!f) { if (!body) return; this.file = await this.p.store.sideFile(this.of, body); this.last = await v.read(this.file); return; }
      await v.process(f, (old) => (this.last = (/^---\n[\s\S]*?\n---\n?/.exec(old)?.[0] ?? "") + "\n" + body));
    }).catch((e) => { new Notice("The side notes could not be saved: " + (e as Error).message, 9000); });
    return this.saving;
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
  private paperInk: InkSurface | null = null;
  private pointing: Note | null = null;
  private seen = ""; private drawn = ""; private frame = 0; private tick = 0; private dead = false;
  private draft = new Map<string, Note>();
  private save = debounce(() => void this.file.save(), 700, true);

  constructor(private p: BaseDesk, private v: FileView, private of: TFile, private kind: "notebook" | "pdf" | "note" | "board", private pages: () => PageOf, private marked: () => void) {
    this.file = new SideFile(p, of);
    const host = v.containerEl;
    this.col = host.createDiv({ cls: "bd-by bd-by-side" }); this.low = host.createDiv({ cls: "bd-by bd-by-low" }); this.sheet = host.createDiv({ cls: "bd-by bd-by-paper" });
    host.addEventListener("pointerdown", (e) => { const t = e.target as HTMLElement; if (!t.closest(".bd-tools")) { this.onPaper = this.sheet.contains(t); if (this.inPaper) this.v.containerEl.querySelectorAll<HTMLButtonElement>('.bd-tools [aria-label="Undo"], .bd-tools [aria-label="Redo"]').forEach((x) => { x.disabled = false; }); } }, true);
    this.arrows = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.arrows.addClass("bd-by-arrows"); host.appendChild(this.arrows);
    void this.file.read().then(() => {
      if (this.dead) return;
      const all = this.file.pages.flatMap((x) => x.notes);
      if (all.some((n) => n.kind === "S")) this.open.S = true;
      if (all.some((n) => n.kind === "F")) this.open.F = true;
      this.draw();
    });
    const ref = p.app.vault.on("modify", (f) => { if (f instanceof TFile) void this.file.changed(f).then((c) => { if (c && !this.dead) { this.seen = ""; this.draw(); } }); });
    p.registerEvent(ref); this.off = () => p.app.vault.offref(ref);
    const step = () => { if (this.dead) return; this.frame = requestAnimationFrame(step); this.follow(); };
    this.frame = requestAnimationFrame(step);
  }
  private off: () => void;
  drop() {
    this.dead = true; cancelAnimationFrame(this.frame); this.off(); this.stopInk(); void this.file.save();
    for (const e of [this.col, this.low, this.sheet, this.arrows]) e.remove();
    const s = this.v.containerEl.style; for (const k of ["--by-l", "--by-r", "--by-b"]) s.removeProperty(k);
  }
  private stopInk() { this.inks.forEach((i) => i.stop()); this.inks = []; this.paperInk?.stop(); this.paperInk = null; }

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
      const go = () => { page.notes.remove(x); if (this.pointing === x) this.pointing = null; const ink = x.ink && this.p.app.vault.getFileByPath(x.ink); if (ink) void this.p.store.trash(ink); this.save(); this.draw(); };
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
      const a = body.createEl("textarea", { attr: { "aria-label": "Text of note " + no, placeholder: "Type here" } }); a.value = x.text;
      a.oninput = () => { x.text = a.value.replace(/^(#{2,3} )/gm, "\\$1").trimEnd(); name.setText(say()); this.save(); };
      if (x.ink) { const f = this.p.app.vault.getFileByPath(x.ink); if (f) body.createEl("img", { cls: "bd-by-img", attr: { src: this.p.app.vault.getResourcePath(f), alt: "Handwriting" } }); }
      return;
    }
    const place = body.createDiv({ cls: "bd-by-ink" });
    void this.svg(x.ink).then((svg) => {
      if (this.dead || !place.isConnected) return;
      const ink: InkSurface = new InkSurface(place, { page: 720, start: svg, changed: this.keep(() => ink, () => x.ink, (path) => { x.ink = path; name.setText(say()); }) });
      ink.use(tool); this.inks.push(ink);
    });
  }
  private async svg(path: string) { const f = path && this.p.app.vault.getFileByPath(path); return f ? this.p.app.vault.read(f) : ""; }
  /** Writes one drawing a moment after the last stroke; one at a time, so nothing overtakes. */
  private keep(ink: () => InkSurface, path: () => string, made: (path: string) => void) {
    let wait = 0, line: Promise<unknown> = Promise.resolve();
    return () => { window.clearTimeout(wait); wait = window.setTimeout(() => { line = line.then(async () => {
      const now = ink().blank ? NONE : ink().svg(), f = path() ? this.p.app.vault.getFileByPath(path()) : null;
      if (f) await this.p.app.vault.modify(f, now);
      else if (!ink().blank) { made((await this.p.store.ink(now)).path); await this.file.save(); this.marked(); }
    }).catch((e) => new Notice("The writing could not be saved: " + (e as Error).message, 9000)); }, 500); };
  }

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
      const m = new Menu(), clear = (gone: boolean) => { const f = page.paper && this.p.app.vault.getFileByPath(page.paper); page.paper = ""; if (f) void this.p.store.trash(f); this.save(); if (gone) this.open.paper = false; this.draw(); };
      m.addItem((i) => i.setTitle("Clear the writing").setIcon("eraser").setDisabled(!page.paper).onClick(() => new Confirm(this.p.app, "Clear this paper?", "The page, its notes and linked pages stay.", "Clear", () => clear(false)).open()));
      m.addItem((i) => i.setTitle("Remove side paper").setIcon("trash-2").onClick(() => page.paper ? new Confirm(this.p.app, "Remove this side paper?", "The page, its notes and linked pages stay.", "Remove", () => clear(true)).open() : clear(true)));
      m.showAtMouseEvent(e);
    });
    const sheet = el.createDiv({ cls: "bd-by-sheet" }).createDiv({ cls: "bd-by-ink is-paper" + (page.ruled ? " is-ruled" : "") });
    void this.svg(page.paper).then((svg) => {
      if (this.dead || !sheet.isConnected) return;
      const ink: InkSurface = (this.paperInk = new InkSurface(sheet, { page: 768, start: svg, changed: this.keep(() => ink, () => page.paper, (path) => { page.paper = path; }) }));
      ink.use(this.tool);
    });
  }
  /** The side paper as a notebook page of its own, with a way back. The paper here stays. */
  private async linked(page: Page, n: number) {
    const ink = this.paperInk, fine = this.p.engines.get(FINE) as any;
    if (!ink || ink.blank) { new Notice("Write something on the paper first."); return; }
    if (!fine?.createNotebook) { new Notice("Notebooks could not start. Look in Settings, Base Desk."); return; }
    const title = `${this.p.store.name(this.of)} · Side paper ${n}`, lines = ink.lines.map((s) => ({ ...s }));
    const mark = String([...ink.svg()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)), same = this.p.app.vault.getMarkdownFiles().find((x) => String(this.p.store.fm(x).sidePaper ?? "") === mark && backOf(this.p, x).startsWith(this.of.path));
    if (same) { new Notice("Already in Library. This is it."); await this.p.openFile(same); return; }
    const f = (await fine.createNotebook(title, { type: "single", cover: "none", coverColor: "", ruling: page.ruled ? "ruled-wide" : "blank", boardRuling: "blank", paper: "white", size: "a4", landscape: false, scroll: "vertical" }, this.of.parent && !this.of.parent.isRoot() ? this.of.parent.path : undefined, undefined, undefined, false)) as TFile | null;
    if (!f) return;
    const link = this.of.path + (this.twin ? `#page=${this.key(n)}` : "");
    await this.p.app.fileManager.processFrontMatter(f, (fm) => { fm.beside = `[[${link}]]`; fm.sidePaper = mark; const home = this.p.store.homeOf(this.of); if (home) fm.project = this.p.store.link(home); });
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
    const list = page?.notes.filter((x) => x.at && this.open[x.kind]) ?? [], marks = this.kind === "notebook" ? page?.marks ?? [] : [];
    if (!r || (!list.length && !marks.length && !this.pointing)) { if (this.drawn !== "-") { this.drawn = "-"; svg.empty(); svg.removeClass("is-pointing"); } return; }
    const a = this.area(), now = [r.x, r.y, r.width, a.x, a.y, a.width, a.height, list.length, list.map((x) => x.at!.join()).join(), marks.map((m) => m.boxes.join()).join(), !!this.pointing].join();
    if (now === this.drawn) return;
    this.drawn = now; svg.empty(); svg.toggleClass("is-pointing", !!this.pointing);
    svg.style.cssText = `left:${a.x - host.x}px;top:${a.y - host.y}px;width:${a.width}px;height:${a.height}px`;
    svg.onclick = (e) => { if (!this.pointing) return; const q = this.rect(n)!, x = (e.clientX - q.x) / q.width, y = (e.clientY - q.y) / q.height; if (x < 0 || y < 0 || x > 1 || y > 1) return; this.pointing.at = [x, y]; this.pointing = null; this.save(); this.draw(); };
    const make = (tag: string, at: Record<string, string | number>, text = "") => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); if (text) e.textContent = text; svg.appendChild(e); };
    for (const m of marks) for (const [x, y, w, h] of m.boxes) make("rect", { x: r.x - a.x + x * r.width, y: r.y - a.y + y * r.height, width: w * r.width, height: h * r.height, class: "is-mark" });
    for (const k of ["S", "F"] as const) {
      const all = page?.notes.filter((x) => x.kind === k) ?? [];
      all.forEach((x, i) => {
        if (!x.at || !this.open[k]) return;
        const ex = r.x - a.x + x.at[0] * r.width, ey = r.y - a.y + x.at[1] * r.height;
        if (ex < 4 || ey < 4 || ex > a.width - 4 || ey > a.height - 4) return;
        const row = this.v.containerEl.querySelector(`.bd-by-card[data-no="${k}${i + 1}"] .bd-by-row`)?.getBoundingClientRect(), left = k === "S" && !!this.col.childElementCount && this.col.isShown();
        let sx: number, sy: number, bx: number, by: number;
        if (left) { sy = row ? row.y + row.height / 2 - a.y : -1; if (sy < 0 || sy > a.height) sy = Math.max(6, Math.min(a.height - 6, sy)); sx = 2; bx = Math.max(sx + 14, ex * 0.5); by = sy; }
        else { sx = (a.width * (i + 1)) / (all.length + 1); sy = a.height - 4; bx = sx; by = ey + Math.max(20, (sy - ey) * 0.27); }
        const t = Math.atan2(ey - by, ex - bx), tip = (d: number) => `${ex - 10 * Math.cos(t + d)} ${ey - 10 * Math.sin(t + d)}`;
        const d = `M${sx} ${sy}Q${bx} ${by} ${ex} ${ey}M${tip(-0.5)}L${ex} ${ey}L${tip(0.5)}`;
        make("path", { d, class: "is-under" }); make("path", { d });
        const mx = Math.min(a.width - 13, Math.max(13, ex - 13)), my = Math.max(11, ey - 10);
        make("rect", { x: mx - 12, y: my - 8, width: 24, height: 16, rx: 3 }); make("text", { x: mx, y: my + 3.2 }, k + (i + 1));
      });
    }
  }
}
/** Where the words "Side paper" lead back to. */
export const backOf = (p: BaseDesk, f: TFile) => /\[\[([^\]|]+)/.exec(String(p.store.fm(f).beside ?? ""))?.[1] ?? "";
export const sidePath = (root: string, name: string) => normalizePath(`${root}/Side notes/${name}.md`);
