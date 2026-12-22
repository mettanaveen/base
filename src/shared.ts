import type BaseDesk from "./main";
import { putPlaces, readTo } from "./column";

type Mark = { v: any; t: number };
type Marks = Record<string, Mark>;

/**
 * Bookmarks, how far a PDF was read, room for side notes and hidden folders, on every device. Each device writes only its own small file,
 * so two devices never write the same one; the newest change of each thing counts.
 */
export class Shared {
  private mine: Marks = {}; private timer = 0; private ready = false; private busy: Promise<void> = Promise.resolve();
  constructor(private p: BaseDesk, private device: string) {}
  private get fs() { return this.p.app.vault.adapter; }
  private get dir() { return this.p.history.dir; }
  private get file() { return `${this.dir}/shared-${this.device}.json`; }
  isOurs(path: string) { return path.startsWith(this.dir + "/shared-") && path !== this.file; }

  private now(): Record<string, any> {
    const s = this.p.settings, out: Record<string, any> = {};
    for (const [f, l] of Object.entries(s.marks)) if (l.length) out["mark:" + f] = l; for (const f of s.margins) out["room:" + f] = 1; for (const f of s.hidden) out["hide:" + f] = 1;
    for (const [f, x] of Object.entries(readTo(this.p.app))) out["read:" + f] = x; return out;
  }
  /** Something here changed: note what, and when. */
  note(ms = 800) { if (!this.ready) return; window.clearTimeout(this.timer); const go = () => void this.run(() => this.write()); if (ms) this.timer = window.setTimeout(go, ms); else go(); }
  private run(f: () => Promise<void>) { return (this.busy = this.busy.then(f).catch((e) => console.error("Base Desk: shared marks", e))); }
  private async write(first = false) {
    const now = this.now(), t = first ? 1 : Date.now(); let on = false;
    for (const k of new Set([...Object.keys(now), ...Object.keys(this.mine)])) if (JSON.stringify(now[k] ?? null) !== JSON.stringify(this.mine[k]?.v ?? null)) { this.mine[k] = { v: now[k] ?? null, t }; on = true; }
    if (!on) return; await this.p.store.folder(this.dir); await this.fs.write(this.file, JSON.stringify(this.mine));
  }
  load() { return this.run(async () => {
    if (!this.ready) {
      if (await this.fs.exists(this.file)) { try { this.mine = JSON.parse(await this.fs.read(this.file)); } catch { this.mine = {}; } }
      await this.write(!Object.keys(this.mine).length); this.ready = true;
    } else await this.write();
    if (!(await this.fs.exists(this.dir))) return;
    const all: Marks = { ...this.mine };
    for (const f of (await this.fs.list(this.dir)).files) if (/\/shared-[^/]+\.json$/.test(f) && f !== this.file) {
      let x: Marks; try { x = JSON.parse(await this.fs.read(f)); } catch { continue; } // half-synced: read again next time
      for (const [k, m] of Object.entries(x)) { const o = all[k]; if (!m || typeof m.t !== "number") continue; if (!o || m.t > o.t) all[k] = m; else if (m.t === o.t && k.startsWith("mark:") && Array.isArray(m.v) && Array.isArray(o.v)) all[k] = { v: [...new Set([...o.v, ...m.v])].sort((a, b) => a - b), t: o.t }; }
    }
    const plain = () => JSON.stringify(Object.entries(this.now()).filter(([k]) => !k.startsWith("read:"))), was = plain(), of = (kind: string) => Object.entries(all).filter(([k, m]) => k.startsWith(kind) && m.v).map(([k, m]) => [k.slice(kind.length), m.v] as [string, any]);
    const marks = Object.fromEntries(of("mark:")), margins = of("room:").map(([f]) => f), hidden = of("hide:").map(([f]) => f);
    const read = Object.fromEntries(of("read:")) as Record<string, [number, number]>; putPlaces(this.p.app, { ...Object.fromEntries(Object.entries(readTo(this.p.app)).filter(([f]) => f in read).map(([f]) => [f, read[f]])), ...read });
    const old = this.p.settings; // the order here stays, so that nothing jumps
    const keep = (a: string[], b: string[]) => [...a.filter((x) => b.includes(x)), ...b.filter((x) => !a.includes(x))];
    this.mine = all; const next = JSON.stringify([...Object.entries(marks).map(([f, v]) => ["mark:" + f, v]), ...margins.map((f) => ["room:" + f, 1]), ...hidden.map((f) => ["hide:" + f, 1])]);
    const flat = (x: string) => JSON.stringify((JSON.parse(x) as [string, any][]).sort((a, b) => a[0].localeCompare(b[0]))); if (flat(next) === flat(was)) return;
    await this.p.set({ marks, margins: keep(old.margins, margins), hidden: keep(old.hidden, hidden) });
  }); }
  stop() { window.clearTimeout(this.timer); }
}
