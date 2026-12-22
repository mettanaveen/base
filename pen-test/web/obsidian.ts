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
export class TextFileView {
  contentEl = document.getElementById("pen")!; file = {}; app = { plugins: { manifests: { "base-pen-test": { version: "0.3.0, web page" } } } }; scope = null; private _later = 0;
  constructor(..._a: any[]) {}
  registerDomEvent(e: EventTarget, t: string, f: any, o?: any) { e.addEventListener(t, f, o); } register() {}
  requestSave() { clearTimeout(this._later); this._later = window.setTimeout(() => void this.save(), 2000); }
  async save() { try { localStorage.setItem(KEY, (this as any).getViewData()); } catch { /* full or not allowed: this is only a test page */ } }
  static load() { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } }
}
