import { type App } from "obsidian";
import { type Doc, H, W, pen, sheet, whole } from "./ink";
import { item, load } from "./items";
import { Back } from "./pdf";
/** A small picture of one page. */
export async function thumb(app: App, d: Doc, n = 1, width = 450, short = false): Promise<string | null> {
  const g = d.pages[n - 1]; if (!g) return null; const full = g.h ?? H, h = short ? Math.min(full, Math.max(120, ...g.strokes.map((s) => s.box[3]), ...(g.items ?? []).map((i) => i.y + i.h)) + 30) : full, k = width / W, cv = createEl("canvas"); cv.width = width; cv.height = Math.round(h * k); const c = cv.getContext("2d", { alpha: false })!, all = [0, 0, W, h], pics = new Map<string, HTMLImageElement>();
  for (const i of g.items ?? []) if (i.t === "pic" && !pics.has(i.path)) { const f = app.vault.getFileByPath(i.path); if (!f) continue; try { pics.set(i.path, await load(app, f)); } catch { /* not a picture any more */ } }
  c.setTransform(k, 0, 0, k, 0, 0); sheet(c, g.paper ?? (g.pdf ? "blank" : d.paper), all, h, g.bg);
  const path = g.from ?? d.pdf, book = path ? app.vault.getFileByPath(path) : null;
  if (g.pdf && book && book.stat.size < 60e6) { let doc: any = null; try { doc = await Back.open(app, book.path); const page = await doc.getPage(g.pdf), one = page.getViewport({ scale: 1 }), f = g.frame ?? all, s = Math.min(f[2] / one.width, f[3] / one.height), v = page.getViewport({ scale: s * k }), o = createEl("canvas"); o.width = Math.round(v.width); o.height = Math.round(v.height); await page.render({ canvasContext: o.getContext("2d")!, viewport: v }).promise; c.drawImage(o, f[0] + (f[2] - one.width * s) / 2, f[1] + (f[3] - one.height * s) / 2, one.width * s, one.height * s); } catch (e) { console.debug("Base Pen: no picture of the PDF", e); } finally { void doc?.destroy?.(); } }
  const photo = (p: string) => pics.get(p) ?? null; for (const i of g.items ?? []) if (!i.up) item(c, i, photo);
  d.layers.forEach((l, i) => { pen(c); if (!l.off) for (const s of g.strokes) if ((s.l ?? 0) === l.id) whole(c, s); if (!i) for (const x of g.items ?? []) if (x.up) item(c, x, photo); }); return cv.toDataURL("image/jpeg", 0.8);
}
