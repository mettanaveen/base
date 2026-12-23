import { MarkdownView, Menu, Notice, Platform, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { BASES, inBase, open, parse, say, whole, work, Answer } from "./pen/math";
import { formula } from "./pen/calc";
import { graph } from "./pen/parts";
import { PenView } from "./pen/view";
import { Win } from "./window";

type Range = [number, number, number, number];
interface Line { t: string; off?: 1 }
interface Kept { tab: string; deg: boolean; frac: boolean; small?: boolean; text: string; whole: string; base: number; hist: { e: string; r: string; b?: number }[]; ans: number; mem: number; lines: Line[]; range: Range; at: Record<string, number> }
const START: Kept = { tab: "Basic", deg: true, frac: false, text: "", whole: "", base: 10, hist: [], ans: 0, mem: 0, lines: [], range: [-10, 10, -10, 10], at: {} };
type Key = [string, string | (() => void), string?]; // what it shows, what it writes, what it is called
const HINT: Record<string, string> = { log: "log(number)  or  log(base, number)", root: "root(which, number): root(3, 27) is 3", ncr: "nCr(all, chosen)", npr: "nPr(all, chosen)", gcd: "gcd(a, b)", lcm: "lcm(a, b)", diff: "Slope: d/dx(formula)  or  d/dx(formula, at x)", int: "Area: ∫(formula)  or  ∫(formula, from, to)", sum: "Σ(formula, from, to): Σ(n², 1, 10)", prod: "Π(formula, from, to)", lim: "lim(formula, x goes to)" };
const button = (on: HTMLElement, label: string, run: () => void, cls = "", icon = "") => { const b = on.createEl("button", { cls, attr: { "aria-label": label } }); if (icon) setIcon(b, icon); else b.setText(label); b.addEventListener("pointerdown", (e) => e.preventDefault()); b.onclick = run; return b; };

/** Our own calculator: sums, waves, slopes and areas, other bases, a memory and graphs. */
export class Sums {
  private k: Kept;
  private win: Win; private box: HTMLElement;
  private field!: HTMLInputElement; private big!: HTMLElement; private sub!: HTMLElement; private put: HTMLButtonElement[] = [];
  private side: "" | "graph" | "history" | "steps" = "";
  private second = false; private fresh = false; private now: Answer | null = null;
  private plot: Plotter | null = null;
  private saving = 0;
  /** What Ans was in the sum that is on the screen, while a new answer is already kept. */
  private was: number | undefined;

  static toggle(p: BaseDesk) { const w = Win.get("calculator"); if (w) w.close(); else new Sums(p); }

  constructor(private p: BaseDesk) {
    this.k = { ...START, ...((p.app.loadLocalStorage("base-desk-calc") as Partial<Kept> | null) ?? {}) }; const col = document.querySelector(".mod-root .bd-tools, .mod-root .bd-rail")?.getBoundingClientRect(), kept = p.app.loadLocalStorage("base-desk-win-calculator");
    if (!kept && col && col.width && innerWidth > 640) p.app.saveLocalStorage("base-desk-win-calculator", { x: col.right + 14, y: 72, w: 370, h: 640 });
    this.win = new Win(p.app, { key: "calculator", title: "Calculator", w: 370, h: 640, tall: 0.8, onClose: () => { this.keep(true); this.plot?.end(); }, buttons: [{ icon: "calculator", label: "Only the plain keys", run: () => { this.k.small = !this.k.small; if (this.k.tab === "Bases") this.k.tab = "Basic"; this.side = ""; this.draw(); } }] });
    this.box = this.win.body.createDiv({ cls: "bd bd-sums" }); this.draw(); if (!Platform.isMobile) this.field.focus();
  }

  private keep(now = false) { window.clearTimeout(this.saving); const go = () => this.p.app.saveLocalStorage("base-desk-calc", this.k); if (now) go(); else this.saving = window.setTimeout(go, 400); }
  private get bases() { return this.k.tab === "Bases" && !this.k.small; }
  private get vars() { return { Ans: this.was ?? this.k.ans, M: this.k.mem }; }

  // ---- drawing ----
  private draw() {
    this.plot?.end(); this.plot = null; const b = this.box, k = this.k; b.empty(); b.toggleClass("is-small", !!k.small); b.toggleClass("is-bases", this.bases);
    const s = b.createDiv({ cls: "bd-sums-screen" }), top = s.createDiv({ cls: "bd-sums-top" });
    if (!this.bases || this.side === "graph") button(top, k.deg ? "DEG" : "RAD", () => { k.deg = !k.deg; this.draw(); }, "bd-sums-chip").setAttribute("aria-label", k.deg ? "Angles in degrees" : "Angles in radians");
    if (!this.bases && this.side !== "graph") { const f = button(top, "a/b", () => { k.frac = !k.frac; this.draw(); }, "bd-sums-chip"); f.toggleClass("is-on", k.frac); f.setAttribute("aria-label", "Fractions first"); }
    top.createDiv({ cls: "bd-sums-gap" }); if (this.side !== "graph") { button(top, "Cursor left", () => this.step(-1), "bd-icon", "chevron-left"); button(top, "Cursor right", () => this.step(1), "bd-icon", "chevron-right"); }
    if (!this.bases) for (const [n, l, i] of [["steps", "Step by step", "list-ordered"], ["graph", "Graph", "chart-spline"]] as const) button(top, l, () => this.turn(n), "bd-icon" + (this.side === n ? " is-on" : ""), i); button(top, "History", () => this.turn("history"), "bd-icon" + (this.side === "history" ? " is-on" : ""), "history");
    this.field = s.createEl("input", { cls: "bd-sums-in", attr: { type: "text", "aria-label": "Sum", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "data-own-keys": "" } }); if (Platform.isMobile) this.field.setAttribute("inputmode", "none"); this.field.value = this.bases ? k.whole : k.text; this.field.onkeydown = (e) => this.typed(e); this.field.oninput = () => { this.fresh = false; this.nicer(); this.count(); };
    this.big = s.createDiv({ cls: "bd-sums-big", attr: { "aria-live": "polite" } }); this.sub = s.createDiv({ cls: "bd-sums-sub" });
    if (this.side === "graph") { s.addClass("is-graph"); this.graph(b); return; }
    const put = b.createDiv({ cls: "bd-sums-put" }); this.put = [button(put, "Insert", () => this.insert(false)), button(put, "Insert answer", () => this.insert(true))];
    if (this.side) this.list(b); else this.keys(b); this.count(); const e = this.field.value.length; this.field.setSelectionRange(e, e);
  }

  private turn(to: "graph" | "history" | "steps") {
    this.side = this.side === to ? "" : to; if (this.side === "graph" && !this.bases) { const t = this.k.text.split("=").filter((x) => x.trim() && !/^\s*y\s*$/i.test(x)); let n = false; try { n = t.length === 1 && open(parse(t[0])).includes("x"); } catch { /* not a formula yet */ } if (n && !this.k.lines.some((l) => l.t === t[0].trim())) this.k.lines = [...this.k.lines, { t: t[0].trim() }]; } this.keep(); this.draw();
  }

  private keys(b: HTMLElement) {
    const k = this.k; if (!k.small) { const t = b.createDiv({ cls: "bd-sums-tabs", attr: { role: "tablist" } }); for (const n of ["Basic", "Trig", "Calculus", "Bases", "Memory"]) { const x = button(t, n, () => { k.tab = n; this.fresh = false; this.keep(); this.draw(); }); x.setAttribute("role", "tab"); x.setAttribute("aria-selected", String(k.tab === n)); } if (this.bases) this.others(b); this.grid(b, this.more(), "bd-sums-more"); }
    const w = this.bases, D = (n: string): Key => [n, n], pad: Key[] = [["AC", () => this.clear(), "Clear"], ["(", "("], [")", ")"], w ? ["⌫", () => this.back(), "Delete"] : ["%", "%"], w ? ["÷", "÷"] : ["⌫", () => this.back(), "Delete"], D("7"), D("8"), D("9"), w ? ["×", "×"] : ["÷", "÷"], w ? ["mod", " mod "] : ["x", "x"], D("4"), D("5"), D("6"), w ? ["−", "−"] : ["×", "×"], w ? ["NOT", "NOT "] : [",", ", ", "comma"], D("1"), D("2"), D("3"), w ? ["+", "+"] : ["−", "−"], w ? ["Ans", () => this.write(this.k.hist.find((h) => h.b)?.r ?? "0"), "Last answer"] : ["Ans", "Ans"], D("0"), w ? ["", ""] : [".", "."], ["=", () => this.equals(), "equals"], w ? ["", ""] : ["+", "+"], w ? ["", ""] : ["solve", () => this.solve()]];
    this.grid(b, pad, "bd-sums-pad");
  }
  private grid(b: HTMLElement, keys: Key[], cls: string) {
    const g = b.createDiv({ cls }); for (const [show, what, name] of keys) { if (!show) { g.createDiv(); continue; } const x = button(g, show, () => (typeof what === "string" ? this.write(what) : what()), /^\d$|^\.$/.test(show) && cls.endsWith("pad") ? "is-digit" : /^[÷×−+=]$/.test(show) && cls.endsWith("pad") ? "is-ink" : ""); x.setAttribute("aria-label", name ?? show); if (show === "2nd" && this.second) x.addClass("is-on"); if (this.bases && !this.may(show)) x.disabled = true; if (show === "⌫") { let hold = 0; const stop = () => { window.clearTimeout(hold); window.clearInterval(hold); }; x.addEventListener("pointerdown", () => { stop(); hold = window.setTimeout(() => { hold = window.setInterval(() => this.back(), 60); }, 420); }); for (const e of ["pointerup", "pointerleave", "pointercancel"]) x.addEventListener(e, stop); } }
  }
  private may(k: string) { return !/^[0-9A-F]$/.test(k) || parseInt(k, 16) < this.k.base; }
  private more(): Key[] {
    const inv = this.second, w = (n: string, more = ""): Key => (inv ? [n + "⁻¹", `a${n}${more}(`, "inverse " + n] : [n + more, `${n}${more}(`]); switch (this.k.tab) {
      case "Trig": return [["2nd", () => { this.second = !this.second; this.draw(); }, "Inverse functions"], w("sin"), w("cos"), w("tan"), ["°", "°", "degrees"], [this.k.deg ? "DEG" : "RAD", () => { this.k.deg = !this.k.deg; this.draw(); }, this.k.deg ? "Angles in degrees, change" : "Angles in radians, change"], w("sinh"), w("cosh"), w("tanh"), w("sec"), w("csc"), w("cot")];
      case "Calculus": return [["d/dx", "d/dx(", "slope as a formula"], ["f′(a)", () => this.write("d/dx(", ", "), "slope at a point"], ["∫", "∫(", "area as a formula"], ["∫ₐᵇ", () => this.write("∫(", ", , "), "area between two ends"], ["Σ", "Σ(", "sum"], ["Π", "Π(", "product"], ["lim", "lim("], ["∞", "∞", "infinity"], ["π", "π"], ["e", "e"], ["n", "n"], ["y", "y"], [";", "; ", "next equation"], ["a=b", "=", "equals sign in an equation"], ["x²", "²"], ["xʸ", "^"], ["sin", "sin("], ["ln", "ln("]];
      case "Bases": return [..."ABCDEF"].map((c): Key => [c, c]).concat([["AND", " AND "], ["OR", " OR "], ["XOR", " XOR "], ["<<", " << ", "shift left"], [">>", " >> ", "shift right"], ["±", "−", "minus"]]);
      case "Memory": return [["MC", () => this.memory(0), "Clear memory"], ["MR", "M", "Memory"], ["M+", () => this.memory(1), "Add to memory"], ["M−", () => this.memory(-1), "Take from memory"], ["Ans", "Ans"], ["rnd", "rnd", "random number"], ["nCr", "nCr("], ["nPr", "nPr("], ["n!", "!"], ["|x|", "abs("], ["mod", " mod "], ["gcd", "gcd("]];
      default: return [["x²", "²"], ["xʸ", "^"], ["√", "√("], ["ⁿ√", "root(", "any root"], ["x⁻¹", "^(−1)", "one over"], ["π", "π"], ["ln", "ln("], ["log", "log("], ["eˣ", "e^("], ["10ˣ", "10^("], ["e", "e"], ["n!", "!"], ["mod", " mod "], ["|x|", "abs("], ["EXP", "E", "times ten to the power"], ["logₐ", () => this.write("log(", ", "), "log with a base"], ["a/b", "/", "over"], ["x=", "=", "equals sign in an equation"]];
    }
  }
  private others(b: HTMLElement) {
    const l = b.createDiv({ cls: "bd-sums-bases" }); for (const [n, v] of BASES) { const r = button(l, n, () => this.toBase(v), v === this.k.base ? "is-on" : ""); r.setAttribute("aria-label", "Type in " + n); r.empty(); r.createSpan({ text: n }); r.createSpan({ cls: "bd-sums-same", attr: { "data-base": String(v) } }); }
  }
  /** Another way of writing: a number in the box is turned, a longer sum becomes its answer. */
  private toBase(b: number) { const k = this.k; try { if (k.whole.trim()) k.whole = inBase(whole(k.whole, k.base), b).replace(/ /g, ""); } catch { k.whole = ""; } k.base = b; this.keep(); this.draw(); }

  private list(b: HTMLElement) {
    const l = b.createDiv({ cls: "bd-sums-list" }); if (this.side === "steps") { return; }
    if (!this.k.hist.length) { l.createDiv({ cls: "bd-sums-none", text: "What you work out is kept here, on this device." }); return; }
    for (const h of this.k.hist) { const r = l.createDiv({ cls: "bd-sums-row" }); button(r, h.e, () => { this.side = ""; this.was = undefined; if (h.b) { this.k.tab = "Bases"; this.k.small = false; this.k.base = h.b; this.k.whole = h.e; } else { if (this.k.tab === "Bases") this.k.tab = "Basic"; this.k.text = h.e; } this.draw(); }); button(r, (h.r.includes("=") || /^No /.test(h.r) ? "" : "= ") + h.r, () => { this.side = ""; if (h.b && !this.bases) { this.k.tab = "Bases"; this.k.small = false; this.k.base = h.b; } else if (!h.b && this.bases) this.k.tab = "Basic"; this.draw(); this.write(plain(h.r)); }).setAttribute("aria-label", "Use " + h.r); }
    button(l, "Clear history", () => { this.k.hist = []; this.keep(); this.draw(); }, "bd-sums-clear");
  }

  // ---- typing ----
  private step(by: number) { const f = this.field, at = Math.max(0, Math.min(f.value.length, (f.selectionStart ?? 0) + by)); f.focus(); f.setSelectionRange(at, at); this.fresh = false; this.count(); }
  private write(t: string, rest = "") {
    const f = this.field; if (this.fresh) { this.fresh = false; this.was = undefined; if (!this.bases && /^( mod |[²^!%°÷×−+/=]|\^)/.test(t)) f.value = "Ans"; else f.value = ""; f.setSelectionRange(f.value.length, f.value.length); }
    const a = f.selectionStart ?? f.value.length, z = f.selectionEnd ?? a; f.setRangeText(t + rest, a, z, "end"); if (rest) f.setSelectionRange(a + t.length, a + t.length); f.scrollLeft = 1e5; this.count();
  }
  private back() { const f = this.field, a = f.selectionStart ?? 0, z = f.selectionEnd ?? a; this.fresh = false; if (a !== z) f.setRangeText("", a, z, "end"); else if (a) { const m = /(?:d\/dx\(|[a-zA-Z]{2,}\(| (?:mod|AND|OR|XOR|<<|>>) |NOT |Ans|, |; |[√∫ΣΠe]\^?\(|.)$/.exec(f.value.slice(0, a)); f.setRangeText("", a - (m?.[0].length ?? 1), a, "end"); } this.count(); }
  private clear() { this.field.value = ""; this.was = undefined; this.fresh = false; this.count(); }
  private typed(e: KeyboardEvent) {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key; if (k === "Enter") { e.preventDefault(); this.equals(); return; } if (k === "=" && !this.wants()) { e.preventDefault(); this.equals(); return; } if (this.fresh && k.length === 1) { e.preventDefault(); this.write(({ "*": "×", "/": "÷", "-": "−" } as Record<string, string>)[k] ?? k); return; } if (k.startsWith("Arrow") || k === "Backspace") this.fresh = false;
  }
  /** Is this half an equation, so that = belongs to it? */
  private wants() { const t = this.k.text; if (this.bases || !t.trim()) return false; const l = t.split(";").pop()!; if (l.includes("=")) return false; try { const n = parse(l); return open(n).length > 0 && !(n.k === "f" && ["diff", "int", "lim"].includes(n.s)); } catch { return false; } }
  private nicer() { const f = this.field, at = f.selectionStart, t = f.value.replace(/\*/g, "×").replace(/-/g, "−"); if (t !== f.value) { f.value = t; f.setSelectionRange(at, at); } }

  // ---- working out ----
  private count() {
    const k = this.k, t = this.field.value; if (this.bases) k.whole = t; else k.text = t; this.keep(); this.now = null; this.big.removeClass("is-wrong"); let a: Answer | null = null, wrong = "";
    if (t.trim()) try { if (this.bases) { const v = whole(t, k.base); a = { text: inBase(v, k.base), v: Number(v), steps: [] }; this.box.findAll(".bd-sums-same").forEach((e) => e.setText(inBase(v, Number(e.dataset.base)))); } else a = work(t, { deg: k.deg, vars: this.vars }); } catch (e) { wrong = (e as Error).message || "This is not understood"; }
    if (!a && this.bases) this.box.findAll(".bd-sums-same").forEach((e) => e.setText(t.trim() ? "" : "0")); this.now = a; const [one, two] = a ? this.both(a) : ["", ""]; this.big.setText(a ? one : t.trim() ? "" : "0"); this.big.toggleClass("is-long", one.length > 17); this.big.toggleClass("is-longer", one.length > 30);
    this.sub.setText(a ? [two && `= ${two}`, a.note].filter(Boolean).join("   ") || this.hint(t) : this.hint(t) || wrong); this.sub.toggleClass("is-wrong", !a && !!wrong); for (const b of this.put) b.disabled = !a;
    if (this.side === "steps") { const l = this.box.find(".bd-sums-list"); if (l) { l.empty(); if (!a) l.createDiv({ cls: "bd-sums-none", text: "Write a sum, an equation, a slope or an area. Its steps show here." }); else a.steps.forEach((s, i) => l.createDiv({ cls: "bd-sums-step", text: (i && !/[→=:]/.test(s) ? "= " : "") + s })); } }
  }
  private both(a: Answer): [string, string] { return this.k.frac && a.more ? [a.more, a.text] : [a.text, a.more ?? ""]; }
  /** What the function under the cursor wants. */
  private hint(t: string) { const s = t.slice(0, this.field.selectionStart ?? t.length); let d = 0; for (let i = s.length - 1; i >= 0; i--) { if (s[i] === ")") d++; else if (s[i] === "(" && d-- === 0) { const f = /(d\/dx|∫|Σ|Π|[a-zA-Z]+)$/.exec(s.slice(0, i))?.[1]; return f ? HINT[({ "d/dx": "diff", "∫": "int", "Σ": "sum", "Π": "prod" } as Record<string, string>)[f] ?? f.toLowerCase()] ?? "" : ""; } } return ""; }

  private equals() {
    if (this.wants()) { this.fresh = false; this.write("="); return; } if (this.fresh) this.was = undefined; this.count(); const a = this.now, t = this.field.value.trim(); if (!a) { if (t) { this.big.addClass("is-wrong"); let w = ""; try { if (this.bases) whole(t, this.k.base); else work(t, { deg: this.k.deg, vars: this.vars }); } catch (e) { w = (e as Error).message; } this.sub.setText(w); this.sub.addClass("is-wrong"); } return; }
    const k = this.k, r = this.both(a)[0]; if (k.hist[0]?.e !== t || k.hist[0]?.r !== r) k.hist = [{ e: t, r, ...(this.bases ? { b: k.base } : {}) }, ...k.hist].slice(0, 100); this.fresh = true; if (!this.bases && a.v !== undefined && Number.isFinite(a.v)) { this.was = /Ans/.test(t) ? this.was ?? k.ans : undefined; k.ans = a.v; } this.keep(); this.field.focus({ preventScroll: true }); if (this.side === "history") this.draw();
  }
  private solve() { const t = this.field.value; if (!t.trim()) { this.sub.setText("Write an equation first, such as 2x + 3 = 11"); return; } if (!/=|;/.test(t)) { const f = this.field; f.value = t + " = 0"; f.setSelectionRange(f.value.length, f.value.length); } this.fresh = false; this.count(); if (this.now) this.equals(); }
  private memory(way: number) { if (!way) this.k.mem = 0; else { const v = this.now?.v; if (v === undefined || !Number.isFinite(v)) { this.sub.setText("There is no answer to keep yet"); return; } this.k.mem += way * v; } this.keep(); this.sub.setText(`Memory: ${say(this.k.mem)}`); }

  // ---- to the page ----
  private insert(only: boolean) {
    const a = this.now; if (!a) return; const r = this.both(a)[0], t = this.field.value.trim(), text = only ? r : a.list?.length ? `${t}\n${r}` : `${t} = ${r}`; if (!this.fresh) { const k = this.k; if (k.hist[0]?.e !== t) k.hist = [{ e: t, r, ...(this.bases ? { b: k.base } : {}) }, ...k.hist].slice(0, 100); this.keep(); } void insertText(this.p, text);
  }

  // ---- graph ----
  private graph(b: HTMLElement) { this.plot = new Plotter(this.p, b, this.k, () => this.keep(), () => { this.side = ""; this.plot?.end(); this.plot = null; const w = new Win(this.p.app, { key: "graph", title: "Graph", w: 520, h: 600, onClose: () => { pl.end(); this.keep(true); } }), box = w.body.createDiv({ cls: "bd bd-sums is-alone" }), pl = new Plotter(this.p, box, this.k, () => this.keep()); this.draw(); }); }
}

const plain = (r: string) => r.replace(/^[a-zA-Z] = /, "").replace(/×10\^(−?\d+)/, "E$1").replace(/ C$/, "").split(/  (?:or|=)  /)[0];

/** Words go where the person is: under the cursor of a note, or on the page of a notebook. */
async function insertText(p: BaseDesk, text: string) {
  const v = p.app.workspace.getMostRecentLeaf()?.view as any; if (v instanceof PenView && v.box.isConnected) { v.things.words(v.pageNow - 1, text); return; } if (v?.getViewType?.() === "goodobsidian-view" && v.insertCalculation?.(text)) return;
  const note = v instanceof MarkdownView ? v : null; if (note?.getMode() === "source") { note.editor.replaceSelection(text); return; } await navigator.clipboard.writeText(text); new Notice("Copied. Paste it where you like.");
}

/** Formulas as lines: move, zoom, tap to read a point, letters as sliders. */
class Plotter {
  private c: HTMLCanvasElement; private rows: HTMLElement; private say: HTMLElement; private see: ResizeObserver; private dot: { x: number; y: number; what: string } | null = null; private wait = 0;
  constructor(private p: BaseDesk, private on: HTMLElement, private k: Kept, private keep: () => void, private out?: () => void) {
    const area = on.createDiv({ cls: "bd-plot" }); this.c = area.createEl("canvas", { attr: { "aria-label": "Graph. Drag to move, pinch to zoom, tap a line to read it" } }); this.say = area.createDiv({ cls: "bd-plot-say" }); const t = area.createDiv({ cls: "bd-plot-tools" }); button(t, "Closer", () => this.zoom(0.6), "bd-icon", "plus"); button(t, "Further", () => this.zoom(1 / 0.6), "bd-icon", "minus"); button(t, "Show it all", () => this.fit(), "bd-icon", "scan"); const o = button(t, "View options", () => {}, "bd-icon", "sliders-horizontal"); o.onclick = (e) => this.options(e); if (out) button(t, "In its own window", out, "bd-icon", "picture-in-picture-2");
    this.rows = on.createDiv({ cls: "bd-plot-lines" }); const f = on.createDiv({ cls: "bd-sums-put" }); button(f, "Insert graph", () => void this.insert()); if (!k.lines.length) k.lines = [{ t: "" }]; this.hands(); this.list(); this.see = new ResizeObserver(() => this.draw()); this.see.observe(area);
  }
  end() { this.see.disconnect(); cancelAnimationFrame(this.wait); }
  private get letters() { const s = new Set<string>(); for (const l of this.k.lines) try { for (const q of open(parse(clean(l.t)))) if (q !== "x") s.add(q); } catch { /* not finished yet */ } return [...s].sort(); }
  /** The lines with the sliders' values put in. */
  private get texts() { const v = this.values; return this.k.lines.map((l) => { if (l.off) return ""; let t = clean(l.t); try { const need = open(parse(t)).filter((q) => q !== "x"); if (need.length) t = t.replace(/[a-zA-Z]+/g, (w) => (w.length === 1 && w in v && need.includes(w) ? `(${say(v[w])})` : w)); } catch { return ""; } return t; }); }
  private get values() { return Object.fromEntries(this.letters.map((l) => [l, this.k.at[l] ?? 1])); }
  private draw() { cancelAnimationFrame(this.wait); this.wait = requestAnimationFrame(() => {
    const c = this.c, w = c.parentElement!.clientWidth, h = c.parentElement!.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext("2d")!; g.setTransform(d, 0, 0, d, 0, 0); graph(g, { x: 0, y: 0, w, h, f: this.texts, range: this.k.range, ...(this.k.deg ? { deg: 1 } : {}) }, false);
    if (this.dot) { const [x, y] = this.to(this.dot.x, this.dot.y, w, h); g.fillStyle = "#111"; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); } this.say.setText(this.dot ? `${this.dot.what}x = ${short(this.dot.x)}   y = ${short(this.dot.y)}` : ""); this.say.toggle(!!this.dot); }); }
  private to(x: number, y: number, w: number, h: number) { const [a, b, c, d] = this.k.range; return [((x - a) / (b - a)) * w, h - ((y - c) / (d - c)) * h]; }
  private set(r: number[]) { if (r.some((v) => !Number.isFinite(v)) || r[1] - r[0] < 1e-9 || r[3] - r[2] < 1e-9 || Math.max(...r.map(Math.abs)) > 1e12) return; this.k.range = r as Range; this.keep(); this.draw(); }
  private zoom(f: number, x = 0.5, y = 0.5) { const [a, b, c, d] = this.k.range, px = a + (b - a) * x, py = c + (d - c) * y; this.set([px + (a - px) * f, px + (b - px) * f, py + (c - py) * f, py + (d - py) * f]); }
  /** As wide as a turn for waves, as high as the lines are, without their runaway ends. */
  private fit() { const wave = this.texts.some((t) => /(sin|cos|tan|sec|csc|cot)\(/.test(t)), a = wave ? (this.k.deg ? 360 : 2 * Math.PI) : 10, y: number[] = []; for (const t of this.texts) { const f = t && formula(t, this.k.deg); if (f) for (let i = 0; i <= 200; i++) { const v = f(-a + (2 * a * i) / 200); if (Number.isFinite(v)) y.push(v); } } y.sort((p, q) => p - q); let lo = -10, hi = 10; if (y.length) { lo = y[Math.floor(y.length * 0.06)]; hi = y[Math.ceil(y.length * 0.94) - 1]; if (y[y.length - 1] - y[0] < 3 * (hi - lo) || hi - lo < 1e-9) { lo = y[0]; hi = y[y.length - 1]; } lo = Math.min(lo, 0); hi = Math.max(hi, 0); const m = (hi - lo) * 0.12 || 1; lo -= m; hi += m; } this.dot = null; this.set([-a, a, lo, hi]); }
  private options(e: MouseEvent) {
    const m = new Menu(); m.addItem((i) => i.setTitle("Same scale both ways").setIcon("square").onClick(() => { const [a, b, c, d] = this.k.range, h = ((b - a) * this.c.clientHeight) / this.c.clientWidth, y = (c + d) / 2; this.set([a, b, y - h / 2, y + h / 2]); })); m.addItem((i) => i.setTitle("From −10 to 10").setIcon("move").onClick(() => this.set([-10, 10, -10, 10]))); m.addItem((i) => i.setTitle(this.k.deg ? "Angles in radians" : "Angles in degrees").setIcon("triangle-right").onClick(() => { this.k.deg = !this.k.deg; const chip = this.on.find(".bd-sums-chip"); chip?.setText(this.k.deg ? "DEG" : "RAD"); this.fit(); })); m.addItem((i) => i.setTitle("Set the edges").setIcon("ruler").onClick(() => this.edges())); m.showAtMouseEvent(e);
  }
  private edges() { this.on.find(".bd-plot-edges")?.remove(); const b = createDiv({ cls: "bd-plot-edges" }); this.rows.before(b); ["x from", "x to", "y from", "y to"].forEach((n, i) => { const l = b.createEl("label", { text: n }), q = l.createEl("input", { type: "text", attr: { "aria-label": n } }); q.value = short(this.k.range[i]).replace("−", "-"); q.onchange = () => { const v = formula(q.value)?.(0), r = [...this.k.range]; if (v === undefined || !Number.isFinite(v)) return; r[i] = v; if (r[1] > r[0] && r[3] > r[2]) this.set(r); else new Notice("From must be less than to."); }; }); button(b, "Done", () => b.remove(), "bd-icon", "check"); }
  private list() {
    const r = this.rows, k = this.k; r.empty(); k.lines.forEach((l, i) => { const w = r.createDiv({ cls: "bd-plot-line" + (l.off ? " is-off" : "") }), eye = button(w, l.off ? "Show this line" : "Hide this line", () => { if (l.off) delete l.off; else l.off = 1; this.dot = null; this.keep(); this.list(); this.draw(); }, "bd-icon bd-plot-eye"); eye.empty(); eye.createSpan().style.background = ["#1f4fd8", "#c8281e", "#1d7a3a", "#8a4fd0", "#b36b00"][i % 5]; const q = w.createEl("input", { type: "text", placeholder: "x² − 3", attr: { "aria-label": `Line ${i + 1}`, autocapitalize: "off", autocomplete: "off", spellcheck: "false" } }); q.value = l.t; q.oninput = () => { l.t = q.value; w.toggleClass("is-wrong", bad(l.t)); this.dot = null; this.keep(); this.sliders(); this.draw(); }; q.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) this.add(); }; w.toggleClass("is-wrong", bad(l.t)); button(w, "Remove this line", () => { k.lines.splice(i, 1); if (!k.lines.length) k.lines.push({ t: "" }); this.dot = null; this.keep(); this.list(); this.draw(); }, "bd-icon", "x"); });
    r.createDiv({ cls: "bd-plot-slides" }); this.sliders(); button(r, "Add a line", () => this.add(), "bd-plot-add");
  }
  private add() { if (this.k.lines.some((l) => !l.t.trim())) { [...this.rows.findAll("input[type=text]")].find((e) => !(e as HTMLInputElement).value.trim())?.focus(); return; } this.k.lines.push({ t: "" }); this.list(); ([...this.rows.findAll("input[type=text]")].pop() as HTMLElement)?.focus(); }
  private sliders() { const b = this.rows.find(".bd-plot-slides"); if (!b) return; const l = this.letters; if (b.dataset.of === l.join()) return; b.dataset.of = l.join(); b.empty(); for (const n of l) { const v = this.k.at[n] ?? 1, w = b.createEl("label", { cls: "bd-plot-slide" }), t = w.createSpan({ text: `${n} = ${short(v)}` }), top = Math.max(10, Math.abs(v) * 2), q = w.createEl("input", { type: "range", attr: { min: String(-top), max: String(top), step: String(top / 100), "aria-label": n } }); q.value = String(v); q.oninput = () => { this.k.at[n] = +q.value; t.setText(`${n} = ${short(+q.value)}`); this.dot = null; this.keep(); this.draw(); }; } }
  private hands() {
    const c = this.c, at = new Map<number, [number, number]>(); let from: Range = [...this.k.range] as Range, start: [number, number][] = [], moved = 0; const again = () => { from = [...this.k.range] as Range; start = [...at.values()]; }, pos = (e: PointerEvent): [number, number] => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
    c.addEventListener("pointerdown", (e) => { e.preventDefault(); c.setPointerCapture(e.pointerId); if (!at.size) moved = 0; at.set(e.pointerId, pos(e)); again(); });
    c.addEventListener("pointermove", (e) => { if (!at.has(e.pointerId)) return; at.set(e.pointerId, pos(e)); const n = [...at.values()], [a, b, lo, hi] = from, w = b - a, h = hi - lo; if (n.length === 1) { const dx = n[0][0] - start[0][0], dy = n[0][1] - start[0][1]; moved = Math.max(moved, Math.hypot(dx * c.clientWidth, dy * c.clientHeight)); if (moved > 5) this.set([a - dx * w, b - dx * w, lo + dy * h, hi + dy * h]); } else if (start.length > 1) { moved = 99; const l = (q: [number, number][]) => Math.hypot((q[0][0] - q[1][0]) * c.clientWidth, (q[0][1] - q[1][1]) * c.clientHeight) || 1, m = (q: [number, number][], i: number) => (q[0][i] + q[1][i]) / 2, f = l(start) / l(n), px = a + w * m(start, 0), py = hi - h * m(start, 1); this.set([px - w * f * m(n, 0), px + w * f * (1 - m(n, 0)), py - h * f * (1 - m(n, 1)), py + h * f * m(n, 1)]); } });
    const up = (e: PointerEvent) => { if (!at.delete(e.pointerId)) return; again(); if (e.type === "pointerup" && moved <= 5 && !at.size) this.read(...pos(e)); }; c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); c.addEventListener("wheel", (e) => { e.preventDefault(); const b = c.getBoundingClientRect(); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004), (e.clientX - b.left) / b.width, 1 - (e.clientY - b.top) / b.height); }, { passive: false }); c.addEventListener("dblclick", () => this.fit());
  }
  /** The nearest line under a tap. Close to a crossing, a top or a zero, exactly that. */
  private read(u: number, v: number) {
    const [a, b, lo, hi] = this.k.range, x = a + (b - a) * u, y = hi - (hi - lo) * v, fs = this.texts.map((t) => (t ? formula(t, this.k.deg) : null)).filter((f): f is (x: number) => number => !!f), W = this.c.clientWidth, H = this.c.clientHeight; let best: ((x: number) => number) | null = null, d = 1e9; const step = ((b - a) / W) * 3; for (const f of fs) for (let i = -5; i <= 5; i++) { const q = f(x + i * step), e = Math.hypot(((q - y) / (hi - lo)) * H, i * 3); if (e < d) { d = e; best = f; } } if (!best || d > 26) { this.dot = null; this.draw(); return; }
    const f = best, near = ((b - a) / W) * 16, zero = (g: (x: number) => number): number | null => { let r: number | null = null; const n = 32; for (let i = 0; i < n; i++) { let p = x - near + (2 * near * i) / n, q = p + (2 * near) / n, gp = g(p); const gq = g(q); if (gp === 0) q = p; else if (!(gp * gq < 0)) continue; for (let j = 0; j < 80 && q !== p; j++) { const m = (p + q) / 2, gm = g(m); if (gp * gm <= 0) q = m; else { p = m; gp = gm; } } const z = (p + q) / 2; if (Math.abs(g(z)) < 1e-3 * (hi - lo) && (r === null || Math.abs(z - x) < Math.abs(r - x))) r = z; } return r; }, e = (b - a) * 1e-6, tidy = (z: number) => { const r = +z.toPrecision(8), s = Math.round(z / ((b - a) * 1e-7)) * ((b - a) * 1e-7); return Math.abs(z) < (b - a) * 1e-9 ? 0 : Math.abs(r - s) < (b - a) * 1e-7 ? r : z; };
    for (const g of fs) if (g !== f) { const z = zero((q) => f(q) - g(q)); if (z !== null) { this.dot = { x: tidy(z), y: f(z), what: "Crossing   " }; this.draw(); return; } } const o = zero(f); if (o !== null) { this.dot = { x: tidy(o), y: 0, what: "Zero   " }; this.draw(); return; } const t = zero((q) => (f(q + e) - f(q - e)) / (2 * e) / ((hi - lo) / (b - a))); if (t !== null && Math.abs(f(t + near) - f(t)) > 1e-12) { this.dot = { x: Math.round(t / (e * 10)) * e * 10, y: f(t), what: f(t + near) < f(t) ? "Top   " : "Lowest   " }; this.draw(); return; } this.dot = { x, y: f(x), what: "" }; this.draw();
  }
  private async insert() {
    const f = this.texts.filter((t) => t && formula(t, this.k.deg)); if (!f.length) { new Notice("Write a formula with x first."); return; } const [xMin, xMax, yMin, yMax] = this.k.range, spec = { xMin, xMax, yMin, yMax, expressions: f, version: 2, lines: f.map((text, i) => ({ id: "l" + (i + 1), text })), sliders: [], angle: this.k.deg ? "deg" : "rad" }, v = this.p.app.workspace.getMostRecentLeaf()?.view as any;
    if (v instanceof PenView && v.box.isConnected) { v.things.plotted([spec]); return; } if (v?.getViewType?.() === "goodobsidian-view") { if (v.insertGraph?.(spec)) return; }
    if (v instanceof MarkdownView && v.file && v.getMode() === "source") { const c = createEl("canvas"); c.width = 1200; c.height = 840; const g = c.getContext("2d")!; g.scale(2, 2); graph(g, { x: 0, y: 0, w: 600, h: 420, f, range: this.k.range, ...(this.k.deg ? { deg: 1 } : {}) }); const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png")); if (!b) return; const made = await this.p.app.vault.createBinary(await this.p.app.fileManager.getAvailablePathForAttachment("Graph.png", v.file.path), await b.arrayBuffer()); v.editor.replaceSelection(this.p.app.fileManager.generateMarkdownLink(made, v.file.path).replace(/^!?/, "!") + "\n"); return; }
    new Notice("A graph goes into a note or a notebook. Open one, then insert it there.");
  }
}
const clean = (t: string) => t.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i, "").trim(), short = (v: number) => say(+v.toPrecision(6)), bad = (t: string) => { if (!t.trim()) return false; try { parse(clean(t)); return false; } catch { return true; } };
