import { exact, make, open, parse, say, N } from "./math";
/** Sums and graphs, through the one maths engine. */
type F = (x: number) => number;
/** A formula in x. Null when it cannot be read, or has other letters without a value. */
export function formula(text: string, deg = false, vars: Record<string, number> = {}): F | null {
  try { if (!text.trim()) return null; const n = parse(text.replace(/:/g, "/")); if (open(n).some((l) => l !== "x" && !(l in vars))) return null; const f = make(n, deg), v: Record<string, number> = { ...vars, x: 0 }; return (x) => { v.x = x; return f(v); }; } catch { return null; }
}
/** "12*3 =" gets its answer. Null when it is not a sum. */
export function answer(line: string): string | null {
  const m = /^(.*\d.*)=\s*$/.exec(line); if (!m) return null; let n: N; try { n = parse(m[1].replace(/^.*?[=]\s*/, "").replace(/:/g, "/")); if (open(n).length || letters(n)) return null; } catch { return null; }
  const e = exact(n); if (e && e.q === 1n && e.p.toString().length <= 40) return e.p.toString(); const v = make(n)({}); return Number.isFinite(v) ? say(v).replace("−", "-") : null;
}
const letters = (n: N): boolean => (n.k === "x" ? true : n.k === "neg" ? letters(n.a) : n.k === "b" ? letters(n.a) || letters(n.b) : n.k === "f" ? n.s === "rnd" : false);
