/* Base Pen test. Own code, nothing packed inside. */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => BasePen
});
module.exports = __toCommonJS(main_exports);
var import_obsidian3 = require("obsidian");

// src/ink.ts
var empty = () => ({ pages: [{ strokes: [] }], layers: [{ id: 0, name: "Layer 1" }], paper: "blank" });
var W = 1e3;
var H = 1414;
var GAP = 24;
var wide = (s, i) => {
  const x = Math.min(0.3, Math.max(0, s.w - 3) * 0.06);
  return s.w * (0.35 + x + (1.15 - 2 * x) * s.p[i * 3 + 2]);
};
var count = (s) => s.p.length / 3;
function put(s, x, y, force, least) {
  const n = s.p.length;
  if (n) {
    if (Math.hypot(x - s.p[n - 3], y - s.p[n - 2]) < least) return false;
    force = s.p[n - 1] + (force - s.p[n - 1]) * (s.w > 3 ? 0.65 : 0.4);
  }
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(force * 1e3) / 1e3);
  const r = s.w, b = s.box;
  if (x - r < b[0]) b[0] = x - r;
  if (y - r < b[1]) b[1] = y - r;
  if (x + r > b[2]) b[2] = x + r;
  if (y + r > b[3]) b[3] = y + r;
  return true;
}
var fresh = (w, o = {}) => ({ ...o.k ? { k: 1 } : {}, ...o.c ? { c: o.c } : {}, ...o.l ? { l: o.l } : {}, w, p: [], box: [1e9, 1e9, -1e9, -1e9] });
function pieces(c, s, from, to) {
  const p = s.p;
  let was = 0;
  for (let i = Math.max(1, from); i < to; i++) {
    const a = (i - 1) * 3, b = i * 3, w = wide(s, i - 1);
    if (!was || Math.abs(w - was) > was * 0.02) {
      if (was) c.stroke();
      c.lineWidth = was = w;
      c.beginPath();
      if (i === 1) c.moveTo(p[0], p[1]);
      else c.moveTo((p[a - 3] + p[a]) / 2, (p[a - 2] + p[a + 1]) / 2);
    }
    c.quadraticCurveTo(p[a], p[a + 1], (p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2);
  }
  if (was) c.stroke();
}
function tail(c, s, ahead = []) {
  const p = s.p, n = p.length;
  if (!n) return;
  const r = wide(s, n / 3 - 1);
  if (n === 3 && !ahead.length) {
    c.beginPath();
    c.arc(p[0], p[1], r / 2, 0, 7);
    c.fill();
    return;
  }
  c.lineWidth = r;
  c.beginPath();
  if (n > 3) c.moveTo((p[n - 6] + p[n - 3]) / 2, (p[n - 5] + p[n - 2]) / 2);
  else c.moveTo(p[0], p[1]);
  c.lineTo(p[n - 3], p[n - 2]);
  for (let i = 0; i < ahead.length; i += 2) c.lineTo(ahead[i], ahead[i + 1]);
  c.stroke();
}
var YELLOW = "#ffe45c";
function band(c, s) {
  const p = s.p, n = p.length;
  c.lineWidth = s.w;
  c.strokeStyle = s.c ?? YELLOW;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 3; i < n; i += 3) c.quadraticCurveTo(p[i - 3], p[i - 2], (p[i - 3] + p[i]) / 2, (p[i - 2] + p[i + 1]) / 2);
  c.lineTo(p[n - 3] + (n === 3 ? 0.01 : 0), p[n - 2]);
  c.stroke();
}
function whole(c, s) {
  if (!s.k) {
    c.strokeStyle = c.fillStyle = s.c ?? INK;
    pieces(c, s, 1, count(s));
    tail(c, s);
    return;
  }
  c.save();
  c.globalCompositeOperation = "multiply";
  band(c, s);
  c.restore();
}
var INK = "#111";
function pen(c, s) {
  c.lineCap = "round";
  c.lineJoin = "round";
  c.strokeStyle = c.fillStyle = s?.c ?? INK;
}
var STEP = 40;
function sheet(c, kind, r, H2) {
  c.fillStyle = "#fff";
  c.fillRect(0, 0, W, H2);
  if (kind === "blank") return;
  const a = Math.max(1, Math.floor(r[1] / STEP)), b = Math.min(Math.ceil(H2 / STEP) - 1, Math.ceil(r[3] / STEP)), l = Math.max(1, Math.floor(r[0] / STEP)), m = Math.min(W / STEP - 1, Math.ceil(r[2] / STEP));
  if (kind === "dotted") {
    c.fillStyle = "#b5b5b5";
    for (let y = a; y <= b; y++) for (let x = l; x <= m; x++) c.fillRect(x * STEP - 1, y * STEP - 1, 2, 2);
    return;
  }
  c.strokeStyle = "#dadada";
  c.lineWidth = 1;
  c.beginPath();
  for (let y = a; y <= b; y++) {
    c.moveTo(0, y * STEP);
    c.lineTo(W, y * STEP);
  }
  if (kind === "squared") for (let x = l; x <= m; x++) {
    c.moveTo(x * STEP, 0);
    c.lineTo(x * STEP, H2);
  }
  c.stroke();
}
function touches(s, ax, ay, bx, by, r) {
  const b = s.box;
  if (Math.max(ax, bx) + r < b[0] || Math.min(ax, bx) - r > b[2] || Math.max(ay, by) + r < b[1] || Math.min(ay, by) - r > b[3]) return false;
  const p = s.p, near = r + s.w / 2;
  if (p.length === 3) return far(p[0], p[1], ax, ay, bx, by) <= near;
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i - 3], y = p[i - 2], u = p[i], v = p[i + 1];
    if (cross(x, y, u, v, ax, ay, bx, by) || Math.min(far(x, y, ax, ay, bx, by), far(u, v, ax, ay, bx, by), far(ax, ay, x, y, u, v), far(bx, by, x, y, u, v)) <= near) return true;
  }
  return false;
}
function far(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
function cross(a, b, c, d, e, f, g, h) {
  const side = (x, y, u, v, s, t) => (u - x) * (t - y) - (v - y) * (s - x);
  return side(a, b, c, d, e, f) * side(a, b, c, d, g, h) < 0 && side(e, f, g, h, a, b) * side(e, f, g, h, c, d) < 0;
}
var write = (d) => `{"base-pen":1,"paper":"${d.paper}","layers":${JSON.stringify(d.layers)},${d.pdf ? `"pdf":${JSON.stringify(d.pdf)},` : ""}"pages":[${d.pages.map((g) => `
${g.h || g.pdf ? `{"h":${g.h ?? H},"pdf":${g.pdf ?? 0},"s":` : ""}[${g.strokes.map((s) => s.text ?? (s.text = `{${s.k ? '"k":1,' : ""}${s.c ? `"c":"${s.c}",` : ""}${s.l ? `"l":${s.l},` : ""}"w":${s.w},"p":[${s.p.join()}]}`)).join(",\n")}]${g.h || g.pdf ? "}" : ""}`).join(",")}
]}
`;
function read(text) {
  if (!text.trim()) return empty();
  const d = JSON.parse(text);
  if (d?.["base-pen"] !== 1 || !Array.isArray(d.pages)) throw new Error("not a pen page");
  const pages = d.pages.map((g) => ({ ...g.h > 0 ? { h: g.h } : {}, ...g.pdf > 0 ? { pdf: g.pdf } : {}, strokes: (Array.isArray(g) ? g : g.s).map((x) => {
    if (typeof x.w !== "number" || !Array.isArray(x.p) || !x.p.length || x.p.length % 3 || x.p.some((n) => typeof n !== "number")) throw new Error("a stroke is damaged");
    const s = fresh(x.w, { k: x.k === 1 ? 1 : void 0, c: /^#[0-9a-f]{3,6}$/i.test(x.c) ? x.c : void 0, l: Number.isInteger(x.l) ? x.l : void 0 });
    s.p = x.p;
    const b = s.box;
    for (let i = 0; i < s.p.length; i += 3) {
      b[0] = Math.min(b[0], s.p[i] - s.w);
      b[1] = Math.min(b[1], s.p[i + 1] - s.w);
      b[2] = Math.max(b[2], s.p[i] + s.w);
      b[3] = Math.max(b[3], s.p[i + 1] + s.w);
    }
    return s;
  }) }));
  const layers = (Array.isArray(d.layers) ? d.layers : []).filter((l) => Number.isInteger(l?.id)).map((l) => ({ id: l.id, name: String(l.name ?? "Layer"), ...l.off ? { off: 1 } : {} }));
  if (!layers.length) layers.push({ id: 0, name: "Layer 1" });
  for (const g of pages) for (const s of g.strokes) if (!layers.some((l) => l.id === (s.l ?? 0))) layers.push({ id: s.l ?? 0, name: "Layer " + (layers.length + 1) });
  return { pages: pages.length ? pages : [{ strokes: [] }], layers, paper: ["lined", "squared", "dotted"].includes(d.paper) ? d.paper : "blank", ...typeof d.pdf === "string" && d.pdf ? { pdf: d.pdf } : {} };
}
function expect(l, ms) {
  const n = l.length;
  if (ms <= 0 || n < 3) return [];
  const z = l[n - 1];
  let m = n - 2;
  while (m > 0 && z[2] - l[m][2] < 8) m--;
  let a = m - 1;
  while (a > 0 && l[m][2] - l[a][2] < 8) a--;
  if (a < 0) {
    const d = z[2] - l[m][2], q = ms * 0.6;
    if (m !== 0 || d < 5 || d > 60) return [];
    const x = (z[0] - l[0][0]) / d, y = (z[1] - l[0][1]) / d;
    return Math.hypot(x, y) < 0.05 ? [] : [z[0] + x * q, z[1] + y * q];
  }
  const d1 = z[2] - l[m][2], d0 = l[m][2] - l[a][2];
  if (d1 <= 0 || d0 <= 0 || d1 > 60 || d0 > 60) return [];
  const vx = (z[0] - l[m][0]) / d1, vy = (z[1] - l[m][1]) / d1, ux = (l[m][0] - l[a][0]) / d0, uy = (l[m][1] - l[a][1]) / d0, v = Math.hypot(vx, vy), u = Math.hypot(ux, uy);
  if (v < 0.02 || u < 1e-3) return [];
  const turn = Math.max(0, (vx * ux + vy * uy) / (v * u)), t = ms * turn * Math.min(1, v / u), gap = (d0 + d1) / 2, ax = (vx - ux) / gap * 0.7, ay = (vy - uy) / gap * 0.7;
  const at = (q) => [z[0] + vx * q + ax * q * (q + d1) / 2, z[1] + vy * q + ay * q * (q + d1) / 2];
  return t < 1 ? [] : [...at(t / 2), ...at(t)];
}
function cut(s, ax, ay, bx, by, r) {
  if (!touches(s, ax, ay, bx, by, r)) return null;
  r += s.w / 2;
  const p = s.p, out = [];
  let now = fresh(s.w, s), gone = false;
  const add = (x, y, f) => {
    if (far(x, y, ax, ay, bx, by) <= r) {
      gone = true;
      if (now.p.length > 3) out.push(now);
      if (now.p.length) now = fresh(s.w, s);
    } else keep(now, x, y, f);
  };
  add(p[0], p[1], p[2]);
  for (let i = 3; i < p.length; i += 3) {
    const x = p[i - 3], y = p[i - 2], l = Math.hypot(p[i] - x, p[i + 1] - y), near = Math.min(far(x, y, ax, ay, bx, by), far(p[i], p[i + 1], ax, ay, bx, by), far(ax, ay, x, y, p[i], p[i + 1]), far(bx, by, x, y, p[i], p[i + 1])) <= r + 1 || cross(x, y, p[i], p[i + 1], ax, ay, bx, by);
    const n = near ? Math.ceil(l / 1.5) : 1;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      add(x + (p[i] - x) * t, y + (p[i + 1] - y) * t, p[i - 1] + (p[i + 2] - p[i - 1]) * t);
    }
  }
  if (now.p.length > 3) out.push(now);
  return gone ? out : null;
}
function keep(s, x, y, f) {
  s.p.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(f * 1e3) / 1e3);
  const r = s.w, b = s.box;
  b[0] = Math.min(b[0], x - r);
  b[1] = Math.min(b[1], y - r);
  b[2] = Math.max(b[2], x + r);
  b[3] = Math.max(b[3], y + r);
}
function shift(s, f, size) {
  const n = fresh(Math.round(s.w * size * 100) / 100, s);
  for (let i = 0; i < s.p.length; i += 3) {
    const [x, y] = f(s.p[i], s.p[i + 1]);
    keep(n, x, y, s.p[i + 2]);
  }
  return n;
}
function inside(s, loop) {
  const step = Math.max(1, Math.floor(count(s) / 24)) * 3;
  let hit = 0, all = 0;
  for (let i = 0; i < s.p.length; i += step) {
    all++;
    const x = s.p[i], y = s.p[i + 1];
    let odd = false;
    for (let a = 0, b = loop.length - 2; a < loop.length; b = a, a += 2) if (loop[a + 1] > y !== loop[b + 1] > y && x < (loop[b] - loop[a]) * (y - loop[a + 1]) / (loop[b + 1] - loop[a + 1]) + loop[a]) odd = !odd;
    if (odd) hit++;
  }
  return hit / all > 0.6;
}
var around = (l) => {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const s of l) {
    b[0] = Math.min(b[0], s.box[0]);
    b[1] = Math.min(b[1], s.box[1]);
    b[2] = Math.max(b[2], s.box[2]);
    b[3] = Math.max(b[3], s.box[3]);
  }
  return b;
};
function shape(s) {
  const p = [];
  for (let i = 0; i < s.p.length; i += 3) p.push([s.p[i], s.p[i + 1]]);
  const n = p.length;
  if (n < 4) return null;
  let long = 0;
  for (let i = 1; i < n; i++) long += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  const a = p[0], z = p[n - 1], gap = Math.hypot(z[0] - a[0], z[1] - a[1]);
  if (long < 25) return null;
  if (gap > long * 0.88 && p.every(([x, y]) => far(x, y, a[0], a[1], z[0], z[1]) < 4 + gap * 0.07)) return { line: true, pts: [a, z] };
  if (gap > Math.max(20, long * 0.22)) return null;
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0;
  if (w < 12 || h < 12) return null;
  const size = Math.hypot(w, h), off = (d) => p.reduce((m2, [x, y]) => m2 + d(x, y), 0) / n / size, edge = (c2) => (x, y) => Math.min(...c2.map((q, i) => {
    const o = c2[(i + 1) % c2.length];
    return far(x, y, q[0], q[1], o[0], o[1]);
  }));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  let b = a, c = a, m = -1;
  for (const q of p) {
    const d = Math.hypot(q[0] - cx, q[1] - cy);
    if (d > m) {
      m = d;
      b = q;
    }
  }
  m = -1;
  for (const q of p) {
    const d = Math.hypot(q[0] - b[0], q[1] - b[1]);
    if (d > m) {
      m = d;
      c = q;
    }
  }
  let t = a;
  m = -1;
  for (const q of p) {
    const d = far(q[0], q[1], b[0], b[1], c[0], c[1]);
    if (d > m) {
      m = d;
      t = q;
    }
  }
  const tri = [b, c, t], round = off((x, y) => {
    const g = Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2));
    return g < 0.01 ? size : Math.abs(1 - 1 / g) * Math.hypot(x - cx, y - cy);
  }), all = [[round, "o"], [off(edge(box)), "b"], [off(edge(tri)), "t"]], best = all.sort((u, v) => u[0] - v[0])[0];
  if (best[0] > 0.05) return null;
  if (best[1] === "o") {
    const same2 = Math.abs(w - h) < 0.12 * Math.max(w, h), rx = same2 ? (w + h) / 4 : w / 2, ry = same2 ? (w + h) / 4 : h / 2;
    return { line: false, pts: Array.from({ length: 73 }, (_, i) => [cx + rx * Math.cos(i / 36 * Math.PI), cy + ry * Math.sin(i / 36 * Math.PI)]) };
  }
  const k = best[1] === "b" ? box : tri;
  return { line: false, pts: [...k, k[0]] };
}
function even(like, pts, round = pts.length > 10) {
  const s = fresh(like.w, like);
  pts.forEach(([x, y], i) => {
    const o = pts[i - 1];
    if (o && !round) {
      const n = Math.ceil(Math.hypot(x - o[0], y - o[1]) / 12);
      for (let k = 1; k < n; k++) keep(s, o[0] + (x - o[0]) * k / n, o[1] + (y - o[1]) * k / n, 0.5);
    }
    for (let k = 0; k < (round ? 1 : 3); k++) keep(s, x, y, 0.5);
  });
  return s;
}

// src/view.ts
var import_obsidian2 = require("obsidian");

// src/pdf.ts
var import_obsidian = require("obsidian");
var Back = class {
  /** writing: nothing is started while the pen is down. ready: page n has a better picture now. */
  constructor(doc, writing, ready) {
    this.doc = doc;
    this.writing = writing;
    this.ready = ready;
    this.pics = /* @__PURE__ */ new Map();
    this.part = null;
    this.want = [];
    this.busy = null;
    this.gone = false;
  }
  static async open(app, path) {
    const f = app.vault.getFileByPath(path);
    if (!f) throw new Error(`The PDF "${path}" is not here`);
    const lib = await (0, import_obsidian.loadPdfJs)();
    return lib.getDocument({ data: new Uint8Array(await app.vault.readBinary(f)) }).promise;
  }
  static async pages(doc) {
    const out = [];
    for (let i = 1; i <= doc.numPages; i += 24) out.push(...await Promise.all(Array.from({ length: Math.min(24, doc.numPages - i + 1) }, async (_, k) => {
      const v = (await doc.getPage(i + k)).getViewport({ scale: 1 });
      return { strokes: [], h: Math.round(W * v.height / v.width), pdf: i + k };
    })));
    return out;
  }
  get count() {
    return this.doc.numPages;
  }
  /** Draws what there is now. */
  paint(c, n, h, fine) {
    const p = this.pics.get(n);
    if (p) c.drawImage(p.cv, 0, 0, W, h);
    const q = this.part;
    if (fine && q?.n === n) c.drawImage(q.cv, q.r[0], q.r[1], q.r[2] - q.r[0], q.r[3] - q.r[1]);
  }
  /** What the screen shows now, most needed first. The rest is let go. */
  need(jobs, keep2) {
    for (const [n, p] of this.pics) if (!keep2.has(n)) {
      p.cv.width = p.cv.height = 0;
      this.pics.delete(n);
    }
    if (this.part && !jobs.some((j) => j.part && j.n === this.part.n)) {
      this.part.cv.width = this.part.cv.height = 0;
      this.part = null;
    }
    this.want = jobs.filter((j) => !this.has(j));
    if (this.busy && !jobs.some((j) => same(j, this.busy.job))) this.busy.stop();
    void this.next();
  }
  has(j) {
    const q = j.part ? this.part : this.pics.get(j.n);
    return !!q && Math.abs(q.scale - j.scale) < 1e-3 && (!j.part || this.part.n === j.n && j.part.every((v, i) => Math.abs(v - this.part.r[i]) < 0.01));
  }
  async next() {
    if (this.busy || this.gone) return;
    if (this.writing()) {
      if (this.want.length) window.setTimeout(() => void this.next(), 250);
      return;
    }
    const j = this.want.shift();
    if (!j) return;
    let task = null, off = false;
    this.busy = { job: j, stop: () => {
      off = true;
      task?.cancel();
    } };
    const cv = createEl("canvas");
    try {
      const page = await this.doc.getPage(j.n);
      if (off) return;
      const one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: j.scale * W / one.width }), r = j.part, x = r ? Math.round(r[0] * j.scale) : 0, y = r ? Math.round(r[1] * j.scale) : 0;
      cv.width = r ? Math.round((r[2] - r[0]) * j.scale) : Math.round(v.width);
      cv.height = r ? Math.round((r[3] - r[1]) * j.scale) : Math.round(v.height);
      if (!cv.width || !cv.height) return;
      const c = cv.getContext("2d", { alpha: false });
      c.fillStyle = "#fff";
      c.fillRect(0, 0, cv.width, cv.height);
      task = page.render({ canvasContext: c, viewport: v, transform: r ? [1, 0, 0, 1, -x, -y] : void 0 });
      await task.promise;
      if (off || this.gone) return;
      if (r) {
        if (this.part) this.part.cv.width = 0;
        this.part = { cv, scale: j.scale, n: j.n, r };
      } else {
        const o = this.pics.get(j.n);
        if (o) o.cv.width = 0;
        this.pics.set(j.n, { cv, scale: j.scale });
      }
      this.ready(j.n);
    } catch (e) {
      if (!off && e?.name !== "RenderingCancelledException") console.error("Base Pen: PDF page", j.n, e);
    } finally {
      this.busy = null;
      void this.next();
    }
  }
  close() {
    this.gone = true;
    this.busy?.stop();
    for (const p of this.pics.values()) p.cv.width = 0;
    this.pics.clear();
    void this.doc.destroy?.();
  }
};
var same = (a, b) => a.n === b.n && Math.abs(a.scale - b.scale) < 1e-3 && String(a.part) === String(b.part);

// src/view.ts
var VIEW = "base-pen-test";
var MOST = 105e5;
var ERASER = 9;
var INKS = [["Black", INK], ["Grey", "#8a8a8a"], ["Blue", "#1f4fd8"], ["Red", "#c8281e"], ["Green", "#1d7a3a"]];
var MARKS = [["Yellow", YELLOW], ["Grey", "#d2d2d2"], ["Pink", "#ffb3cf"], ["Blue", "#a9d6ff"], ["Green", "#b9ecae"]];
var PAPERS = [["blank", "Blank"], ["lined", "Lined"], ["squared", "Squared"], ["dotted", "Dotted"]];
var PenView = class extends import_obsidian2.TextFileView {
  constructor() {
    super(...arguments);
    this.pages = [{ strokes: [] }];
    this.broken = null;
    this.x = 0;
    this.y = 0;
    this.z = 1;
    this.dpr = 1;
    this.vw = 0;
    this.vh = 0;
    this.left = 0;
    this.top = 0;
    this.placed = false;
    this.cache = /* @__PURE__ */ new Map();
    this.tool = "pen";
    this.rubs = "eraser";
    this.width = 3;
    this.ink = INK;
    this.broad = 26;
    this.mark = YELLOW;
    this.layers = empty().layers;
    this.paper = "blank";
    this.back_ = null;
    this.tops = [];
    this.layer = 0;
    this.menuEl = null;
    this.menuOf = "";
    this.still = 0;
    this.rest = [0, 0];
    this.snap = null;
    this.finger = false;
    this.lead = 16;
    this.way = [];
    this.done = [];
    this.undone = [];
    // what the pen does now
    this.id = null;
    this.on = 0;
    this.now = null;
    this.drawn = 0;
    this.rubbing = null;
    this.loop = null;
    this.sel = null;
    this.lifted = null;
    this.saveLater = 0;
    this.since = 0;
    this.last = [0, 0];
    this.dirty = null;
    // fingers
    this.hands = /* @__PURE__ */ new Map();
    this.from = null;
    this.moved = 0;
    this.vx = 0;
    this.vy = 0;
    this.vt = 0;
    this.glide = 0;
    this.lastPen = 0;
    this.frame = 0;
    this.settle = 0;
    this.lag = [];
    this.cost = [];
    this.rate = [];
    this.gaps = [];
    this.byWidth = {};
    this.slow = 0;
    this.frames = 0;
    this.palms = 0;
    this.cut = 0;
    this.seen = 0;
    this.kind = "";
    this.buttons = {};
    this.late = false;
    /** More rows, from the plugin or the web page. */
    this.extra = [];
    this.start = 0;
    this.beat = 0;
    this.first = 0;
    this.begin = [];
    this.lateStart = 0;
    /** Lines that are on the screen but not yet in the picture of their page. */
    this.owed = [];
    this.chores = 0;
    // ---- lasso ----
    this.quiet = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };
  }
  getViewType() {
    return VIEW;
  }
  getIcon() {
    return "pen-line";
  }
  // ---- file ----
  getViewData() {
    return this.broken ?? write({ pages: this.pages, layers: this.layers, paper: this.paper, pdf: this.pdf });
  }
  setViewData(data, clear) {
    this.end(false);
    this.unselect();
    window.clearTimeout(this.saveLater);
    this.since = 0;
    try {
      const d = read(data);
      this.pages = d.pages;
      this.layers = d.layers;
      this.paper = d.paper;
      this.broken = null;
      this.tops = [];
      void this.under(d.pdf);
      if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id;
    } catch (e) {
      this.broken = data;
      this.pages = [{ strokes: [] }];
      new import_obsidian2.Notice(`This page could not be read (${e.message}). It is left as it is.`, 0);
    }
    this.done = [];
    this.undone = [];
    this.owed = [];
    this.cache.clear();
    if (clear) this.placed = false;
    this.measure();
    this.state();
  }
  clear() {
    Object.assign(this, empty());
    this.tops = [];
    void this.under(void 0);
    this.layer = 0;
    this.broken = null;
    this.done = [];
    this.undone = [];
    this.owed = [];
    this.cache.clear();
  }
  /** Puts a PDF under the pages. Without it the ink stays, on white paper. */
  async under(path) {
    if (path === this.pdf && (this.back_ || !path)) return;
    this.pdf = path;
    this.back_?.close();
    this.back_ = null;
    if (!path) return;
    try {
      const doc = await Back.open(this.app, path);
      if (this.pdf !== path) {
        void doc.destroy?.();
        return;
      }
      if (!this.pages.some((g) => g.pdf)) {
        const had = this.pages, made = await Back.pages(doc);
        if (this.pdf !== path) return;
        this.pages = [...made, ...had.filter((g) => g.strokes.length)];
        this.tops = [];
        this.cache.clear();
        this.placed = false;
        this.changed();
      }
      this.back_ = new Back(doc, () => this.id !== null, (n) => {
        this.pages.forEach((g, i) => {
          if (g.pdf === n) this.redo(i, [0, 0, W, this.tall(i)]);
        });
        if (this.id === null && performance.now() - this.lastPen > 300) this.paint(true);
        else {
          this.late = true;
          this.rested();
        }
      });
      this.measure();
    } catch (e) {
      new import_obsidian2.Notice(`${e.message}. What you wrote is still here.`, 9e3);
    }
  }
  changed() {
    this.state();
    if (this.broken !== null) return;
    if (!this.since) this.since = performance.now();
    this.plan();
  }
  /** Saves in a pause of the hand: writing the file in the middle of a word costs a picture. After 10 seconds it does not wait any more. */
  plan() {
    window.clearTimeout(this.saveLater);
    this.saveLater = window.setTimeout(() => {
      const t = performance.now();
      if (this.id !== null || t - this.lastPen < 900 && t - this.since < 1e4) this.plan();
      else this.keepNow();
    }, 1e3);
  }
  keepNow() {
    if (!this.since) return;
    window.clearTimeout(this.saveLater);
    this.since = 0;
    if (this.broken === null && this.file) void this.save();
  }
  // ---- looks ----
  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass("bp");
    el.closest(".workspace-leaf-content")?.addClass("bp-leaf");
    const bar = el.createDiv({ cls: "bp-bar", attr: { role: "toolbar", "aria-label": "Tools" } });
    const add = (key, icon, name, go) => {
      const b = bar.createEl("button", { attr: { "aria-label": name } });
      (0, import_obsidian2.setIcon)(b, icon);
      b.onclick = go;
      return this.buttons[key] = b;
    };
    const use = (key, t) => () => {
      const same2 = this.tool === t();
      this.tool = t();
      this.unselect();
      if (same2) this.menu(key);
      else this.shut();
      this.state();
    };
    add("pen", "pen-line", "Pen", use("pen", () => "pen"));
    add("marker", "highlighter", "Highlighter", use("marker", () => "marker"));
    add("eraser", "eraser", "Eraser", use("eraser", () => this.rubs));
    add("lasso", "lasso", "Lasso", () => {
      this.tool = "lasso";
      this.shut();
      this.state();
    });
    add("undo", "undo-2", "Undo", () => this.back());
    add("redo", "redo-2", "Redo", () => this.again());
    add("layers", "layers", "Layers", () => this.menu("layers"));
    add("paper", "notebook-text", "Paper", () => this.menu("paper"));
    add("more", "ellipsis", "More", () => this.menu("more"));
    for (const k of ["pen", "marker", "eraser", "layers", "paper", "more"]) this.buttons[k].addClass("has-more");
    this.box = el.createDiv({ cls: "bp-paper" });
    this.base = this.box.createEl("canvas");
    this.live = this.box.createEl("canvas");
    this.b = this.base.getContext("2d", { alpha: false });
    this.l = this.live.getContext("2d");
    this.panel = el.createDiv({ cls: "bp-panel" });
    this.panel.hide();
    const on = (t, f) => this.registerDomEvent(this.live, t, f, { passive: false });
    on("pointerdown", (e) => this.down(e));
    on("pointermove", (e) => this.move(e));
    on("pointerup", (e) => this.up(e, false));
    on("pointercancel", (e) => this.up(e, true));
    on("lostpointercapture", (e) => this.up(e, false));
    on("pointerleave", (e) => {
      if (this.id === null && e.pointerType !== "touch") this.wipe();
    });
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"]) on(t, this.quiet);
    for (const t of ["contextmenu", "selectstart", "dragstart"]) on(t, (e) => e.preventDefault());
    on("wheel", (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY / 200), e.clientX - this.left, e.clientY - this.top);
      else {
        this.x -= e.deltaX;
        this.y -= e.deltaY;
      }
      this.look();
    });
    this.registerDomEvent(document, "visibilitychange", () => {
      if (document.hidden) {
        this.end(false);
        this.keepNow();
      }
    });
    this.scope?.register(["Mod"], "z", () => {
      this.back();
      return false;
    });
    this.scope?.register(["Mod", "Shift"], "z", () => {
      this.again();
      return false;
    });
    const o = new ResizeObserver(() => this.measure());
    o.observe(this.box);
    this.register(() => o.disconnect());
    this.measure();
    this.state();
  }
  async onClose() {
    this.end(false);
    this.unselect();
    window.clearTimeout(this.saveLater);
    window.clearTimeout(this.chores);
    this.owed = [];
    window.cancelAnimationFrame(this.frame);
    window.cancelAnimationFrame(this.glide);
    window.clearTimeout(this.settle);
    this.cache.clear();
    this.back_?.close();
    this.back_ = null;
    this.pdf = void 0;
  }
  onResize() {
    this.measure();
  }
  state() {
    const b = this.buttons;
    if (!b.pen) return;
    const mark = (k, on) => {
      b[k].toggleClass("is-on", on);
      b[k].setAttribute("aria-pressed", String(on));
    };
    for (const t of ["pen", "marker", "lasso"]) mark(t, this.tool === t);
    mark("eraser", this.tool === "eraser" || this.tool === "part");
    b.pen.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.ink}` });
    b.marker.setCssStyles({ boxShadow: `inset 0 -4px 0 ${this.mark}` });
    b.undo.disabled = !this.done.length;
    b.redo.disabled = !this.undone.length;
  }
  // ---- what a tool can do ----
  shut() {
    this.menuEl?.remove();
    this.menuEl = null;
    this.menuOf = "";
  }
  menu(key, again = false) {
    const was = this.menuOf;
    this.shut();
    if (was === key && !again) return;
    this.menuOf = key;
    const m = this.menuEl = this.contentEl.createDiv({ cls: "bp-menu" }), b = this.buttons[key], redo = () => {
      this.state();
      this.menu(key, true);
    };
    const title = (t) => m.createDiv({ cls: "bp-menu-title", text: t }), row = (t, on, go, icon = "") => {
      const x = m.createEl("button", { cls: "bp-row", attr: { "aria-pressed": String(on) } });
      if (icon) (0, import_obsidian2.setIcon)(x.createSpan(), icon);
      x.createSpan({ text: t });
      x.toggleClass("is-on", on);
      x.onclick = go;
      return x;
    };
    const line = () => m.createDiv({ cls: "bp-choices" }), widths = (l, now, scale, set) => {
      const d = line();
      l.forEach((w, i) => {
        const x = d.createEl("button", { attr: { "aria-label": ["Thin", "Medium", "Thick", "Very thick"][i] } });
        x.createSpan({ cls: "bp-dot" }).setCssStyles({ width: w * scale + "px", height: w * scale + "px" });
        x.toggleClass("is-on", w === now);
        x.onclick = () => {
          set(w);
          redo();
        };
      });
    };
    const colours = (l, now, set) => {
      const d = line();
      for (const [n, c] of l) {
        const x = d.createEl("button", { attr: { "aria-label": n } });
        x.createSpan({ cls: "bp-ink" }).setCssStyles({ background: c });
        x.toggleClass("is-on", c === now);
        x.onclick = () => {
          set(c);
          redo();
        };
      }
    };
    if (key === "pen") {
      title("Pen");
      widths([2, 3, 5, 8], this.width, 2, (w) => this.width = w);
      colours(INKS, this.ink, (c) => this.ink = c);
      m.createDiv({ cls: "bp-hint", text: "Hold the pen still at the end: a line gets straight, a circle, box or triangle gets clean." });
    }
    if (key === "marker") {
      title("Highlighter");
      widths([16, 26, 40], this.broad, 0.55, (w) => this.broad = w);
      colours(MARKS, this.mark, (c) => this.mark = c);
    }
    if (key === "eraser") {
      title("Eraser");
      for (const [t, n] of [["eraser", "Whole line"], ["part", "Only a part"]]) row(n, this.rubs === t, () => {
        this.tool = this.rubs = t;
        redo();
      });
    }
    if (key === "paper") {
      title("Paper");
      for (const [k, n] of PAPERS) row(n, this.paper === k, () => {
        this.paper = k;
        this.again2();
        this.changed();
        redo();
      });
    }
    if (key === "layers") {
      title("Layers");
      for (const l of [...this.layers].reverse()) {
        const d = m.createDiv({ cls: "bp-layer" }), x = d.createEl("button", { cls: "bp-row", text: l.name, attr: { "aria-pressed": String(l.id === this.layer) } });
        x.toggleClass("is-on", l.id === this.layer);
        x.onclick = () => {
          this.layer = l.id;
          if (l.off) this.see(l, true);
          redo();
        };
        const eye = d.createEl("button", { attr: { "aria-label": (l.off ? "Show " : "Hide ") + l.name } });
        (0, import_obsidian2.setIcon)(eye, l.off ? "eye-off" : "eye");
        eye.onclick = () => {
          this.see(l, !!l.off);
          redo();
        };
        const out = d.createEl("button", { attr: { "aria-label": "Delete " + l.name } });
        (0, import_obsidian2.setIcon)(out, "trash-2");
        out.disabled = this.layers.length < 2;
        out.onclick = () => {
          this.dropLayer(l);
          redo();
        };
      }
      row("Add a layer", false, () => {
        const was2 = this.layers, id = Math.max(...was2.map((l) => l.id)) + 1;
        let n = was2.length + 1;
        while (was2.some((l) => l.name === "Layer " + n)) n++;
        this.layers = [...was2, { id, name: "Layer " + n }];
        this.layer = id;
        this.did([{ page: 0, a: this.pages[0].strokes, b: this.pages[0].strokes, layers: [was2, this.layers] }]);
        redo();
      }, "plus");
      m.createDiv({ cls: "bp-hint", text: "You write, erase and lasso only on the marked layer." });
    }
    if (key === "more") {
      title("More");
      for (const [t, i, f] of this.extra) row(t, false, () => {
        this.shut();
        f();
      }, i);
      row("Fit the page", false, () => {
        this.placed = false;
        this.measure();
        this.shut();
      }, "maximize");
      row("Finger draws", this.finger, () => {
        this.finger = !this.finger;
        redo();
      }, "pointer");
      row("Line ahead: " + ["off", "normal", "strong"][[0, 16, 28].indexOf(this.lead)], this.lead > 0, () => {
        this.lead = this.lead === 0 ? 16 : this.lead === 16 ? 28 : 0;
        this.count();
        redo();
      }, "zap");
      row("Test: add 3000 strokes", false, () => {
        this.shut();
        this.fill();
      }, "waves");
      row("Numbers", this.panel.isShown(), () => {
        this.shut();
        this.numbers();
      }, "activity");
    }
    const top = b.getBoundingClientRect().top - this.contentEl.getBoundingClientRect().top;
    m.setCssStyles({ top: Math.max(4, Math.min(top, this.contentEl.clientHeight - m.offsetHeight - 4)) + "px" });
  }
  numbers() {
    this.panel.toggle(!this.panel.isShown());
    this.count();
  }
  /** Every page drawn anew. */
  again2() {
    this.unselect();
    for (const n of this.cache.keys()) this.redo(n, [0, 0, W, this.tall(n)]);
    this.paint(true);
  }
  see(l, on) {
    this.layers = this.layers.map((x) => x.id === l.id ? { id: x.id, name: x.name, ...on ? {} : { off: 1 } } : x);
    this.again2();
    this.changed();
  }
  dropLayer(l) {
    const was = this.layers, now = was.filter((x) => x.id !== l.id), step = this.pages.map((g, page) => ({ page, a: g.strokes, b: g.strokes.filter((s) => (s.l ?? 0) !== l.id) })).filter((c) => c.a.length !== c.b.length);
    let lost = 0;
    if (!step.length) step.push({ page: 0, a: this.pages[0].strokes, b: this.pages[0].strokes });
    step[0].layers = [was, now];
    for (const c of step) {
      lost += c.a.length - c.b.length;
      this.pages[c.page].strokes = c.b;
    }
    this.layers = now;
    if (this.layer === l.id) this.layer = now[now.length - 1].id;
    this.again2();
    this.did(step);
    if (lost) new import_obsidian2.Notice(`${l.name} is deleted with ${lost} ${lost === 1 ? "stroke" : "strokes"}. Undo brings it back.`, 6e3);
  }
  /** Strokes of the layers you see, lowest first, inside r. */
  draw(c, n, r, fine = false) {
    const g = this.pages[n];
    sheet(c, g.pdf ? "blank" : this.paper, r, this.tall(n));
    if (g.pdf) this.back_?.paint(c, g.pdf, this.tall(n), fine);
    pen(c);
    const all = g.strokes;
    for (const l of this.layers) if (!l.off) {
      for (const s of all) if ((s.l ?? 0) === l.id && !this.lifted?.has(s) && s.box[0] <= r[2] + 2 && s.box[2] >= r[0] - 2 && s.box[1] <= r[3] + 2 && s.box[3] >= r[1] - 2) whole(c, s);
    }
  }
  // ---- what is where ----
  measure() {
    if (!this.box) return;
    const r = this.box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.left = r.left;
    this.top = r.top;
    const d = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (this.base.width !== w || this.base.height !== h || d !== this.dpr) {
      for (const c of [this.base, this.live]) {
        c.width = w;
        c.height = h;
      }
      this.dpr = d;
    }
    this.vw = r.width;
    this.vh = r.height;
    if (!this.placed) {
      this.placed = true;
      this.z = Math.min(1.6, (this.vw - 24) / W);
      this.x = (this.vw - W * this.z) / 2;
      this.y = 12;
    }
    this.look();
  }
  keep() {
    const w = W * this.z, h = (this.topOf(this.pages.length) - GAP) * this.z, m = 12;
    this.x = w + 2 * m <= this.vw ? (this.vw - w) / 2 : Math.min(m, Math.max(this.vw - w - m, this.x));
    this.y = h + 2 * m <= this.vh ? m : Math.min(m, Math.max(this.vh - h - m, this.y));
  }
  zoom(by, cx, cy) {
    const z = Math.min(8, Math.max(0.25, this.z * by)), k = z / this.z;
    this.x = cx - (cx - this.x) * k;
    this.y = cy - (cy - this.y) * k;
    this.z = z;
  }
  tall(n) {
    return this.pages[n]?.h ?? H;
  }
  topOf(n) {
    if (this.tops.length !== this.pages.length + 1) {
      let y = 0;
      this.tops = [0, ...this.pages.map((g) => y += (g.h ?? H) + GAP)];
    }
    return this.tops[n];
  }
  pageAt(wy) {
    let a = 0, b = this.pages.length - 1;
    while (a < b) {
      const m = a + b + 1 >> 1;
      if (this.topOf(m) - GAP / 2 <= wy) a = m;
      else b = m - 1;
    }
    return a;
  }
  /** Moved or zoomed: pictures at once, sharp lines when it is quiet. */
  look() {
    this.keep();
    if (!this.frame) this.frame = window.requestAnimationFrame(() => {
      this.frame = 0;
      this.paint(false);
    });
    window.clearTimeout(this.settle);
    this.settle = window.setTimeout(() => {
      if (this.id === null && !this.hands.size && !this.glide) this.paint(true);
      else this.look();
    }, 140);
  }
  want(n) {
    return Math.min(this.z * this.dpr, Math.sqrt(MOST / (W * this.tall(n))));
  }
  picture(n, sharp) {
    let c = this.cache.get(n);
    const scale = this.want(n);
    if (c && (!sharp || Math.abs(c.scale - scale) < 1e-3)) return c;
    const cv = c?.cv ?? createEl("canvas");
    cv.width = Math.round(W * scale);
    cv.height = Math.round(this.tall(n) * scale);
    c = { cv, scale };
    this.cache.set(n, c);
    this.redo(n, [0, 0, W, this.tall(n)]);
    return c;
  }
  /** Draws one part of a page's picture again. */
  redo(n, r) {
    this.pay();
    const c = this.cache.get(n);
    if (!c) return;
    const g = c.cv.getContext("2d", { alpha: false }), k = c.scale;
    const x = Math.floor(r[0] * k) - 1, y = Math.floor(r[1] * k) - 1, w = Math.ceil(r[2] * k) + 1 - x, h = Math.ceil(r[3] * k) + 1 - y;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.setTransform(k, 0, 0, k, 0, 0);
    this.draw(g, n, [r[0] - 2 / k, r[1] - 2 / k, r[2] + 2 / k, r[3] + 2 / k]);
    g.restore();
  }
  paint(sharp) {
    if (!this.vw || !this.b) return;
    this.pay();
    const c = this.b, d = this.dpr, z = this.z;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = this.around;
    c.fillRect(0, 0, this.base.width, this.base.height);
    const a = this.pageAt(-this.y / z), e = this.pageAt((this.vh - this.y) / z);
    if (sharp) this.order(a, e);
    for (const n of [...this.cache.keys()]) if (n < a || n > e || !this.pages[n]) {
      const x = this.cache.get(n);
      x.cv.width = x.cv.height = 0;
      this.cache.delete(n);
    }
    for (let n = a; n <= e; n++) {
      const lines = sharp && z * d > this.want(n) + 1e-3, hh = this.tall(n), px = this.x * d, py = (this.y + this.topOf(n) * z) * d;
      if (lines) {
        c.save();
        this.aim(c, n);
        c.beginPath();
        c.rect(0, 0, W, hh);
        c.clip();
        const l = -this.x / z, t = -this.y / z - this.topOf(n);
        this.draw(c, n, [l, t, l + this.vw / z, t + this.vh / z], true);
        c.restore();
      } else {
        const p = this.picture(n, sharp);
        c.drawImage(p.cv, Math.round(px), Math.round(py), Math.round(W * z * d), Math.round(hh * z * d));
      }
    }
    this.placeSel();
    if (this.now && !this.now.k && !this.snap) {
      c.save();
      this.aim(c, this.on);
      c.beginPath();
      c.rect(0, 0, W, this.tall(this.on));
      c.clip();
      pen(c, this.now);
      pieces(c, this.now, 1, count(this.now));
      c.restore();
    }
  }
  /** What the PDF has to draw: pages on the screen, the part you zoomed into, then the next page. */
  order(a, e) {
    const b = this.back_;
    if (!b) return;
    const jobs = [], keep2 = /* @__PURE__ */ new Set(), k = this.z * this.dpr;
    for (let n = a; n <= e; n++) {
      const g2 = this.pages[n];
      if (!g2.pdf) continue;
      keep2.add(g2.pdf);
      jobs.push({ n: g2.pdf, scale: this.want(n), part: null });
    }
    const m = this.pageAt((this.vh / 2 - this.y) / this.z), g = this.pages[m];
    if (g.pdf && k > this.want(m) + 1e-3) {
      const on = (v) => Math.round(v * k) / k, t = -this.y / this.z - this.topOf(m), r = [on(Math.max(0, -this.x / this.z)), on(Math.max(0, t)), on(Math.min(W, (this.vw - this.x) / this.z)), on(Math.min(this.tall(m), t + this.vh / this.z))];
      if (r[2] > r[0] && r[3] > r[1]) jobs.push({ n: g.pdf, scale: k, part: r });
    }
    const next = this.pages[e + 1];
    if (next?.pdf) {
      keep2.add(next.pdf);
      jobs.push({ n: next.pdf, scale: this.want(e + 1), part: null });
    }
    b.need(jobs, keep2);
  }
  get around() {
    return getComputedStyle(document.body).getPropertyValue("color-scheme") === "dark" || document.body.hasClass("theme-dark") ? "#2a2a2a" : "#e9e9e9";
  }
  aim(c, n) {
    const k = this.z * this.dpr;
    c.setTransform(k, 0, 0, k, this.x * this.dpr, (this.y + this.topOf(n) * this.z) * this.dpr);
  }
  // ---- the layer above: only the tip of the line, so it is quick to clear ----
  wipe() {
    const r = this.dirty;
    if (!r) return;
    this.l.setTransform(1, 0, 0, 1, 0, 0);
    this.l.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    this.dirty = null;
  }
  spot(xs, ys, by) {
    const w = this.live.width, h = this.live.height;
    this.dirty = [Math.max(0, Math.floor(Math.min(...xs) - by)), Math.max(0, Math.floor(Math.min(...ys) - by)), Math.min(w, Math.ceil(Math.max(...xs) + by)), Math.min(h, Math.ceil(Math.max(...ys) + by))];
  }
  ring(cx, cy, r, full) {
    this.wipe();
    const d = this.dpr, c = this.l;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.beginPath();
    c.arc(cx * d, cy * d, r * d, 0, 7);
    if (full) {
      c.fillStyle = "#111";
      c.fill();
    } else {
      c.strokeStyle = "#777";
      c.lineWidth = d;
      c.stroke();
    }
    this.spot([cx * d], [cy * d], r * d + 3 * d);
  }
  tip(ahead) {
    const s = this.now, k = this.z * this.dpr, n = s.p.length;
    this.wipe();
    if (!n) return;
    if (s.k || this.snap) {
      const g = this.l, oy2 = (this.y + this.topOf(this.on) * this.z) * this.dpr, ox = this.x * this.dpr;
      g.save();
      this.aim(g, this.on);
      g.beginPath();
      g.rect(0, 0, W, this.tall(this.on));
      g.clip();
      if (s.k) band(g, s);
      else {
        pen(g, s);
        whole(g, s);
      }
      g.restore();
      this.spot([s.box[0] * k + ox, s.box[2] * k + ox], [s.box[1] * k + oy2, s.box[3] * k + oy2], 4);
      return;
    }
    const c = this.l;
    c.save();
    this.aim(c, this.on);
    c.beginPath();
    c.rect(0, 0, W, this.tall(this.on));
    c.clip();
    pen(c, s);
    tail(c, s, ahead);
    c.restore();
    const xs = [s.p[n - 3]], ys = [s.p[n - 2]];
    if (n > 3) {
      xs.push(s.p[n - 6]);
      ys.push(s.p[n - 5]);
    }
    for (let i = 0; i < ahead.length; i += 2) {
      xs.push(ahead[i]);
      ys.push(ahead[i + 1]);
    }
    const oy = (this.y + this.topOf(this.on) * this.z) * this.dpr;
    this.spot(xs.map((x) => x * k + this.x * this.dpr), ys.map((y) => y * k + oy), s.w * k + 4);
  }
  // ---- hands ----
  at(e) {
    return [(e.clientX - this.left - this.x) / this.z, (e.clientY - this.top - this.y) / this.z - this.topOf(this.on)];
  }
  draws(e) {
    return e.pointerType === "pen" || e.pointerType === "mouse" && e.button === 0 || e.pointerType === "touch" && this.finger;
  }
  down(e) {
    e.preventDefault();
    const r = this.box.getBoundingClientRect();
    this.left = r.left;
    this.top = r.top;
    const t = performance.now();
    if (!this.draws(e)) {
      if (e.pointerType !== "touch") return;
      if (this.id !== null || t - this.lastPen < 400 || e.width > 70 || e.height > 70) {
        this.palms++;
        return;
      }
      window.cancelAnimationFrame(this.glide);
      this.glide = 0;
      this.hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.hands.size === 1) {
        this.from = { x: this.x, y: this.y, z: this.z, t };
        this.moved = 0;
      }
      this.vx = this.vy = 0;
      this.vt = t;
      this.hold(e);
      return;
    }
    if (this.broken !== null) {
      new import_obsidian2.Notice("This page could not be read, so nothing is written on it.");
      return;
    }
    if (this.id !== null) {
      if (e.pointerType === "touch") return;
      this.end(true);
    }
    if (this.hands.size) {
      if (this.from && t - this.from.t < 500) {
        this.x = this.from.x;
        this.y = this.from.y;
        this.z = this.from.z;
      }
      this.palms += this.hands.size;
      this.hands.clear();
      this.paint(false);
    }
    window.cancelAnimationFrame(this.glide);
    this.glide = 0;
    if (e.pointerType === "pen") this.lastPen = t;
    this.on = this.pageAt((e.clientY - this.top - this.y) / this.z);
    this.id = e.pointerId;
    this.kind = e.pointerType;
    this.seen = 0;
    this.hold(e);
    const [x, y] = this.at(e);
    this.last = [x, y];
    this.shut();
    this.snap = null;
    this.unselect();
    const back = e.button === 5 || (e.buttons & 32) !== 0;
    if (back || this.tool === "eraser" || this.tool === "part") {
      this.rubbing = this.pages[this.on].strokes;
      this.rub([[x, y]]);
      this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false);
      return;
    }
    if (this.tool === "lasso") {
      this.loop = [x, y];
      return;
    }
    this.live.toggleClass("is-marker", this.tool === "marker");
    const own = this.layers.find((l) => l.id === this.layer);
    if (own.off) this.see(own, true);
    this.now = this.tool === "marker" ? fresh(this.broad, { k: 1, c: this.mark === YELLOW ? void 0 : this.mark, l: this.layer }) : fresh(this.width, { c: this.ink === INK ? void 0 : this.ink, l: this.layer });
    this.rest = [e.clientX, e.clientY];
    this.wait();
    this.drawn = 1;
    this.way = [[x, y, e.timeStamp]];
    put(this.now, x, y, this.press(e), 0);
    this.tip([]);
    this.time(e, t, 1);
    this.start = t;
    this.first = 1;
    this.beat = t;
    this.watch();
  }
  /** Half a second without moving: the line becomes what it was meant to be. */
  wait() {
    window.clearTimeout(this.still);
    this.still = window.setTimeout(() => {
      const s = this.now;
      if (!s || this.snap || this.id === null) return;
      const f = shape(s);
      if (!f) return;
      this.snap = f.line ? "line" : "shape";
      this.now = even(s, f.pts);
      this.live.toggleClass("is-marker", !!s.k);
      this.paint(true);
      this.tip([]);
    }, 480);
  }
  /** Looks for frames that came late while writing. */
  watch() {
    window.requestAnimationFrame((t) => {
      var _a, _b;
      if (!this.now) return;
      const by = (_a = this.byWidth)[_b = this.now.w] ?? (_a[_b] = [0, 0]);
      by[1]++;
      if (this.first) {
        this.first = 0;
        this.begin.push(t - this.start);
        if (t - this.start > 25) this.lateStart++;
      }
      if (this.frames++ && t - this.beat > 25) {
        this.slow++;
        by[0]++;
      }
      if (t > this.beat) {
        this.gaps.push(t - this.beat);
        if (this.gaps.length > 2e3) this.gaps.splice(0, 1e3);
      }
      this.beat = t;
      this.watch();
    });
  }
  hold(e) {
    try {
      this.live.setPointerCapture(e.pointerId);
    } catch {
    }
  }
  press(e) {
    return e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
  }
  move(e) {
    if (e.pointerId !== this.id) {
      if (this.hands.has(e.pointerId)) {
        e.preventDefault();
        this.drag(e);
      } else if (this.id === null && e.pointerType !== "touch") {
        if (e.pointerType === "pen") this.lastPen = performance.now();
        if (!this.hands.size) this.ring(e.clientX - this.left, e.clientY - this.top, this.tool === "eraser" || this.tool === "part" ? this.rubber : 2.5, this.tool === "pen");
      }
      return;
    }
    e.preventDefault();
    const t = performance.now();
    if (e.pointerType === "pen") this.lastPen = t;
    const all = e.getCoalescedEvents?.() ?? [], list = all.length ? all : [e];
    this.seen += list.length;
    if (this.rubbing) {
      this.rub(list.map((q) => this.at(q)));
      this.ring(e.clientX - this.left, e.clientY - this.top, this.rubber, false);
      return;
    }
    if (this.loop) {
      for (const q of list) this.loop.push(...this.at(q));
      this.rope();
      return;
    }
    let s = this.now;
    if (!s) return;
    let more = false;
    if (this.snap) {
      if (this.snap === "line") {
        const [x, y] = this.at(e);
        this.now = even(s, [[s.p[0], s.p[1]], [x, y]]);
        this.tip([]);
      }
      return;
    }
    if (Math.hypot(e.clientX - this.rest[0], e.clientY - this.rest[1]) > 4) {
      this.rest = [e.clientX, e.clientY];
      this.wait();
    }
    for (const q of list) {
      const [x, y] = this.at(q);
      more = put(s, x, y, this.press(q), Math.max(0.35 / this.z, s.w * 0.14)) || more;
    }
    if (more && !s.k) {
      const c = this.b;
      c.save();
      this.aim(c, this.on);
      c.beginPath();
      c.rect(0, 0, W, this.tall(this.on));
      c.clip();
      pen(c, s);
      pieces(c, s, this.drawn, count(s));
      c.restore();
      this.drawn = count(s);
    }
    for (const q of list) {
      const [x, y] = this.at(q);
      this.way.push([x, y, q.timeStamp]);
    }
    if (this.way.length > 40) this.way.splice(0, 20);
    const end = this.way[this.way.length - 1];
    this.tip([end[0], end[1], ...expect(this.way, this.lead)]);
    this.time(e, t, list.length);
  }
  time(e, t, _n) {
    const end = performance.now(), l = end - e.timeStamp;
    this.cost.push(end - t);
    if (l >= 0 && l < 1e3) this.lag.push(l);
    if (this.cost.length > 4e3) {
      this.cost.splice(0, 2e3);
      this.lag.splice(0, 2e3);
    }
  }
  up(e, cancelled) {
    if (e.pointerId === this.id) {
      if (cancelled) this.cut++;
      if (e.pointerType === "pen") this.lastPen = performance.now();
      this.end(true);
      return;
    }
    if (!this.hands.delete(e.pointerId)) return;
    if (!this.hands.size && !cancelled && this.moved > 8 && performance.now() - this.vt < 60 && Math.hypot(this.vx, this.vy) > 0.15) this.slide();
    this.look();
  }
  /** The stroke counts from here on. A stroke that iPadOS breaks off is kept too: what you wrote is never thrown away. */
  end(user) {
    const s = this.now, r = this.rubbing, n = this.on, o = this.loop, snap = this.snap;
    window.clearTimeout(this.still);
    this.snap = null;
    this.id = null;
    this.now = null;
    this.rubbing = null;
    this.loop = null;
    if (this.l) this.wipe();
    if (r) {
      if (r !== this.pages[n].strokes) this.did([{ page: n, a: r, b: this.pages[n].strokes }]);
      return;
    }
    if (o) {
      if (user) this.select(n, o);
      return;
    }
    if (!s?.p.length) return;
    const was = this.pages[n].strokes;
    this.pages[n].strokes = [...was, s];
    const c = this.b;
    c.save();
    this.aim(c, n);
    c.beginPath();
    c.rect(0, 0, W, this.tall(this.on));
    c.clip();
    pen(c, s);
    if (s.k || snap) whole(c, s);
    else tail(c, s);
    c.restore();
    const under = this.layers.slice(this.layers.findIndex((l) => l.id === (s.l ?? 0)) + 1).some((l) => !l.off);
    if (this.cache.has(n)) this.owed.push([n, s]);
    if (under) this.fresh(n, s.box);
    const ms = performance.now() - this.start;
    if (user && ms > 150) this.rate.push(this.seen / ms * 1e3);
    if (n === this.pages.length - 1 && !this.pages[n].pdf) {
      this.grow();
      this.look();
    }
    this.did([{ page: n, a: was, b: this.pages[n].strokes }], true);
  }
  /** Always one empty page at the end, except after the last page of a PDF. */
  grow() {
    if (!this.pages[this.pages.length - 1].pdf) this.pages.push({ strokes: [] });
  }
  did(s, later = false) {
    this.done.push(s);
    if (this.done.length > 300) this.done.shift();
    this.undone = [];
    if (later) {
      if (!this.since) this.since = performance.now();
      this.rested();
      return;
    }
    this.changed();
    this.count();
  }
  pay() {
    for (const [n, s] of this.owed.splice(0)) {
      const p = this.cache.get(n);
      if (!p) continue;
      const g = p.cv.getContext("2d", { alpha: false });
      g.setTransform(p.scale, 0, 0, p.scale, 0, 0);
      pen(g);
      whole(g, s);
    }
  }
  /** The next letter often starts right after the last one: what can wait, waits until the pen rests. */
  rested() {
    window.clearTimeout(this.chores);
    this.chores = window.setTimeout(() => {
      if (this.id !== null || performance.now() - this.lastPen < 220) {
        this.rested();
        return;
      }
      this.pay();
      this.changed();
      this.count();
      if (this.late) {
        this.late = false;
        this.look();
      }
    }, 240);
  }
  drag(e) {
    const h = this.hands.get(e.pointerId), dx = e.clientX - h.x, dy = e.clientY - h.y, t = performance.now(), two = [...this.hands.values()];
    if (two.length >= 2) {
      const o = two.find((x) => x !== h), was = Math.hypot(h.x - o.x, h.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (was > 10) this.zoom(now / was, (e.clientX + o.x) / 2 - this.left, (e.clientY + o.y) / 2 - this.top);
      this.x += dx / 2;
      this.y += dy / 2;
      this.moved = 0;
    } else {
      this.moved += Math.hypot(dx, dy);
      if (this.moved < 5) {
        h.x = e.clientX;
        h.y = e.clientY;
        return;
      }
      this.x += dx;
      this.y += dy;
      const dt = Math.max(1, t - this.vt);
      this.vx += (dx / dt - this.vx) * 0.4;
      this.vy += (dy / dt - this.vy) * 0.4;
    }
    this.vt = t;
    h.x = e.clientX;
    h.y = e.clientY;
    this.look();
  }
  slide() {
    let t = performance.now();
    const go = () => {
      const n = performance.now(), dt = Math.min(40, n - t);
      t = n;
      const ox = this.x, oy = this.y;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const f = Math.exp(-dt / 325);
      this.vx *= f;
      this.vy *= f;
      this.look();
      this.glide = Math.hypot(this.vx, this.vy) > 0.02 && (this.x !== ox || this.y !== oy) ? window.requestAnimationFrame(go) : 0;
    };
    this.glide = window.requestAnimationFrame(go);
  }
  // ---- eraser, undo ----
  get rubber() {
    return (this.tool === "part" ? 7 : ERASER) * this.z;
  }
  rub(way) {
    const part = this.tool === "part", n = this.on, was = this.pages[n].strokes, hit = [];
    let list = was;
    for (const [x, y] of way) {
      const [a, b] = this.last;
      this.last = [x, y];
      let next = null;
      for (let i = 0; i < list.length; i++) {
        const s = list[i], left = (s.l ?? 0) !== this.layer ? null : part ? cut(s, a, b, x, y, 7) : touches(s, a, b, x, y, ERASER) ? [] : null;
        if (left) {
          next ?? (next = list.slice(0, i));
          next.push(...left);
          hit.push(s);
        } else next?.push(s);
      }
      if (next) list = next;
    }
    if (hit.length) {
      this.pages[n].strokes = list;
      this.fresh(n, around(hit));
    }
  }
  fresh(n, box) {
    this.redo(n, box);
    this.paint(true);
  }
  turn(s, back) {
    this.unselect();
    const y = s[0]?.layers;
    if (y) {
      this.layers = back ? y[0] : y[1];
      if (!this.layers.some((l) => l.id === this.layer)) this.layer = this.layers[this.layers.length - 1].id;
    }
    for (const c of s) {
      const from = back ? c.b : c.a, to = back ? c.a : c.b, x = new Set(from), y2 = new Set(to);
      this.pages[c.page].strokes = to;
      const d = [...from.filter((q) => !y2.has(q)), ...to.filter((q) => !x.has(q))];
      if (d.length) this.redo(c.page, around(d));
    }
    if (y) this.again2();
    else this.paint(true);
    this.changed();
    if (this.menuOf === "layers") this.menu("layers", true);
  }
  back() {
    this.end(false);
    const s = this.done.pop();
    if (!s) return;
    this.undone.push(s);
    this.turn(s, true);
  }
  again() {
    this.end(false);
    const s = this.undone.pop();
    if (!s) return;
    this.done.push(s);
    this.turn(s, false);
  }
  rope() {
    const l = this.loop, k = this.z * this.dpr, c = this.l, oy = (this.y + this.topOf(this.on) * this.z) * this.dpr, xs = [], ys = [];
    this.wipe();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.save();
    c.setLineDash([6 * this.dpr, 5 * this.dpr]);
    c.lineWidth = 1.5 * this.dpr;
    c.strokeStyle = "#111";
    c.beginPath();
    for (let i = 0; i < l.length; i += 2) {
      const x = l[i] * k + this.x * this.dpr, y = l[i + 1] * k + oy;
      xs.push(x);
      ys.push(y);
      c.lineTo(x, y);
    }
    c.stroke();
    c.restore();
    this.dirty = [0, 0, 0, 0];
    this.dirty = [Math.max(0, xs.reduce((a, b) => Math.min(a, b)) - 6), Math.max(0, ys.reduce((a, b) => Math.min(a, b)) - 6), xs.reduce((a, b) => Math.max(a, b)) + 6, ys.reduce((a, b) => Math.max(a, b)) + 6];
  }
  select(n, loop) {
    const list = loop.length < 8 ? [] : this.pages[n].strokes.filter((s) => (s.l ?? 0) === this.layer && inside(s, loop));
    if (list.length) this.hold2(n, list);
  }
  hold2(n, list) {
    this.unselect();
    const el = this.box.createDiv({ cls: "bp-sel" }), bar = el.createDiv({ cls: "bp-sel-bar" }), size = el.createDiv({ cls: "bp-sel-size", attr: { "aria-label": "Size" } });
    const s = this.sel = { page: n, list, box: around(list), el, dx: 0, dy: 0, size: 1 };
    const b = (icon, name, go) => {
      const x = bar.createEl("button", { attr: { "aria-label": name } });
      (0, import_obsidian2.setIcon)(x, icon);
      x.onclick = go;
      x.onpointerdown = (e) => e.stopPropagation();
    };
    b("copy", "Copy", () => {
      const w = s.box[3] - s.box[1] > 60 ? 24 : 40, made = s.list.map((q) => shift(q, (x, y) => [x + 24, y + w], 1)), was = this.pages[n].strokes;
      this.pages[n].strokes = [...was, ...made];
      this.redo(n, around(made));
      this.paint(true);
      this.did([{ page: n, a: was, b: this.pages[n].strokes }]);
      this.hold2(n, made);
    });
    b("trash-2", "Delete", () => {
      const out = new Set(s.list), was = this.pages[n].strokes;
      this.pages[n].strokes = was.filter((q) => !out.has(q));
      this.unselect();
      this.fresh(n, s.box);
      this.did([{ page: n, a: was, b: this.pages[n].strokes }]);
    });
    b("x", "Done", () => this.unselect());
    let on = null;
    el.addEventListener("pointerdown", (e) => {
      this.quiet(e);
      if (on || e.pointerType === "touch" && (e.width > 70 || performance.now() - this.lastPen < 300)) return;
      on = { id: e.pointerId, x: e.clientX, y: e.clientY, grow: e.target === size };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
      }
      this.lift();
    });
    el.addEventListener("pointermove", (e) => {
      if (on?.id !== e.pointerId) return;
      if (e.pointerType === "pen") this.lastPen = performance.now();
      if (on.grow) {
        const w = (s.box[2] - s.box[0]) * this.z, h = (s.box[3] - s.box[1]) * this.z;
        s.size = Math.min(6, Math.max(0.2, 1 + ((e.clientX - on.x) * w + (e.clientY - on.y) * h) / (w * w + h * h)));
      } else {
        s.dx = (e.clientX - on.x) / this.z;
        s.dy = (e.clientY - on.y) / this.z;
      }
      this.placeSel();
    });
    const drop = (e) => {
      if (on?.id !== e.pointerId) return;
      on = null;
      this.drop();
    };
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
    for (const t of ["touchstart", "touchmove"]) el.addEventListener(t, (e) => {
      if (!e.target.closest("button")) this.quiet(e);
    }, { passive: false });
    this.placeSel();
  }
  /** The strokes held go into a small picture of their own, which moves without drawing the page again. */
  lift() {
    const s = this.sel;
    if (this.lifted) return;
    const k = Math.min(this.z * this.dpr, Math.sqrt(MOST / Math.max(1, (s.box[2] - s.box[0]) * (s.box[3] - s.box[1])))), c = s.el.createEl("canvas");
    s.el.prepend(c);
    c.width = Math.max(1, Math.ceil((s.box[2] - s.box[0]) * k));
    c.height = Math.max(1, Math.ceil((s.box[3] - s.box[1]) * k));
    const g = c.getContext("2d");
    g.setTransform(k, 0, 0, k, -s.box[0] * k, -s.box[1] * k);
    pen(g);
    for (const q of s.list) whole(g, q);
    this.lifted = new Set(s.list);
    this.fresh(s.page, s.box);
  }
  drop() {
    const s = this.sel;
    if (!s || !this.lifted) return;
    const { dx, dy, size, box, page } = s;
    this.lifted = null;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(size - 1) < 0.01) {
      s.dx = s.dy = 0;
      s.size = 1;
      s.el.querySelector("canvas")?.remove();
      this.fresh(page, box);
      return;
    }
    const w = (box[2] - box[0]) * size, h = (box[3] - box[1]) * size, top = this.topOf(page) + box[1] + dy, to = this.pageAt(top + h / 2), x0 = Math.max(Math.min(0, W - w), Math.min(Math.max(0, W - w), box[0] + dx)), y0 = Math.max(Math.min(0, this.tall(to) - h), Math.min(Math.max(0, this.tall(to) - h), top - this.topOf(to)));
    const made = s.list.map((q) => shift(q, (x, y) => [x0 + (x - box[0]) * size, y0 + (y - box[1]) * size], size)), out = new Set(s.list), a = this.pages[page].strokes, step = [];
    if (to === page) {
      const at = new Map(s.list.map((q, i) => [q, made[i]]));
      this.pages[page].strokes = a.map((q) => at.get(q) ?? q);
      step.push({ page, a, b: this.pages[page].strokes });
    } else {
      const c = this.pages[to].strokes;
      this.pages[page].strokes = a.filter((q) => !out.has(q));
      this.pages[to].strokes = [...c, ...made];
      step.push({ page, a, b: this.pages[page].strokes }, { page: to, a: c, b: this.pages[to].strokes });
      if (to === this.pages.length - 1) this.grow();
    }
    this.redo(page, box);
    this.redo(to, around(made));
    this.paint(true);
    this.did(step);
    this.hold2(to, made);
  }
  placeSel() {
    const s = this.sel;
    if (!s) return;
    const z = this.z, y = this.y + (this.topOf(s.page) + s.box[1] + s.dy) * z, w = (s.box[2] - s.box[0]) * z * s.size, h = (s.box[3] - s.box[1]) * z * s.size, x = this.x + (s.box[0] + s.dx) * z;
    s.el.setCssStyles({ transform: `translate(${x}px,${y}px)`, width: w + "px", height: h + "px" });
    const bar = s.el.querySelector(".bp-sel-bar");
    bar.toggleClass("is-under", y < 60);
    bar.setCssStyles({ left: Math.max(4 - x, Math.min(0, this.vw - x - 140)) + "px" });
  }
  unselect() {
    const s = this.sel;
    if (!s) return;
    this.sel = null;
    s.el.remove();
    if (this.lifted) {
      this.lifted = null;
      this.fresh(s.page, s.box);
    }
  }
  // ---- numbers ----
  fill() {
    if (this.broken !== null) return;
    this.unselect();
    const n = this.pageAt((this.vh / 2 - this.y) / this.z), was = this.pages[n].strokes, add = [];
    for (let i = 0; i < 3e3; i++) {
      const s = fresh(2, { l: this.layer }), x = 50 + i % 60 * 15, y = 60 + Math.floor(i / 60) * 26, q = i * 1.7;
      for (let k = 0; k < 24; k++) put(s, x + k * 0.5 + Math.sin(k * 0.9 + q) * 3, y + Math.cos(k * 0.7 + q) * 7, 0.4 + 0.3 * Math.sin(k / 4), 0);
      add.push(s);
    }
    this.pages[n].strokes = [...was, ...add];
    if (n === this.pages.length - 1) this.grow();
    this.redo(n, [0, 0, W, this.tall(n)]);
    this.paint(true);
    this.did([{ page: n, a: was, b: this.pages[n].strokes }]);
    new import_obsidian2.Notice("3000 strokes added. Now write on this page: does it still feel the same? Undo takes them away.", 8e3);
  }
  report() {
    const q = (l, p) => l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1) : "-", has = (k) => k in PointerEvent.prototype ? "yes" : "no";
    return [
      `Base Pen test ${this.app && this.app.plugins?.manifests?.[VIEW]?.version}`,
      `Drawn with: ${this.kind || "-"}`,
      `Points in a second: ${q(this.rate, 0.5)}`,
      `Pen to screen, usual: ${q(this.lag, 0.5)} ms`,
      `Pen to screen, slowest 5%: ${q(this.lag, 0.95)} ms`,
      `Drawing, slowest 5%: ${q(this.cost, 0.95)} ms`,
      `Pictures in a second: ${this.gaps.length ? Math.round(1e3 / Number(q(this.gaps, 0.5))) : "-"}`,
      `Line ahead: ${this.lead} ms`,
      `Late frames: ${this.slow} of ${this.frames}`,
      `Late starts of a line: ${this.lateStart} of ${this.begin.length}`,
      `Late by width: ${Object.entries(this.byWidth).map(([w, [a, b]]) => `${w}: ${a}/${b}`).join(", ") || "-"}`,
      `Hand touches ignored: ${this.palms}`,
      `Strokes broken off: ${this.cut}`,
      `Strokes on all pages: ${this.pages.reduce((n, g) => n + g.strokes.length, 0)}`,
      `In between points: ${has("getCoalescedEvents")}, expected points: ${has("getPredictedEvents")}`,
      `Screen: ${Math.round(this.vw)} x ${Math.round(this.vh)}, ${this.dpr}x${import_obsidian2.Platform.isMobile ? ", mobile" : ""}`
    ];
  }
  count() {
    if (!this.panel?.isShown()) return;
    const el = this.panel, t = this.report();
    el.empty();
    for (const x of t) el.createDiv({ text: x });
    const f = el.createDiv({ cls: "bp-foot" });
    f.createEl("button", { text: "Copy" }).onclick = () => void navigator.clipboard.writeText(t.join("\n")).then(() => new import_obsidian2.Notice("Copied."), () => new import_obsidian2.Notice("Copying is not allowed here."));
    f.createEl("button", { text: "Start again" }).onclick = () => {
      this.lag = [];
      this.cost = [];
      this.rate = [];
      this.gaps = [];
      this.byWidth = {};
      this.begin = [];
      this.lateStart = 0;
      this.slow = this.frames = this.palms = this.cut = 0;
      this.count();
    };
  }
};

// src/main.ts
var PATH = "Pen test.basepen";
var BasePen = class extends import_obsidian3.Plugin {
  async onload() {
    this.registerView(VIEW, (leaf) => new PenView(leaf));
    this.registerExtensions(["basepen"], VIEW);
    const go = () => void this.openPage().catch((e) => new import_obsidian3.Notice("The pen test could not be opened: " + e.message, 8e3));
    this.addRibbonIcon("pen-line", "Pen test", go);
    this.addCommand({ id: "open", name: "Open the pen test", callback: go });
    this.addCommand({ id: "pdf", name: "Write on a PDF", callback: () => new PickPdf(this, (f) => void this.onPdf(f).catch((e) => new import_obsidian3.Notice(e.message, 8e3))).open() });
  }
  async openPage() {
    const v = this.app.vault, f = v.getFileByPath(PATH) ?? await v.create(PATH, ""), had = this.app.workspace.getLeavesOfType(VIEW)[0], leaf = had ?? this.app.workspace.getLeaf("tab");
    if (!had) await leaf.openFile(f);
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }
  /** The ink of a PDF stands beside it: Book.pdf, Book.basepen. */
  async onPdf(pdf) {
    const path = pdf.path.replace(/\.pdf$/i, "") + ".basepen", v = this.app.vault, f = v.getFileByPath(path) ?? await v.create(path, write({ ...empty(), pdf: pdf.path }));
    await this.app.workspace.getLeaf("tab").openFile(f);
  }
};
var PickPdf = class extends import_obsidian3.FuzzySuggestModal {
  constructor(p, go) {
    super(p.app);
    this.go = go;
    this.setPlaceholder("Which PDF?");
  }
  getItems() {
    return this.app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "pdf");
  }
  getItemText(f) {
    return f.path;
  }
  onChooseItem(f) {
    this.go(f);
  }
};
