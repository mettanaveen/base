// The few things of Obsidian that the pen page uses, so that the same pen code runs in a plain web page.
import icons from "./icons.json";
const P = HTMLElement.prototype as any;
const make = (tag: string, o: any = {}) => { const e = document.createElement(tag); if (o.cls) e.className = o.cls; if (o.text !== undefined) e.textContent = o.text; for (const [k, v] of Object.entries(o.attr ?? {})) e.setAttribute(k, String(v)); return e; };
(window as any).createEl = make;
Object.assign(P, {
  createEl(t: string, o?: any) { const e = make(t, o); this.appendChild(e); return e; }, createDiv(o?: any) { return this.createEl("div", o); }, createSpan(o?: any) { return this.createEl("span", o); },
  empty() { this.replaceChildren(); }, addClass(c: string) { this.classList.add(c); }, hasClass(c: string) { return this.classList.contains(c); }, toggleClass(c: string, on: boolean) { this.classList.toggle(c, on); },
  setCssStyles(s: any) { Object.assign(this.style, s); }, hide() { this.style.display = "none"; }, show() { this.style.display = ""; }, isShown() { return this.style.display !== "none"; }, toggle(on: boolean) { on ? this.show() : this.hide(); },
});
export const setIcon = (e: HTMLElement, n: string) => { e.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(icons as Record<string, string>)[n] ?? ""}</svg>`; };
export const Platform = { isMobile: navigator.maxTouchPoints > 1 };
export class Notice { constructor(t: string, ms = 5000) { const n = make("div", { cls: "note", text: t, attr: { role: "status" } }); document.body.appendChild(n); n.onclick = () => n.remove(); if (ms) setTimeout(() => n.remove(), ms); } }
const KEY = "base-pen-test";
/** PDFs picked on this visit. They stay on the device and are not stored. */
export const books = new Map<string, ArrayBuffer>();
export async function loadPdfJs() {
  const w = window as any; if (!w.pdfjsLib) await new Promise<void>((ok, no) => { const s = document.createElement("script"); s.src = "pdf.min.js"; s.onload = () => ok(); s.onerror = () => no(new Error("The PDF reader could not be loaded")); document.head.appendChild(s); });
  if (!w.pdfjsLib.GlobalWorkerOptions.workerSrc) { try { w.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([await (await fetch("pdf.worker.min.js")).text()], { type: "text/javascript" })); } catch { w.pdfjsLib.GlobalWorkerOptions.workerSrc = "pdf.worker.min.js"; } }
  return w.pdfjsLib;
}
export class TextFileView {
  contentEl = document.getElementById("pen")!; file = {}; app = { vault: { getFileByPath: (p: string) => (books.has(p) ? { path: p } : null), readBinary: async (f: { path: string }) => books.get(f.path)!.slice(0) }, plugins: { manifests: { "base-pen-test": { version: "0.4.0, web page" } } } }; scope = null; private _later = 0; private _key = KEY;
  constructor(..._a: any[]) {}
  registerDomEvent(e: EventTarget, t: string, f: any, o?: any) { e.addEventListener(t, f, o); } register() {}
  requestSave() { clearTimeout(this._later); this._later = window.setTimeout(() => void this.save(), 2000); }
  async save() { try { localStorage.setItem(this._key, (this as any).getViewData()); } catch { /* full or not allowed: this is only a test page */ } }
  use(key: string) { this._key = KEY + key; return TextFileView.load(this._key); }
  static load(k = KEY) { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } }
}
