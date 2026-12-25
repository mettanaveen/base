import { App, TFile, loadPdfJs } from "obsidian";
import type { Engines } from "./engines";
import { EXCAL } from "./engines";
import type { Kind } from "./data";
import { readPage } from "./pen/ink";
import { thumb } from "./pen/thumb";

const W = 280, KEEP = 90;

/** A page as you read it: no marks of the file, no empty parts. */
export function plainPage(text: string, meeting = false) {
  const out: string[] = [];
  for (let l of text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").replace(/%%[\s\S]*?%%/g, "").split(/\r?\n/)) {
    if (/^\s*\|?\s*:?-{2,}[-:|\s]*$/.test(l) || /^\s*(```|~~~)/.test(l) || /^\s*!\[\[[^\]]*\]\]\s*$/.test(l) || /^\s*[-*+] \[.\]\s*$/.test(l)) continue;
    const head = /^#{1,6}\s/.test(l);
    if (/^\s*\|.*\|\s*$/.test(l)) l = l.trim().slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim()).join("   ");
    l = l.replace(/^#{1,6}\s+/, "").replace(/^(\s*)[-*+] \[[^ ]\]\s+/, "$1\u2611 ").replace(/^(\s*)[-*+] \[ \]\s+/, "$1\u2610 ").replace(/^(\s*)[-*+]\s+/, "$1\u2022 ").replace(/^>\s?/, "")
      .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|==|~~|`/g, "").replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, "$1$2").trimEnd();
    out.push(head && meeting ? "\u0000" + l : l);
  }
  // A new meeting has its headings but nothing under them yet; those say nothing on a small picture.
  return out.filter((l, i) => l[0] !== "\u0000" || (() => { const n = out.slice(i + 1).find((x) => x.trim()); return !!n && n[0] !== "\u0000"; })()).join("\n").replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 700);
}

/** Small pictures of real pages and boards, drawn one at a time and only when on screen. */
export class Previews {
  private made = new Map<string, string>();
  private queue: (() => Promise<void>)[] = [];
  private busy = false;
  private eye = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { this.eye.unobserve(e.target); const w = this.wants.get(e.target); if (w) { this.queue.push(w); void this.next(); } }
  }, { rootMargin: "200px" });
  private wants = new WeakMap<Element, () => Promise<void>>();

  /** The notebook with the writing on a PDF. */
  twin: (pdf: TFile) => TFile | null = () => null;
  constructor(private app: App, private engines: Engines) {}
  stop() { this.eye.disconnect(); this.queue = []; this.made.clear(); }

  into(el: HTMLElement, file: TFile, kind: Kind) {
    const key = `${file.path}|${file.stat.mtime}`;
    const show = (src: string) => { el.empty(); el.createEl("img", { attr: { src, alt: "", draggable: "false" } }); };
    if (kind === "image") { show(this.app.vault.getResourcePath(file)); return; }
    const had = this.made.get(key);
    if (had) { show(had); return; }
    this.wants.set(el, async () => {
      if (!el.isConnected) return;
      if (kind === "note" || kind === "thought" || kind === "meeting") {
        el.empty(); el.createDiv({ cls: "bd-mini", text: plainPage(await this.app.vault.cachedRead(file), kind === "meeting") });
        return;
      }
      const src = kind === "notebook" ? await this.notebook(file) : kind === "board" ? await this.board(file) : kind === "pdf" ? await this.cover(file) : null;
      if (!src) return;
      this.made.set(key, src);
      if (this.made.size > KEEP) this.made.delete(this.made.keys().next().value!);
      if (el.isConnected) show(src);
    });
    this.eye.observe(el);
  }

  private async next() {
    if (this.busy) return;
    this.busy = true;
    for (let w = this.queue.shift(); w; w = this.queue.shift()) {
      try { await w(); } catch (e) { console.debug("Base Desk: no preview", e); }
      await sleep(10);
    }
    this.busy = false;
  }

  /** FineNotes draws a page wherever its notebook is embedded; borrow that picture. */
  async notebook(file: TFile, page = 1, width = W): Promise<string | null> {
    if (file.extension === "basepen") return thumb(this.app, readPage(await this.app.vault.cachedRead(file), page), 1, Math.round(width * 1.6));
    const make = (this.app as any).embedRegistry?.embedByExtension?.md;
    if (!make) return null;
    const box = document.body.createDiv({ cls: "bd-offstage" });
    box.style.width = width + "px";
    const sub = "#Page " + page;
    const e = make({ app: this.app, linktext: file.path + sub, sourcePath: "", containerEl: box, displayMode: true, depth: 0 }, file, sub);
    try {
      e.load?.(); await e.loadFile?.();
      for (let i = 0; i < 40; i++) {
        await sleep(75);
        const c = box.querySelector<HTMLCanvasElement>("canvas");
        if (c?.width && this.painted(c)) return c.toDataURL("image/jpeg", 0.8);
      }
      return null;
    } finally { e.unload?.(); box.remove(); }
  }
  private painted(c: HTMLCanvasElement) {
    const d = c.getContext("2d")!.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
    return d[3] > 0;
  }

  async board(file: TFile): Promise<string | null> {
    if (file.extension === "canvas" || !this.engines.get(EXCAL)) return null;
    const ea = (window as any).ExcalidrawAutomate?.getAPI?.();
    if (!ea) return null;
    try {
      // Excalidraw draws a picture of a placeholder for an empty board.
      const now = await ea.getSceneFromFile?.(file).catch(() => null); if (now && !(now.elements ?? []).some((x: any) => !x.isDeleted)) return null;
      const svg: SVGSVGElement = await ea.createSVG(file.path, true, { withBackground: false, withTheme: false }, undefined, "light", 10);
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    } finally { ea.destroy?.(); }
  }

  /** A very big PDF is not opened only for a picture; its notebook can still show the first page. */
  private async cover(file: TFile) {
    const own = await this.pdf(file).catch(() => null); if (own) return own;
    const t = this.twin(file); return t ? this.notebook(t) : null;
  }
  private async pdf(file: TFile): Promise<string | null> {
    if (file.stat.size > 60e6) return null; // too big to open only for a picture
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(await this.app.vault.readBinary(file)) }).promise;
    try {
      const page = await doc.getPage(1), v = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (W * 1.6) / v.width });
      const c = document.createElement("canvas");
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
      return c.toDataURL("image/jpeg", 0.75);
    } finally { void doc.destroy(); }
  }
}
