import { type App, loadPdfJs } from "obsidian";
import { type Page, W } from "./ink";
interface Pic { cv: HTMLCanvasElement; scale: number }
interface Job { n: number; scale: number; part: [number, number, number, number] | null }

/** The pages of a PDF as pictures under the ink. The PDF itself is only read, never changed. */
export class Back {
  private pics = new Map<number, Pic>(); private part: (Pic & { n: number; r: [number, number, number, number] }) | null = null;
  private want: Job[] = []; private busy: { job: Job; stop: () => void } | null = null; private gone = false;
  /** writing: nothing is started while the pen is down. ready: page n has a better picture now. */
  constructor(private doc: any, private writing: () => boolean, private ready: (n: number) => void) {}
  static async open(app: App, path: string) {
    const f = app.vault.getFileByPath(path); if (!f) throw new Error(`The PDF "${path}" is not here`);
    const lib = await loadPdfJs(); return lib.getDocument({ data: new Uint8Array(await app.vault.readBinary(f)) }).promise;
  }
  static async pages(doc: any, from = 1): Promise<Page[]> {
    const out: Page[] = []; for (let i = from; i <= doc.numPages; i += 24) out.push(...(await Promise.all(Array.from({ length: Math.min(24, doc.numPages - i + 1) }, async (_, k) => { const v = (await doc.getPage(i + k)).getViewport({ scale: 1 }); return { strokes: [], h: Math.round((W * v.height) / v.width), pdf: i + k }; })))); return out;
  }
  /** One page as a picture of its own. */
  async shot(n: number, width: number): Promise<HTMLCanvasElement> { const page = await this.doc.getPage(n), one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: width / one.width }), cv = createEl("canvas"); cv.width = Math.max(1, Math.round(v.width)); cv.height = Math.max(1, Math.round(v.height)); const c = cv.getContext("2d", { alpha: false })!; c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); await page.render({ canvasContext: c, viewport: v }).promise; return cv; }
  private said = new Map<number, string>();
  async words(n: number): Promise<string> { let t = this.said.get(n); if (t === undefined) { t = (await (await this.doc.getPage(n)).getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? "\n" : "")).join("") as string; this.said.set(n, t); } return t; }
  private at = new Map<number, number[][]>();
  /** Where the printed words are, in page units: left, top, right, bottom. */
  async lines(n: number): Promise<number[][]> {
    let l = this.at.get(n); if (l) return l; const page = await this.doc.getPage(n), v = page.getViewport({ scale: 1 }), k = W / v.width, long = createEl("canvas").getContext("2d")!; l = []; long.font = "20px serif";
    for (const i of (await page.getTextContent()).items as any[]) {
      if (!i.str?.trim() || Math.abs(i.transform[1]) > 0.01) continue; const [a, b] = v.convertToViewportPoint(i.transform[4], i.transform[5]) as number[], size = Math.hypot(i.transform[2], i.transform[3]), all = long.measureText(i.str).width || 1;
      for (const m of (i.str as string).matchAll(/\S+/g)) { const s = a + (i.width * long.measureText(i.str.slice(0, m.index)).width) / all, e = a + (i.width * long.measureText(i.str.slice(0, m.index! + m[0].length)).width) / all; l.push([s * k, (b - size * 0.82) * k, e * k, (b + size * 0.24) * k]); }
    }
    this.at.set(n, l); return l;
  }
  get count() { return this.doc.numPages as number; }
  /** Draws what there is now. */
  /** Where page n lies in its frame: left, top and size. Its own shape is kept. */
  place(n: number, frame: number[]): [number, number, number, number] { const p = this.pics.get(n), h = p ? (W * p.cv.height) / p.cv.width : (W * frame[3]) / frame[2], k = Math.min(frame[2] / W, frame[3] / h); return [frame[0] + (frame[2] - W * k) / 2, frame[1] + (frame[3] - h * k) / 2, k, h]; }
  paint(c: CanvasRenderingContext2D, n: number, frame: number[], fine: boolean) {
    const p = this.pics.get(n); if (!p) return; const [x, y, k, h] = this.place(n, frame); c.save(); c.translate(x, y); c.scale(k, k); c.drawImage(p.cv, 0, 0, W, h); const q = this.part; if (fine && q?.n === n) c.drawImage(q.cv, q.r[0], q.r[1], q.r[2] - q.r[0], q.r[3] - q.r[1]); c.restore();
  }
  /** What the screen shows now, most needed first. The rest is let go. */
  need(jobs: Job[], keep: Set<number>) {
    for (const [n, p] of this.pics) if (!keep.has(n)) { p.cv.width = p.cv.height = 0; this.pics.delete(n); } if (this.part && !jobs.some((j) => j.part && j.n === this.part!.n)) { this.part.cv.width = this.part.cv.height = 0; this.part = null; }
    this.want = jobs.filter((j) => !this.has(j)); if (this.busy && !jobs.some((j) => same(j, this.busy!.job))) this.busy.stop(); void this.next();
  }
  private has(j: Job) { const q = j.part ? this.part : this.pics.get(j.n); return !!q && Math.abs(q.scale - j.scale) < 0.001 && (!j.part || (this.part!.n === j.n && j.part.every((v, i) => Math.abs(v - this.part!.r[i]) < 0.01))); }
  private async next() {
    if (this.busy || this.gone) return; if (this.writing()) { if (this.want.length) window.setTimeout(() => void this.next(), 250); return; }
    const j = this.want.shift(); if (!j) return; let task: any = null, off = false; this.busy = { job: j, stop: () => { off = true; task?.cancel(); } };
    const cv = createEl("canvas");
    try {
      const page = await this.doc.getPage(j.n); if (off) return; const one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: (j.scale * W) / one.width }), r = j.part, x = r ? Math.round(r[0] * j.scale) : 0, y = r ? Math.round(r[1] * j.scale) : 0;
      cv.width = r ? Math.round((r[2] - r[0]) * j.scale) : Math.round(v.width); cv.height = r ? Math.round((r[3] - r[1]) * j.scale) : Math.round(v.height); if (!cv.width || !cv.height) return;
      const c = cv.getContext("2d", { alpha: false })!; c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); task = page.render({ canvasContext: c, viewport: v, transform: r ? [1, 0, 0, 1, -x, -y] : undefined }); await task.promise; if (off || this.gone) return;
      if (r) { if (this.part) this.part.cv.width = 0; this.part = { cv, scale: j.scale, n: j.n, r }; } else { const o = this.pics.get(j.n); if (o) o.cv.width = 0; this.pics.set(j.n, { cv, scale: j.scale }); } this.ready(j.n);
    } catch (e) { if (!off && (e as Error)?.name !== "RenderingCancelledException") console.error("Base Pen: PDF page", j.n, e); } finally { this.busy = null; void this.next(); }
  }
  close() { this.gone = true; this.busy?.stop(); for (const p of this.pics.values()) p.cv.width = 0; this.pics.clear(); void this.doc.destroy?.(); }
}
const same = (a: Job, b: Job) => a.n === b.n && Math.abs(a.scale - b.scale) < 0.001 && String(a.part) === String(b.part);
