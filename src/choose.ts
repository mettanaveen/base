import { Modal, setIcon } from "obsidian";
import type BaseDesk from "./main";

export type Known = { icon: string; name: string; /** a tool or command from elsewhere */ id?: string };
/** What stands on a strip: hidden ones, added ones, and in which order. */
export interface Strip { off: string[]; on: string[]; order: string[] }
/** Between the upper tools and the ones at the foot. */
export const FOOT = "|";
export const KINDS: Record<string, string> = { notebook: "notebooks", pdf: "PDFs", board: "drawings", note: "notes" };
export const stripOf = (p: BaseDesk, kind: string): Strip => { const s = p.settings; return s.strips[kind] ?? { off: s.toolsOff, on: s.toolsOn, order: s.toolsOrder }; };
/** The wanted order, with tools it does not know yet after the one they stood behind. */
export function inOrder(now: string[], want: string[]): string[] {
  if (!want.length) return now; const out = want.filter((n) => now.includes(n)); now.forEach((n, i) => { if (out.includes(n)) return; let j = i - 1; while (j >= 0 && !out.includes(now[j])) j--; out.splice(j < 0 ? 0 : out.indexOf(now[j]) + 1, 0, n); }); return out;
}
/** Tools and commands from anywhere in the app, to stand on a strip too. */
export function anywhere(p: BaseDesk, find = ""): Known[] {
  const q = find.trim().toLowerCase(), hit = (n: string) => !q || n.toLowerCase().includes(q), out: Known[] = p.tools().filter((t) => hit(t.name)).map((t) => ({ icon: t.icon, name: t.name, id: "tool:" + t.id })); if (!q) return out;
  const names = new Set(out.map((k) => k.name)); for (const c of Object.values((p.app as any).commands.commands) as { id: string; name: string; icon?: string }[]) { if (out.length > 60) break; if (hit(c.name) && !names.has(c.name)) out.push({ icon: c.icon || "terminal", name: c.name, id: "cmd:" + c.id }); } return out;
}
export function runTool(p: BaseDesk, id: string) { if (id.startsWith("cmd:")) p.command(id.slice(4), "This command cannot run here."); else p.tools().find((t) => "tool:" + t.id === id)?.run(); }
export function toolNamed(p: BaseDesk, id: string): Known | null { if (id.startsWith("cmd:")) { const c = (p.app as any).commands.commands[id.slice(4)]; return c ? { icon: c.icon || "terminal", name: c.name, id } : null; } const t = p.tools().find((x) => "tool:" + x.id === id); return t ? { icon: t.icon, name: t.name, id } : null; }

/** Which tools stand in a bar, and in which order. What is hidden is not gone: it is switched on again here. */
export class ChooseTools extends Modal {
  private find = ""; /** Moved with the arrow keys: it keeps the focus. */ private held = "";
  constructor(private p: BaseDesk, private bar: "page" | "desk", private here: Known[], private more: Known[] = [], private kind = "") { super(p.app); }
  onOpen() { this.modalEl.addClasses(["bd-modal", "bd-choose"]); this.titleEl.setText(this.bar === "page" ? "Choose your tools" : "Choose your left bar"); this.draw(); }
  onClose() { this.contentEl.empty(); }
  private get own() { return this.bar === "page" && !!this.p.settings.strips[this.kind]; }
  private get strip(): Strip { return this.bar === "page" ? stripOf(this.p, this.kind) : { off: this.p.settings.navOff, on: this.p.settings.navOn, order: this.p.settings.navOrder }; }
  private put(c: Partial<Strip>) {
    const s = { ...this.strip, ...c }; this.save(this.bar === "desk" ? { navOff: s.off, navOn: s.on, navOrder: s.order } : this.own ? { strips: { ...this.p.settings.strips, [this.kind]: s } } : { toolsOff: s.off, toolsOn: s.on, toolsOrder: s.order });
  }
  private save(c: object) { void this.p.set(c, false).then(() => { this.p.column.again(); this.p.eachDesk((d) => d.refresh()); this.draw(); }); }
  private draw() {
    const el = this.contentEl, s = this.strip, at = el.scrollTop, page = this.bar === "page"; el.empty(); const flip = (l: string[], n: string) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]);
    if (page && KINDS[this.kind]) { const g = el.createDiv({ cls: "bd-seg", attr: { role: "group", "aria-label": "Where it counts" } }); for (const [own, t] of [[false, "Every page"], [true, `Only ${KINDS[this.kind]}`]] as const) { const b = g.createEl("button", { text: t, attr: { "aria-pressed": String(this.own === own) } }); b.toggleClass("is-on", this.own === own); b.onclick = () => { if (this.own === own) return; const all = { ...this.p.settings.strips }; if (own) all[this.kind] = structuredClone(this.strip); else delete all[this.kind]; this.save({ strips: all }); }; } }
    el.createDiv({ cls: "bd-under", text: "Tap to show or hide. Drag the handle to move a tool." });
    const added = s.on.filter((i) => i.includes(":")).map((i) => toolNamed(this.p, i)).filter((k): k is Known => !!k), moreOn = this.more.filter((k) => s.on.includes(k.name)), all = [...this.here.filter((k) => !added.some((a) => a.name === k.name)), ...moreOn, ...added], key = (k: Known) => k.id ?? k.name, byKey = new Map(all.map((k) => [key(k), k])), now = inOrder(this.natural(all), s.order);
    const list = el.createDiv({ cls: "bd-order" }); for (const n of now) {
      if (n === FOOT) { const f = list.createDiv({ cls: "bd-order-foot", text: "At the foot" }); f.dataset.key = FOOT; continue; } const k = byKey.get(n); if (!k) continue; const extra = !!k.id || moreOn.includes(k), on = extra || k.name === "More" || !s.off.includes(k.name), r = list.createDiv({ cls: "bd-order-row" }); r.dataset.key = n;
      const b = r.createEl("button", { cls: "bd-choose-one" + (on ? " is-on" : ""), attr: { "aria-pressed": String(on) } }); if (k.name === "More") b.disabled = true; setIcon(b.createSpan(), k.icon); b.createSpan({ text: k.name }); setIcon(b.createSpan({ cls: "bd-choose-tick" }), k.name === "More" ? "lock" : extra ? "x" : on ? "check" : "plus"); b.onclick = () => this.put(extra ? { on: s.on.filter((x) => x !== n) } : { off: flip(s.off, k.name) });
      const h = r.createEl("button", { cls: "bd-order-grip", attr: { "aria-label": `Move ${k.name}. Arrow keys work too` } }); setIcon(h, "grip-vertical"); this.grip(h, r, list);
    }
    const find = el.createEl("input", { cls: "bd-order-find", type: "search", placeholder: "Add any tool or command", attr: { "aria-label": "Add any tool or command" } }); find.value = this.find; const box = el.createDiv(), fill = () => {
      box.empty(); const q = this.find.trim().toLowerCase(), has = (n: string) => !q || n.toLowerCase().includes(q), put = (title: string, l: Known[]) => { if (!l.length) return; box.createEl("h3", { text: title }); const g = box.createDiv({ cls: "bd-choose-list" }); for (const k of l) { const b = g.createEl("button", { cls: "bd-choose-one" }); setIcon(b.createSpan(), k.icon); b.createSpan({ text: k.name }); setIcon(b.createSpan({ cls: "bd-choose-tick" }), "plus"); b.onclick = () => this.put({ on: [...s.on, key(k)] }); } };
      const m = this.more.filter((k) => !s.on.includes(k.name) && has(k.name)), names = new Set([...all, ...m].map((k) => k.name)); put("From More", m); put("From everywhere", anywhere(this.p, q).filter((k) => !s.on.includes(k.id!) && !names.has(k.name))); if (!box.childElementCount) box.createDiv({ cls: "bd-under", text: "Nothing found." });
    }; find.oninput = () => { this.find = find.value; fill(); }; fill();
    if (page) { const g = el.createDiv({ cls: "bd-form" }); g.createEl("label", { text: "The strip stands" }); for (const [r, t] of [[false, "Left"], [true, "Right"]] as const) { const b = g.createEl("button", { cls: "bd-chip", text: t, attr: { "aria-pressed": String(this.p.settings.stripRight === r) } }); b.toggleClass("is-on", this.p.settings.stripRight === r); b.onclick = () => this.save({ stripRight: r }); } g.createSpan({ cls: "bd-under", text: "Right suits writing with the left hand." }); }
    const foot = el.createDiv({ cls: "bd-modal-foot" }); foot.createEl("button", { cls: "bd-button", text: "As it was" }).onclick = () => { this.find = ""; this.put({ off: [], on: [], order: [] }); }; foot.createEl("button", { cls: "bd-solid", text: "Done" }).onclick = () => this.close(); el.scrollTop = at; if (this.held) { const k = this.held; this.held = ""; list.querySelectorAll<HTMLElement>(".bd-order-row").forEach((r) => { if (r.dataset.key === k) r.querySelector<HTMLElement>(".bd-order-grip")?.focus(); }); }
  }
  /** Where everything stands when nothing was moved: added tools before the foot. */
  private natural(all: Known[]) { const base = this.here.map((k) => k.name), i = base.indexOf(FOOT), names = all.filter((k) => !base.includes(k.name) || k.id).map((k) => k.id ?? k.name), kept = base.filter((n) => n === FOOT || all.some((k) => !k.id && k.name === n)), m = kept.indexOf("More"), at = m >= 0 ? m : i < 0 ? kept.length : kept.indexOf(FOOT); return [...kept.slice(0, at), ...names, ...kept.slice(at)]; }
  private grip(h: HTMLElement, row: HTMLElement, list: HTMLElement) {
    const save = () => this.put({ order: [...list.children].map((x) => (x as HTMLElement).dataset.key!) }); h.onkeydown = (e) => { const to = e.key === "ArrowUp" ? row.previousElementSibling : e.key === "ArrowDown" ? row.nextElementSibling : null; if (!to) return; e.preventDefault(); if (e.key === "ArrowUp") to.before(row); else to.after(row); this.held = row.dataset.key!; save(); };
    h.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); const id = e.pointerId; row.addClass("is-moving"); let y = e.clientY, went = false, run = 0; const place = () => { for (const o of [...list.children] as HTMLElement[]) { if (o === row) continue; const b = o.getBoundingClientRect(); if (y >= b.top && y <= b.bottom) { const down = !!(row.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING); if (down && y > b.top + b.height * 0.4) o.after(row); else if (!down && y < b.top + b.height * 0.6) o.before(row); went = true; break; } } }, edge = () => { const c = this.contentEl.closest<HTMLElement>(".modal")!, r = c.getBoundingClientRect(), d = y < r.top + 60 ? -8 : y > r.bottom - 60 ? 8 : 0; if (d) { c.scrollTop += d; this.contentEl.scrollTop += d; place(); } run = requestAnimationFrame(edge); }; run = requestAnimationFrame(edge);
      const move = (m: PointerEvent) => { if (m.pointerId !== id) return; m.preventDefault(); y = m.clientY; place(); }, stop = (t: TouchEvent) => t.preventDefault(), up = (m: PointerEvent) => { if (m.pointerId !== id) return; cancelAnimationFrame(run); window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); window.removeEventListener("touchmove", stop, true); row.removeClass("is-moving"); if (went) save(); }; window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true); window.addEventListener("touchmove", stop, { capture: true, passive: false }); });
  }
}
