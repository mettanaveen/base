/**
 * Where the pen will be a moment from now. The screen always shows ink a little late; drawn ahead by just that much, it lies under the tip.
 * It learns from the hand that writes: each guess is compared with where the pen really went, a few milliseconds later. Only numbers about speed are kept, never what was written.
 */
export const STEP_MS = 4, TAPS = 8, FAR = [2, 4, 6, 8, 10]; // speeds of the last 32 ms, guesses 8 to 40 ms ahead
export interface Learnt { w: number[][]; n: number }
type P3 = [number, number, number];
export class Ahead {
  w: number[][]; n = 0; private P: number[][]; private x: number[] = []; private y: number[] = []; private t = 0; private last: P3 | null = null;
  constructor(from: Learnt, private trust = 400) { this.w = from.w.map((r) => [...r]); this.n = from.n; this.P = Array.from({ length: TAPS }, (_, i) => Array.from({ length: TAPS }, (_, j) => (i === j ? 1 / trust : 0))); }
  start(p: P3) { this.x = [p[0]]; this.y = [p[1]]; this.t = p[2]; this.last = p; }
  /** A true position of the pen. */
  add(p: P3, learn = true) {
    const a = this.last; if (!a) { this.start(p); return; } if (p[2] <= a[2]) { if (p[2] === a[2]) this.last = p; return; } if (p[2] - a[2] > 60) { this.start(p); return; }
    while (this.t + STEP_MS <= p[2]) { this.t += STEP_MS; const f = Math.max(0, Math.min(1, (this.t - a[2]) / (p[2] - a[2]))); this.x.push(a[0] + (p[0] - a[0]) * f); this.y.push(a[1] + (p[1] - a[1]) * f); if (learn) this.learn(); }
    this.last = p; if (this.x.length > 64) { this.x.splice(0, 32); this.y.splice(0, 32); }
  }
  private speeds(end: number, l: number[]): number[] { return Array.from({ length: TAPS }, (_, k) => (end - k > 0 ? l[end - k] - l[end - k - 1] : 0)); }
  private learn() {
    const far = FAR[FAR.length - 1], end = this.x.length - 1 - far; if (end < 2) return; const a = this.speeds(end, this.x), b = this.speeds(end, this.y), v = Math.hypot(a[0], b[0]); if (v < 0.02) return; const g = 1 / (v + 0.3);
    for (const [u, l] of [[a, this.x], [b, this.y]] as const) {
      const P = this.P, Pu = P.map((r) => r.reduce((s, q, j) => s + q * u[j], 0)), d = 1 / g + u.reduce((s, q, i) => s + q * Pu[i], 0), K = Pu.map((q) => q / d);
      FAR.forEach((h, m) => { const e = l[end + h] - l[end] - this.w[m].reduce((s, q, i) => s + q * u[i], 0); for (let i = 0; i < TAPS; i++) this.w[m][i] += K[i] * e; });
      for (let i = 0; i < TAPS; i++) for (let j = 0; j < TAPS; j++) P[i][j] = Math.min(1, P[i][j] - K[i] * Pu[j]); for (let i = 0; i < TAPS; i++) P[i][i] *= 1.0004;
    }
    this.n++;
  }
  /** Points from the pen to where it will be `ms` after its last true position. */
  guess(ms: number): number[] {
    const z = this.last, n = this.x.length - 1; if (!z || ms < 1 || n < 2) return []; const a = this.speeds(n, this.x), b = this.speeds(n, this.y), miss = TAPS - Math.min(TAPS, n); // a new line: the speeds before it are taken to be the first one
    if (miss) for (let k = n; k < TAPS; k++) { a[k] = a[n - 1] ?? 0; b[k] = b[n - 1] ?? 0; } const v = Math.hypot(a[0], b[0]) / STEP_MS; if (v < 0.02) return [];
    const at = (t: number): [number, number] => { const q = Math.min(FAR.length, t / STEP_MS / FAR[0]) - 1, i = Math.max(0, Math.min(FAR.length - 2, Math.floor(q))), f = q - i, put = (u: number[], m: number) => this.w[m].reduce((s, r, k) => s + r * u[k], 0), mix = (u: number[]) => (q < 0 ? put(u, 0) * (q + 1) : put(u, i) + (put(u, i + 1) - put(u, i)) * f); return [mix(a), mix(b)]; };
    const late = z[2] - this.t, most = v * ms * 1.35 + 1, soft = miss ? 0.75 : 1, gx = this.x[n], gy = this.y[n], out: number[] = [];
    for (const t of ms > 12 ? [ms / 2, ms] : [ms]) { let [x, y] = at(t + late); x = (x + gx - z[0]) * soft; y = (y + gy - z[1]) * soft; const l = Math.hypot(x, y); if (l > most) { x *= most / l; y *= most / l; } out.push(z[0] + x, z[1] + y); }
    return out;
  }
}
/** What it starts from, before it knows the hand. */
export const plain = (): Learnt => ({ n: 0, w: FAR.map((h) => Array.from({ length: TAPS }, (_, k) => (k === 0 ? h * 0.9 : 0))) });
/** A first knowledge of handwriting, learnt from made-up strokes. */
export const first = (): Learnt => ({ n: 0, w: [[2.883, 0.009, -0.249, -0.315, -0.306, -0.131, -0.001, 0.092], [7.927, -1.021, -1.201, -1.068, -0.85, -0.288, 0.137, 0.295], [14.739, -2.913, -2.75, -2.215, -1.616, -0.43, 0.451, 0.55], [22.659, -5.302, -4.728, -3.629, -2.517, -0.547, 0.894, 0.787], [30.871, -7.739, -6.829, -5.149, -3.495, -0.672, 1.355, 0.966]] });
