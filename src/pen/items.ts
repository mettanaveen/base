import type { App, TFile } from "obsidian";
import { graph, math, table } from "./parts";
/** Things on a page that are not ink: typed text, pictures and sticky notes. */
interface Place { x: number; y: number; w: number; h: number; /** turned, radians */ r?: number; /** lies above the ink of the first layer */ up?: 1; /** marks of what it was before: joining two versions, those go */ was?: string[] }
export interface Words extends Place { t: "text"; text: string; size: number; c?: string; font?: string; bold?: 1; italic?: 1; under?: 1; strike?: 1; align?: "center" | "right" | "justify"; line?: number; fill?: string; edge?: string }
export interface Photo extends Place { t: "pic"; path: string; fx?: 1; fy?: 1; crop?: [number, number, number, number] }
export interface Sticky extends Place { t: "note"; c: string; text?: string; size?: number }
/** Covers what lies under it until it is tapped. */
export interface Tape extends Place { t: "tape"; c?: string; open?: 1; /** drawn by hand: its way in parts of the box, x, y, …, and how wide */ way?: number[]; broad?: number }
export interface Table extends Place { t: "table"; cells: string[][]; size: number; head?: 1; cols?: number[]; rows?: number[] }
/** range: from and to of x, then of y. */
export interface Graph extends Place { t: "graph"; f: string[]; range: [number, number, number, number]; deg?: 1 }
export interface Formula extends Place { t: "math"; tex: string; size: number; c?: string }
export type Item = Words | Photo | Sticky | Tape | Table | Graph | Formula;

/** The same thing at another place and size. */
export const placed = <T extends Item>(i: T, x: number, y: number, k: number): T => ({ ...i, x, y, w: i.w * k, h: i.h * k, ...("size" in i && i.size ? { size: i.size * k } : {}), ...("rows" in i && i.rows ? { rows: i.rows.map((q) => q * k) } : {}), ...("broad" in i && i.broad ? { broad: i.broad * k } : {}) });
export const FONTS: Record<string, string> = { sans: "Helvetica, Arial, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "Menlo, Consolas, monospace" };
/** A picture from the vault, read as data: a page that shows it can then still be exported, which is not so with a link to the file. */
export async function load(app: App, f: TFile): Promise<HTMLImageElement> {
  const e = f.extension.toLowerCase(), url = URL.createObjectURL(new Blob([await app.vault.readBinary(f)], { type: e === "svg" ? "image/svg+xml" : e === "jpg" ? "image/jpeg" : "image/" + e })), i = createEl("img");
  try { i.src = url; await i.decode(); return i; } finally { URL.revokeObjectURL(url); }
}
/** The lines of a text as they fit into its width. */
export function wrap(text: string, w: number, long: (s: string) => number): string[] {
  const out: string[] = [];
  for (const row of text.split("\n")) {
    let now = ""; for (const word of row.split(/(?<=\s)/)) {
      if (now && long((now + word).trimEnd()) > w + 0.5) { out.push(now.trimEnd()); now = ""; }
      if (long(word.trimEnd()) <= w + 0.5) { now += word; continue; }
      for (const ch of word) { if (now && long(now + ch) > w) { out.push(now); now = ""; } now += ch; } // longer than the box: broken where it ends
    } out.push(now.trimEnd());
  } return out;
}
export function item(c: CanvasRenderingContext2D, i: Item, photo: (path: string) => HTMLImageElement | null) {
  c.save(); if (i.r) { const x = i.x + i.w / 2, y = i.y + i.h / 2; c.translate(x, y); c.rotate(i.r); c.translate(-x, -y); }
  if (i.t === "note") { c.fillStyle = i.c; c.fillRect(i.x, i.y, i.w, i.h); c.fillStyle = "rgba(0,0,0,.06)"; c.fillRect(i.x, i.y, i.w, Math.min(i.h, i.w * 0.16)); if (i.text) { const size = i.size ?? 22, step = size * 1.25; c.fillStyle = "#111"; c.font = `${size}px ${FONTS.sans}`; c.textAlign = "left"; c.textBaseline = "alphabetic"; wrap(i.text, i.w - 24, (s) => c.measureText(s).width).forEach((l, n) => { const y = i.y + i.w * 0.16 + step * (n + 1); if (y < i.y + i.h) c.fillText(l, i.x + 12, y); }); } }
  else if (i.t === "table") table(c, i, wrap); else if (i.t === "graph") graph(c, i); else if (i.t === "math") { const m = math(c, i.tex, i.size, i.c); m.draw(i.x, i.y + m.up); }
  else if (i.t === "tape" && i.way) { c.strokeStyle = i.c ?? "#c9c9c9"; c.lineWidth = i.broad ?? 30; c.lineCap = c.lineJoin = "round"; c.globalAlpha = i.open ? 0.18 : 1; c.beginPath(); for (let k = 0; k < i.way.length; k += 2) c.lineTo(i.x + i.way[k] * i.w, i.y + i.way[k + 1] * i.h); c.stroke(); }
  else if (i.t === "tape") { c.fillStyle = i.c ?? "#c9c9c9"; if (i.open) { c.globalAlpha = 0.18; c.fillRect(i.x, i.y, i.w, i.h); c.globalAlpha = 1; } else c.fillRect(i.x, i.y, i.w, i.h); c.strokeStyle = i.c ?? "#a5a5a5"; c.lineWidth = 1; c.setLineDash([5, 4]); c.strokeRect(i.x, i.y, i.w, i.h); c.setLineDash([]); }
  else if (i.t === "pic") {
    const p = photo(i.path);
    if (!p) { c.strokeStyle = "#bbb"; c.lineWidth = 1; c.strokeRect(i.x, i.y, i.w, i.h); }
    else { if (i.fx || i.fy) { const x = i.x + i.w / 2, y = i.y + i.h / 2; c.translate(x, y); c.scale(i.fx ? -1 : 1, i.fy ? -1 : 1); c.translate(-x, -y); } const [a, b, w, h] = i.crop ?? [0, 0, 1, 1], pw = p.naturalWidth, ph = p.naturalHeight; c.drawImage(p, a * pw, b * ph, w * pw, h * ph, i.x, i.y, i.w, i.h); }
  } else {
    if (i.fill) { c.fillStyle = i.fill; c.fillRect(i.x, i.y, i.w, i.h); }
    if (i.edge) { c.strokeStyle = i.edge; c.lineWidth = 1.5; c.strokeRect(i.x - 4, i.y - 4, i.w + 8, i.h + 8); }
    c.font = `${i.italic ? "italic " : ""}${i.bold ? "700 " : ""}${i.size}px ${FONTS[i.font ?? "sans"] ?? `"${i.font}", ${FONTS.sans}`}`; c.fillStyle = i.c ?? "#111"; c.textBaseline = "alphabetic"; c.textAlign = i.align === "center" ? "center" : i.align === "right" ? "right" : "left";
    const step = i.size * (i.line ?? 1.25), x = i.align === "center" ? i.x + i.w / 2 : i.align === "right" ? i.x + i.w : i.x;
    wrap(i.text, i.w, (s) => c.measureText(s).width).forEach((l, n) => { const y = i.y + step * n + step / 2 + i.size * 0.35; c.fillText(l, x, y); if (!l || (!i.under && !i.strike)) return; const w = c.measureText(l).width, a = i.align === "center" ? x - w / 2 : i.align === "right" ? x - w : x; if (i.under) c.fillRect(a, y + i.size * 0.12, w, i.size / 16); if (i.strike) c.fillRect(a, y - i.size * 0.28, w, i.size / 16); });
  }
  c.restore();
}
