import { Notice, TFile, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { Win } from "./window";

// What two pages have in common, found on this device from the words in them. No AI, nothing is sent.

const STOP = new Set((
  "the and for are but not you all any can had her was one our out has him his how its may new now old see two way who did get let put say she too use that with have this will your from they know want been good much some time very when come here just like long make many more only over such take than them well were what where which while would there their these those about after again also because before being between both could does doing down during each even every first into last most must never other same should since still then through under until upon went without yes via per etc " +
  "der die das und oder aber ist sind war waren wird werden nicht ein eine einer eines einem einen mit von für auf aus bei nach vor über unter durch ohne gegen als wie wenn dann auch noch nur schon sehr mehr hat haben kann können soll sollen muss müssen dass sich wir ihr sie ich man was wer wo zum zur des dem den im am " +
  "notes note tasks task recording transcript handwriting files summary page pages thought meeting project http https www com org html").split(" "));

/** Springs and spring, dampers and damper count as one word. */
const stem = (w: string) => {
  if (w.length > 4 && /[^s]s$/.test(w)) w = w.replace(/(?<=(?:x|z|ch|sh|ss))es$|s$/, "");
  if (w.length > 5) w = w.replace(/ies$/, "y");
  const x = w.replace(/(?:ing|ed|en|er|e|n)$/, ""); return x.length >= 4 ? x : w;
};
const clean = (t: string) => t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").replace(/%%[\s\S]*?(?:%%|$)/g, " ").replace(/```[\s\S]*?(?:```|$)/g, " ")
  .replace(/!\[\[[^\]]*\]\]/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, " $1 ").replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, " $2 ").replace(/https?:\/\/\S+/g, " ").replace(/<[^>]+>/g, " ").replace(/\^[A-Za-z0-9]{8}\b/g, " ");

interface Doc { mark: string; words: Map<string, number>; said: Map<string, string>; size: number }
export interface Match { file: TFile; shared: string[]; score: number }
const KINDS = new Set(["note", "thought", "meeting", "notebook", "board", "pdf"]), APART = "base-desk-apart";

export class Connect {
  private docs = new Map<string, Doc>();
  constructor(private p: BaseDesk) {}
  /** A book and the pages written on it are one thing here. */
  page(f: TFile) { return this.p.store.bookOf(f) ?? f; }
  fits(f: TFile) { return KINDS.has(this.p.store.kind(this.page(f)) ?? ""); }

  private async doc(f: TFile): Promise<Doc> {
    const s = this.p.store, name = s.name(f), from = [f.extension === "md" ? f : null, s.twinOf(f), s.sideOf(f)].filter((x): x is TFile => !!x && x.extension === "md");
    const mark = name + from.map((x) => x.path + x.stat.mtime).join("|"), had = this.docs.get(f.path); if (had?.mark === mark) return had;
    const words = new Map<string, number>(), said = new Map<string, string>();
    const add = (t: string, n: number) => { for (const m of t.toLowerCase().matchAll(/[\p{L}\p{M}]{3,}/gu)) { if (STOP.has(m[0])) continue; const k = stem(m[0]); words.set(k, (words.get(k) ?? 0) + n); if (!said.has(k)) said.set(k, m[0]); } };
    add(name, 3); for (const x of from) if (x.stat.size < 4e6) add(clean(await this.p.app.vault.cachedRead(x)).slice(0, 200000), 1);
    const d = { mark, words, said, size: words.size }; this.docs.set(f.path, d); return d;
  }

  /** The area a page is in; without one, the top project it is in. */
  group(f: TFile) { const s = this.p.store, a = s.areaOf(f); if (a) return "a:" + a.toLowerCase(); const h = s.homeOf(f); return h ? "p:" + s.trail(h)[0].path : ""; }

  async find(of: TFile): Promise<Match[]> {
    of = this.page(of); const s = this.p.store, all = this.p.app.vault.getFiles().filter((f) => (f === of || (!s.hid(f.path) && KINDS.has(s.kind(f) ?? ""))) && this.page(f) === f && f.path !== s.root() + "/How AI writes here.md");
    const now = new Set(all.map((f) => f.path)); for (const k of this.docs.keys()) if (!now.has(k)) this.docs.delete(k);
    const docs: [TFile, Doc][] = []; let t = performance.now();
    for (const f of all) { docs.push([f, await this.doc(f)]); if (performance.now() - t > 12) { await sleep(0); t = performance.now(); } } // the page stays free to write on
    const df = new Map<string, number>(); for (const [, d] of docs) for (const k of d.words.keys()) df.set(k, (df.get(k) ?? 0) + 1);
    const N = docs.length, idf = (k: string) => Math.log(1 + N / df.get(k)!), rare = Math.max(4, N * 0.12), weigh = (k: string, n: number) => (1 + Math.log(n)) * idf(k);
    const len = (d: Doc) => { let x = 0; for (const [k, n] of d.words) x += weigh(k, n) ** 2; return Math.sqrt(x) || 1; };
    const me = await this.doc(of), mine = len(me), home = this.group(of), skip = new Set([...this.linked(of).map((f) => f.path), ...this.apart(of)]), out: Match[] = [];
    for (const [f, d] of docs) {
      if (f === of || skip.has(f.path)) continue; const g = this.group(f); if (g && g === home) continue;
      const shared = [...me.words.keys()].filter((k) => d.words.has(k) && df.get(k)! <= rare).sort((a, b) => idf(b) * d.words.get(b)! * me.words.get(b)! - idf(a) * d.words.get(a)! * me.words.get(a)!);
      // One word is a chance; two say something, or one that both keep coming back to.
      if (shared.length < 2 && !(shared.length === 1 && me.words.get(shared[0])! >= 3 && d.words.get(shared[0])! >= 3)) continue;
      const score = shared.reduce((a, k) => a + weigh(k, me.words.get(k)!) * weigh(k, d.words.get(k)!), 0) / (mine * len(d));
      if (score >= 0.03) out.push({ file: f, shared: shared.slice(0, 3).map((k) => me.said.get(k)!), score });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  // ---- links, only when asked for ----
  private carriers(f: TFile) { const s = this.p.store; return [f.extension === "md" ? f : null, s.twinOf(f), s.sideOf(f)].filter((x): x is TFile => !!x && x.extension === "md"); }
  private to(c: TFile) { return [this.p.store.fm(c).related ?? []].flat().map((l) => this.p.store.resolve(l, c.path)).filter((x): x is TFile => !!x).map((x) => this.page(x)); }
  linked(f: TFile): TFile[] {
    f = this.page(f); const out = new Map<string, TFile>(), s = this.p.store; for (const c of this.carriers(f)) for (const x of this.to(c)) out.set(x.path, x);
    for (const c of this.p.app.vault.getMarkdownFiles()) if (s.fm(c).related && this.to(c).some((x) => x.path === f.path)) { const o = s.bookOf(c) ?? (s.fm(c).of ? s.resolve(s.fm(c).of, c.path) : null) ?? c; out.set(o.path, o); }
    out.delete(f.path); return [...out.values()];
  }
  async link(a: TFile, b: TFile) {
    a = this.page(a); b = this.page(b); if (this.linked(a).some((x) => x.path === b.path)) return;
    // The page itself carries the link; a PDF is never changed, so its hidden page does.
    const own = (f: TFile) => (f.extension === "md" ? f : null), at = own(a) ?? own(b) ?? this.carriers(a)[0] ?? this.carriers(b)[0] ?? (await this.p.store.sideFile(a, "")), to = at === own(b) || (at !== own(a) && this.carriers(b).includes(at)) ? a : b;
    await this.p.store.props(at, (m) => { m.related = [...[m.related ?? []].flat(), `[[${to.path}]]`]; }); await this.settle(() => this.linked(a).some((x) => x.path === b.path));
  }
  async unlink(a: TFile, b: TFile) {
    a = this.page(a); b = this.page(b);
    for (const [f, o] of [[a, b], [b, a]]) for (const c of this.carriers(f)) if (this.to(c).some((x) => x.path === o.path))
      await this.p.store.props(c, (m) => { m.related = [m.related ?? []].flat().filter((l: unknown) => { const x = this.p.store.resolve(l, c.path); return !x || this.page(x).path !== o.path; }); if (!m.related.length) delete m.related; });
    await this.settle(() => !this.linked(a).some((x) => x.path === b.path));
  }
  private async settle(ok: () => boolean) { for (let i = 0; i < 40 && !ok(); i++) await sleep(50); }
  private pairs() { return (this.p.app.loadLocalStorage(APART) as [string, string][] | null) ?? []; }
  private apart(f: TFile) { return this.pairs().filter((x) => x.includes(f.path)).map(([a, b]) => (a === f.path ? b : a)); }
  /** "Not related" stays with a page under its new name. */
  moved(from: string, to: string) { const all = this.pairs(); if (all.some((x) => x.includes(from))) this.p.app.saveLocalStorage(APART, all.map((x) => x.map((p) => (p === from ? to : p)))); }
  part(a: TFile, b: TFile) { this.p.app.saveLocalStorage(APART, [...this.pairs(), [this.page(a).path, this.page(b).path]].slice(-500)); }
}

/** A small window: linked pages first, then what may belong together. */
export async function openRelated(p: BaseDesk, file: TFile) {
  const c = p.connect, s = p.store, of = c.page(file), win = new Win(p.app, { key: "related", title: "Related", w: 400, h: 480 }), el = win.body.createDiv({ cls: "bd-rel" });
  const where = (f: TFile) => { const h = s.homeOf(f), a = s.areaOf(f); return [a, h ? s.name(h) : ""].filter(Boolean).join(" · "); };
  const row = (f: TFile, under: string, acts: [string, string, () => Promise<unknown> | void][]) => {
    const r = el.createDiv({ cls: "bd-row" }), m = r.createEl("button", { cls: "bd-row-main" }), t = m.createDiv({ cls: "bd-row-title" }); t.createDiv({ text: s.name(f) }); if (under) t.createDiv({ cls: "bd-under", text: under });
    m.onclick = () => { win.close(); void p.open(f); };
    for (const [icon, label, act] of acts) { const b = r.createEl("button", { cls: "bd-icon", attr: { "aria-label": `${label}: ${s.name(f)}`, title: label } }); setIcon(b, icon); b.onclick = () => { b.disabled = true; void Promise.resolve(act()).then(draw).catch((e) => { new Notice((e as Error).message); b.disabled = false; }); }; }
  };
  const draw = async () => {
    const list = await c.find(of), on = c.linked(of); if (!el.isConnected) return; el.empty();
    el.createDiv({ cls: "bd-strong", text: s.name(of) });
    if (on.length) { el.createEl("h3", { text: "Linked" }); on.forEach((f) => row(f, where(f), [["x", "Remove the link", () => c.unlink(of, f)]])); }
    el.createEl("h3", { text: "From other areas" });
    if (!list.length) el.createDiv({ cls: "bd-under", text: "Nothing yet. Pages show here when they share uncommon words with this one." });
    for (const m of list) row(m.file, [where(m.file), "Both mention " + m.shared.join(", ")].filter(Boolean).join("\n"), [["link", "Link", () => c.link(of, m.file)], ["x", "Not related", () => c.part(of, m.file)]]);
    if (list.length) el.createDiv({ cls: "bd-under", text: "Found by shared words, on this device." });
  };
  el.createDiv({ cls: "bd-under", text: "Looking…" }); await draw();
}
