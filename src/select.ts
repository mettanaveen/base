import { MarkdownView, Menu, Notice, Platform, TFile, setIcon } from "obsidian";
import type BaseDesk from "./main";

/**
 * The bar for selected words, in notes, PDFs and the small windows. Notebooks have FineNotes' own.
 * It is one small bar just above the words. On a tablet or phone the words are held here instead of by the system
 * (gray, with two ends to drag), because the system would put its own bar beside ours. While typing, the system keeps them.
 */
export class SelectBar {
  private bar: HTMLElement | null = null;
  private timer = 0;
  /** The words held on a touch screen. */
  held: { range: Range; host: HTMLElement; text: string; el: HTMLElement } | null = null;
  /** When held words were last let go, so that the same tap does nothing else. */
  freed = 0;
  private frame = 0;
  constructor(private plugin: BaseDesk) {
    const later = () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.look(), Platform.isMobile ? 420 : 300); };
    const inside = (e: Event) => !!(e.target as HTMLElement).closest?.(".bd-select, .bd-held, .menu, .suggestion-container");
    plugin.registerDomEvent(document, "selectionchange", later);
    plugin.registerDomEvent(document, "pointerdown", (e) => { if (inside(e)) return; if (this.held && (e.target as HTMLElement).closest(".bd-tools")) window.setTimeout(() => this.free(), 600); else if (this.held) this.free(); else if (!Platform.isMobile) this.hide(); }, true);
    plugin.registerDomEvent(document, "scroll", (e) => { if (inside(e)) return; if (this.held) this.follow(); else if (this.bar && !Platform.isMobile) { this.hide(); later(); } }, true);
    plugin.registerDomEvent(window, "resize", () => { if (this.held) this.follow(); else if (this.bar) later(); });
    plugin.registerDomEvent(document, "copy", (e) => { if (this.held && !window.getSelection()?.toString()) { e.clipboardData?.setData("text/plain", this.held.text); e.preventDefault(); } });
    plugin.registerDomEvent(document, "keydown", (e) => { if (e.key === "Escape" && this.held) this.free(); }, true);
    plugin.registerEvent(plugin.app.workspace.on("active-leaf-change", () => this.free()));
    plugin.register(() => { window.clearTimeout(this.timer); this.free(); this.hide(); });
  }
  hide() { this.bar?.remove(); this.bar = null; }
  free() { if (!this.held) return; this.held.el.remove(); this.held = null; this.freed = Date.now(); this.hide(); }
  /** What is selected, held here or by the system. */
  words() { return this.held?.text ?? window.getSelection()?.toString().trim() ?? ""; }

  /** Holds these words; `bar` is false while a finger is still moving. */
  hold(range: Range, host: HTMLElement, bar = true, text = textOf(range)) {
    const el = this.held?.el ?? document.body.createDiv({ cls: "bd-held" + (host.closest(".bd-win") ? " is-win" : "") });
    this.held = { range, host, text: text.trim(), el }; this.paint(); this.hide(); if (bar) this.look();
  }
  /** The page under held words moved. */
  moved() { if (this.held) this.follow(); }
  private follow() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => { if (!this.held) return; if (!this.held.range.startContainer.isConnected || !this.held.range.endContainer.isConnected) { this.free(); return; } this.paint(); this.hide(); window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.look(), 160); });
  }
  private paint() {
    const h = this.held!, rows = rowsOf(h.range), pane = (h.host.closest(".bd-win, .workspace-leaf-content") ?? document.body).getBoundingClientRect();
    h.el.empty(); if (!rows.length) return;
    const see = (y: number) => y > pane.top && y < pane.bottom;
    for (const q of rows) if (see(q.top + q.height / 2)) h.el.createDiv({ cls: "bd-held-row" }).setCssStyles({ left: q.left + "px", top: q.top + "px", width: q.width + "px", height: q.height + "px" });
    const first = rows[0], last = rows[rows.length - 1];
    if (see(first.bottom)) this.end(h.el, true, first.left, first); if (see(last.bottom)) this.end(h.el, false, last.right, last);
  }
  /** One end of the held words, to drag. */
  private end(el: HTMLElement, start: boolean, x: number, row: DOMRect) {
    const d = el.createDiv({ cls: "bd-held-end" + (start ? " is-start" : ""), attr: { "aria-label": start ? "Start of the selection" : "End of the selection" } });
    d.setCssStyles({ left: x + "px", top: row.top + "px", height: row.height + "px" });
    d.onpointerdown = (e) => {
      e.preventDefault(); e.stopPropagation(); this.hide();
      const h = this.held!, lift = e.clientY - (row.top + row.height / 2), fix = h.range.cloneRange(); fix.collapse(!start);
      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId || !this.held) return;
        const c = caretAt(m.clientX, m.clientY - lift, h.host, h.el); if (!c) return;
        const r = between(fix, c); if (r.toString().trim()) this.hold(r, h.host, false);
      };
      const done = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", done); document.removeEventListener("pointercancel", done); if (this.held) this.look(); };
      document.addEventListener("pointermove", move); document.addEventListener("pointerup", done); document.addEventListener("pointercancel", done);
    };
  }

  private look() {
    const p = this.plugin, app = p.app, sel = window.getSelection();
    if (this.held && sel?.toString().trim()) this.free();
    const text = this.words(), node = this.held?.range.startContainer ?? sel?.anchorNode;
    const at = node instanceof HTMLElement ? node : node?.parentElement;
    const host = this.held?.host ?? at?.closest<HTMLElement>(".cm-content, .markdown-reading-view, .pdfViewer, .pdf-viewer, .bd-chat-log, .bd-web-text, .bd-tr-text, .bd-said");
    this.hide();
    if (!p.settings.bar || !host || !sel || text.length < (this.held ? 1 : 2) || (!this.held && !sel.rangeCount) || host.closest(".modal, .goodobsidian-view, .excalidraw")) return;
    const own = !!host.closest(".bd, .bd-win"), file = own ? null : app.workspace.getActiveFile();
    if (!own && !file) return;
    const touch = Platform.isMobile || document.body.hasClass("is-mobile");
    if (touch && !this.held && !at!.isContentEditable) { const range = sel.getRangeAt(0).cloneRange(); sel.removeAllRanges(); this.hold(range, host, true, text); return; }
    const box = this.held ? around(rowsOf(this.held.range)) : sel.getRangeAt(0).getBoundingClientRect();
    if (!box.width) return;
    const page = at?.closest<HTMLElement>("[data-page-number]")?.dataset.pageNumber;
    const bar = (this.bar = document.body.createDiv({ cls: "bd-select", attr: { role: "toolbar", "aria-label": "Selected words" } }));
    // In "Select text" it is a strip of icons beside the word, as in the base app.
    const near = !!this.held || !!host.closest(".bd-selecting"); bar.toggleClass("is-strip", near);
    const button = (icon: string, label: string, act: (e: MouseEvent) => void, small = near) => {
      const b = bar.createEl("button", { cls: small ? "is-small" : "", attr: { "aria-label": label } });
      setIcon(b.createSpan(), icon); if (!small) b.createSpan({ text: label });
      b.onpointerdown = (e) => e.preventDefault(); // keep the selection
      b.onclick = act;
    };
    const add = (icon: string, label: string, act: () => void) => button(icon, label, () => { act(); this.hide(); this.free(); });
    const run = (id: string) => (app as any).commands.executeCommandById(id);
    const view = own ? null : app.workspace.getActiveViewOfType(MarkdownView);
    const more = () => button("ellipsis", "More", (e) => {
      const m = new Menu();
      const row = (icon: string, t: string, act: () => void) => m.addItem((i) => i.setIcon(icon).setTitle(t).onClick(() => { this.hide(); this.free(); act(); }));
      row("file-plus", "Add to a note", () => p.addToNote("> " + text.replace(/\n/g, "\n> "), file ? this.source(file, page) : ""));
      if ((navigator as any).share) row("share", "Share", () => void navigator.share({ text }).catch(() => {}));
      row("search", "Find in all notes", () => (app as any).internalPlugins?.getEnabledPluginById?.("global-search")?.openGlobalSearch?.(`"${text.slice(0, 80).replace(/["\n]/g, " ")}"`));
      if (file) row("bookmark", "Bookmark this page", () => run("bookmarks:bookmark-current-view"));
      m.showAtMouseEvent(e);
    });
    if (near) {
      this.strip(button, add, host, text, page, file, box, this.held ? rowsOf(this.held.range) : [...sel.getRangeAt(0).getClientRects()]);
      if (!host.closest(".bd-selecting")) { add("feather", "Thought", () => void p.store.thought(text + (file ? "\n\n" + this.source(file, page) : ""), file ? p.store.homeOf(file) : null).then(() => new Notice("Kept in Thoughts."))); more(); }
      this.lay(bar, host, box); return;
    }
    // A phone already has these on Obsidian's bar above the keyboard.
    if (view?.getMode() === "source" && host.hasClass("cm-content") && !Platform.isPhone) {
      const mark = (icon: string, label: string, id: string) => button(icon, label, () => run("editor:" + id), true);
      mark("bold", "Bold", "toggle-bold"); mark("italic", "Italic", "toggle-italics"); mark("strikethrough", "Strike through", "toggle-strikethrough");
      mark("highlighter", "Highlight", "toggle-highlight"); mark("list", "List", "toggle-bullet-list"); mark("link", "Link", "insert-link");
    }
    const short = `“${text.slice(0, 24)}${text.length > 24 ? "…" : ""}”`, src = file ? this.source(file, page) : "";
    add("message-circle", "Ask", () => void p.openChat().then((c) => c.attach({ name: short, text })));
    add("languages", "Translate", () => p.translate.show(text));
    if (text.split(/\s+/).length <= 3) add("book-open", "Look up", () => void p.dictionary.show(text, file ? p.store.name(file) : ""));
    add("globe", "Web", () => p.search(text.slice(0, 200)));
    add("copy", "Copy", () => void navigator.clipboard.writeText(text).then(() => new Notice("Copied.")));
    add("feather", "Thought", () => void p.store.thought(text + (src ? "\n\n" + src : ""), file ? p.store.homeOf(file) : null).then(() => new Notice("Kept in Thoughts" + (src ? ", with a link back." : "."))));
    const leaf = own ? null : app.workspace.getMostRecentLeaf()?.view, side = p.column.besideOf(leaf);
    if (side && leaf?.getViewType() === "pdf") add("bd-notes-side", "Side note", () => {
      const r = host.querySelector(`.page[data-page-number="${page}"]`)?.getBoundingClientRect();
      side.add("S", text, r ? [(box.x + box.width / 2 - r.x) / r.width, (box.y + box.height / 2 - r.y) / r.height] : null);
    });
    add("circle-check", "Task", () => void p.store.task(text.split("\n")[0].slice(0, 120), null, file ? p.store.homeOf(file) : null, file ? { from: file, body: src + "\n" } : {}).then(() => new Notice("Added to Tasks" + (src ? ", with a link back." : "."))));
    more();
    const w = bar.offsetWidth, h = bar.offsetHeight, s = bar.style;
    if (!near && (Platform.isMobile || document.body.hasClass("is-mobile"))) {
      const leaf = (host.closest(".bd-win, .workspace-leaf") ?? document.body).getBoundingClientRect();
      const tools = host.closest(".workspace-leaf-content")?.querySelector(".bd-tools")?.getBoundingClientRect(), left = tools?.width && tools.left < leaf.left + 20 ? tools.right : leaf.left; // never over Back
      const bottom = box.top < leaf.top + h + 4 && box.bottom < window.innerHeight - h - 90;
      s.left = left + "px"; s.width = leaf.right - left + "px"; s.maxWidth = "none";
      // Across the top, over the title. If the words are right there, just under them.
      s.top = `max(${bottom ? box.bottom + 12 : leaf.top}px, env(safe-area-inset-top, 0px))`;
      return;
    }
    s.left = Math.max(8, Math.min(window.innerWidth - w - 8, box.left + box.width / 2 - w / 2)) + "px";
    s.top = (box.top - h - 10 > 8 ? box.top - h - 10 : Math.min(window.innerHeight - h - 8, box.bottom + 10)) + "px";
  }

  /** Above the words, or below them when there is no room. */
  private lay(bar: HTMLElement, host: HTMLElement, box: DOMRect) {
    const on = host.closest(".bd-selecting"), pane = (on ?? host.closest(".bd-win, .workspace-leaf-content") ?? document.body).getBoundingClientRect(), tools = host.closest(".workspace-leaf-content")?.querySelector(".bd-tools")?.getBoundingClientRect();
    const safe = parseFloat(getComputedStyle(document.body).getPropertyValue("--safe-area-inset-top")) || 0;
    const from = tools?.width ? tools.right + 8 : 8, to = window.innerWidth - 8; bar.style.maxWidth = to - from + "px";
    const w = bar.offsetWidth, h = bar.offsetHeight, ends = this.held ? 26 : 10, under = box.bottom + ends + h < Math.min(pane.bottom, window.innerHeight) - 6;
    bar.style.left = Math.max(from, Math.min(to - w, box.left + box.width / 2 - w / 2)) + "px";
    bar.style.top = (box.top - h - 14 > Math.max(pane.top + (on ? 50 : 4), safe + 4) ? box.top - h - 14 : under ? box.bottom + ends : Math.max(safe + 60, window.innerHeight / 2 - h / 2)) + "px";
  }
  /** The icons of the base app, in its order. */
  private strip(button: (icon: string, label: string, act: (e: MouseEvent) => void, small?: boolean) => void, add: (icon: string, label: string, act: () => void) => void, host: HTMLElement, text: string, page: string | undefined, file: TFile | null, box: DOMRect, all: DOMRect[]) {
    const p = this.plugin, src = file ? this.source(file, page) : "", side = p.column.besideOf(p.app.workspace.getMostRecentLeaf()?.view), one = text.split(/\s+/).length <= 3;
    const on = host.querySelector(`.page[data-page-number="${page}"]`)?.getBoundingClientRect() ?? side?.pageBox(), rows = all.filter((q) => q.width > 1 && q.height > 1);
    add("sparkles", "AI search", () => p.asker.show(text, p.app.workspace.getActiveFile() ? p.store.name(p.app.workspace.getActiveFile()!) : ""));
    add("book-a", "Translate", () => p.translate.show(text));
    add("book", "Dictionary", () => void p.dictionary.show(one ? text : text.split(/\s+/)[0], file ? p.store.name(file) : ""));
    button("copy", "Copy", () => { this.hide(); this.free(); void navigator.clipboard.writeText(text).then(() => new Notice("Copied.")); }, false);
    add("share", "Share", () => { const n = navigator as any; if (n.share) void n.share({ text }).catch(() => {}); else void navigator.clipboard.writeText(text).then(() => new Notice("Copied. Paste it where you like.")); });
    if (side && on) {
      add("pen-line", "Highlight", () => { side.shade(text, rows.map((q) => [(q.x - on.x) / on.width, (q.y - on.y) / on.height, q.width / on.width, q.height / on.height]), +(page ?? 0)); window.getSelection()?.removeAllRanges(); });
      add("bd-notes-side", "Side note", () => void side.add("S", text, [(box.x + box.width / 2 - on.x) / on.width, (box.y + box.height / 2 - on.y) / on.height], +(page ?? 0)));
    }
    if (one) add("book-plus", "Save vocabulary", () => void p.dictionary.keepWord(text, file ? p.store.name(file) : "").catch((e) => new Notice((e as Error).message)));
    add("list-checks", "Task", () => void p.store.task(text.split("\n")[0].slice(0, 120), null, file ? p.store.homeOf(file) : null, file ? { from: file, body: src + "\n" } : {}).then(() => new Notice("Added to Tasks, with a link back.")));
    add("globe", "Google", () => p.search(text.slice(0, 200)));
    add("search", "Find in all notes", () => (p.app as any).internalPlugins?.getEnabledPluginById?.("global-search")?.openGlobalSearch?.(`"${text.slice(0, 80).replace(/["\n]/g, " ")}"`));
  }

  private source(f: TFile, page?: string) { return `From [[${f.path}${page ? `#page=${page}` : ""}|${this.plugin.store.name(f)}${page ? ", page " + page : ""}]]`; }
}

/** The text nodes inside a range, each with its part. */
function* parts(range: Range): Generator<Range> {
  const top = range.commonAncestorContainer, one = (n: Text) => { const r = document.createRange(); r.setStart(n, n === range.startContainer ? range.startOffset : 0); r.setEnd(n, n === range.endContainer ? range.endOffset : n.length); return r; };
  if (top.nodeType === Node.TEXT_NODE) { yield one(top as Text); return; }
  const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT, (n) => range.intersectsNode(n) && !n.parentElement?.closest("button, style, script") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT);
  while (w.nextNode()) { const r = one(w.currentNode as Text); if (!r.collapsed) yield r; }
}
/** One box for each piece of line. */
export function rowsOf(range: Range): DOMRect[] { return [...parts(range)].filter((r) => r.toString().trim()).flatMap((r) => [...r.getClientRects()]).filter((q) => q.width > 1 && q.height > 1); }
function around(rows: DOMRect[]) {
  if (!rows.length) return new DOMRect();
  const l = Math.min(...rows.map((q) => q.left)), t = Math.min(...rows.map((q) => q.top)); return new DOMRect(l, t, Math.max(...rows.map((q) => q.right)) - l, Math.max(...rows.map((q) => q.bottom)) - t);
}
/** The words of a range, with a new line where the page has one. */
function textOf(range: Range) {
  let out = "", was: HTMLElement | null = null;
  const block = (e: HTMLElement) => e.closest("p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, div");
  for (const r of parts(range)) {
    const e = r.startContainer.parentElement!, pdf = !!e.closest(".textLayer");
    if (was && was !== e && (pdf ? Math.abs(was.getBoundingClientRect().bottom - e.getBoundingClientRect().bottom) > 4 : block(was) !== block(e)) && !out.endsWith("\n")) out += "\n";
    out += r.toString(); was = e;
  }
  return out;
}
/** Where a finger points in the text of `host`, seen through `cover`. */
export function caretAt(x: number, y: number, host: HTMLElement, cover?: HTMLElement): Range | null {
  if (cover) cover.style.display = "none"; host.addClass("is-live");
  try { const c = document.caretRangeFromPoint(x, y); return c && c.startContainer.nodeType === Node.TEXT_NODE && host.contains(c.startContainer) ? c : null; } finally { host.removeClass("is-live"); if (cover) cover.style.display = ""; }
}
/** From one point in the text to another, whichever comes first. */
export function between(a: Range, b: Range) {
  const r = document.createRange(), before = a.compareBoundaryPoints(Range.START_TO_START, b) <= 0, [s, e] = before ? [a, b] : [b, a];
  r.setStart(s.startContainer, s.startOffset); r.setEnd(e.startContainer, e.startOffset); return r;
}
