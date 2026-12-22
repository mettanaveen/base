/** Line diff with the heading each change sits under. */
export interface Hunk { w: string; add: string[]; del: string[] }

const body = (s: string) => s.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").split(/\r?\n/);

export function diff(a: string, b: string): Hunk[] {
  const x = body(a), y = body(b);
  let s = 0, ex = x.length, ey = y.length;
  while (s < ex && s < ey && x[s] === y[s]) s++;
  while (ex > s && ey > s && x[ex - 1] === y[ey - 1]) { ex--; ey--; }
  const n = ex - s, m = ey - s;
  const heads: string[] = [];
  let h = "";
  for (const l of y) { const q = l.match(/^#{1,6}\s+(.*)/); if (q) h = q[1].trim(); heads.push(h); }
  const out: Hunk[] = [];
  const put = (line: string, at: number, add: boolean) => {
    if (!line.trim()) return;
    const w = heads[Math.min(at, heads.length - 1)] ?? "";
    let k = out[out.length - 1];
    if (!k || k.w !== w) out.push(k = { w, add: [], del: [] });
    (add ? k.add : k.del).push(line.trim().slice(0, 240));
  };
  if (n * m > 4e6) { // very large rewrite: say what is new and what is gone, without order
    const was = new Set(x), is = new Set(y);
    for (let i = s; i < ex; i++) if (!is.has(x[i])) put(x[i], s, false);
    for (let j = s; j < ey; j++) if (!was.has(y[j])) put(y[j], j, true);
    return out;
  }
  const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i][j] = x[s + i] === y[s + j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[s + i] === y[s + j]) { i++; j++; }
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) put(x[s + i++], s + j, false);
    else put(y[s + j], s + j++, true);
  }
  return out;
}

export function hash(s: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + s.length.toString(36);
}
