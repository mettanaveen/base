import { Modal, Notice, type TFile, moment } from "obsidian";
import type BaseDesk from "./main";
import { handwriting, held, made, peek, quiet } from "./backup";
import { alike, whole } from "./bring";
import { read } from "./pen/ink";

/** One file that needs a look. `back`: a whole version of it may be in a weekly backup. */
export interface Found { f: TFile; what: string; back: boolean }
const EMPTY = "It is empty (0 bytes).", CUT = "It is cut off.", BAD = "It cannot be read.";
const COPY = / \((conflict|local edit) \d{4}-\d\d-\d\d[^()]*\)/, OLD = /%%(?:goodobsidian|inkedmark|finenotes-page|finenotes-meta)\s*\n/, NAMED = /\.(notebook|page|ink|practice)\.md$|(^|\/)pages\/[a-z0-9]{6,12}\/[^/]+\.md$|(^|\/)(p\d+|_meta)\.[a-z0-9]{6,12}\.md$/i;
const json = (t: string) => { try { JSON.parse(t); return true; } catch { return false; } };

/** What is wrong with these bytes, or nothing. It only says what is certain: a file of a kind it does not know is well when it is not empty. */
export async function damage(path: string, data: ArrayBuffer): Promise<string> {
  if (!data.byteLength) return EMPTY; if (/\.finetemplate$/i.test(path)) return ""; const t = new TextDecoder().decode(data).replace(/\r\n/g, "\n"), end = t.trimEnd(); if (!end || /^\0+$/.test(end)) return BAD;
  if (/\.basepen$/i.test(path)) { try { read(t); return ""; } catch { return end.endsWith("]}") ? BAD : CUT; } }
  if (/\.excalidraw$/i.test(path)) return json(t) ? "" : end.endsWith("}") ? BAD : CUT;
  if (/\.svg$/i.test(path)) { if (!/<\/svg>$|^[^<]*<svg[^>]*\/>$/.test(end)) return CUT; const m = /<metadata>([\s\S]*?)<\/metadata>/.exec(t); return m && /^\s*\[/.test(m[1]) && !json(m[1]) ? BAD : ""; }
  if (!/\.md$/i.test(path)) return ""; if (/^---\n["'\w-]+["']?:/.test(t) && !/\n---[ \t]*(\n|$)/.test(t) && end.split("\n").slice(1, -1).every((l) => /^(\s+\S|- |-$|#|[^\s:][^:]*:)/.test(l))) return CUT; // a line of its own at the top is no properties
  if (/\.excalidraw\.md$/i.test(path) || /^---\n(?:(?!---\n)[^\n]*\n)*excalidraw-plugin:/.test(t)) {
    const at = t.search(/(^|\n)##? Drawing\n/); if (at < 0) return CUT; const d = t.slice(at), open = /```(compressed-)?json\n/.exec(d); if (!open) return d.includes("}") ? "" : CUT;
    const body = d.slice(open.index + open[0].length), stop = body.indexOf("\n```"); return stop < 0 ? CUT : open[1] || json(body.slice(0, stop)) ? "" : BAD;
  }
  const m = OLD.exec(t); if (!m) return NAMED.test(path) && /^-{1,3}$|^---\n[^:\n]*$/.test(end) ? CUT : /[\0\ufffd]/.test(t) || (NAMED.test(path) && /^---\n(?:(?!---)[^\n]*\n)*(goodobsidian|inkedmark|finenotes[\w-]*):/.test(t)) ? BAD : ""; const rest = t.slice(m.index + m[0].length), stop = rest.indexOf("%%"); if (stop < 0) return CUT;
  const packed = /^v2[^:\n]*:([\s\S]*)$/.exec(rest.slice(0, stop)); if (!packed) return "";
  if (typeof DecompressionStream === "undefined") return ""; // an older iPad cannot look inside
  try { const raw = Uint8Array.from(atob(packed[1].replace(/\s+/g, "")), (c) => c.charCodeAt(0)); JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))).text()); return ""; } catch { return BAD; }
}

/** The PDF this ink was written on, when it is not here. */
function lost(p: BaseDesk, f: TFile, data: ArrayBuffer): string {
  if (f.extension === "basepen") { const d = read(new TextDecoder().decode(data)); return [d.pdf, ...d.pages.map((g) => g.from)].find((x) => x && !p.app.vault.getFileByPath(x)) ?? ""; }
  const l = f.extension === "md" ? /^\[\[([^\]|#]+)/.exec(String(p.store.fm(f).book ?? ""))?.[1] ?? "" : ""; return /\.pdf$/i.test(l) && !p.store.resolve(l, f.path) ? l : "";
}
async function one(p: BaseDesk, f: TFile): Promise<Found | null> {
  let data: ArrayBuffer; try { data = await p.app.vault.readBinary(f); } catch (e) { if (!p.app.vault.getFileByPath(f.path)) return null; console.error("Base Desk: checking", f.path, e); return { f, what: `This device could not open it: ${(e as Error).message}`, back: false }; }
  const what = await damage(f.path, data); if (what) return { f, what, back: true };
  if (COPY.test(f.name)) return { f, what: "A copy from another device that was not joined. Compare it with the other one, then delete one.", back: false };
  const pdf = lost(p, f, data); return pdf ? { f, what: `The PDF it was written on is missing: ${pdf}`, back: false } : null;
}
/** Reads all handwriting, one file at a time, and changes nothing. `rest` is waited for before each; when it says no, the check ends there. */
export async function check(p: BaseDesk, rest: () => Promise<boolean>, said: (n: number, of: number, x: Found | null) => void) {
  // A note that lost its first lines no longer says that it holds handwriting. The backups still know it.
  const list = new Set(handwriting(p)); for (const last of made(p)) if (await rest()) for (const x of (await held(p, last.f)).keys()) { const f = p.app.vault.getFileByPath(x); if (f) list.add(f); }
  const all = [...list].sort((a, b) => (a.path < b.path ? -1 : 1)); let n = 0, bad = 0;
  for (const f of all) { if (!(await rest())) break; const x = p.app.vault.getFileByPath(f.path) ? await one(p, f) : null; if (x) bad++; said(++n, all.length, x); } return { n, of: all.length, bad };
}

/** Puts the newest whole version from the weekly backups in the place of a damaged file. That one stays beside it, under an ending that nothing opens as a notebook. */
export async function mend(p: BaseDesk, f: TFile): Promise<string> {
  const v = p.app.vault, now = await v.readBinary(f); if (!(await damage(f.path, now))) return "It can be read again. Nothing was changed.";
  const today = moment().format("YYYY-MM-DD"), all = made(p); // one with a day to come was made while the clock was wrong
  for (const b of [...all.filter((x) => x.day <= today), ...all.filter((x) => x.day > today)]) {
    let data: ArrayBuffer | null = null; try { data = await (await peek(await v.readBinary(b.f))).get(f.path); } catch { continue; } if (!data || (await damage(f.path, data))) continue;
    if (!alike(await v.readBinary(f), now)) throw new Error("The file was changed at this moment. Try again.");
    const name = `${f.path} (damaged ${moment().format("YYYY-MM-DD HHmmss")})`; let to = name + ".txt"; for (let i = 2; await v.adapter.exists(to); i++) to = `${name} ${i}.txt`; await whole(p, to, now);
    if (!alike(await v.readBinary(f), now)) throw new Error("The file was changed at this moment. Try again."); // the sync may have brought a whole one meanwhile
    try { await v.modifyBinary(f, data); if (!alike(await v.readBinary(f), data)) throw new Error("The file was not written whole. Is there room on this device? Then try again."); }
    catch (e) { const is = await v.readBinary(f).catch(() => null); if (is && is.byteLength < data.byteLength && alike(is, data.slice(0, is.byteLength))) await v.modifyBinary(f, now).catch((x) => console.error("Base Desk: bringing back", f.path, x)); throw e; } // cut off: as it was, so that the check still finds it
    return `Back as it was on ${moment(b.day).format("D MMM YYYY")}. The damaged file is kept as "${to}".`;
  }
  throw new Error("None of the weekly backups here has a whole version of this file.");
}

export class CheckSheet extends Modal {
  private shut = false; private ends: (() => void)[] = [];
  constructor(private p: BaseDesk) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Check my notes"); const el = this.contentEl, p = this.p, say = el.createDiv({ cls: "bd-strong", attr: { "aria-live": "polite" }, text: "Reading" }), stop = el.createEl("button", { cls: "bd-button", text: "Stop" }), list = el.createDiv(); let off = false;
    // It waits for the pen only: the tap that opened this page is no writing.
    const rest = quiet(() => p.gone || off || this.shut, (t, f) => { const own = (e: Event) => { if ((e as PointerEvent).pointerType === "pen" && !this.modalEl.contains(e.target as Node)) f(); }; document.addEventListener(t, own, { capture: true, passive: true }); this.ends.push(() => document.removeEventListener(t, own, { capture: true })); });
    stop.onclick = () => { off = true; };
    void check(p, () => rest().then(() => true, () => false), (n, of, x) => { say.setText(`Reading ${n} of ${of}`); if (x) this.row(list, x); }).then(({ n, of, bad }) => {
      stop.remove(); this.quit(); const files = `${n} ${n === 1 ? "file was" : "files were"} read`; say.setText(!of ? "There is no handwriting here yet." : (n < of ? `Stopped: ${n} of ${of} files were read. ` : "") + (bad ? `${n < of ? "" : files + ". "}${bad} ${bad === 1 ? "needs" : "need"} a look.` : n < of ? "Nothing wrong so far." : `All is well: ${files}.`));
    }).catch((e) => { stop.remove(); this.quit(); say.setText("The check could not go on: " + (e as Error).message); });
  }
  private row(list: HTMLElement, x: Found) {
    const p = this.p, r = list.createDiv({ cls: "bd-row bd-tidy" }), w = r.createDiv({ cls: "bd-row-main" }).createDiv({ cls: "bd-row-title" }); w.createDiv({ text: x.f.path }); const under = w.createDiv({ cls: "bd-under", text: x.what });
    r.createEl("button", { cls: "bd-button", text: "Open", attr: { "aria-label": "Open " + x.f.path } }).onclick = () => { this.close(); void p.openFile(x.f); }; if (!x.back) return;
    const b = r.createEl("button", { cls: "bd-button", text: "Bring back", attr: { "aria-label": "Bring back " + x.f.path } }); b.onclick = () => { b.disabled = true; under.setText("Looking in the weekly backups"); void mend(p, x.f).then((t) => { b.remove(); under.setText(t); }, (e) => { b.disabled = false; under.setText(x.what); new Notice((e as Error).message, 9000); }); };
  }
  private quit() { for (const f of this.ends.splice(0)) f(); }
  onClose() { this.shut = true; this.quit(); this.contentEl.empty(); }
}
