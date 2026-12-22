/** Things on a page that are not ink: typed text, pictures and sticky notes. */
interface Place { x: number; y: number; w: number; h: number; /** turned, radians */ r?: number; /** lies above the ink of the first layer */ up?: 1 }
export interface Words extends Place { t: "text"; text: string; size: number; c?: string; font?: string; bold?: 1; italic?: 1; under?: 1; strike?: 1; align?: "center" | "right" | "justify"; line?: number; fill?: string }
export interface Photo extends Place { t: "pic"; path: string; fx?: 1; fy?: 1; crop?: [number, number, number, number] }
export interface Sticky extends Place { t: "note"; c: string }
export type Item = Words | Photo | Sticky;

const FONTS: Record<string, string> = { sans: "Helvetica, Arial, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "Menlo, Consolas, monospace" };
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
  if (i.t === "note") { c.fillStyle = i.c; c.fillRect(i.x, i.y, i.w, i.h); c.fillStyle = "rgba(0,0,0,.06)"; c.fillRect(i.x, i.y, i.w, Math.min(i.h, i.w * 0.16)); }
  else if (i.t === "pic") {
    const p = photo(i.path);
    if (!p) { c.strokeStyle = "#bbb"; c.lineWidth = 1; c.strokeRect(i.x, i.y, i.w, i.h); }
    else { if (i.fx || i.fy) { const x = i.x + i.w / 2, y = i.y + i.h / 2; c.translate(x, y); c.scale(i.fx ? -1 : 1, i.fy ? -1 : 1); c.translate(-x, -y); } const [a, b, w, h] = i.crop ?? [0, 0, 1, 1], pw = p.naturalWidth, ph = p.naturalHeight; c.drawImage(p, a * pw, b * ph, w * pw, h * ph, i.x, i.y, i.w, i.h); }
  } else {
    if (i.fill) { c.fillStyle = i.fill; c.fillRect(i.x, i.y, i.w, i.h); }
    c.font = `${i.italic ? "italic " : ""}${i.bold ? "700 " : ""}${i.size}px ${FONTS[i.font ?? "sans"] ?? `"${i.font}", ${FONTS.sans}`}`; c.fillStyle = i.c ?? "#111"; c.textBaseline = "alphabetic"; c.textAlign = i.align === "center" ? "center" : i.align === "right" ? "right" : "left";
    const step = i.size * (i.line ?? 1.25), x = i.align === "center" ? i.x + i.w / 2 : i.align === "right" ? i.x + i.w : i.x;
    wrap(i.text, i.w, (s) => c.measureText(s).width).forEach((l, n) => { const y = i.y + step * n + step / 2 + i.size * 0.35; c.fillText(l, x, y); if (!l || (!i.under && !i.strike)) return; const w = c.measureText(l).width, a = i.align === "center" ? x - w / 2 : i.align === "right" ? x - w : x; if (i.under) c.fillRect(a, y + i.size * 0.12, w, i.size / 16); if (i.strike) c.fillRect(a, y - i.size * 0.28, w, i.size / 16); });
  }
  c.restore();
}
