import { PageWords } from "./pagewords";
import { PenView, type Tool } from "./pen/view";
import { ChooseTools, FOOT, Known, device, fit, inOrder, keep, runTool, stripOf, toolNamed } from "./choose";
import { LIGHTS, awake, canRead, copyPicture, countWords, isTyped, light, readAloud, setLight } from "./extras";
import { RecordingsSheet } from "./recordings";
import { App, FileView, addIcon, MarkdownView, Menu, Modal, Notice, Platform, TFile, View, WorkspaceLeaf, loadPdfJs, setIcon } from "obsidian";
import { between, caretAt } from "./select";
import type BaseDesk from "./main";
import { byHand } from "./ink";
import { csv, giveOut, openQuiz, tablesOf, xlsx } from "./study";
import { EXCAL, FINE } from "./engines";
import { Ask, Pick, TaskSheet } from "./modals";
import { InkPad } from "./ink";
import { Beside, backOf } from "./beside";
import { openRelated } from "./connect";
import { PagesDrawer, VoiceBox, crop, lookUp, take, AskPages } from "./reader";

/** Where to open something by a button: by More, when the button itself is not shown. */
const seen = (b: HTMLElement) => (b.matches(".bd-off, .bd-over") ? b.closest(".bd-tools")?.querySelector<HTMLElement>('[aria-label="More"]') ?? b : b);
type Kind = "notebook" | "pdf" | "note" | "board";
type Act = (e: MouseEvent) => void;
type Row = [icon: string, name: string, act: () => void, on?: boolean];
interface Bars { side: Beside; kind: Kind; path: string; els: HTMLElement[]; update: () => void; stop: () => void }

/** The nib of the reference picture; Lucide has none like it. */
const NIB = '<path fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="M24 88 44 18h12l20 70"/><path fill="currentColor" d="M44 16h12l8 30H36z"/>';

/** One column of tools on the left, and the name and page along the bottom: the same for notebooks, PDFs and typed notes. */
export class Column {
  private on = new Map<View, Bars>();
  private card: HTMLElement | null = null;
  private side!: Beside; // while a column is being drawn
  private drawer: PagesDrawer | null = null;
  private voice: VoiceBox | null = null;
  /** Buttons that stay black while their part of the page is open. */
  private flags = new Map<View, [HTMLElement, () => boolean][]>();
  private tidy = new Map<View, (() => void)[]>();
  besideOf(v: View | null | undefined) { return v ? this.on.get(v)?.side : undefined; }

  constructor(private plugin: BaseDesk) {
    plugin.registerInterval(window.setInterval(() => { for (const b of this.on.values()) b.update(); }, 500));
    plugin.register(() => { this.clear(); document.body.removeClass("bd-full"); });
  }
  clear() { for (const v of [...this.on.keys()]) this.drop(v); }
  private drop(v: View) {
    const b = this.on.get(v); if (!b) return;
    b.stop(); b.els.forEach((e) => e.remove()); this.cols.delete(v);
    this.card?.remove(); this.card = null;
    v.containerEl.removeClass("bd-has-foot", "bd-has-tools", "bd-has-ink", "bd-options"); this.on.delete(v);
  }

  static kind(v: View | undefined): Kind | null {
    const t = v?.getViewType();
    return t === "goodobsidian-view" || t === "base-desk-pen" ? "notebook" : t === "pdf" ? "pdf" : t === "markdown" ? "note" : t === "excalidraw" ? "board" : null;
  }

  sync() {
    const live = new Set<View>();
    if (this.plugin.settings.leftBar) for (const l of this.plugin.rootLeaves()) {
      const v = l.view, kind = Column.kind(v), file = v instanceof FileView ? v.file : null;
      if (!kind || !file) continue;
      live.add(v);
      if (v instanceof MarkdownView) this.room(v);
      const now = this.on.get(v);
      if (now?.path === file.path && now.kind === kind && now.els.every((e) => e.isConnected)) continue;
      this.drop(v);
      const book = this.plugin.store.bookOf(file);
      if (book) { (v as any).getDisplayText = () => this.plugin.store.name(book); (l as any).updateHeader?.(); }
      this.on.set(v, this.draw(v as FileView, kind, file));
      if (kind === "pdf") void this.written(v as FileView, file);
      else void this.findBook(v as FileView).catch((e) => console.warn("Base Desk: book not found again", e));
    }
    for (const v of [...this.on.keys()]) if (!live.has(v)) this.drop(v);
    this.arrange();
  }

  private cols = new Map<View, HTMLElement>(); private heads = new Map<WorkspaceLeaf, { el: HTMLElement; path: string; say: () => void }>();
  /** One toolbar for the whole screen: the pages at the side have a thin head only, and the tools at the left belong to the page in hand. */
  private arrange() {
    const leaves = this.plugin.rootLeaves(), first = leaves[0]?.parent, at = this.plugin.app.workspace.getMostRecentLeaf(), sides = new Set<WorkspaceLeaf>();
    const main = leaves.find((l) => l.parent === first && l.view.containerEl.isShown()) ?? leaves[0];
    for (const l of leaves) {
      const v = l.view as FileView, col = this.cols.get(v); if (!col) continue;
      const side = l.parent !== first && !Platform.isPhone, host = side && l === at && main ? main.view.containerEl : v.containerEl;
      if (col.parentElement !== host) { this.card?.remove(); this.card = null; host.appendChild(col); }
      if (!side) continue;
      sides.add(l); const file = v.file!, had = this.heads.get(l);
      if (had?.path === file.path && had.el.isConnected) { had.say(); continue; }
      had?.el.remove(); this.heads.set(l, this.head(l, v, file, main)); l.view.containerEl.parentElement?.addClass("bd-side-leaf");
    }
    for (const [l, h] of this.heads) if (!sides.has(l)) { h.el.remove(); this.heads.delete(l); l.view.containerEl.parentElement?.removeClass("bd-side-leaf"); }
  }
  private head(l: WorkspaceLeaf, v: FileView, file: TFile, main: WorkspaceLeaf) {
    const p = this.plugin, el = createDiv({ cls: "bd-side-head" }), top = el.createDiv({ cls: "bd-by-head" }), bar = el.createDiv({ cls: "bd-by-bar" }), name = top.createSpan(), kind = Column.kind(v)!;
    const add = (into: HTMLElement, icon: string, label: string, act: (e: MouseEvent) => void) => { const b = into.createEl("button", { cls: "bd-by-i", attr: { "aria-label": label } }); setIcon(b, icon); b.onclick = act; return b; };
    const say = () => { const g = kind === "note" || kind === "board" ? null : this.pages(v, kind), t = p.store.name(p.store.bookOf(file) ?? file) + (g?.of ? ` · p. ${g.at}` : ""); if (name.getText() !== t) name.setText(t); };
    add(top, "arrow-left", "Change places with the page beside it", () => void (async () => { const a = main.getViewState(), b = l.getViewState(); if (main.view === l.view) return; for (const x of [main.view, l.view] as any[]) await (x.saveNow ? x.saveNow(false, true) : x.save?.()); await main.setViewState({ ...b, pinned: a.pinned }); await l.setViewState({ ...a, pinned: false }); })());
    const split = l.parent.parent as unknown as { direction?: string; setDirection?: (d: string) => void } | null;
    if (split?.setDirection) { const flip = add(top, split.direction === "horizontal" ? "columns-2" : "rows-2", "Beside or below", () => { split.setDirection!(split.direction === "horizontal" ? "vertical" : "horizontal"); flip.empty(); setIcon(flip, split.direction === "horizontal" ? "columns-2" : "rows-2"); p.app.workspace.trigger("resize"); }); }
    add(top, "x", "Close this side", () => { const side = l.parent; for (const x of p.rootLeaves()) if (x.parent === side) x.detach(); });
    add(bar, "file", "Choose another page", () => { const all = p.app.vault.getFiles().filter((f) => f !== file && !p.store.hid(f.path) && p.store.kind(f)).sort((a, b) => b.stat.mtime - a.stat.mtime); new Pick(p.app, all, (f) => p.store.name(f), "Which page goes beside it?", (f) => void l.openFile(p.store.twinOf(f) ?? f)).open(); });
    const typed = (x: View) => x instanceof MarkdownView && !!x.file && !p.store.bookOf(x.file);
    add(bar, "link", "Link the two pages", () => {
      const other = (main.view as FileView).file, from = typed(main.view) ? other : typed(v) ? file : null, to = from === file ? other : file;
      if (!from || !to || from === to) { new Notice("One of the two has to be a typed note, so the link has a place."); return; }
      const goal = p.store.bookOf(to) ?? to, link = p.app.fileManager.generateMarkdownLink(goal, from.path);
      void p.store.change(from, (t) => (t.includes(link) ? t : t.trimEnd() + "\n\n" + link + "\n")).then(() => new Notice(`Linked in ${p.store.name(from)}.`));
    });
    bar.createDiv({ cls: "bd-by-space" });
    add(bar, "ellipsis", "More", (e) => { const m = new Menu(); fileOptions(p, m, v, file, l); m.showAtMouseEvent(e); });
    v.containerEl.parentElement!.prepend(el); say();
    return { el, path: file.path, say };
  }

  private button(into: HTMLElement, icon: string, label: string, act: Act, menu = false) {
    const b = into.createEl("button", { cls: "bd-t" + (menu ? " has-menu" : ""), attr: { "aria-label": label } });
    setIcon(b, icon); b.dataset.icon = icon;
    b.onpointerdown = (e) => e.preventDefault(); // keep the words that are selected
    b.onclick = act;
    return b;
  }

  private draw(v: FileView, kind: Kind, file: TFile): Bars {
    const p = this.plugin, els: HTMLElement[] = [], pages = () => this.pages(v, kind);
    const side = (this.side = new Beside(p, v, p.store.bookOf(file) ?? file, kind, pages, () => { for (const [b, on] of this.flags.get(v) ?? []) { const o = on(); if (b.hasClass("is-on") !== o) { b.toggleClass("is-on", o); b.setAttribute("aria-pressed", String(o)); } } }));
    this.flags.set(v, []);
    let stop = () => {};
    v.containerEl.addClass("bd-has-foot");
    v.containerEl.addClass(kind === "notebook" ? "bd-has-ink" : "bd-has-tools");
    const col = v.containerEl.createDiv({ cls: "bd-tools", attr: { role: "toolbar", "aria-label": "Tools", "aria-orientation": "vertical" } });
    els.push(col); this.cols.set(v, col);
    col.addEventListener("click", (e) => side.press((e.target as HTMLElement).closest("button")?.getAttribute("aria-label") ?? "", e), true);
    if (kind === "notebook") stop = this.ink(col, v, file);
    else if (kind === "pdf") this.pdf(col, v, file);
    else if (kind === "board") stop = this.board(col, v, file);
    else this.note(col, v as MarkdownView, file);
    this.chosen(col, v, kind);
    const foot = this.foot(v, kind, file);
    els.push(foot.el);
    foot.update();
    let room = ""; const squeeze = () => { const now = col.clientHeight + [...col.querySelectorAll(".bd-t.is-on")].map((b) => b.getAttribute("aria-label")).join(); if (now !== room) { room = now; fit(col); } }; squeeze();
    const { drawer, voice } = this;
    this.drawer = null; this.voice = null;
    return { side, kind, path: file.path, els, update: () => { foot.update(); drawer?.mark(); squeeze(); }, stop: () => { stop(); this.tidy.get(v)?.forEach((f) => f()); this.tidy.delete(v); this.flags.delete(v); side.drop(); if (drawer?.el) drawer.close(); void voice; } };
  }

  /** The tools of the last page, for the sheet that chooses them, and the rows under More. */
  private known: { here: Known[]; more: Known[]; kind: string } | null = null; private under = new Map<View, () => Row[]>();
  /** Draws every column anew. */
  again() { for (const v of [...this.on.keys()]) this.drop(v); this.sync(); }
  choose() { if (!this.known) { new Notice("Open a notebook, PDF or note first. Then its tools can be chosen."); return; } new ChooseTools(this.plugin, "page", this.known.here, this.known.more, this.known.kind).open(); }
  private chosen(col: HTMLElement, v: View, kind: string) {
    const p = this.plugin, s = stripOf(p, kind), here: Known[] = [], fixed = ["Back to Desk"], low = col.querySelector<HTMLElement>(":scope > .bd-tools-low"), all = [...col.querySelectorAll<HTMLElement>("button.bd-t:not(.bd-paper-tool)")], by = new Map<string, HTMLElement[]>(); let foot = false;
    for (const b of all) { const name = b.getAttribute("aria-label") ?? ""; if (!name || fixed.includes(name)) continue; if (!foot && low?.contains(b)) { foot = true; here.push({ icon: "", name: FOOT }); } by.set(name, [...(by.get(name) ?? []), b]); if (!here.some((k) => k.name === name)) here.push({ icon: b.dataset.icon ?? "", name }); if (s.off.includes(name) && name !== "More") b.addClass("bd-off"); }
    const rows = this.under.get(v), at = all.find((b) => b.getAttribute("aria-label") === "More"), more: Known[] = [];
    if (rows) for (const [icon, name] of rows()) if (icon !== "link" && icon !== "circle" && icon !== "circle-check" && !["Choose tools", "This file"].includes(name) && !here.some((k) => k.name === name)) more.push({ icon, name });
    const put = (b: HTMLElement, key: string) => { if (at) at.before(b); else if (low) low.before(b); by.set(key, [b]); };
    if (rows) for (const k of more) if (s.on.includes(k.name)) put(this.button(col, k.icon, k.name, () => rows().find((r) => r[1] === k.name)?.[2]()), k.name);
    for (const id of s.on) if (id.includes(":")) { const k = toolNamed(p, id); if (k && !by.has(k.name)) put(this.button(col, k.icon, k.name, () => { p.app.workspace.setActiveLeaf((v as any).leaf, { focus: true }); runTool(p, id); }), id); }
    if (s.order.length && low) {
      const now = [...here.map((k) => k.name)], i = now.indexOf(FOOT), m = now.indexOf("More"), extra = [...by.keys()].filter((n) => !now.includes(n)); now.splice(m >= 0 ? m : i < 0 ? now.length : i, 0, ...extra); let down = false; for (const n of inOrder(now, s.order)) { if (n === FOOT) { down = true; continue; } for (const b of by.get(n) ?? []) if (b.parentElement === col || b.parentElement === low) { if (down) low.append(b); else low.before(b); } } }
    low?.toggleClass("bd-off", ![...low.children].some((b) => !b.hasClass("bd-off")));
    col.addEventListener("contextmenu", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("button.bd-t"), name = b?.getAttribute("aria-label") ?? ""; if (!b || (e as PointerEvent).pointerType === "touch" || (e as PointerEvent).pointerType === "pen") return; e.preventDefault(); const m = new Menu(); if (name && name !== "More" && !fixed.includes(name)) m.addItem((i) => i.setTitle(`Hide ${name}`).setIcon("eye-off").onClick(() => { const id = s.on.find((x) => x === name || (x.includes(":") && toolNamed(p, x)?.name === name)), c = id ? { on: s.on.filter((x) => x !== id) } : { off: [...s.off, name] }; void p.set(keep(p, kind, { ...stripOf(p, kind), ...c }), false).then(() => this.again()); })); m.addItem((i) => i.setTitle("Choose tools").setIcon("sliders-horizontal").onClick(() => this.choose())); m.showAtMouseEvent(e); });
    this.known = { here, more, kind };
  }
  private flipFoot() { void this.plugin.set({ foot: !this.plugin.settings.foot }, false).then(() => document.body.toggleClass("bd-nofoot", !this.plugin.settings.foot)); }
  // ---- pages side by side, side notes, footnotes ----
  /** Puts a page to the right of this one. */
  private async beside(v: FileView, file: TFile, edit = false) {
    const leaf = this.plugin.app.workspace.createLeafBySplit(v.leaf, "vertical");
    await leaf.openFile(file, edit ? { active: true, state: { mode: "source" } } : { active: true });
    return leaf;
  }
  /** Room to write beside or below the notebook's page: FineNotes' own margin card. Nothing changes until a side is tapped there. */
  private margin(v: FileView) {
    const view = v as any, b = this.cols.get(v)?.querySelector<HTMLElement>('[aria-label="Page margin"]');
    if (!view.openMarginPopover || !b) { new Notice("Margins are not in this version of FineNotes."); return; }
    view.openMarginPopover(view.surface?.currentPage ?? 0, seen(b));
  }
  /** Side notes stand in the room at the right of a wide page. On a narrow one they stay in the text. */
  room(v: MarkdownView) {
    const file = v.file; if (!file) return;
    const notes = /^> ?\[!side\]/m.test(v.data ?? ""), wide = v.contentEl.clientWidth >= 640;
    v.containerEl.toggleClass("bd-room", wide && (notes || this.plugin.settings.margins.includes(file.path)));
    v.containerEl.toggleClass("bd-room-line", this.plugin.settings.margins.includes(file.path));
  }
  /** Before the lines it belongs to, so that it stands level with them. */
  private sideNote(v: MarkdownView, text: string) {
    const e = v.editor; let n = e.getCursor().line;
    while (n > 0 && e.getLine(n - 1).trim() && e.getLine(n).trim()) n--;
    const gap = n > 0 && e.getLine(n - 1).trim() ? "\n" : "", body = text.split("\n").map((l) => "> " + l).join("\n");
    e.replaceRange(`${gap}> [!side]\n${body}\n\n`, { line: n, ch: 0 });
    e.setCursor({ line: n + (gap ? 1 : 0) + text.split("\n").length, ch: 2 + text.split("\n").pop()!.length });
    this.room(v);
  }

  /** A small card beside a button. The same button, the cross, or a tap on the page puts it away. */
  private open(b: HTMLElement, title: string, fill: (body: HTMLElement, close: () => void) => void, plain = false) {
    const same = this.card?.dataset.of === title;
    this.card?.remove(); this.card = null;
    if (same) return;
    const col = b.closest<HTMLElement>(".bd-tools")!, host = col.parentElement!;
    const card = (this.card = host.createDiv({ cls: "bd-card" + (plain ? " is-plain" : ""), attr: { role: "dialog", "aria-label": title } }));
    card.dataset.of = title; card.dataset.ignoreSwipe = "true";
    const close = () => { card.remove(); if (this.card === card) this.card = null; document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", key, true); };
    const away = (e: Event) => { const t = e.target as HTMLElement; if (!card.isConnected) close(); else if (!card.contains(t) && !col.contains(t) && !t.closest(".bd-keys")) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); b.focus(); } };
    document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", key, true);
    if (!plain) {
      const head = card.createDiv({ cls: "bd-card-head" }); head.createSpan({ text: title });
      const x = head.createEl("button", { attr: { "aria-label": "Close" } }); setIcon(x, "x"); x.onclick = close;
    }
    fill(card.createDiv({ cls: "bd-card-body" }), close);
    const top = seen(b).getBoundingClientRect().top - host.getBoundingClientRect().top;
    card.style.top = Math.max(0, Math.min(top, host.clientHeight - card.offsetHeight - 8)) + "px";
  }
  /** The head of a submenu, and one line of it. */
  private top(body: HTMLElement, title: string, under = "") { const h = body.createDiv({ cls: "bd-sub-top" + (under ? " is-tall" : "") }); h.createDiv({ text: title }); if (under) h.createDiv({ cls: "bd-sub-under", text: under }); }
  private line(body: HTMLElement, icon: string, name: string, on: boolean, act: () => void) {
    const r = body.createEl("button", { cls: "bd-card-row" + (on ? " is-on" : ""), attr: { "aria-label": name } }), i = r.createSpan(); if (icon) setIcon(i, icon); else i.remove();
    r.createSpan({ text: name }); r.onpointerdown = (e) => e.preventDefault(); r.onclick = act; return i;
  }
  private rows(col: HTMLElement, icon: string, title: string, rows: () => Row[]) {
    const b = this.button(col, icon, title, () => this.open(b, title, (body, close) => {
      const v = [...this.on.keys()].find((x) => this.cols.get(x)?.contains(b)) as FileView | undefined, f = v?.file, kind = v && Column.kind(v), at = kind === "notebook" || kind === "pdf" ? this.pages(v!, kind) : null;
      if (title === "More" && f) this.top(body, this.plugin.store.name(f), at?.of ? `Page ${at.at} of ${at.of}` : ""); else this.top(body, title);
      for (const [i, name, act, on] of rows()) this.line(body, i, name, !!on, () => { close(); act(); });
    }, true), true);
    return b;
  }

  /** Side notes, footnotes, side paper. */
  private beside3(col: HTMLElement, v: FileView, book: boolean) {
    const side = this.side, flags = this.flags.get(v)!;
    for (const [icon, label, what] of [["bd-notes-side", "Side notes", "S"], ["bd-notes-low", "Footnotes", "F"], ["columns-2", "Side paper", "paper"]] as [string, string, "S" | "F" | "paper"][]) if (book || what !== "paper")
      flags.push([this.button(col, icon, label, () => side.flip(what)), () => side.open[what]]);
    // Side paper is written on with the same tools; where the page has no pen of its own, it stands here while the paper is open.
    if (col.querySelector('[aria-label="Eraser"]') || !byHand()) return;
    for (const [icon, label] of [["bd-nib", "Pen"], ["eraser", "Eraser"]]) { const b = this.button(col, icon, label, () => {}); b.addClass("bd-paper-tool"); }
  }
  private mic(col: HTMLElement, v: FileView) {
    const side = this.side, flags = this.flags.get(v)!; let box: VoiceBox | null = null, at = 0;
    const done = () => { box = null; b.removeClass("is-on"); };
    const b = this.button(col, "mic", "Voice note", () => { if (box) { box.close(); return; } box = new VoiceBox(this.plugin, v.containerEl, () => side.voices(), (path) => side.voice(path), done, { get: (path) => side.words(path), set: (path, t) => side.spoken(path, t) }, { count: () => side.allVoices(), open: () => { const f = v.file; if (f) new RecordingsSheet(this.plugin, f, (n) => this.pages(v, v.getViewType() === "pdf" ? "pdf" : "notebook").go(n)).open(); } }, v instanceof PenView ? { begin: () => { at = v.pageNow - 1; v.things.recording = true; }, end: () => { v.things.recording = false; }, made: (path, from, len) => v.things.recorded(path, from, len, Math.min(at, v.pageCount - 1)), play: (path, a) => v.things.follows(path, a), quiet: () => v.things.silent() } : undefined); b.addClass("is-on"); });
    flags.push([b, () => { b.toggleClass("has-voice", side.allVoices() > 0); return !!box; }]); this.onDrop(v, () => box?.close());
  }
  private lit(v: View) { for (const [b, on] of this.flags.get(v) ?? []) b.toggleClass("is-on", on()); }
  private onDrop(v: View, f: () => void) { const l = this.tidy.get(v) ?? []; l.push(f); this.tidy.set(v, l); }
  private cropper(col: HTMLElement, v: FileView, file: TFile, area: string) {
    const side = this.side; let stop: (() => void) | null = null;
    const b = this.button(col, "scan", "Look up a part of the page", () => {
      if (stop) { stop(); return; }
      b.addClass("is-on");
      const at = () => v.containerEl.querySelector(area)?.getBoundingClientRect() ?? v.contentEl.getBoundingClientRect();
      stop = crop(v, at, (box) => { stop = null; b.removeClass("is-on"); if (box) lookUp(this.plugin, v.containerEl, this.plugin.store.name(file) + ", page " + this.pages(v, Column.kind(v)!).at, take(v.contentEl, box), (t) => void side.add("S", t)); });
    });
    this.onDrop(v, () => stop?.());
  }
  /** Tap a word, or drag across text. */
  /** Select the printed words while writing on a PDF. */
  private pick(col: HTMLElement, v: FileView, file: TFile) {
    let on: PageWords | null = null, strip: HTMLElement | null = null;
    const end = () => { const w = on; on = null; w?.close(); strip?.remove(); strip = null; b.removeClass("is-on"); v.containerEl.removeClass("bd-selecting"); };
    const go = (first: number[] | null) => {
      if (on) { end(); return; }
      const s = (v as any).surface, bg = s?.document?.pages?.[s.currentPage]?.backdrop, book = (bg?.kind === "pdf" ? this.plugin.app.vault.getFileByPath(bg.path) : null) ?? this.plugin.store.bookOf(file);
      if (!book) { new Notice("This page has no printed words."); return; }
      b.addClass("is-on"); v.containerEl.addClass("bd-selecting"); on = new PageWords(this.plugin, v, book, end, first);
      strip = v.containerEl.createDiv({ cls: "bd-strip-say" }); strip.createSpan({ text: Platform.isMobile ? "Tap a word, or draw across words with the Pencil." : "Click a word or drag across text." });
      strip.createEl("button", { text: "Done" }).onclick = end;
    };
    const b = this.button(col, "bd-letter", "Select text", () => go(null));
    this.picks.set(v, go);
    this.onDrop(v, () => { end(); this.picks.delete(v); });
  }
  private picks = new Map<View, (first: number[] | null) => void>();
  /** Words held with the pen get the same tools as in "Select text", in FineNotes' own bar. */
  private wordTools(v: FileView, file: TFile) {
    const s = (v as any).surface, p = this.plugin; if (typeof s?.textPressActions !== "function" || Object.prototype.hasOwnProperty.call(s, "textPressActions")) return;
    const real = s.textPressActions;
    s.textPressActions = (e: any) => {
      const theirs: any[] = real.call(s, e); const pick = e?.text?.pick, text = String(pick?.text ?? "").trim();
      try {
        const box = s.boxForPage(e.pageId), rows: any[] = pick?.rects ?? [], go = this.picks.get(v); if (!text || !box || !rows.length || !go) return theirs;
        const at = (x: number, y: number) => s.toClient({ x: box.x + x, y: box.y + y }), side = p.column.besideOf(v), one = text.split(/\s+/).length <= 3, name = p.store.name(file), src = "From [[" + file.path + "|" + name + "]]";
        const mine = (id: string, icon: string, label: string, run: () => void) => ({ id: "bd-" + id, icon, label, group: "press", bar: true, menu: "none", run: () => { s.clearSelection(); run(); } });
        const a = rows[0], z = rows[rows.length - 1];
        const from = theirs.map((t) => (t.id === "translate" ? { ...t, showLabel: false } : t)), bar = from.filter((t) => t.bar && t.id !== "ask-ai"), rest = from.filter((t) => !t.bar);
        return [
          mine("select", "bd-letter", "Select text", () => { go([(a.x + 1) / box.width, (a.y + a.h / 2) / box.height, (z.x + z.w - 1) / box.width, (z.y + z.h / 2) / box.height]); }), ...bar,
          mine("ask", "sparkles", "AI search", () => p.asker.show(text, name)),
          mine("dictionary", "book", "Dictionary", () => void p.dictionary.show(one ? text : text.split(/\s+/)[0], name)),
          ...(side ? [mine("side", "bd-notes-side", "Side note", () => { const r = side.pageBox(), c = at(z.x + z.w / 2, z.y + z.h / 2); void side.add("S", text, r ? [(c.x - r.x) / r.width, (c.y - r.y) / r.height] : null); })] : []),
          ...(one ? [mine("word", "book-plus", "Save vocabulary", () => void p.dictionary.keepWord(text, name).catch((x) => new Notice((x as Error).message)))] : []),
          mine("task", "list-checks", "Task", () => void p.store.task(text.split("\n")[0].slice(0, 120), null, p.store.homeOf(file), { from: file, body: src + "\n" }).then(() => new Notice("Added to Tasks, with a link back."))),
          mine("web", "globe", "Google", () => p.search(text.slice(0, 200))), ...rest,
        ];
      } catch (x) { console.warn("Base Desk: tools for held words", x); return theirs; }
    };
  }
  /** Layers of the page in front. FineNotes offers them on boards only, but keeps and draws them on every page. */
  private layers(v: FileView, at: HTMLElement) {
    const h = (v as any).layersHost, s = (v as any).surface; if (!h?.toggle || !s?.boardLayers) { new Notice("Layers are not available here."); return; }
    h.board = () => { const s = (v as any).surface; return s?.document?.pages?.[s.currentPage] ?? null; };
    h.toggle(at);
    const el = h.panel?.el as HTMLElement | undefined, col = at.closest(".bd-tools")?.getBoundingClientRect(); // beside the column, not over it
    if (el?.isConnected && col) el.setCssStyles({ left: Math.min(col.right + 6, window.innerWidth - el.offsetWidth - 6) + "px", right: "auto" });
  }
  private selecting(col: HTMLElement, v: FileView) {
    let strip: HTMLElement | null = null;
    const sel = this.plugin.select, host = () => v.contentEl.querySelector<HTMLElement>(".pdfViewer, .pdf-viewer") ?? v.contentEl;
    const word = (e: MouseEvent, touch = false) => {
      if (window.getSelection()?.toString().trim() || !(e.target as HTMLElement).closest(".textLayer")) return;
      const r = document.caretRangeFromPoint(e.clientX, e.clientY), n = r?.startContainer; if (!r || n?.nodeType !== 3) return;
      const t = n.textContent!, ok = /[\p{L}\p{N}'’-]/u; let a = r.startOffset, z = a;
      while (a > 0 && ok.test(t[a - 1])) a--; while (z < t.length && ok.test(t[z])) z++;
      if (a === z) return; r.setStart(n, a); r.setEnd(n, z); if (touch) { sel.hold(r, host()); return; } const s = window.getSelection()!; s.removeAllRanges(); s.addRange(r);
    };
    // A finger or the Pencil draws across the words; two fingers still move the page.
    let from: { id: number; x: number; y: number; at: Range | null; went: boolean } | null = null;
    const still = (e: TouchEvent) => { if (e.touches.length === 1 && e.cancelable && (e.target as HTMLElement).closest(".textLayer")) e.preventDefault(); };
    const down = (e: PointerEvent) => { if (e.pointerType === "mouse" || !(e.target as HTMLElement).closest(".textLayer")) return; from = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: caretAt(e.clientX, e.clientY, host()), went: false } : null; };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id || (!from.went && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 7)) return;
      from.went = true; const c = caretAt(e.clientX, e.clientY, host(), sel.held?.el); if (!from.at) from.at = c; if (!from.at || !c) return;
      const r = between(from.at, c); if (r.toString().trim()) sel.hold(r, host(), false);
    };
    const up = (e: PointerEvent) => { const f = from; if (!f || e.pointerId !== f.id) return; from = null; if (!f.went && e.type === "pointerup") word(e, true); else if (sel.held) sel.hold(sel.held.range, sel.held.host); };
    const click = (e: MouseEvent) => { if ((e as PointerEvent).pointerType !== "touch" && (e as PointerEvent).pointerType !== "pen") word(e); };
    const hear = (on: boolean) => {
      const c = v.contentEl, k = on ? "addEventListener" : "removeEventListener";
      c[k]("click", click as EventListener); c[k]("pointerdown", down as EventListener); c[k]("pointermove", move as EventListener); c[k]("pointerup", up as EventListener); c[k]("pointercancel", up as EventListener);
      if (on) c.addEventListener("touchstart", still, { passive: false }); else c.removeEventListener("touchstart", still);
    };
    const end = () => { strip?.remove(); strip = null; b.removeClass("is-on"); v.containerEl.removeClass("bd-selecting"); hear(false); sel.free(); };
    const b = this.button(col, "bd-letter", "Select text", () => {
      if (strip) { end(); return; }
      b.addClass("is-on"); v.containerEl.addClass("bd-selecting"); hear(true);
      strip = v.containerEl.createDiv({ cls: "bd-strip-say" }); strip.createSpan({ text: "Tap a word or drag across text." });
      strip.createEl("button", { text: "Done" }).onclick = () => { window.getSelection()?.removeAllRanges(); end(); };
    });
    this.onDrop(v, end);
  }
  private tags(col: HTMLElement, v: FileView, file: TFile) {
    const p = this.plugin;
    this.rows(col, "tag", "Tags, project and tasks", () => [...this.jobs(file), ["briefcase", "Project", () => p.eachDesk((d) => d.chooseProject(file))], ["tag", "Add a tag", () => new Ask(p.app, "Add a tag", "exam, lecture 3 …", "Add", (t) => p.store.props(file, (fm) => { const now = Array.isArray(fm.tags) ? fm.tags : fm.tags ? [fm.tags] : []; fm.tags = [...new Set([...now, ...t.split(",").map((x) => x.trim().replace(/^#/, "").replace(/\s+/g, "-")).filter(Boolean)])]; }), "", false, { at: file }).open()],
      ...[p.store.fm(file).tags ?? []].flat().map((t: string) => ["x", "Remove " + t, () => void p.store.props(file, (fm) => { fm.tags = [fm.tags].flat().filter((x: string) => x !== t); })] as Row)]);
  }
  /** The tasks this page belongs to. */
  private jobs(file: TFile): Row[] {
    const p = this.plugin; file = p.store.bookOf(file) ?? file;
    return [["circle-check", "Link to a task", () => p.linkToTask(file)], ["plus", "New task about this page", () => p.taskFor(file)],
      ...p.store.tasksOf(file).filter((t) => t.line === null).slice(0, 8).map((t) => [t.done ? "circle-check" : "circle", t.title, () => new TaskSheet(p, t.file).open()] as Row)];
  }
  /** Rows that were buttons of their own; needed less often. */
  private room4(v: FileView, contents: [string, () => void]): Row[] {
    return [["panel-left", contents[0], contents[1]], ["copy-plus", "Open another page beside it", () => { const all = this.plugin.app.vault.getFiles().filter((f) => f !== v.file && !this.plugin.store.hid(f.path) && this.plugin.store.kind(f)).sort((a, b) => b.stat.mtime - a.stat.mtime); new Pick(this.plugin.app, all, (f) => this.plugin.store.name(f), "Which page goes beside it?", (f) => void this.beside(v, f)).open(); }],
      ["maximize", "Full screen", () => document.body.toggleClass("bd-full", !document.body.hasClass("bd-full")), document.body.hasClass("bd-full")], ["panel-bottom-close", "Name and page bar", () => this.flipFoot(), this.plugin.settings.foot]];
  }
  /** What the column does not show, for the top of More. Its card opens by More. */
  private tucked(v: View): Row[] {
    return [...(this.cols.get(v)?.querySelectorAll<HTMLButtonElement>("button.bd-t.bd-off, button.bd-t.bd-over") ?? [])].filter((b) => !b.disabled && !b.hasClass("bd-paper-tool")).map((b) => [b.dataset.icon!, b.getAttribute("aria-label")!, () => {
      b.click();
    }, b.hasClass("is-on")] as Row);
  }
  /** Where the pen is put away, a finger or mouse must not find it in hand. */
  private noPen() { return stripOf(this.plugin, "notebook").off.includes("Pen"); }
  /** Views where the pen was asked for by name. */
  private asked = new WeakSet<View>();
  /** The file each view has had its first tool for: drawn anew, a column leaves the tool in hand. */
  private started = new WeakMap<View, TFile>();
  private first(v: View, file: TFile) { if (this.started.get(v) === file) return false; this.started.set(v, file); return !this.asked.delete(v) && this.noPen(); }
  /** Everything that is not needed at every moment. */
  private more(col: HTMLElement, v: FileView, file: TFile, own: () => Row[], find?: () => void) {
    const p = this.plugin, words = () => p.select.words();
    const list = (): Row[] => {
      const w = words();
      return [
        ...this.tucked(v),
        ["search", "Find", find ?? (() => { p.app.workspace.setActiveLeaf(v.leaf, { focus: true }); (p.app as any).commands.executeCommandById("editor:open-search"); })],
        ["book-a", "Dictionary", () => void p.dictionary.show(w.split(/\s+/).length <= 3 ? w : "", p.store.name(file))],
        // A notebook or drawing would go out as its code.
        ...(["notebook", "board"].includes(p.store.kind(file) ?? "") ? [] : [["share", "Share", () => void this.share(file)] as Row]),
        ...(p.connect.fits(file) ? [["bd-related", "Related from other areas", () => void openRelated(p, file)] as Row] : []),
        ...own(),
        ...p.store.papersOf(p.store.bookOf(file) ?? file).slice(0, 6).map((x) => ["link", p.store.name(x), () => void p.openFile(x)] as Row),
        ...(canRead() ? [["volume-2", "Read aloud", () => void this.words(v, file).then((x) => { if (x) readAloud(p, x.text, x.name); })] as Row] : []),
        ...(isTyped(v) || file.extension === "pdf" ? [["whole-word", "Count the words", () => void this.words(v, file).then((x) => { if (x) countWords(x.text, p.select.words() ? "In what you selected" : x.name); })] as Row] : []),
        ...(file.extension === "pdf" || v instanceof PenView ? [["images", "Copy this page as a picture", () => void copyPicture(v, v instanceof PenView ? v.pageNow : this.pages(v, "pdf").at).catch((e) => new Notice((e as Error).message + "."))] as Row] : []),
        ...(awake.can() ? [["lamp-desk", "Keep the screen on", () => void awake.flip(), awake.on] as Row] : []),
        ["briefcase", "All tools", () => p.eachDesk((d) => d.toolBox())],
        ["file-cog", "This file", () => { const m = new Menu(), at = b.getBoundingClientRect(); fileOptions(p, m, v, file, v.leaf); m.showAtPosition({ x: p.settings.stripRight ? at.left - 250 : at.right + 6, y: at.top }); }],
        ["sliders-horizontal", "Choose tools", () => this.choose()],
      ] as Row[];
    };
    const b: HTMLElement = this.rows(col, "circle-ellipsis", "More", list); this.under.set(v, list); this.onDrop(v, () => this.under.delete(v));
  }
  /** AI, chat and web, at the foot of the column. */
  private low(col: HTMLElement, v: FileView, file: TFile, own: () => Row[] = () => [], stick?: () => void, tr?: () => void, talk?: () => void) {
    const p = this.plugin, low = col.createDiv({ cls: "bd-tools-low" });
    this.rows(low, "sparkles", "AI", () => [["message-circle-question-mark", "Ask about this page", () => void this.ask(v, file)], ["list-checks", "Quiz me on this page", () => void this.words(v, file).then((w) => { const at = this.pages(v, Column.kind(v)!); return openQuiz(p, p.store.bookOf(file) ?? file, p.store.name(file) + (at.of > 1 ? `, page ${at.at}` : ""), w?.text ?? ""); })], ["languages", "Translate this page", () => void this.words(v, file).then((w) => { if (w) this.plugin.translate.show(w.text.slice(0, 8000)); })], ["pilcrow", "Main points of this page", () => void this.ask(v, file, "Give me the main points of this page, short.")],
      ...(file.extension === "pdf" || v instanceof PenView ? [["layout-grid", "Ask, with the pages I choose", () => new AskPages(p, v, file, v instanceof PenView ? v.pageNow : this.pages(v, "pdf").at).open()] as Row] : []), ["graduation-cap", "Explain it simply", () => void this.ask(v, file, "Explain this page in simple words.")], ...own()]);
    this.button(low, "messages-square", "Chat", talk ?? (() => void p.openChat()));
    this.button(low, "languages", "Translate", tr ?? (() => p.translate.show(p.select.words())));
    this.button(low, "calculator", "Calculator", () => p.calculator());
    this.button(low, "sticky-note", "Sticky note", stick ?? (() => p.sticky(file)));
    this.button(low, "globe", "Web", () => p.web());
  }

  /** A drawing: Excalidraw's own bar is hidden and these work its tools. Its panel of styles stays, in black and white. */
  private board(col: HTMLElement, v: FileView, file: TFile): () => void {
    const p = this.plugin, api = () => (v as any).excalidrawAPI, app = p.app as any, tools: [HTMLElement, string[]][] = [];
    const hit = (sel: string) => () => v.contentEl.querySelector<HTMLElement>(sel)?.click();
    const cmd = (id: string) => () => { app.workspace.setActiveLeaf(v.leaf, { focus: true }); if (!app.commands.executeCommandById(EXCAL + ":" + id)) new Notice("Tap the drawing first, then try again."); };
    const use = (type: string) => () => { api()?.setActiveTool({ type }); lit(); };
    const tool = (icon: string, label: string, type: string) => { const b = this.button(col, icon, label, use(type)); tools.push([b, [type]]); };
    this.button(col, "chevron-left", "Back to Desk", () => void p.openDesk());
    if (byHand()) { tool("bd-nib", "Pen", "freedraw"); tool("eraser", "Eraser", "eraser"); }
    tool("mouse-pointer-2", "Select", "selection"); tool("lasso", "Lasso", "lasso"); tool("hand", "Move the page", "hand"); tool("case-sensitive", "Text", "text");
    tools.push([this.rows(col, "shapes", "Shapes", () => [["square", "Rectangle", use("rectangle")], ["diamond", "Diamond", use("diamond")], ["circle", "Ellipse", use("ellipse")], ["minus", "Line", use("line")]]), ["rectangle", "diamond", "ellipse", "line"]]);
    tool("move-up-right", "Arrow", "arrow");
    this.button(col, "undo-2", "Undo", hit('[data-testid="button-undo"]')); this.button(col, "redo-2", "Redo", hit('[data-testid="button-redo"]'));
    this.rows(col, "square-plus", "Add", () => [["image", "Picture", use("image")], ["sticky-note", "Sticky note", use("stickynote")], ["frame", "Frame", use("frame")], ["file-plus", "A file from the vault", cmd("universal-add-file")], ["library", "Shape library", () => api()?.toggleSidebar({ name: "default", tab: "library" })]]);
    this.rows(col, "scan-search", "View", () => [["maximize", "Show everything", () => api()?.zoomToFit?.()], ["grid-3x3", "Grid", () => { const s = api()?.getAppState(); api()?.updateScene({ appState: { gridModeEnabled: !s?.gridModeEnabled } }); }, !!api()?.getAppState()?.gridModeEnabled], ["map", "Small map", hit('[data-testid="button-minimap"]')]]);
    this.tags(col, v, file);
    this.more(col, v, file, () => [["scroll-text", "Drawing scripts", cmd("scriptengine-store")], ["menu", "Excalidraw's own menu", hit('[data-testid="main-menu-trigger"]')], ...(byHand() ? [] : [["bd-nib", "Draw freely", use("freedraw")], ["eraser", "Eraser", use("eraser")]] as Row[]), ["maximize", "Full screen", () => document.body.toggleClass("bd-full", !document.body.hasClass("bd-full")), document.body.hasClass("bd-full")]], () => cmd("search-text")());
    this.low(col, v, file, () => [], use("stickynote"));
    const lit = () => { const now = api()?.getAppState()?.activeTool?.type; for (const [b, t] of tools) { const on = t.includes(now); b.toggleClass("is-on", on); b.setAttribute("aria-pressed", String(on)); } };
    const watch = window.setInterval(lit, 400); lit();
    return () => window.clearInterval(watch);
  }

  /** A notebook: FineNotes' own bar stays underneath, unseen, and these press its buttons, so its menus open in the right place. */
  /** The tools of our own pen. */
  private own(col: HTMLElement, v: PenView, file: TFile): () => void {
    const p = this.plugin, book = p.store.bookOf(file), marks: [HTMLButtonElement, Tool[]][] = [];
    this.button(col, "chevron-left", "Back to Desk", () => void p.openDesk());
    const tool = (icon: string, label: string, t: Tool, card = "") => { const b = this.button(col, icon, label, () => { this.card?.remove(); this.card = null; const had = marks.find((m) => m[0] === b)![1].includes(v.tool); if (!had) v.take(t); else if (card) v.card(card, b); }, !!card); marks.push([b, t === "eraser" ? ["eraser", "part"] : [t]]); };
    tool("bd-nib", "Pen", "pen", "pen"); tool("highlighter", "Highlighter", "marker", "marker"); tool("eraser", "Eraser", "eraser", "eraser"); tool("lasso", "Lasso", "lasso", "lasso"); tool("case-sensitive", "Text box", "text"); tool("shapes", "Shapes", "shape", "shape"); if (book) { this.cropper(col, v, file, ".bp-paper"); tool("hand", "Move the page", "hand"); }
    const undo = this.button(col, "undo-2", "Undo", () => v.back()), redo = this.button(col, "redo-2", "Redo", () => v.again());
    const card = (icon: string, label: string, key: string) => { const b = this.button(col, icon, label, () => v.card(key, b), true); return b; };
    card("square-plus", "Add", "add"); this.flags.get(v)!.push([this.button(col, "layout-grid", "Pages", () => v.things.strip()), () => v.things.stripOpen]);
    this.beside3(col, v, !!book); this.button(col, "panel-right-dashed", "Page margin", () => v.things.margin("side"));
    const at = () => col.querySelector<HTMLElement>('[aria-label="More"]') ?? col;
    this.more(col, v, file, () => [...this.room4(v, ["All pages, large", () => v.things.strip(true)]), ["layers", "Layers", () => v.card("layers", at())], ["notebook-text", "Paper", () => v.card("paper", at())], ["pointer", "Finger draws", () => v.flipFinger(), v.fingers], ...v.things.rows().filter((r) => r[0] !== "Find").map(([n, i, f]) => [i, n, f] as Row)], () => v.things.find());
    if (book) this.pick(col, v, file);
    if (book) this.rows(col, "bd-fit", "Page size", () => [["", "Fit width", () => v.fit(1)], ["", "Whole page", () => v.fit(0)], ["", "150%", () => v.fit(1.5)], ["", "200%", () => v.fit(2)]]); else this.rows(col, "tag", "Project and tasks", () => [...this.jobs(file), ["briefcase", "Project", () => p.eachDesk((d) => d.chooseProject(file))], ["tag", "Add a tag", () => new Ask(p.app, "Add a tag", "exam, lecture 3 …", "Add", (t) => { v.set = { ...v.set, tags: [...new Set([...(v.set.tags ?? []), ...t.split(",").map((x) => x.trim().replace(/^#/, "").replace(/\s+/g, "-")).filter(Boolean)])] }; v.newLook(); }, "", false, { at: file }).open()],
      ...(v.set.tags ?? []).map((t) => ["x", "Remove " + t, () => { const left = v.set.tags!.filter((x) => x !== t); v.set = { ...v.set, tags: left.length ? left : undefined }; v.newLook(); }] as Row)]);
    this.mic(col, v); this.low(col, v, file, () => [["image", "Ask with a picture of this page", () => void v.things.image(v.pageNow - 1, 1400).then(async (c) => (await p.openChat()).attach({ name: `${p.store.name(file)}, page ${v.pageNow}`, image: c.toDataURL("image/jpeg", 0.85) }))]], () => v.things.note(), () => p.translate.show(""), () => void p.openChat());
    const look = () => { for (const [b, t] of marks) { const on = t.includes(v.tool); if (b.hasClass("is-on") !== on) { b.toggleClass("is-on", on); b.setAttribute("aria-pressed", String(on)); } } const [a, z] = v.can; undo.disabled = !a; redo.disabled = !z; this.lit(v); };
    if (this.first(v, file) && v.tool === "pen") v.take("hand");
    v.onState = look; look(); return () => { v.onState = null; v.shut(); };
  }
  private ink(col: HTMLElement, v: FileView, file: TFile): () => void {
    if (v instanceof PenView) return this.own(col, v, file);
    const p = this.plugin, view = v as any, app = p.app as any;
    const theirs = (item: string) => v.containerEl.querySelector<HTMLButtonElement>(`.goodobsidian-toolbar [data-item="${item}"]`);
    const press = (item: string) => () => theirs(item)?.click();
    const cmd = (id: string) => () => { app.workspace.setActiveLeaf(v.leaf, { focus: true }); app.commands.executeCommandById(id); };
    const tools: [HTMLButtonElement, string][] = [];
    /** Tapped once it is in hand; tapped again its options show, or go. */
    const tool = (icon: string, label: string, item: string) => {
      const b = this.button(col, icon, label, () => {
        if (theirs(item)?.hasClass("is-active")) { v.containerEl.toggleClass("bd-options", !v.containerEl.hasClass("bd-options")); return; }
        v.containerEl.removeClass("bd-options"); press(item)();
      });
      tools.push([b, item]); return b;
    };
    this.button(col, "chevron-left", "Back to Desk", () => void p.openDesk());
    const pen = this.button(col, "bd-nib", "Pen", () => {
      v.containerEl.removeClass("bd-options");
      if (!theirs("pen")?.hasClass("is-active")) { this.card?.remove(); this.card = null; press("pen")(); return; }
      this.open(pen, "Pen", (body, close) => this.pens(body, v, close), true);
    }, true);
    tools.push([pen, "pen"]);
    const stroke = this.button(col, "bd-stroke", "Stroke and colour", () => { if (!theirs("pen")?.hasClass("is-active")) press("pen")(); this.open(stroke, "Stroke and colour", (body, close) => this.strokes(body, v, close), true); }, true);
    tool("eraser", "Eraser", "eraser"); tool("lasso", "Lasso", "select");
    // A book to read gets Look up and the hand; paper of your own gets the writing options.
    const book = !!this.plugin.store.bookOf(file) || (view.surface?.document?.pages ?? []).some((x: any) => x.backdrop?.kind === "pdf");
    if (book) this.cropper(col, v, file, ".goodobsidian-body");
    else this.rows(col, "sliders-horizontal", "Writing options", () => [["ruler", "Ruler", press("ruler")], ["highlighter", "Highlighter", press("highlighter")], ["bandage", "Cover tape", press("tape")], ["hand", "Move the page", press("pan")], ["settings-2", "More for this tool", () => v.containerEl.addClass("bd-options")]]);
    if (book && device()) tool("highlighter", "Highlighter", "highlighter");
    if (book) tool("hand", "Move the page", "pan"); tool("case-sensitive", "Text box", "text");
    const shapes = this.button(col, "shapes", "Shapes", () => { const on = theirs("shape")?.hasClass("is-active") && v.containerEl.hasClass("bd-options"); if (!theirs("shape")?.hasClass("is-active")) press("shape")(); v.containerEl.toggleClass("bd-options", !on); });
    tools.push([shapes, "shape"]);
    tools.push([this.button(col, "undo-2", "Undo", press("undo")), "undo"], [this.button(col, "redo-2", "Redo", press("redo")), "redo"]);
    const at = () => (view.surface?.currentPage ?? 0) as number;
    const page = (ruling: string) => () => {
      const s = view.surface; if (!s) return;
      // FineNotes makes the page as it always does; only its paper is chosen here.
      const real = s.applyCommand;
      s.applyCommand = (c: any) => { if (c?.page) c.page.backdrop = { kind: ruling }; return real.call(s, c); };
      try { view.addPage(at(), true); } finally { if (Object.prototype.hasOwnProperty.call(s, "applyCommand")) delete s.applyCommand; }
    };
    const add: HTMLElement = this.button(col, "square-plus", "Add", () => this.open(add, `Add page after page ${at() + 1}`, (body, close) => {
      const list: Row[] = [["file", "Plain", page("blank")], ["grip", "Dotted", page("dotted")], ["align-justify", "Ruled", page("ruled-wide")], ["grid-3-x-3", "Grid", page("squared")], ["panels-left-bottom", "Cornell", page("cornell")],
        ["image", "Picture", press("image")], ["file-text", "PDF", press("pdf")], ["sticky-note", "Sticky note", press("sticky")]];
      this.top(body, "Add after this page", `Page ${at() + 1} of ${view.surface?.pageCount ?? 1}`);
      for (const [i, name, act] of list) this.line(body, i, name, false, () => { close(); act(); });
    }, true), true);
    const strip = () => view.sidebar;
    this.flags.get(v)!.push([this.button(col, "layout-grid", "Pages", press("thumbnails")), () => !!strip()?.isOpen]);
    this.beside3(col, v, book);
    this.button(col, "panel-right-dashed", "Page margin", () => this.margin(v));
    this.more(col, v, file, () => [...this.room4(v, ["All pages, large", () => { if (!strip()?.isOpen) press("thumbnails")(); window.setTimeout(() => strip()?.setOverview?.(true, true), 60); }]), ["layers", "Layers", () => this.layers(v, col.querySelector<HTMLElement>('[aria-label="More"]') ?? col)], ["circle-dot", "Record while writing", press("record")], ["scan-text", "Writing to text", cmd(FINE + ":transcribe-page")], ["ruler", "Ruler", press("ruler")], ["bandage", "Cover tape", press("tape")], ["sticker", "Stickers", press("sticker")],
      ["scan-line", "Scan paper", cmd(FINE + ":scan-document")], ["file-output", "Export", press("share")], ["settings-2", "Notebook settings", press("settings")]], press("search"));
    if (book) this.pick(col, v, file); else this.tags(col, v, file);
    const zoom = (part: number) => () => {
      const s = view.surface; if (!s) return;
      const n = s.currentPage, box = s.surfaceEl.getBoundingClientRect();
      s.resetView();
      if (part) { const w = s.pageClientRect(n)?.width || s.pageClientRect(0)?.width; if (w) s.applyZoom((s.userZoom * box.width * part) / w, box.left + box.width / 2, box.top); }
      s.goToPage(n);
    };
    if (book) this.rows(col, "bd-fit", "Page size", () => [["", "Fit width", zoom(1)], ["", "Whole page", zoom(0)], ["", "150%", zoom(1.5)], ["", "200%", zoom(2)]]);
    this.mic(col, v);
    this.low(col, v, file, () => [["wand-sparkles", "Ask, with the pages I choose", press("ai")]], press("sticky"), () => p.translate.show(""), () => void p.openChat()); // on paper it is FineNotes' own sticky note

    const look = () => { if (theirs("pen") && this.first(v, file) && theirs("pen")!.hasClass("is-active")) press("pan")(); if (book) this.wordTools(v, file); for (const [b, item] of tools) {
      const t = theirs(item); if (!t) continue;
      const on = t.hasClass("is-active") || t.hasClass("is-on");
      if (b.hasClass("is-on") !== on) { b.toggleClass("is-on", on); b.setAttribute("aria-pressed", String(on)); }
      const off = (item === "undo" || item === "redo") && t.disabled && !this.on.get(v)?.side.inPaper; if (b.disabled !== off) b.disabled = off;
    } };
    look();
    const watch = new MutationObserver(look);
    const bar = v.containerEl.querySelector(".goodobsidian-toolbar");
    if (bar) watch.observe(bar, { attributes: true, subtree: true, childList: true, attributeFilter: ["class", "disabled"] });
    const again = window.setInterval(look, 700); // FineNotes sometimes draws its bar anew
    return () => { watch.disconnect(); window.clearInterval(again); };
  }

  /** The pens, upright as on a paper tablet. Some are one of the engine's five with its own width or gray. */
  private pen = "";
  private pens(body: HTMLElement, v: FileView, close: () => void) {
    const bar = (v as any).toolbar; if (!bar?.applySavedPen) { v.containerEl.addClass("bd-options"); close(); return; }
    const sizes = this.widths(bar), PENS: { id: string; name: string; type: string; size?: number; color?: string }[] = [
      { id: "ball", name: "Ballpoint pen", type: "ball" }, { id: "fine", name: "Fineliner", type: "ball", size: sizes[0], color: "#1a1a1a" }, { id: "marker", name: "Marker", type: "ball", size: sizes[2], color: "#1a1a1a" }, { id: "pencil", name: "Pencil", type: "ball", size: sizes[1], color: "#8e8e93" },
      { id: "fountain", name: "Fountain pen", type: "fountain" }, { id: "brush", name: "Paintbrush", type: "brush" }, { id: "highlighter", name: "Highlighter", type: "highlighter" }, { id: "calligraphy", name: "Calligraphy pen", type: "calligraphy" }];
    const st = bar.state, now = PENS.find((x) => x.id === this.pen && x.type === st.penType) ?? PENS.find((x) => x.type === st.penType) ?? PENS[0];
    for (const x of PENS) this.line(body, "bd-pen-" + x.id, x.name, x === now, () => {
      this.pen = x.id; const keep = bar.state.penInks?.[x.type];
      bar.applySavedPen({ type: x.type, color: x.color ?? keep?.color ?? (x.type === "highlighter" ? "#f5d04a" : "#1a1a1a"), size: x.size ?? keep?.size ?? sizes[1] ?? st.size });
      const face = this.cols.get(v)?.querySelector<HTMLElement>('button[aria-label="Pen"]'), tip = face?.querySelector("svg"); if (tip) { const box = createSpan(); setIcon(box, "bd-pen-" + x.id); if (box.firstChild) tip.replaceWith(box.firstChild); }
      close();
    });
  }
  private widths(bar: any) { return (bar.widthPresets?.() ?? [1.2, 2.4, 4.8]) as number[]; }
  /** Thickness and colour. It stays open, so both can be chosen. */
  private strokes(body: HTMLElement, v: FileView, close: () => void) {
    const bar = (v as any).toolbar; if (!bar?.applySavedPen) { v.containerEl.addClass("bd-options"); close(); return; }
    const sizes = this.widths(bar);
    const draw = () => {
      body.empty(); const st = bar.state, set = (c: object) => { bar.applySavedPen({ type: st.penType, color: st.color, size: st.size, ...c }); draw(); };
      const near = sizes.slice(0, 3).reduce((a, b) => (Math.abs(b - st.size) < Math.abs(a - st.size) ? b : a));
      body.createDiv({ cls: "bd-sub-part", text: "Stroke" });
      ["Thin", "Medium", "Thick"].forEach((name, i) => { const w = sizes[i]; if (w) this.line(body, "circle", name, w === near, () => set({ size: w })).innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 19 19 5" stroke="currentColor" stroke-width="${[1.6, 3.4, 6][i]}" fill="none"/></svg>`; });
      body.createDiv({ cls: "bd-sub-part", text: "Colour" });
      for (const [name, c] of [["Black", "#1a1a1a"], ["Gray", "#8e8e93"], ["Blue", "#1971c2"], ["Red", "#e03131"], ["Yellow", "#f5d04a"]]) { const i = this.line(body, "circle", name, String(st.color).toLowerCase() === c, () => set({ color: c })); i.empty(); i.addClass("bd-dot"); i.style.background = c; }
      this.line(body, "ellipsis", "More", false, () => { close(); v.containerEl.addClass("bd-options"); });
    };
    draw();
  }

  private note(col: HTMLElement, v: MarkdownView, file: TFile) {
    const p = this.plugin, app = p.app as any;
    const edit = async () => {
      app.workspace.setActiveLeaf(v.leaf, { focus: true });
      if (v.getMode() !== "source") await v.setState({ ...v.getState(), mode: "source" }, { history: false });
      v.editor.focus();
    };
    const run = (id: string) => void edit().then(() => app.commands.executeCommandById(id));
    const ed = (icon: string, name: string, id: string): Row => [icon, name, () => run("editor:" + id)];
    const drawing = () => void edit().then(() => {
      if (!app.commands.executeCommandById("obsidian-excalidraw-plugin:excalidraw-autocreate-and-embed-new-tab")) p.make("board", p.store.homeOf(file));
    });
    this.button(col, "chevron-left", "Back to Desk", () => void p.openDesk());
    if (byHand() || p.newPen.on) this.button(col, "bd-nib", "Write by hand here", () => p.newPen.on ? void edit().then(() => p.newPen.sketch(v)) : run(FINE + ":handwrite-here"));
    this.rows(col, "case-sensitive", "Text", () => [ed("heading-1", "Title", "set-heading-1"), ed("heading-2", "Heading", "set-heading-2"), ed("heading-3", "Small heading", "set-heading-3"), ed("pilcrow", "Plain text", "set-heading-0"),
      ed("bold", "Bold", "toggle-bold"), ed("italic", "Italic", "toggle-italics"), ed("highlighter", "Highlight", "toggle-highlight"), ed("strikethrough", "Strike through", "toggle-strikethrough"),
      ed("list", "List", "toggle-bullet-list"), ed("list-ordered", "Numbered list", "toggle-numbered-list"), ed("list-checks", "Checklist", "toggle-checklist-status"), ed("quote", "Quote", "toggle-blockquote")]);
    this.button(col, "shapes", "Drawing with shapes", drawing);
    this.button(col, "undo-2", "Undo", () => v.editor.undo());
    this.button(col, "redo-2", "Redo", () => v.editor.redo());
    const sideByHand = () => new InkPad(p.app, "Side note by hand", async (svg, _, steps) => { const f = await steps.ink(p.store, svg); if (v.file !== file) throw new Error("This note is not open any more. Open it again"); await edit(); this.sideNote(v, `![[${f.path}]]`); return () => v.editor.focus(); }, undefined, { at: file }).open();
    const wide = () => { const m = p.settings.margins; void p.set({ margins: m.includes(file.path) ? m.filter((x) => x !== file.path) : [...m, file.path] }, false).then(() => this.room(v)); };
    this.rows(col, "square-plus", "Add", () => [["bd-notes-side", "Side note", () => void edit().then(() => this.sideNote(v, ""))], ["bd-notes-low", "Footnote", () => run("editor:insert-footnote")], ["pen-line", "Side note by hand", sideByHand], ["panel-right-dashed", "Margin", wide, p.settings.margins.includes(file.path)],
      ed("image", "Picture or file", "attach-file"),       ["sticky-note", "Sticky note", () => void edit().then(() => v.editor.replaceSelection((v.editor.getCursor().ch ? "\n\n" : "") + "> [!note]\n> "))],
      ed("table", "Table", "insert-table"), ed("link", "Link to a page", "insert-wikilink"), ed("sigma", "Formula", "insert-mathblock"), ed("code", "Code", "insert-codeblock"), ed("minus", "Line", "insert-horizontal-rule")]);
    const contents = () => { app.workspace.setActiveLeaf(v.leaf, { focus: true }); p.command("outline:open", "Outline is off in Core plugins."); };
    // Side paper is for reading: only a book brought in as text has it.
    const side = this.side; if (p.store.fm(file).reading) this.flags.get(v)!.push([this.button(col, "columns-2", "Side paper", () => side.flip("paper")), () => side.open.paper]);
    const out = (kind: "xlsx" | "csv") => () => { const t = tablesOf(v.editor.getValue()), name = p.store.name(file); if (kind === "xlsx") giveOut(name + ".xlsx", xlsx(t) as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", p.app); else t.forEach((x, i) => giveOut(name + (t.length > 1 ? ` ${i + 1}` : "") + ".csv", csv(x), "text/csv", p.app)); };
    this.more(col, v, file, () => [...this.room4(v, ["Contents", contents]), ...(tablesOf(v.editor.getValue()).length ? [["table", "Tables to Excel", out("xlsx")], ["table", "Tables to CSV", out("csv")]] as Row[] : [])]);
    this.tags(col, v, file);
    this.button(col, "text-cursor-input", "Read or edit", () => void v.setState({ ...v.getState(), mode: v.getMode() === "source" ? "preview" : "source" }, { history: false }));
    this.rows(col, "a-large-small", "Reading display", () => {
      const now = Number(app.vault.getConfig("baseFontSize") ?? 16);
      return ([["Small", 14], ["Normal", 16], ["Large", 19], ["Very large", 23]] as [string, number][]).map(([n, s]) => ["", n, () => { app.vault.setConfig("baseFontSize", s); app.updateFontSize?.(); }, s === now] as Row);
    });
    this.mic(col, v);
    this.low(col, v, file);
  }

  private pdf(col: HTMLElement, v: FileView, file: TFile) {
    const p = this.plugin, reader = () => (v as any).viewer?.child?.pdfViewer, page = () => reader()?.pdfViewer;
    const go = (item: string) => () => void this.writeOn(v, file, item);
    this.button(col, "chevron-left", "Back to Desk", () => void p.openDesk());
    if (byHand()) { this.button(col, "bd-nib", "Pen", go("pen")); this.button(col, "eraser", "Eraser", go("eraser")); this.button(col, "lasso", "Lasso", go("select")); }
    this.cropper(col, v, file, ".view-content");
    const hand = this.button(col, "hand", "Read", () => {}); hand.addClass("is-on"); hand.setAttribute("aria-pressed", "true");
    this.button(col, "case-sensitive", "Text box", go("text")); this.button(col, "shapes", "Shapes", go("shape"));
    for (const [i, n, w] of [["undo-2", "Undo", "undo"], ["redo-2", "Redo", "redo"]]) { void w; this.button(col, i, n, () => {}).disabled = true; } // writing, and its undo, is in the notebook
    const add = this.rows(col, "square-plus", "Add", () => [["image", "Picture", go("image")], ["sticky-note", "Sticky note", go("sticky")]]);
    const size = (value: string) => () => { const w = page(); if (w) w.currentScaleValue = value; };
    const find = () => { p.app.workspace.setActiveLeaf(v.leaf, { focus: true }); (p.app as any).commands.executeCommandById("editor:open-search"); }, goTo = () => new GoTo(p, this.pages(v, "pdf"), this.marks(v, "pdf", file).list).open();
    const drawer = (this.drawer = new PagesDrawer(v, () => this.pages(v, "pdf"), { find, contents: () => { reader()?.pdfSidebar?.toggle(); }, add: () => add.click(), marks: () => this.marks(v, "pdf", file).list, moved: () => window.setTimeout(size("page-width"), 60),
      menu: (e, n) => { const m = new Menu(), k = this.marks(v, "pdf", file); m.addItem((i) => i.setTitle(k.list.includes(n) ? "Remove bookmark" : "Bookmark").setIcon("bookmark").onClick(() => k.flip(n))); m.addItem((i) => i.setTitle("Copy link to this page").setIcon("link").onClick(() => void navigator.clipboard.writeText(`[[${file.path}#page=${n}|${p.store.name(file)}, page ${n}]]`).then(() => new Notice("Copied.")))); m.showAtMouseEvent(e); } }));
    this.flags.get(v)!.push([this.button(col, "layout-grid", "Pages", () => { drawer.flip(); this.lit(v); }), () => !!drawer.el]);
    this.beside3(col, v, true);
    this.button(col, "panel-right-dashed", "Page margin", () => void this.writeOn(v, file, "pen", "right"));
    this.more(col, v, file, () => [...this.jobs(file), ...(byHand() ? [] : [["bd-nib", "Write by hand", go("pen")] as Row]), ...this.room4(v, ["Go to a page", goTo])], find);
    this.selecting(col, v);
    this.rows(col, "bd-fit", "Page size", () => [["", "Fit width", size("page-width")], ["", "Whole page", size("page-fit")], ["", "150%", size("1.5")], ["", "200%", size("2")], ["mouse-pointer-click", "Tap the edges to turn pages", () => p.app.saveLocalStorage("base-desk-edges", p.app.loadLocalStorage("base-desk-edges") ? null : "on"), !!p.app.loadLocalStorage("base-desk-edges")], ...LIGHTS.map(([k, n]) => [k === "night" ? "moon" : k ? "sunset" : "sun", n, () => setLight(p, k), light(p) === k] as Row)]);
    this.edges(v);
    this.mic(col, v);
    this.low(col, v, file);
  }

  /** A tap at the left or right edge of a PDF turns the page, when that is on. */
  private edges(v: FileView) {
    let x = 0, y = 0;
    const down = (e: PointerEvent) => { x = e.clientX; y = e.clientY; }, tap = (e: MouseEvent) => {
      if (!this.plugin.app.loadLocalStorage("base-desk-edges") || v.containerEl.hasClass("bd-selecting") || Date.now() - this.plugin.select.freed < 700 || this.plugin.select.words() || Math.hypot(e.clientX - x, e.clientY - y) > 9 || (e.target as HTMLElement).closest("a,button,input,textarea,.bd-by,.pdf-toolbar")) return;
      const r = v.contentEl.getBoundingClientRect(), at = (e.clientX - r.left) / r.width, g = this.pages(v, "pdf"), to = at < 0.16 ? g.at - 1 : at > 0.84 ? g.at + 1 : 0; if (to >= 1 && to <= g.of) g.go(to);
    };
    v.contentEl.addEventListener("pointerdown", down); v.contentEl.addEventListener("click", tap);
    this.onDrop(v, () => { v.contentEl.removeEventListener("pointerdown", down); v.contentEl.removeEventListener("click", tap); });
  }
  /** A PDF cannot hold ink, so writing opens its notebook, at the same page with the tool in hand. The PDF stays as it is. */
  /** A PDF that was written on opens with its writing. */
  private plain = "";
  /** The book was renamed or moved on another device: its pages are found again by the book this writing belongs to. */
  async findBook(v: FileView) {
    const book = v.file && this.plugin.store.bookOf(v.file), moves = (this.plugin.engines.get(FINE) as any)?.fileMoves; if (!book || typeof moves?.renamed !== "function") return;
    const look = (): string[] => ((v as any).surface?.doc?.pages ?? []).map((g: any) => g?.backdrop?.path).filter((x: unknown): x is string => typeof x === "string" && /\.pdf$/i.test(x));
    let at = look(); for (let i = 0; i < 60 && !at.length; i++) { await sleep(100); at = look(); } // the pages come a moment after the view
    if (at.includes(book.path)) return;
    const lost = at.find((x: string) => !this.plugin.app.vault.getFileByPath(x)); if (lost) moves.renamed(book, lost);
  }
  private async written(v: FileView, pdf: TFile) {
    if (this.plain === pdf.path) { this.plain = ""; return; }
    if (!(await this.plugin.newPen.inkOf(pdf)) && (!this.plugin.store.twinOf(pdf) || !this.plugin.engines.get(FINE))) return;
    for (let i = 0; i < 20 && !this.pages(v, "pdf").of; i++) await sleep(60); // a link may ask for a page
    if (v.file?.path === pdf.path && v.leaf.view === v) await this.writeOn(v, pdf, "");
  }
  private async writeOn(v: FileView, pdf: TFile, item: string, side?: "right" | "below") {
    const p = this.plugin, fine = p.engines.get(FINE) as any, page = this.pages(v, "pdf").at;
    const ink = await p.newPen.pick(pdf); if (ink?.extension === "basepen" || (p.newPen.on && !p.store.twinOf(pdf))) return this.writeNew(v, pdf, item, page, side);
    let to = p.store.twinOf(pdf); const marked = to ? [] : p.settings.marks[pdf.path] ?? [];
    if (!to) {
      if (!fine?.createNotebookFromPdfBytes) { new Notice("Notebooks could not start. Look in Settings, Base Desk."); return; }
      await p.store.folder(p.store.keptDir());
      to = (await fine.createNotebookFromPdfBytes(pdf.basename, fine.pdfNotebookChoices(), p.store.keptDir(), () => p.app.vault.readBinary(pdf), pdf.path, false, false)) as TFile | null;
      if (!to) return;
      await p.set({ inked: { ...p.settings.inked, [pdf.path]: to.path } }, false);
      await p.store.props(to, (fm) => { fm.book = `[[${pdf.path}]]`; });
      const fresh = to; window.setTimeout(() => void p.dropBlank(fresh, true).catch((e) => console.error("Base Desk: blank writing", e)), 4000);
    }
    await v.leaf.openFile(to, { active: true });
    if (item === "pen") this.asked.add(v.leaf.view);
    for (let i = 0; i < 60; i++) {
      const s = (v.leaf.view as any).surface, b = v.leaf.view.containerEl.querySelector<HTMLElement>(`.goodobsidian-toolbar [data-item="${item || "pen"}"]`);
      if (s?.pageCount >= page && b) {
        s.goToPage(page - 1);
        const at = s.document?.pages; for (const n of marked) if (at?.[n - 1] && !at[n - 1].bookmarked) (v.leaf.view as any).pageAction?.("bookmark", n - 1, v.leaf.view.containerEl);
        if (item && !b.hasClass("is-active")) b.click();
        if (side) { this.sync(); this.margin(v.leaf.view as FileView); }
        return;
      }
      await sleep(100);
    }
  }

  /** The same with the new pen: its ink on this PDF, or a new file for it. */
  private async writeNew(v: FileView, pdf: TFile, item: string, page: number, side?: "right" | "below") {
    const leaf = v.leaf; await this.plugin.newPen.pdf(pdf, (f) => leaf.openFile(f, { active: true }));
    for (let i = 0; i < 60; i++, await sleep(100)) {
      const w = leaf.view as any; if (!(w instanceof PenView) || w.opening || w.pageCount < page) continue;
      w.goTo(page); if (item) w.take(item === "select" ? "lasso" : (item as "pen" | "eraser")); if (side && !w.pages[page - 1].frame) w.things.margin(side === "right" ? "side" : "low"); return;
    }
  }

  private async share(file: TFile) {
    const nav = navigator as any, app = this.plugin.app as any;
    const type = file.extension === "pdf" ? "application/pdf" : "text/plain";
    try {
      const f = new File([await app.vault.readBinary(file)], file.extension === "pdf" ? file.name : file.basename + ".txt", { type });
      if (Platform.isMobile && nav.canShare?.({ files: [f] })) { await nav.share({ files: [f], title: file.basename }); return; }
    } catch (e) { if ((e as Error).name === "AbortError") return; }
    if (app.showInFolder && Platform.isDesktopApp) app.showInFolder(file.path);
    else if (app.openWithDefaultApp) app.openWithDefaultApp(file.path);
  }

  /** The words of the page in front, or what is selected on it. */
  private async words(v: FileView, file: TFile): Promise<{ name: string; text: string } | null> {
    const p = this.plugin;
    let text = p.select.words(), name = p.store.name(file);
    if (!text && v instanceof MarkdownView) text = v.getViewData();
    if (!text && v instanceof PenView) {
      const g = v.pages[v.pageNow - 1], back = g?.pdf ? v.backOf(g) : null; name += ", page " + v.pageNow;
      text = [back ? await back.words(g.pdf!).catch(() => "") : "", ...(g?.items ?? []).map((x) => ("text" in x ? x.text : x.t === "table" ? x.cells.map((r) => r.join(", ")).join("\n") : "")), g?.read ?? ""].filter((x) => x?.trim()).join("\n\n");
      if (!text) { new Notice("No text on this page yet. More, Writing to text reads your handwriting."); return null; }
    }
    if (!text && Column.kind(v) === "notebook") {
      const page = (v as any).surface?.document?.pages?.[(v as any).surface.currentPage];
      const own = (page?.textBoxes ?? []).map((b: any) => b.text ?? "").join("\n"), read: string = (v as any).noteBody ?? "", bg = page?.backdrop;
      let print = "";
      // A book that is written on: its printed words come from the PDF behind the page.
      const book = p.store.bookOf(file) ?? (bg?.kind === "pdf" && bg.path ? p.app.vault.getFileByPath(bg.path) : null);
      if (bg?.kind === "pdf" && book) try {
        const doc = await (await loadPdfJs()).getDocument({ data: new Uint8Array(await p.app.vault.readBinary(book)) }).promise, n = Number(bg.page ?? 0) + 1; // counted from 0 there
        try { print = (await (await doc.getPage(n)).getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? "\n" : "")).join(""); } finally { void doc.destroy(); }
        name += ", page " + this.pages(v, "notebook").at;
      } catch { /* A scan has no words. */ }
      text = [print.trim(), own.trim(), print ? "" : read.trim()].filter(Boolean).join("\n\n");
      if (!text) { new Notice("No text on this page yet. More, Writing to text reads your handwriting."); return null; }
    }
    if (!text) {
      const at = this.pages(v, "pdf").at;
      try {
        const page = await (v as any).viewer.child.pdfViewer.pdfViewer.pdfDocument.getPage(at);
        text = (await page.getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? "\n" : "")).join(""); name += ", page " + at;
      } catch { /* A scan has no words. */ }
    }
    if (!text.trim()) { new Notice("There are no words on this page to ask about."); return null; }
    return { name, text };
  }
  private async ask(v: FileView, file: TFile, question = "") {
    const got = await this.words(v, file); if (!got) return;
    const chat = await this.plugin.openChat(); chat.attach(got, question);
  }

  private pages(v: FileView, kind: Kind): { at: number; of: number; go: (n: number) => void } {
    if (kind === "notebook") { const s = (v as any).surface; return { at: (s?.currentPage ?? 0) + 1, of: s?.pageCount ?? 0, go: (n) => s?.goToPage(n - 1, true) }; }
    const w = (v as any).viewer?.child?.pdfViewer?.pdfViewer;
    return { at: w?.currentPageNumber ?? 1, of: w?.pagesCount ?? 0, go: (n) => { if (w) w.currentPageNumber = n; } };
  }

  /** Bookmarked pages: a notebook keeps its own, PDFs are kept here, notes in Obsidian's Bookmarks. */
  private marks(v: FileView, kind: Kind, file: TFile) {
    const p = this.plugin;
    if (kind === "notebook") {
      const pages: any[] = (v as any).surface?.document?.pages ?? [];
      return { list: pages.flatMap((x, i) => (x.bookmarked ? [i + 1] : [])), flip: (n: number) => (v as any).pageAction?.("bookmark", n - 1, v.containerEl) };
    }
    if (kind === "pdf") {
      const list = p.settings.marks[file.path] ?? [];
      return { list, flip: (n: number) => void p.set({ marks: { ...p.settings.marks, [file.path]: list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort((a, b) => a - b) } }, false) };
    }
    const core = (p.app as any).internalPlugins?.getEnabledPluginById?.("bookmarks");
    const find = (items: any[]): any => { for (const i of items ?? []) { if (i.type === "file" && i.path === file.path && !i.subpath) return i; const x = i.items && find(i.items); if (x) return x; } };
    const it = find(core?.items);
    return { list: it ? [1] : [], flip: () => { if (!core) new Notice("Bookmarks is off in Core plugins."); else if (it) core.removeItem(it); else core.addItem({ type: "file", path: file.path, ctime: Date.now() }); } };
  }

  private foot(v: FileView, kind: Kind, file: TFile) {
    const flat = kind === "note" || kind === "board"; // one page, no numbers
    const el = v.containerEl.createDiv({ cls: "bd-foot" });
    setIcon(el.createSpan({ cls: "bd-foot-ok" }), "check");
    const back = backOf(this.plugin, file);
    if (back) this.button(el, "link", "Open the page this belongs to", () => void this.plugin.app.workspace.openLinkText(back, file.path));
    el.createSpan({ cls: "bd-foot-name", text: this.plugin.store.name(file) });
    let prev: HTMLButtonElement | null = null, next: HTMLButtonElement | null = null;
    if (!flat) prev = this.button(el, "chevron-left", "Page before", () => { const g = this.pages(v, kind); if (g.at > 1) g.go(g.at - 1); });
    const mid = el.createEl(flat ? "span" : "button", { cls: "bd-foot-at" });
    if (!flat) {
      mid.setAttribute("aria-label", "Go to a page");
      mid.onclick = () => new GoTo(this.plugin, this.pages(v, kind), this.marks(v, kind, file).list).open();
      next = this.button(el, "chevron-right", "Next page", () => { const g = this.pages(v, kind); if (g.at < g.of) g.go(g.at + 1); });
    }
    if (this.plugin.connect.fits(file)) this.button(el, "bd-related", "Related from other areas", () => void openRelated(this.plugin, file));
    const mark = this.button(el, "bookmark", "Bookmark this page", () => { this.marks(v, kind, file).flip(flat ? 1 : this.pages(v, kind).at); window.setTimeout(update, 60); });
    let words = "", seen = -1;
    const book = this.plugin.store.bookOf(file) ?? file; let placed = kind !== "pdf";
    const update = () => {
      if (!el.isShown()) return;
      this.lit(v);
      const g = flat ? null : this.pages(v, kind);
      if (g) { prev!.disabled = g.at <= 1; next!.disabled = g.at >= g.of; }
      else if (kind === "board") { const n = (v as any).excalidrawAPI?.getSceneElements?.().length ?? 0; words = `${n} ${n === 1 ? "item" : "items"}`; }
      else {
        const text = (v as MarkdownView).getViewData();
        if (text.length !== seen) { seen = text.length; const n = text.replace(/^---\n[\s\S]*?\n---\n?/, "").match(/[\p{L}\p{N}]+/gu)?.length ?? 0; words = `${n} ${n === 1 ? "word" : "words"}`; }
      }
      if (g?.of) {
        // A PDF opens where it was left; a link to a page still goes to that page.
        if (!placed) { placed = true; const was = readTo(this.plugin.app)[book.path]?.[0] ?? 1; if (g.at === 1 && was > 1 && was <= g.of) { g.go(was); return; } }
        if (book.extension === "pdf") keepPlace(this.plugin.app, book.path, g.at, g.of);
      }
      const say = g ? `${g.at} / ${g.of}` : words;
      if (mid.textContent !== say) mid.setText(say);
      const on = this.marks(v, kind, file).list.includes(g?.at ?? 1);
      if (mark.hasClass("is-marked") !== on) { mark.toggleClass("is-marked", on); mark.setAttribute("aria-pressed", String(on)); }
    };
    return { el, update };
  }
}

/** Obsidian's own menu for a page. Some pages add the file's entries by themselves; asking again would list them twice. */
export function fileOptions(p: BaseDesk, m: Menu, v: View, file: TFile, leaf: WorkspaceLeaf) {
  let had = false; const w = p.app.workspace, r = w.on("file-menu", (x) => { if (x === m) had = true; });
  try { v.onPaneMenu(m, "more-options"); } finally { w.offref(r); }
  if (!had) w.trigger("file-menu", m, file, "more-options", leaf);
}
const PLACE = "base-desk-read-to";
/** How far each PDF was read on this device: page, and pages in all. */
export const readTo = (app: App) => (app.loadLocalStorage(PLACE) as Record<string, [number, number]> | null) ?? {};
function keepPlace(app: App, path: string, at: number, of: number) {
  const all = readTo(app), had = all[path]; if (had?.[0] === at && had[1] === of) return;
  delete all[path]; all[path] = [at, of]; app.saveLocalStorage(PLACE, Object.fromEntries(Object.entries(all).slice(-400)));
}
/** Places that came from another device. */
export const putPlaces = (app: App, all: Record<string, [number, number]>) => app.saveLocalStorage(PLACE, all);

export class GoTo extends Modal {
  constructor(p: BaseDesk, private g: { at: number; of: number; go: (n: number) => void }, private marks: number[]) { super(p.app); }
  onOpen() {
    this.titleEl.setText("Go to a page"); this.modalEl.addClass("bd-goto");
    const form = this.contentEl.createEl("form", { cls: "bd-goto-row" });
    const input = form.createEl("input", { attr: { type: "number", min: "1", max: String(this.g.of), inputmode: "numeric", "aria-label": `Page, 1 to ${this.g.of}`, placeholder: `1 to ${this.g.of}` } });
    form.createEl("button", { cls: "mod-cta", text: "Go", attr: { type: "submit" } });
    form.onsubmit = (e) => { e.preventDefault(); const n = Math.round(Number(input.value)); if (n >= 1 && n <= this.g.of) { this.g.go(n); this.close(); } };
    if (!this.marks.length) return;
    this.contentEl.createEl("h3", { text: "Bookmarked" });
    const list = this.contentEl.createDiv({ cls: "bd-goto-marks" });
    for (const n of this.marks) { const b = list.createEl("button", { text: String(n), attr: { "aria-label": "Page " + n } }); b.onclick = () => { this.g.go(n); this.close(); }; }
  }
  onClose() { this.contentEl.empty(); }
}
