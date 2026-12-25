import { PenView } from "./pen/view";
import { Rescue } from "./rescue";
import { ENDED, VOICE } from "./recorder";
import { Live } from "./live";
import { FileView, Notice, TFile, moment, setIcon, Modal } from "obsidian";
import type BaseDesk from "./main";
import type { PageOf } from "./beside";

const icon = (el: HTMLElement, name: string, label: string, act: (e: MouseEvent) => void) => { const b = el.createEl("button", { cls: "bd-by-i", attr: { "aria-label": label, type: "button" } }); setIcon(b, name); b.onclick = act; return b; };

/** The pages of a PDF as small pictures. They are drawn as they come into sight, so a long book opens at once. */
export class PagesDrawer {
  el: HTMLElement | null = null;
  private watch: IntersectionObserver | null = null;
  private at = 0; private only = false;
  constructor(private v: FileView, private pages: () => PageOf, private o: { contents: () => void; find: () => void; add: (e: MouseEvent) => void; marks: () => number[]; menu: (e: MouseEvent, n: number) => void; moved: () => void }) {}
  flip() { if (this.el) this.close(); else this.show(); }
  close() { this.watch?.disconnect(); this.el?.remove(); this.el = null; this.v.containerEl.removeClass("bd-has-pages"); this.o.moved(); }
  private show() {
    const el = (this.el = this.v.containerEl.createDiv({ cls: "bd-pages" })), head = el.createDiv({ cls: "bd-by-head" });
    this.v.containerEl.addClass("bd-has-pages");
    head.createSpan({ text: "Pages" });
    icon(head, "list", "Contents", this.o.contents); icon(head, "search", "Find", this.o.find); icon(head, "square-plus", "Add", this.o.add); icon(head, "x", "Close pages", () => this.close());
    const bar = el.createDiv({ cls: "bd-pages-bar" }), all = bar.createEl("button", { cls: "bd-pages-all" });
    setIcon(all.createSpan(), this.only ? "bookmark" : "layout-grid"); all.createSpan({ text: this.only ? "Bookmarked" : "All pages" });
    all.onclick = () => { this.only = !this.only; this.close(); this.show(); };
    const doc = (this.v as any).viewer?.child?.pdfViewer?.pdfViewer?.pdfDocument, list = this.only ? this.o.marks() : Array.from({ length: this.pages().of }, (_, i) => i + 1);
    bar.createSpan({ cls: "bd-pages-of", text: String(list.length) });
    const grid = el.createDiv({ cls: "bd-pages-grid" }), marks = new Set(this.o.marks());
    if (!list.length) grid.createDiv({ cls: "bd-by-hint", text: "No bookmarked pages yet." });
    this.watch = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) { this.watch?.unobserve(s.target); void this.paint(doc, s.target as HTMLElement); } }, { root: grid, rootMargin: "300px" });
    for (const n of list) {
      const c = grid.createDiv({ cls: "bd-page", attr: { "data-n": String(n) } });
      const b = c.createEl("button", { cls: "bd-page-pic", attr: { "aria-label": "Page " + n } }); b.onclick = () => this.pages().go(n);
      const f = c.createDiv({ cls: "bd-page-foot" }); f.createSpan({ cls: "bd-page-no", text: String(n) }); if (marks.has(n)) setIcon(b.createSpan({ cls: "bd-page-mark" }), "bookmark"); icon(f, "ellipsis", "More for page " + n, (e) => this.o.menu(e, n));
      this.watch.observe(c);
    }
    this.at = 0; this.mark(true); this.o.moved();
    void this.names(doc, el);
  }
  /** The book's own contents name the pages, as in FineNotes: "128 Level crossings". */
  private async names(doc: any, el: HTMLElement) {
    try {
      const todo = [...((await doc?.getOutline()) ?? [])]; let left = 400;
      while (todo.length && left-- && el.isConnected) {
        const o = todo.shift(); todo.push(...(o.items ?? []));
        const d = typeof o.dest === "string" ? await doc.getDestination(o.dest) : o.dest; if (!d?.[0]) continue;
        const n = typeof d[0] === "object" ? (await doc.getPageIndex(d[0])) + 1 : d[0] + 1, s = el.querySelector(`[data-n="${n}"] .bd-page-no`);
        if (s && s.textContent === String(n)) { s.setText(`${n} ${o.title}`); s.setAttribute("title", o.title); }
      }
    } catch { /* The numbers stay. */ }
  }
  private async paint(doc: any, c: HTMLElement) {
    try {
      const page = await doc.getPage(+c.dataset.n!), one = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: 220 / one.width });
      const cv = createEl("canvas"); cv.width = view.width; cv.height = view.height;
      await page.render({ canvasContext: cv.getContext("2d")!, viewport: view }).promise;
      c.querySelector(".bd-page-pic")?.appendChild(cv);
    } catch { /* The number stays. */ }
  }
  mark(show = false) {
    const n = this.pages().at; if (!this.el || n === this.at) return; this.at = n;
    this.el.querySelectorAll<HTMLElement>(".bd-page").forEach((c) => { const on = c.dataset.n === String(n); c.toggleClass("is-on", on); if (on) c.scrollIntoView({ block: show ? "center" : "nearest" }); });
  }
}

/** Drag a box over a part of the page, then look it up. */
export function crop(v: FileView, area: () => DOMRect, done: (box: DOMRect | null) => void) {
  const host = v.containerEl, a = area(), h = host.getBoundingClientRect();
  const el = host.createDiv({ cls: "bd-crop", attr: { "aria-label": "Drag a box over the part to look up" } });
  el.style.cssText = `left:${a.x - h.x}px;top:${a.y - h.y}px;width:${a.width}px;height:${a.height}px`;
  el.createDiv({ cls: "bd-crop-say", text: "Drag a box over the part to look up." });
  const box = el.createDiv({ cls: "bd-crop-box" }); box.hide();
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") end(null); };
  const end = (r: DOMRect | null) => { document.removeEventListener("keydown", key, true); el.remove(); done(r); };
  document.addEventListener("keydown", key, true);
  el.onpointerdown = (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); box.show();
    const x = e.clientX, y = e.clientY; let r = new DOMRect(x, y, 0, 0);
    const move = (m: PointerEvent) => { r = new DOMRect(Math.min(x, m.clientX), Math.min(y, m.clientY), Math.abs(m.clientX - x), Math.abs(m.clientY - y)); box.style.cssText = `left:${r.x - a.x}px;top:${r.y - a.y}px;width:${r.width}px;height:${r.height}px`; };
    move(e); el.onpointermove = move;
    el.onpointerup = () => { el.onpointermove = null; if (r.width < 12 || r.height < 8) { box.hide(); return; } end(r); };
  };
  return () => end(null);
}
/** The part of the page under the box: its picture, and its words where the page has any. */
export function take(host: HTMLElement, box: DOMRect) {
  const k = Math.min(3, Math.max(window.devicePixelRatio || 1, 2)), cv = createEl("canvas"); cv.width = box.width * k; cv.height = box.height * k;
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  host.querySelectorAll("canvas").forEach((c) => {
    const r = c.getBoundingClientRect(), s = getComputedStyle(c);
    if (!c.width || !r.width || s.visibility === "hidden" || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) return;
    try { g.globalCompositeOperation = s.mixBlendMode === "multiply" ? "multiply" : "source-over"; g.drawImage(c, (r.x - box.x) * k, (r.y - box.y) * k, r.width * k, r.height * k); } catch { /* not a picture we may read */ }
  });
  let text = "", last = 0;
  const range = document.createRange();
  host.querySelectorAll(".textLayer span").forEach((s) => {
    const n = s.firstChild; if (!n || n.nodeType !== 3) return;
    const all = s.getBoundingClientRect(), mid = all.y + all.height / 2; if (mid < box.top || mid > box.bottom || all.right < box.left || all.left > box.right) return;
    let got = "";
    for (const w of n.textContent!.matchAll(/\S+\s*/g)) { range.setStart(n, w.index!); range.setEnd(n, w.index! + w[0].trimEnd().length); const q = range.getBoundingClientRect(), m = q.x + q.width / 2; if (m >= box.left && m <= box.right) got += w[0]; }
    if (got) { text += (text ? (Math.abs(all.y - last) > all.height / 2 ? "\n" : " ") : "") + got.trim(); last = all.y; }
  });
  return { image: cv.toDataURL("image/png"), text: text.trim() };
}
export function lookUp(p: BaseDesk, host: HTMLElement, name: string, got: { image: string; text: string }, keep: ((text: string) => void) | null) {
  host.querySelector(".bd-look")?.remove();
  const el = host.createDiv({ cls: "bd-look", attr: { role: "dialog", "aria-label": "Look up" } }), head = el.createDiv({ cls: "bd-by-head" });
  head.createSpan({ text: "Look up" }); icon(head, "x", "Close", () => el.remove());
  const body = el.createDiv({ cls: "bd-look-body" });
  body.createEl("img", { attr: { src: got.image, alt: "The part you chose" } });
  if (!got.text) body.createDiv({ cls: "bd-by-hint", text: "No printed words here. Type them, or ask AI with the picture." });
  const t = body.createEl("textarea", { attr: { "aria-label": "Words to look up", placeholder: "Words to look up" } }); t.value = got.text;
  const row = (i: string, n: string, act: (w: string) => void, words = true) => { const b = body.createEl("button", { cls: "bd-card-row" }); setIcon(b.createSpan(), i); b.createSpan({ text: n }); b.onclick = () => { const w = t.value.trim(); if (words && !w) { t.focus(); return; } act(w); }; };
  row("book-a", "Dictionary", (w) => void p.dictionary.show(w.split(/\s+/).slice(0, 3).join(" "), name));
  row("languages", "Translate", (w) => p.translate.show(w));
  row("sparkles", "Ask AI about the picture", () => void p.openChat().then((c) => { c.attach({ name: name + ", cut out", image: got.image }); el.remove(); }), false);
  row("message-circle", "Ask AI about the words", (w) => void p.openChat().then((c) => { c.attach({ name, text: w }); el.remove(); }));
  row("search", "Search on Google", (w) => p.search(w.slice(0, 200)));
  if (keep) row("sticky-note", "Keep as a side note", (w) => { el.remove(); keep(w); });
  row("copy", "Copy words", (w) => void navigator.clipboard.writeText(w).then(() => new Notice("Copied.")));
}

/** A short recording for one page. Nothing is recorded until the round button is pressed. */
export class VoiceBox {
  el: HTMLElement; private rec: MediaRecorder | null = null; private stream: MediaStream | null = null; private clock = 0; private n = 0;
  constructor(private p: BaseDesk, host: HTMLElement, private list: () => string[], private made: (path: string) => Promise<void>, private gone: () => void, private words: { get: (path: string) => string; set: (path: string, t: string) => Promise<void> }, private all: { count: () => number; open: () => void }, private ink?: { begin: () => void; end: () => void; made: (path: string, at: number, len: number) => void; play: (path: string, a: HTMLAudioElement) => void; quiet: () => void }) {
    this.el = host.createDiv({ cls: "bd-voice" }); this.draw();
  }
  private time(n: number) { return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`; }
  private draw() {
    const el = this.el; el.empty(); const head = el.createDiv({ cls: "bd-by-head" });
    head.createSpan({ text: "Voice note" }).createSpan({ cls: "bd-voice-time", text: this.time(this.n) });
    icon(head, "minus", "Fold", () => el.toggleClass("is-folded", !el.hasClass("is-folded")));
    icon(head, "x", "Close voice note", () => this.close());
    const body = el.createDiv({ cls: "bd-voice-body" }), b = icon(body, this.rec ? "square" : "circle-dot", this.rec ? "Stop and keep" : "Record", () => void (this.rec ? this.stop() : this.start())); b.addClass("bd-voice-rec");
    if (!this.rec) for (const path of this.list()) { const f = this.p.app.vault.getFileByPath(path); if (!f) continue;
      const one = body.createDiv({ cls: "bd-voice-one" }), a = one.createEl("audio", { attr: { controls: "", preload: "metadata", src: this.p.app.vault.getResourcePath(f) } }), said = this.words.get(path); this.ink?.play(path, a);
      if (said) { const box = one.createDiv({ cls: "bd-live-list" }); for (const l of said.split("\n")) { const m = /^\[(?:\d+\/)?(\d+):(\d\d)\] (.*)$/.exec(l), r = box.createDiv({ cls: "bd-live-line" }); if (m) { r.createSpan({ cls: "bd-time", text: `${m[1]}:${m[2]}` }); r.onclick = () => { a.currentTime = +m[1] * 60 + +m[2]; void a.play(); }; } r.createDiv({ text: m ? m[3] : l }); } }
    }
    const n = this.all.count(); if (!this.rec && n) { const b = body.createEl("button", { cls: "bd-link bd-voice-all", text: `All recordings here (${n})` }); b.onclick = () => this.all.open(); }
    if (this.live) el.appendChild(this.live.el);
  }
  private async start() {
    if (this.asking || this.rec) return; this.asking = true; let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { new Notice("Couldn't use the microphone. Allow it for Obsidian in your device's settings.", 9000); return; } finally { this.asking = false; }
    if (this.shut || !this.el.isConnected) { stream.getTracks().forEach((t) => t.stop()); return; } // closed meanwhile: nothing records unseen
    this.stream = stream; try { this.record(stream); } catch (e) {
      console.error("Base Desk: voice note", e); const live = this.live; stream.getTracks().forEach((t) => t.stop()); window.clearInterval(this.clock); this.rec = this.stream = this.live = null; if (live) { live.quietly = true; void live.end().catch(() => {}); } this.ink?.end(); new Notice(`The recording could not start: ${(e as Error).message}. You can try again.`, 9000); this.draw();
    }
  }
  private asking = false; private shut = false;
  /** The device ended it, by a call for example. */
  private ended(rec: MediaRecorder) { if (this.rec !== rec) return; new Notice(ENDED, 0); void this.stop(); }
  private record(stream: MediaStream) {
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)), chunks: Blob[] = [];
    const live = (this.live = new Live(this.p));
    const rec = (this.rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: VOICE })), made = this.made;
    const copy = new Rescue(this.p, { ext: rec.mimeType.includes("webm") ? "webm" : "m4a", name: "voice note" }); let safe = false;
    const from = Date.now() / 1000; let till = 0; rec.addEventListener("stop", () => { till = Date.now(); this.ink?.end(); }); this.ink?.begin();
    rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); copy.add(e.data); } };
    this.kept = new Promise((ok) => { rec.onstop = () => { this.ended(rec); void (async () => {
      try {
        if (!chunks.length) safe = true;
        if (chunks.length) { const s = this.p.store, path = await s.free(s.root() + "/Recordings", moment().format("YYYY-MM-DD HHmmss") + " voice note", rec.mimeType.includes("mp4") ? "m4a" : "webm"); const f: TFile = await this.p.app.vault.createBinary(path, await new Blob(chunks, { type: rec.mimeType }).arrayBuffer()); safe = true; this.ink?.made(f.path, from, (till || Date.now()) / 1000 - from); await made(f.path); if (this.el.isConnected && !this.rec) this.draw(); /* playable at once; the words follow */ const said = await live.end(); if (said.length) await this.words.set(f.path, Live.lines(said).replace(/^\[1\//gm, "[")); }
      } catch (e) { new Notice("The voice note could not be saved: " + (e as Error).message, 0); }
      await copy.done(safe).catch((e) => console.error("Base Desk: rescue copy", e)); ok();
    })(); }; });
    stream.getAudioTracks()[0]?.addEventListener("ended", () => this.ended(rec));
    live.base = 1; live.begin(stream); try { rec.start(1000); } catch (e) { void copy.done(true).catch(() => {}); throw e; } this.n = 0; this.clock = window.setInterval(() => { this.n++; this.el.querySelector(".bd-voice-time")?.setText(this.time(this.n)); }, 1000); this.draw();
  }
  private live: Live | null = null;
  private kept: Promise<void> = Promise.resolve();
  private async stop() { window.clearInterval(this.clock); const rec = this.rec, live = this.live; this.rec = null; if (rec && rec.state !== "inactive") rec.stop(); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; await this.kept; if (this.live === live) this.live = null; if (!this.rec) this.n = 0; if (this.el.isConnected) this.draw(); }
  /** Closing while it records keeps what was said. */
  close() { this.shut = true; if (this.rec) void this.stop(); this.el.querySelectorAll("audio").forEach((a) => a.pause()); this.el.remove(); this.ink?.quiet(); this.gone(); }
}

/** Choose what the AI reads: up to ten pages of a PDF, or all its text. Nothing is sent until the question is. */
export class AskPages extends Modal {
  private on = new Set<number>(); private watch: IntersectionObserver | null = null;
  constructor(private p: BaseDesk, private v: FileView, private file: TFile, private at: number) { super(p.app); this.on.add(at); }
  onOpen() {
    this.modalEl.addClasses(["bd-modal", "bd-askpages"]); this.titleEl.setText("Pages to send");
    const pen = this.v instanceof PenView ? this.v : null, doc = pen ? { numPages: pen.pageCount } : (this.v as any).viewer?.child?.pdfViewer?.pdfViewer?.pdfDocument, el = this.contentEl; if (!doc) { this.close(); return; }
    const bar = el.createDiv({ cls: "bd-askpages-bar" }), count = bar.createSpan();
    bar.createEl("button", { cls: "bd-link", text: "Only this page" }).onclick = () => { this.on = new Set([this.at]); show(); };
    const all = el.createDiv({ cls: "bd-row" }), t = all.createDiv({ cls: "bd-row-title" }); all.toggle(!pen); t.createDiv({ text: "Whole PDF" }); t.createDiv({ cls: "bd-under", text: `${doc.numPages} pages, as text` });
    all.createEl("button", { cls: "bd-button", text: "Attach" }).onclick = () => this.send(doc, Array.from({ length: doc.numPages }, (_, i) => i + 1), true);
    const grid = el.createDiv({ cls: "bd-askpages-grid" });
    this.watch = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) { this.watch?.unobserve(s.target); const c = s.target as HTMLElement; void (pen ? pen.things.image(+c.dataset.n! - 1, 220) : draw(doc, +c.dataset.n!, 220)).then((cv) => c.querySelector(".bd-page-pic")?.appendChild(cv)).catch(() => {}); } }, { root: grid, rootMargin: "300px" });
    for (let n = 1; n <= doc.numPages; n++) {
      const c = grid.createDiv({ cls: "bd-page", attr: { "data-n": String(n) } }), b = c.createEl("button", { cls: "bd-page-pic", attr: { "aria-label": "Page " + n } });
      c.createDiv({ cls: "bd-page-foot", text: String(n) }); this.watch.observe(c);
      b.onclick = () => { if (this.on.has(n)) this.on.delete(n); else if (this.on.size >= 10) { new Notice("Up to 10 pages. Attach the whole PDF for more."); return; } else this.on.add(n); show(); };
    }
    const foot = el.createDiv({ cls: "bd-modal-foot" }); foot.createSpan({ cls: "bd-under", text: "Only these pages go to the AI, when you ask." });
    const done = foot.createEl("button", { cls: "bd-solid", text: "Done" }); done.onclick = () => this.send(doc, [...this.on].sort((a, b) => a - b), false);
    const show = () => { count.setText(`${this.on.size} of 10`); done.disabled = !this.on.size; grid.querySelectorAll<HTMLElement>(".bd-page").forEach((c) => { const on = this.on.has(+c.dataset.n!); c.toggleClass("is-on", on); c.querySelector("button")!.setAttribute("aria-pressed", String(on)); }); };
    show(); grid.querySelector(`[data-n="${this.at}"]`)?.scrollIntoView({ block: "center" });
  }
  private send(doc: any, pages: number[], all: boolean) {
    this.close();
    if (this.v instanceof PenView) { const v = this.v; void (async () => { const chat = await this.p.openChat(), name = this.p.store.name(this.file); for (const n of pages) chat.attach({ name: `${name}, page ${n}`, image: (await v.things.image(n - 1, 1200)).toDataURL("image/jpeg", 0.85) }); })().catch((e: Error) => new Notice(e.message)); return; }
    void (async () => {
      let text = "", cut = 0; const blank: number[] = [];
      for (const n of pages) {
        const t = (await (await doc.getPage(n)).getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? "\n" : "")).join("").trim();
        if (!t) { blank.push(n); continue; }
        if (text.length + t.length > 400000) { cut = n; break; } text += `Page ${n}\n${t}\n\n`;
      }
      const chat = await this.p.openChat(), name = this.p.store.name(this.file);
      if (text) chat.attach({ name: `${name}, ${all ? "all pages" : pages.length > 1 ? "pages " + pages.join(", ") : "page " + pages[0]}`, text });
      if (!all) for (const n of blank) chat.attach({ name: `${name}, page ${n}`, image: (await draw(doc, n, 1000)).toDataURL("image/jpeg", 0.85) });
      if (cut) new Notice(`The book is long: pages 1 to ${cut - 1} are attached.`, 8000);
      if (all && blank.length) new Notice(text ? `${blank.length} pages are only pictures and were left out.` : "This PDF is only pictures. Choose up to 10 pages instead.", 8000);
    })().catch((e) => new Notice((e as Error).message));
  }
  onClose() { this.watch?.disconnect(); this.contentEl.empty(); }
}
async function draw(doc: any, n: number, wide: number) {
  const page = await doc.getPage(n), one = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: wide / one.width }), cv = createEl("canvas");
  cv.width = view.width; cv.height = view.height; await page.render({ canvasContext: cv.getContext("2d")!, viewport: view }).promise; return cv;
}
