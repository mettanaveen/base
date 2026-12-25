import { FileView, MarkdownView, Notice } from "obsidian";
import type BaseDesk from "./main";
import { PenView } from "./pen/view";
import { Win } from "./window";

/** Small helpers under More, the same for every kind of page. */
export const canRead = () => typeof window.speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
/** Marks of a typed note are not spoken or counted. */
export const plain = (t: string) => t.replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "").replace(/```[\s\S]*?```/g, " ").replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, " ").replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/gm, "").replace(/(?<![\p{L}\p{N}])[*_~=`]{1,3}(?=\S)|(?<=\S)[*_~=`]{1,3}(?![\p{L}\p{N}])/gu, "").replace(/[ \t]+/g, " ").trim();
/** German or English, by its commonest words. */
const tongue = (t: string) => { const w = t.toLowerCase().match(/[a-zäöüß]+/g) ?? [], n = (l: string[]) => w.filter((x) => l.includes(x)).length, de = n(["der", "die", "das", "und", "ist", "nicht", "ein", "eine", "mit", "von", "zu", "den", "für", "auf", "wird"]), en = n(["the", "and", "is", "of", "to", "a", "in", "that", "it", "for", "with", "on", "are"]); return de > en ? "de-DE" : en ? "en-US" : navigator.language; };

export function readAloud(p: BaseDesk, text: string, name: string) {
  const t = plain(text); if (!t) { new Notice("There are no words to read."); return; } const synth = window.speechSynthesis, bits = t.match(/[^.!?\n]+[.!?]*\s*/g)?.map((x) => x.trim()).filter(Boolean) ?? [t], lang = tongue(t); let at = 0, on = true, turn = 0, speed = Number(p.app.loadLocalStorage("base-desk-read-speed")) || 1;
  synth.cancel(); const w = new Win(p.app, { key: "read", title: "Read aloud", w: 380, h: 250, onClose: () => { on = false; turn++; synth.cancel(); } }), b = w.body.createDiv({ cls: "bd bd-read" }); b.createDiv({ cls: "bd-under", text: name }); const now = b.createDiv({ cls: "bd-read-now", attr: { "aria-live": "off" } }), f = b.createDiv({ cls: "bd-read-foot" }), key = (l: string, run: () => void) => { const x = f.createEl("button", { cls: "bd-button", text: l }); x.onclick = run; return x; };
  const say = () => { const me = ++turn; synth.cancel(); if (at >= bits.length) { on = false; at = 0; go.setText("Again"); now.setText("Finished."); return; } now.setText(bits[at]); go.setText("Pause"); const u = new SpeechSynthesisUtterance(bits[at]); u.lang = lang; u.rate = speed; u.onend = () => { if (me === turn && on) { at++; say(); } }; u.onerror = () => { if (me === turn && on) { on = false; go.setText("Go on"); now.setText("This device could not read it. Look for a voice in its settings."); } }; synth.speak(u); };
  key("Back", () => { at = Math.max(0, at - 1); on = true; say(); }); const go = key("Pause", () => { on = !on; if (on) say(); else { turn++; synth.cancel(); go.setText("Go on"); } }); key("Next", () => { at++; on = true; say(); }); const s = key(speed + "×", () => { const l = [0.75, 1, 1.25, 1.5, 2]; speed = l[(l.indexOf(speed) + 1) % l.length]; p.app.saveLocalStorage("base-desk-read-speed", speed); s.setText(speed + "×"); if (on) say(); }); s.setAttribute("aria-label", "Speed"); say();
}

/** The screen does not go dark while you study. It ends when the app is closed. */
let lock: any = null, wanted = false;
export const awake = { can: () => "wakeLock" in navigator, get on() { return wanted; }, async flip() { wanted = !wanted; if (!wanted) { await lock?.release?.().catch(() => {}); lock = null; new Notice("The screen may go dark again."); return; } await awake.hold(); if (wanted) new Notice("The screen stays on while Base is open."); }, async hold() { if (!wanted || document.visibilityState !== "visible") return; try { lock = await (navigator as any).wakeLock.request("screen"); } catch { wanted = false; new Notice("This device does not allow it right now. Low power mode can be the reason."); } }, end() { wanted = false; void lock?.release?.().catch(() => {}); lock = null; } };

export function countWords(text: string, name: string) { const t = plain(text), n = t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0, min = Math.max(1, Math.round(n / 220)); new Notice(`${name}\n${n.toLocaleString()} ${n === 1 ? "word" : "words"}, ${t.replace(/\s/g, "").length.toLocaleString()} letters\nAbout ${min} ${min === 1 ? "minute" : "minutes"} to read`, 8000); }

/** The page that is open, as a picture to paste anywhere. */
export async function copyPicture(v: FileView, page: number) {
  let c: HTMLCanvasElement | null = null; if (v instanceof PenView) c = await v.things.image(page - 1, 2000);
  else { const el = v.contentEl.querySelector<HTMLElement>(`.pdfViewer .page[data-page-number="${page}"]`), pic = el?.querySelector("canvas"); if (pic) { c = createEl("canvas"); c.width = pic.width; c.height = pic.height; c.getContext("2d")!.drawImage(pic, 0, 0); } }
  if (!c) { new Notice("This page is not ready yet. Try again in a moment."); return; } const b = await new Promise<Blob | null>((r) => c!.toBlob(r, "image/png")); if (!b) throw new Error("The picture could not be made"); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); new Notice(`Page ${page} copied as a picture.`);
}

/** How a PDF looks on screen while it is read. The file stays as it is. */
export const LIGHTS = [["", "White page"], ["warm", "Warm page"], ["night", "Night page"]] as const;
export const light = (p: BaseDesk) => (p.app.loadLocalStorage("base-desk-light") as string | null) ?? "";
export function setLight(p: BaseDesk, to: string) { p.app.saveLocalStorage("base-desk-light", to || null); showLight(p); }
export const showLight = (p: BaseDesk) => { for (const [k] of LIGHTS) if (k) document.body.toggleClass("bd-page-" + k, light(p) === k); };
export const isTyped = (v: unknown): v is MarkdownView => v instanceof MarkdownView;
