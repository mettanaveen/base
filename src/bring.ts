import { Modal, Notice, Platform, TFile, htmlToMarkdown, loadPdfJs, moment, normalizePath, setIcon } from "obsidian";
import { giveOut } from "./study";
import type BaseDesk from "./main";
import { Confirm, Pick } from "./modals";

// ---- opening zip files: EPUB, Word, Excel and PowerPoint are all zips ----
const MOST = 300e6;
export async function unzip(data: ArrayBuffer) {
  const v = new DataView(data), at: Map<string, [number, number, number, number]> = new Map(); let e = data.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("This file is damaged or not what its name says.");
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const n = v.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(data, p + 46, n));
    at.set(name, [v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint32(p + 42, true), v.getUint32(p + 24, true)]);
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  let used = 0;
  const bytes = async (name: string): Promise<ArrayBuffer | null> => {
    const f = at.get(name) ?? at.get(decodeURIComponent(name)); if (!f) return null;
    const [how, size, head, full] = f; if ((used += full) > MOST) throw new Error("This file is too big to open here.");
    const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true), raw = data.slice(from, from + size);
    if (how === 0) return raw; if (how !== 8) throw new Error("This file is packed in a way that cannot be read here.");
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))).arrayBuffer();
  };
  const text = async (name: string) => { const b = await bytes(name); return b ? new TextDecoder().decode(b) : ""; };
  return { names: [...at.keys()], bytes, text, xml: async (name: string) => new DOMParser().parseFromString(await text(name), "application/xml") };
}
type Zip = Awaited<ReturnType<typeof unzip>>;
const kids = (n: Element | Document, name: string) => [...n.getElementsByTagName("*")].filter((x) => x.localName === name);
const attr = (n: Element | undefined, name: string) => [...(n?.attributes ?? [])].find((a) => a.localName === name)?.value ?? "";
const joinPath = (from: string, to: string) => { const out = from.split("/").slice(0, -1); for (const s of to.split("#")[0].split("/")) if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); return out.join("/"); };
const cell = (t: string) => t.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, "<br>").trim();
const grid = (rows: string[][]) => { const wide = Math.max(1, ...rows.map((r) => r.length)), line = (r: string[]) => "| " + Array.from({ length: wide }, (_, i) => cell(r[i] ?? "")).join(" | ") + " |"; return [line(rows[0]), "|" + " --- |".repeat(wide), ...rows.slice(1).map(line)].join("\n"); };

type Pics = (name: string, from: string) => Promise<string>;
async function epub(z: Zip, pic: Pics) {
  if (z.names.includes("META-INF/rights.xml") || /<(\w+:)?EncryptedData[\s\S]*?(x?html)["?]/i.test(await z.text("META-INF/encryption.xml"))) throw new Error("This book is copy-protected and cannot be opened here.");
  const root = attr(kids(await z.xml("META-INF/container.xml"), "rootfile")[0], "full-path"), opf = await z.xml(root), items = new Map(kids(opf, "item").map((i) => [attr(i, "id"), attr(i, "href")]));
  const title = kids(opf, "title")[0]?.textContent?.trim() ?? "", by = kids(opf, "creator").map((c) => c.textContent?.trim()).filter(Boolean).join(", "), out: string[] = [];
  for (const r of kids(opf, "itemref")) {
    const href = items.get(attr(r, "idref")); if (!href) continue;
    const path = joinPath(root, href), doc = new DOMParser().parseFromString(await z.text(path), "text/html");
    doc.querySelectorAll("script,style,head,iframe,object,nav").forEach((n) => n.remove());
    for (const i of [...doc.querySelectorAll("img,image")]) { const src = i.getAttribute("src") || i.getAttribute("xlink:href") || i.getAttribute("href") || ""; const to = src && !/^\w+:/.test(src) ? await pic(joinPath(path, src), path) : ""; const mark = doc.createTextNode(to ? `BDPIC${to}CIPDB` : ""); (i.closest("svg") ?? i).replaceWith(mark); }
    doc.querySelectorAll("a[href]").forEach((a) => { if (!/^https?:/.test(a.getAttribute("href")!)) a.replaceWith(...a.childNodes); }); // links inside the book lead nowhere here
    const md = htmlToMarkdown(doc.body.innerHTML).trim(); if (md) out.push(md);
  }
  if (!out.length) throw new Error("No text was found in this book.");
  return { title, body: (by ? `By ${by}\n\n` : "") + out.join("\n\n---\n\n") };
}
async function docx(z: Zip, pic: Pics) {
  const doc = await z.xml("word/document.xml"), rels = new Map(kids(await z.xml("word/_rels/document.xml.rels"), "Relationship").map((r) => [attr(r, "Id"), attr(r, "Target")])), body = kids(doc, "body")[0];
  if (!body) throw new Error("No text was found in this file.");
  const styles = new Map(kids(await z.xml("word/styles.xml"), "style").map((s) => [attr(s, "styleId"), attr(kids(s, "name")[0], "val")]));
  const para = async (p: Element) => {
    let t = "";
    for (const r of kids(p, "r")) {
      let s = ""; for (const c of [...r.children]) { if (c.localName === "t") s += c.textContent; else if (c.localName === "tab") s += " "; else if (c.localName === "br") s += "\n"; else { const b = kids(c, "blip")[0], id = b && attr(b, "embed"), to = id && rels.get(id); if (to) t += await pic(joinPath("word/document.xml", to), ""); } }
      const has = (n: string) => { const x = [...(r.children[0]?.localName === "rPr" ? r.children[0].children : [])].find((q) => q.localName === n); return !!x && !/^(0|false)$/.test(attr(x, "val")); };
      const core = s.trim(); if (core && !s.includes("\n")) { const m = has("b") && has("i") ? "***" : has("b") ? "**" : has("i") ? "*" : ""; if (m) s = s.replace(core, () => m + core + m); } t += s;
    }
    t = t.replace(/\*\*\*\*/g, "").trim(); if (!t) return "";
    const h = /^(?:heading (\d)|title)$/i.exec(styles.get(attr(kids(p, "pStyle")[0], "val")) ?? ""), list = kids(p, "numPr")[0];
    return h ? "#".repeat(h[1] ? +h[1] : 1) + " " + t.replace(/\*\*/g, "") : list ? "\t".repeat(+attr(kids(list, "ilvl")[0], "val") || 0) + "- " + t : t;
  };
  const out: string[] = [];
  for (const n of [...body.children]) {
    if (n.localName === "p") { const t = await para(n); if (t) out.push((/^\t*- /.test(t) && /^\t*- /.test(out[out.length - 1] ?? "") ? "" : "\n") + t); }
    else if (n.localName === "tbl") { const rows: string[][] = []; for (const r of [...n.children].filter((x) => x.localName === "tr")) { const row: string[] = []; for (const c of [...r.children].filter((x) => x.localName === "tc")) { const ps: string[] = []; for (const p of kids(c, "p")) ps.push(await para(p)); row.push(ps.join("\n")); } rows.push(row); } if (rows.length) out.push("\n" + grid(rows)); }
  }
  return { title: "", body: out.join("\n").trim() };
}
async function xlsx(z: Zip) {
  const book = await z.xml("xl/workbook.xml"), rels = new Map(kids(await z.xml("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [attr(r, "Id"), attr(r, "Target")]));
  const words = kids(await z.xml("xl/sharedStrings.xml"), "si").map((s) => kids(s, "t").map((t) => t.textContent).join("")), st = await z.xml("xl/styles.xml"), out: string[] = [];
  const own = new Map(kids(st, "numFmt").map((n) => [attr(n, "numFmtId"), attr(n, "formatCode")])), days = [...(kids(st, "cellXfs")[0]?.children ?? [])].map((x) => { const id = attr(x, "numFmtId"); return (+id >= 14 && +id <= 22) || /[dy]/i.test((own.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "")); });
  const from = /^(1|true)$/.test(attr(kids(book, "workbookPr")[0], "date1904")) ? "1904-01-01" : "1899-12-30"; let cut = false;
  for (const s of kids(book, "sheet")) {
    const to = rels.get(attr(s, "id")); if (!to) continue; const rows: string[][] = [];
    for (const r of kids(await z.xml(to.startsWith("/") ? to.slice(1) : "xl/" + to), "row")) {
      if (rows.length >= 2000) { cut = true; break; } const row: string[] = [];
      for (const c of kids(r, "c")) {
        const col = [...(attr(c, "r").match(/^[A-Z]+/)?.[0] ?? "")].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1, i = col < 0 ? row.length : col, t = attr(c, "t"), v = kids(c, "v")[0]?.textContent ?? ""; if (i > 60) { cut = true; continue; }
        while (row.length < i) row.push("");
        row[i] = t === "s" ? words[+v] ?? "" : t === "inlineStr" ? kids(c, "t").map((x) => x.textContent).join("") : t === "b" ? (v === "1" ? "Yes" : "No") : v && !t && days[+attr(c, "s")] ? moment.utc(from).add(Math.round(+v * 86400), "seconds").format(+v % 1 ? "YYYY-MM-DD HH:mm" : "YYYY-MM-DD") : v;
      }
      if (row.some(Boolean)) rows.push(row);
    }
    if (rows.length) out.push(`## ${attr(s, "name")}\n\n${grid(rows)}`);
  }
  if (!out.length) throw new Error("This workbook is empty."); return { title: "", body: out.join("\n\n") + (cut ? "\n\nOnly the first 2000 rows and 61 columns of each sheet are shown." : "") };
}
async function pptx(z: Zip) {
  const list = z.names.map((n) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(n)).filter((m): m is RegExpExecArray => !!m).sort((a, b) => +a[1] - +b[1]), out: string[] = [];
  for (const [i, m] of list.entries()) out.push(`## Slide ${i + 1}\n\n` + kids(await z.xml(m[0]), "p").map((p) => kids(p, "t").map((t) => t.textContent).join("")).filter((t) => t.trim()).join("\n\n"));
  return { title: "", body: out.join("\n\n") };
}
export const READS = ["epub", "docx", "xlsx", "pptx"];
/** A readable Markdown copy; the original stays beside it, unchanged. */
export async function bring(p: BaseDesk, f: TFile, project: TFile | null): Promise<TFile> {
  const z = await unzip(await p.app.vault.readBinary(f)), dir = p.store.root() + "/Files", had = new Map<string, string>();
  const pic: Pics = async (name) => {
    if (had.has(name)) return had.get(name)!; const b = await z.bytes(name).catch(() => null), ext = name.split(".").pop()!.toLowerCase(); let to = "";
    if (b && /^(png|jpe?g|gif|webp|svg|bmp)$/.test(ext)) to = `![[${(await p.app.vault.createBinary(await p.store.free(`${dir}/${f.basename} pictures`, name.split("/").pop()!.replace(/\.\w+$/, "").replace(/[\\/:*?"<>|#^[\]]/g, " "), ext), b)).path}]]`;
    had.set(name, to); return to;
  };
  const got = f.extension === "epub" ? await epub(z, pic) : f.extension === "docx" ? await docx(z, pic) : f.extension === "xlsx" ? await xlsx(z) : await pptx(z);
  const n = await p.store.note(got.title || f.basename, project, got.body.replace(/BDPIC([\s\S]*?)CIPDB/g, (_, x: string) => "\n\n" + x.replace(/\\([[\]_*])/g, "$1") + "\n\n") + `\n\nOriginal: ${p.store.link(f)}\n`);
  if (f.extension === "epub") await p.app.fileManager.processFrontMatter(n, (fm) => { fm.reading = true; });
  return n;
}

// ---- a whole project from JSON (base.project-plan.v1) ----
interface Step { title: string; notes?: string; due?: string; steps?: Step[] }
interface Plan { title: string; notes?: string; deadline?: string; subprojects?: Plan[]; tasks?: Step[] }
function check(text: string): Plan {
  let d: any; try { d = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { throw new Error("This is not valid JSON."); }
  if (d?.schema !== "base.project-plan.v1" || !d.project) throw new Error('The plan must start with "schema": "base.project-plan.v1" and a "project".');
  let n = 0;
  const look = (x: any, task: boolean, deep: number, at: string) => {
    if (++n > 250) throw new Error("A plan can have up to 250 items."); if (deep > 8) throw new Error("The plan goes too deep: eight levels at most.");
    if (!x || typeof x.title !== "string" || !x.title.trim()) throw new Error(`Something in ${at} has no title.`);
    const day = task ? x.due : x.deadline; if (day !== undefined && !(typeof day === "string" && moment(day, "YYYY-MM-DD", true).isValid())) throw new Error(`"${x.title}": the date must look like 2027-01-29.`);
    if (x.notes !== undefined && typeof x.notes !== "string") throw new Error(`"${x.title}": the notes must be text.`);
    for (const k of task ? ["steps"] : ["subprojects", "tasks"]) { if (x[k] === undefined) continue; if (!Array.isArray(x[k])) throw new Error(`"${x.title}": ${k} must be a list.`); for (const y of x[k]) look(y, k !== "subprojects", deep + 1, `"${x.title}"`); }
  };
  look(d.project, false, 1, "the plan"); return d.project;
}
const PLAN_PROMPT = `Turn my notes into one new project. Return only JSON, like this:
{"schema":"base.project-plan.v1","project":{"title":"","notes":"","deadline":"YYYY-MM-DD","subprojects":[{"title":"","tasks":[]}],"tasks":[{"title":"","notes":"","due":"YYYY-MM-DD","steps":[{"title":""}]}]}}
Leave out what I did not say. Use dates only when I gave them. Keep what is unsure in the notes.`;
export class PlanSheet extends Modal {
  constructor(private p: BaseDesk, private done: (f: TFile) => void) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Project from a plan");
    const el = this.contentEl, box = el.createEl("textarea", { cls: "bd-plan-in", attr: { rows: "6", placeholder: "Paste the plan (JSON), or choose a file", "aria-label": "Plan" } }), row = el.createDiv({ cls: "bd-chips" }), say = el.createDiv({ cls: "bd-plan-see" });
    const file = row.createEl("button", { cls: "bd-button", text: "Choose a file" }), ask = row.createEl("button", { cls: "bd-button", text: "Copy the prompt for an AI" }), foot = el.createDiv({ cls: "bd-modal-foot" }), ok = foot.createEl("button", { cls: "bd-solid", text: "Make the project" });
    let plan: Plan | null = null;
    const show = () => {
      say.empty(); plan = null; ok.disabled = true; if (!box.value.trim()) return;
      try { plan = check(box.value); } catch (e) { say.createDiv({ cls: "bd-under", text: (e as Error).message }); return; }
      const line = (x: any, task: boolean, deep: number) => { const r = say.createDiv({ cls: "bd-plan-line" }); r.style.paddingLeft = deep * 18 + "px"; setIcon(r.createSpan(), task ? "circle" : "folder"); r.createSpan({ text: x.title }); if (x.due ?? x.deadline) r.createSpan({ cls: "bd-row-note", text: moment(x.due ?? x.deadline).format("D MMM YYYY") }); for (const s of x.subprojects ?? []) line(s, false, deep + 1); for (const s of x.tasks ?? x.steps ?? []) line(s, true, deep + 1); };
      line(plan, false, 0); ok.disabled = false;
    };
    box.oninput = show; show();
    file.onclick = () => { const i = createEl("input", { type: "file", attr: { accept: ".json,application/json,text/plain" } }); i.onchange = () => void i.files?.[0]?.text().then((t) => { box.value = t; show(); }); i.click(); };
    ask.onclick = () => void navigator.clipboard.writeText(PLAN_PROMPT).then(() => new Notice("Copied."));
    ok.onclick = () => { if (!plan) return; ok.disabled = true; void this.make(plan).then((f) => { this.close(); this.done(f); }).catch((e) => { ok.disabled = false; new Notice("Stopped part way: " + (e as Error).message, 9000); }); };
  }
  private async make(x: Plan, above: TFile | null = null): Promise<TFile> {
    const s = this.p.store, f = await s.project(x.title, above);
    if (x.deadline) await this.app.fileManager.processFrontMatter(f, (fm) => { fm.due = x.deadline; });
    if (x.notes?.trim()) await this.app.vault.process(f, (t) => t.replace(/(\n---\n)/, (m) => m + "\n" + x.notes!.trim() + "\n"));
    const task = async (t: Step, parent?: TFile) => {
      const plain = (t.steps ?? []).filter((q) => !q.due && !q.notes && !q.steps?.length), list = plain.length === (t.steps?.length ?? 0) ? plain : [];
      const n = await s.task(t.title, t.due ?? null, f, { parent, body: [t.notes?.trim(), list.length ? "## Checklist\n\n" + list.map((q) => "- [ ] " + q.title).join("\n") : ""].filter(Boolean).join("\n\n") + "\n" });
      if (!list.length) for (const q of t.steps ?? []) await task(q, n);
    };
    for (const t of x.tasks ?? []) await task(t); for (const q of x.subprojects ?? []) await this.make(q, f); return f;
  }
}

// ---- comparing two versions ----
export type Row = [kind: "=" | "-" | "+", text: string];
export function diff(a: string[], b: string[]): Row[] {
  let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), same = (l: string[]): Row[] => l.map((t) => ["=", t]); let mid: Row[] = [];
  if (!x.length || !y.length) mid = [...x.map((t): Row => ["-", t]), ...y.map((t): Row => ["+", t])];
  else if (x.length * y.length <= 4e6) {
    const w = y.length + 1, m = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) m[i * w + j] = x[i] === y[j] ? m[(i + 1) * w + j + 1] + 1 : Math.max(m[(i + 1) * w + j], m[i * w + j + 1]);
    let i = 0, j = 0; while (i < x.length || j < y.length) if (i < x.length && j < y.length && x[i] === y[j]) { mid.push(["=", x[i]]); i++; j++; } else if (j >= y.length || (i < x.length && m[(i + 1) * w + j] >= m[i * w + j + 1])) mid.push(["-", x[i++]]); else mid.push(["+", y[j++]]);
  } else {
    // Long texts: cut at a line that is there exactly once in both, near the middle.
    const once = (l: string[]) => { const c = new Map<string, number>(); l.forEach((t, i) => c.set(t, c.has(t) ? -1 : i)); return c; }, p = once(x), q = once(y); let best = -1, to = -1;
    for (const [t, i] of p) { const j = q.get(t); if (i >= 0 && j !== undefined && j >= 0 && t.length > 3 && (best < 0 || Math.abs(i / x.length - 0.5) + Math.abs(i / x.length - j / y.length) < Math.abs(best / x.length - 0.5) + Math.abs(best / x.length - to / y.length))) { best = i; to = j; } }
    mid = best < 0 ? [...x.map((t): Row => ["-", t]), ...y.map((t): Row => ["+", t])] : [...diff(x.slice(0, best), y.slice(0, to)), ["=", x[best]], ...diff(x.slice(best + 1), y.slice(to + 1))];
  }
  return [...same(a.slice(0, s)), ...mid, ...same(a.slice(a.length - e))];
}
export class CompareSheet extends Modal {
  constructor(private p: BaseDesk, private a: TFile | null = null) { super(p.app); }
  private async lines(f: TFile) {
    if (f.extension !== "pdf") return { rows: (await this.app.vault.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n").map((l) => l.trimEnd()).filter(Boolean), blank: 0 };
    const doc = await (await loadPdfJs()).getDocument({ data: await this.app.vault.readBinary(f) }).promise, rows: string[] = []; let blank = 0;
    try { for (let n = 1; n <= doc.numPages; n++) { const t = (await (await doc.getPage(n)).getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? "\n" : "")).join("").split("\n").map((l: string) => l.replace(/\s+/g, " ").trim()).filter(Boolean); if (t.length) rows.push(...t); else blank++; } } finally { void doc.destroy(); }
    return { rows, blank };
  }
  onOpen() {
    this.modalEl.addClasses(["bd-modal", "bd-compare"]); this.titleEl.setText("Compare versions");
    const el = this.contentEl, s = this.p.store, two = el.createDiv({ cls: "bd-compare-two" }); el.createDiv({ cls: "bd-under", text: "Compares the text, not handwriting. Both files stay as they are." }); const out = el.createDiv(); let b: TFile | null = null, all = false, turn = 0;
    const files = () => this.app.vault.getFiles().filter((f) => ["pdf", "note", "meeting", "thought", "project", "task"].includes(s.kind(f) ?? "")).sort((x, y) => y.stat.mtime - x.stat.mtime);
    const slot = (label: string, get: () => TFile | null, set: (f: TFile) => void) => { const c = two.createEl("button", { cls: "bd-button" }); c.createDiv({ cls: "bd-under", text: label }); const n = c.createDiv(); const show = () => n.setText(get() ? s.name(get()!) : "Choose a note or PDF"); show(); c.onclick = () => new Pick(this.app, files(), (f) => s.name(f) + (f.extension === "pdf" ? " (PDF)" : ""), label, (f) => { set(f); show(); void run(); }).open(); };
    const run = async () => {
      if (!this.a || !b) return; const me = ++turn; out.empty(); out.createDiv({ cls: "bd-under", text: "Comparing" });
      try {
        const [x, y] = [await this.lines(this.a), await this.lines(b)], rows = diff(x.rows, y.rows); if (me !== turn) return;
        const draw = () => {
          out.empty(); const minus = rows.filter((r) => r[0] === "-").length, plus = rows.filter((r) => r[0] === "+").length, bar = out.createDiv({ cls: "bd-chips" });
          bar.createSpan({ cls: "bd-strong", text: minus || plus ? `${minus} ${minus === 1 ? "line" : "lines"} removed, ${plus} added` : "The text is the same." });
          bar.createEl("button", { cls: "bd-link", text: all ? "Changes only" : "All text" }).onclick = () => { all = !all; draw(); };
          if (minus || plus) bar.createEl("button", { cls: "bd-link", text: "Ask AI what it means" }).onclick = () => { this.close(); void this.p.openChat().then((c) => c.attach({ name: "Changes: " + s.name(this.a!) + " and " + s.name(b!), text: rows.filter((r) => r[0] !== "=").map((r) => r[0] + " " + r[1]).join("\n").slice(0, 60000) }, "What do these changes mean? Keep what changed apart from what you think it means.")); };
          if (x.blank + y.blank) out.createDiv({ cls: "bd-under", text: `${x.blank + y.blank} pages are pictures without text and could not be compared.` });
          const list = out.createDiv({ cls: "bd-diff" }), see = rows.map((r, i) => ({ r, i })).filter(({ r, i }) => all || r[0] !== "=" || rows[i - 1]?.[0] !== undefined && rows[i - 1][0] !== "=" || rows[i + 1]?.[0] !== undefined && rows[i + 1][0] !== "="); let last = -1, n = 0;
          const more = () => { const end = Math.min(see.length, n + 400); for (; n < end; n++) { const { r, i } = see[n]; if (last >= 0 && i > last + 1) list.createDiv({ cls: "bd-diff-gap" }); last = i; const d = list.createDiv({ cls: r[0] === "-" ? "is-out" : r[0] === "+" ? "is-in" : "" }); d.createSpan({ text: r[0] === "=" ? "" : r[0] === "-" ? "−" : "+" }); d.createSpan({ text: r[1] }); } if (n < see.length) { const m = out.createEl("button", { cls: "bd-link", text: "Show more" }); m.onclick = () => { m.remove(); more(); }; } }; more();
        }; draw();
      } catch (e) { if (me === turn) { out.empty(); out.createDiv({ text: "These could not be compared: " + (e as Error).message }); } }
    };
    slot("Original", () => this.a, (f) => (this.a = f)); slot("Current", () => b, (f) => (b = f));
  }
  onClose() { this.contentEl.empty(); }
}

// ---- encrypted backup ----
const MAGIC = "BASEDESK1", enc = new TextEncoder(), LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export async function keyOf(code: string, salt: Uint8Array) {
  const raw = await crypto.subtle.importKey("raw", enc.encode(code.toUpperCase().replace(/[^A-Z0-9]/g, "")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: 310000 }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function pack(p: BaseDesk, code: string) {
  const files = p.app.vault.getFiles(), size = files.reduce((n, f) => n + f.stat.size, 0);
  if (size > 700e6) throw new Error("Your vault is over 700 MB. That is too big for one backup file on a tablet. Copy the vault folder on a computer instead.");
  const parts: ArrayBuffer[] = []; for (const f of files) parts.push(await p.app.vault.readBinary(f));
  const head = enc.encode(JSON.stringify(files.map((f, i) => [f.path, parts[i].byteLength]))), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, head.length);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(code, salt), await new Blob([n, head, ...parts]).arrayBuffer());
  return { blob: new Blob([enc.encode(MAGIC), salt, iv, body], { type: "application/octet-stream" }), count: files.length };
}
export async function unpack(data: ArrayBuffer, code: string): Promise<[string, ArrayBuffer][]> {
  const m = MAGIC.length; if (new TextDecoder().decode(data.slice(0, m)) !== MAGIC) throw new Error("This is not a Base Desk backup.");
  let body: ArrayBuffer; try { body = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(m + 16, m + 28) }, await keyOf(code, new Uint8Array(data.slice(m, m + 16))), data.slice(m + 28)); } catch { throw new Error("The code does not fit this backup, or the file is damaged."); }
  const n = new DataView(body).getUint32(0), list = JSON.parse(new TextDecoder().decode(body.slice(4, 4 + n))) as [string, number][]; let at = 4 + n;
  return list.map(([path, len]) => { const x = body.slice(at, at + len); at += len; return [path, x]; });
}
/** Missing files go back to their place. A file that is different here is never replaced; the backup's copy goes in a folder of its own. */
export async function putBack(p: BaseDesk, files: [string, ArrayBuffer][]) {
  const v = p.app.vault, apart = `Restored ${moment().format("YYYY-MM-DD HHmm")}`; let back = 0, other = 0, same = 0;
  for (const [raw, data] of files) {
    const path = normalizePath(raw); if (path.split("/").some((s) => s === ".." || s.startsWith("."))) continue;
    const now = v.getFileByPath(path); let to = path;
    if (now || (await v.adapter.exists(path))) { const a = new Uint8Array(await v.adapter.readBinary(path)), b = new Uint8Array(data); if (a.length === b.length && a.every((x, i) => x === b[i])) { same++; continue; } to = `${apart}/${path}`; other++; } else back++;
    const dir = to.split("/").slice(0, -1).join("/"); if (dir) await p.store.folder(dir); await v.createBinary(to, data);
  }
  return { back, other, same, apart };
}
const DAILY = "base-desk-backup-code", DIR = ".base-desk-backups";
/** The daily backup of this computer. With `go` it is made when the last one is a day old. */
export function daily(p: BaseDesk, go = false): boolean {
  let code = ""; try { code = p.app.secretStorage.getSecret(DAILY) ?? ""; } catch { /* no keychain here */ } if (!code) return false;
  if (go && Platform.isDesktopApp) void (async () => {
    const a = p.app.vault.adapter; if (!(await a.exists(DIR))) await a.mkdir(DIR);
    const had = (await a.list(DIR)).files.filter((f) => f.endsWith(".basebackup")).sort(), day = moment().format("YYYY-MM-DD"); if (had.some((f) => f.includes(day))) return;
    const { blob } = await pack(p, code); await a.writeBinary(`${DIR}/Base ${day}.basebackup`, await blob.arrayBuffer());
    for (const f of had.slice(0, Math.max(0, had.length - 2))) await a.remove(f);
  })().catch((e) => new Notice("The daily backup was not made: " + (e as Error).message, 9000));
  return true;
}
export class BackupSheet extends Modal {
  constructor(private p: BaseDesk) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Encrypted backup"); const el = this.contentEl;
    const code = [...crypto.getRandomValues(new Uint8Array(24))].map((x, i) => (i && i % 4 === 0 ? "-" : "") + LETTERS[x % 32]).join("");
    el.createEl("h3", { text: "New backup" }); el.createDiv({ cls: "bd-under", text: "Everything in this vault in one locked file. Without this code nobody can open it, not even you, so write it down first." });
    const row = el.createDiv({ cls: "bd-chips" }); row.createEl("code", { cls: "bd-code", text: code }); row.createEl("button", { cls: "bd-link", text: "Copy" }).onclick = () => void navigator.clipboard.writeText(code).then(() => new Notice("Copied."));
    const l = el.createEl("label", { cls: "bd-chips" }), tick = l.createEl("input", { type: "checkbox" }); l.createSpan({ text: "I saved this code" });
    const go = el.createEl("button", { cls: "bd-solid", text: "Make the backup" }); go.disabled = true; tick.onchange = () => (go.disabled = !tick.checked);
    go.onclick = () => { go.disabled = true; go.setText("Working"); void pack(this.p, code).then(({ blob, count }) => {
      const name = `Base ${moment().format("YYYY-MM-DD HHmm")}.basebackup`; go.setText(`Save the file (${count} files)`); go.disabled = false;
      go.onclick = () => giveOut(name, blob, blob.type, this.app);
    }).catch((e) => { go.setText("Make the backup"); go.disabled = false; new Notice((e as Error).message, 9000); }); };
    if (Platform.isDesktopApp) {
      const d = el.createEl("label", { cls: "bd-chips" }), t = d.createEl("input", { type: "checkbox" }), had = daily(this.p); t.checked = !!had; d.createSpan({ text: had ? "Backed up every day on this computer" : "Also back up every day on this computer, with this code" });
      el.createDiv({ cls: "bd-under", text: "The last three are kept in the hidden folder .base-desk-backups in your vault. Copy one to another disk now and then." });
      t.onchange = () => { if (t.checked && !tick.checked) { t.checked = false; new Notice("Save the code first."); return; } this.app.secretStorage.setSecret(DAILY, t.checked ? code : ""); if (t.checked) void daily(this.p, true); };
    }
    el.createEl("h3", { text: "Bring one back" }); el.createDiv({ cls: "bd-under", text: "Missing files go back to their place. Nothing you have now is replaced: where a file differs, the old one goes in a folder named Restored." });
    const r = el.createDiv({ cls: "bd-form" }), pick = r.createEl("button", { cls: "bd-button", text: "Choose the backup" }), inp = r.createEl("input", { type: "text", attr: { placeholder: "The code", "aria-label": "Code", autocapitalize: "characters", autocomplete: "off" } }), ok = r.createEl("button", { cls: "bd-solid", text: "Bring back" }); let file: File | null = null;
    pick.onclick = () => { const i = createEl("input", { type: "file" }); i.onchange = () => { file = i.files?.[0] ?? null; if (file) pick.setText(file.name); }; i.click(); };
    ok.onclick = () => { if (!file || !inp.value.trim()) { new Notice("Choose the backup and type its code."); return; } ok.disabled = true; void file.arrayBuffer().then((d) => unpack(d, inp.value)).then((f) => putBack(this.p, f)).then((n) => { this.close(); new Notice(`${n.back} ${n.back === 1 ? "file is" : "files are"} back, ${n.same} were already here${n.other ? `, ${n.other} older versions are in "${n.apart}"` : ""}.`, 12000); }).catch((e) => { ok.disabled = false; new Notice((e as Error).message, 9000); }); };
  }
  onClose() { this.contentEl.empty(); }
}

/** The kind by its ending alone, also for files that belong to something else. */
const kindOf = (f: TFile) => /^(m4a|webm|mp3|wav|ogg|aac)$/.test(f.extension) ? "audio" : /^(png|jpe?g|webp|gif|heic|svg)$/.test(f.extension) ? "image" : "";

/** What takes up room. */
export class StorageSheet extends Modal {
  constructor(private p: BaseDesk) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Storage and clean-up"); void this.tidy(this.contentEl.createDiv()).catch((e) => new Notice((e as Error).message)); this.storage(this.contentEl.createDiv());
  }
  private size(n: number) { return n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.ceil(n / 1e3) + " KB"; }
  /** Bytes in a folder that Obsidian does not list. */
  private async weigh(dir: string): Promise<number> {
    const fs = this.app.vault.adapter; if (!(await fs.exists(dir))) return 0;
    const l = await fs.list(dir), got = await Promise.all([...l.files.map(async (f) => (await fs.stat(f))?.size ?? 0), ...l.folders.map((d) => this.weigh(d))]); return got.reduce((a, b) => a + b, 0);
  }
  private shown = "";
  private storage(el: HTMLElement) {
    el.empty(); const s = this.p.store, files = this.app.vault.getFiles(), groups = new Map<string, TFile[]>(), sum = (l: TFile[]) => l.reduce((n, f) => n + f.stat.size, 0), again = () => { this.p.eachDesk((v) => v.refresh()); this.storage(el); };
    const names: Record<string, string> = { notebook: "Notebooks", pdf: "PDFs", audio: "Recordings", image: "Pictures and ink", board: "Drawings" };
    for (const f of files) { const k = s.kept(f.path) && !["audio", "image"].includes(kindOf(f)) ? "Writing on PDFs" : names[s.kind(f) ?? kindOf(f)] ?? (f.extension === "md" ? "Notes, tasks and projects" : "Other files"); groups.set(k, [...(groups.get(k) ?? []), f]); }
    el.createEl("h3", { text: "Storage" });
    const row = (a: string, n: string, cls = "", tag: "div" | "button" = "div") => { const r = el.createEl(tag, { cls: "bd-row bd-size " + cls }); r.createSpan({ cls: "bd-row-title", text: a }); r.createSpan({ cls: "bd-row-note", text: n }); return r; };
    row("Everything", this.size(sum(files)), "bd-strong");
    for (const [k, l] of [...groups].sort((a, b) => sum(b[1]) - sum(a[1]))) {
      const r = row(`${k} (${l.length})`, this.size(sum(l)), this.shown === k ? "is-open" : "", "button"); r.setAttr("aria-expanded", String(this.shown === k)); r.onclick = () => { this.shown = this.shown === k ? "" : k; this.storage(el); };
      if (this.shown !== k) continue;
      const big = [...l].sort((a, b) => b.stat.size - a.stat.size).slice(0, 15), box = el.createDiv({ cls: "bd-sizes" });
      for (const f of big) {
        const x = box.createDiv({ cls: "bd-row bd-tidy" }), w = x.createEl("button", { cls: "bd-row-main" }); w.createDiv({ cls: "bd-row-title", text: s.name(f) }); w.createDiv({ cls: "bd-under", text: `${this.size(f.stat.size)} · ${moment(f.stat.mtime).format("D MMM YYYY")}` }); w.onclick = () => { this.close(); void this.p.openFile(f); };
        // Parts of a notebook, and files the tools need, go only with what they belong to.
        if (s.kind(f)) x.createEl("button", { cls: "bd-button", text: "Move to Trash" }).onclick = (e) => { (e.currentTarget as HTMLButtonElement).disabled = true; void this.p.trash([f]).then(again, (e) => new Notice((e as Error).message)); };
      }
      if (l.length > big.length) box.createDiv({ cls: "bd-under", text: `The ${big.length} biggest of ${l.length}.` });
    }
    const more = el.createDiv(); void this.apart(more).catch((e) => new Notice((e as Error).message));
  }
  /** Trash and the offline downloads: on this device, but not among your files. */
  private async apart(el: HTMLElement) {
    const p = this.p, fs = this.app.vault.adapter, fine = `${this.app.vault.configDir}/plugins/finenotes`, own = `${this.app.vault.configDir}/plugins/base-desk/dictionary`;
    const parts: [string, string[]][] = [["Dictionary", [own]], ["Speech to text", ["speech-tiny", "speech-base"].map((d) => `${fine}/${d}`)], ["Translation", [`${fine}/translation`]], ["Text in pictures", [`${fine}/ocr`]]];
    const all = await Promise.all(parts.map(async ([n, d]) => [n, d, (await Promise.all(d.map((x) => this.weigh(x)))).reduce((a, b) => a + b, 0)] as [string, string[], number])), list = await p.store.trashed(), bin = (await Promise.all(list.map((t) => this.weigh(t.dir)))).reduce((a, b) => a + b, 0);
    el.empty(); el.createEl("h3", { text: "Also on this device" });
    const line = (name: string, note: string, b: string, act: () => void) => { const r = el.createDiv({ cls: "bd-row bd-tidy" }), w = r.createDiv({ cls: "bd-row-main" }); w.createDiv({ cls: "bd-row-title", text: name }); w.createDiv({ cls: "bd-under", text: note }); r.createEl("button", { cls: "bd-button", text: b }).onclick = act; };
    const then = (w: () => Promise<unknown>) => () => void w().then(() => this.apart(el)).catch((e) => new Notice((e as Error).message));
    if (list.length) line("Trash", `${this.size(bin)}, ${list.length === 1 ? "1 thing" : list.length + " things"}. It takes up space until you empty it.`, "Empty", () => new Confirm(this.app, "Empty the trash?", "What is in it can't be brought back after this.", "Delete for good", then(async () => { for (const t of list) await p.store.forget(t); p.eachDesk((v) => v.refresh()); })).open());
    for (const [n, dirs, size] of all) if (size) line(n, `${this.size(size)}, for use without internet`, "Remove", () => new Confirm(this.app, `Remove ${n.toLowerCase()} from this device?`, "You can download it again at any time.", "Remove", then(async () => { if (n === "Dictionary") await p.dictionary.remove(); else for (const d of dirs) if (await fs.exists(d)) await fs.rmdir(d, true); })).open());
    if (!list.length && !all.some((x) => x[2])) el.createDiv({ cls: "bd-under", text: "No trash and no downloads." });
  }
  /** What can go, and what is hidden. Nothing goes without a tap, and all of it can come back from Trash. */
  private async tidy(el: HTMLElement) {
    const p = this.p, s = p.store, old = s.downloads(), none = await s.hollow(), blank = await s.blanks(), hidden = p.settings.hidden.filter((d) => this.app.vault.getAbstractFileByPath(d)), bin = await s.trashed(); el.empty();
    const again = () => { p.eachDesk((v) => v.refresh()); return this.tidy(el); };
    const line = (name: string, note: string, acts: [string, () => Promise<unknown>][]) => {
      const r = el.createDiv({ cls: "bd-row bd-tidy" }), w = r.createDiv({ cls: "bd-row-main" }).createDiv({ cls: "bd-row-title" }); w.createDiv({ text: name }); w.createDiv({ cls: "bd-under", text: note });
      for (const [t, act] of acts) { const b = r.createEl("button", { cls: "bd-button", text: t }); b.onclick = () => { b.disabled = true; void act().then(again).catch((e) => { b.disabled = false; new Notice((e as Error).message); }); }; }
    };
    const hide = (d: string) => p.set({ hidden: [...new Set([...p.settings.hidden, d])] }, false);
    el.createEl("h3", { text: "Can go" });
    for (const d of old) { const n = this.app.vault.getFiles().filter((f) => f.path.startsWith(d.path + "/")).length; line(d.path, `Old download, ${n} files. The installed plugin does not need it.`, [...(s.hid(d.path) ? [] : [["Hide", () => hide(d.path)] as [string, () => Promise<unknown>]]), ["Move to Trash", () => s.trashFolder(d)]]); }
    for (const d of none) line(d.path, "Empty folder", [["Move to Trash", () => s.trashFolder(d)]]);
    for (const f of blank) line(f.path, s.kind(f) === "board" ? "Empty drawing" : "Empty note", [["Move to Trash", () => p.trash([f])]]);
    if (old.length + none.length + blank.length > 1) { const b = el.createEl("button", { cls: "bd-solid bd-tidy-all", text: "Move all of these to Trash" }); b.onclick = () => new Confirm(this.app, `Move ${old.length + none.length + blank.length} things to Trash?`, "You can put them back from there.", "Move to Trash", () => void (async () => { for (const d of [...old, ...none]) if (this.app.vault.getFolderByPath(d.path)) await s.trashFolder(d); if (blank.length) await p.trash(blank); await again(); })().catch((e) => new Notice((e as Error).message))).open(); }
    if (!old.length && !none.length && !blank.length) el.createDiv({ cls: "bd-under", text: "Nothing left over." });
    if (bin.length) line("In Trash", bin.length === 1 ? "1 thing" : `${bin.length} things`, [["Open", async () => { this.close(); await p.openDesk(); p.eachDesk((v) => v.go("trash")); }]]);
    if (hidden.length) { el.createEl("h3", { text: "Hidden" }); for (const d of hidden) line(d, "Not shown in Library, Home and lists", [["Show again", () => p.set({ hidden: p.settings.hidden.filter((x) => x !== d) }, false)]]); }
  }
  onClose() { this.contentEl.empty(); }
}
