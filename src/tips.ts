import { Platform } from "obsidian";
import type BaseDesk from "./main";

const BARS = ".bd-tools, .bd-select, .goodobsidian-selection-bar";

/** The name of a tool, on tablets and phones: hover with the Pencil, or keep a finger on it. Computers show names by themselves. */
export function tips(p: BaseDesk) {
  let tip: HTMLElement | null = null, over: HTMLElement | null = null, timer = 0, held = false, at = { x: 0, y: 0 };
  const hide = () => { window.clearTimeout(timer); tip?.remove(); tip = null; over = null; };
  const of = (e: Event) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>("button[aria-label]"); return b?.closest(BARS) ? b : null; };
  const show = (b: HTMLElement) => {
    const name = b.getAttribute("aria-label"); tip?.remove(); tip = null; if (!name || !b.isConnected) return;
    tip = document.body.createDiv({ cls: "bd-tip", text: name, attr: { "aria-hidden": "true" } });
    const r = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, beside = !!b.closest(".bd-tools") && r.right + w + 10 < window.innerWidth;
    const x = beside ? r.right + 8 : r.left + r.width / 2 - w / 2, y = beside ? r.top + r.height / 2 - h / 2 : r.top - h - 8 > 24 ? r.top - h - 8 : r.bottom + 8;
    tip.setCssStyles({ left: Math.max(6, Math.min(window.innerWidth - w - 6, x)) + "px", top: Math.max(6, Math.min(window.innerHeight - h - 6, y)) + "px" });
  };
  const wait = (b: HTMLElement, ms: number, then?: () => void) => { window.clearTimeout(timer); over = b; timer = window.setTimeout(() => { show(b); then?.(); }, ms); };
  p.registerDomEvent(document, "pointerover", (e) => {
    if (!Platform.isMobile || e.pointerType === "touch" || e.buttons) return;
    const b = of(e); if (!b) { if (over) hide(); return; } if (b !== over) wait(b, tip ? 40 : 300); // from one tool to the next at once
  }, true);
  p.registerDomEvent(document, "pointerdown", (e) => {
    hide(); held = false; const b = of(e); if (!Platform.isMobile || !b?.closest(".bd-tools, .bd-select")) return;
    at = { x: e.clientX, y: e.clientY }; wait(b, 500, () => { held = true; });
  }, true);
  p.registerDomEvent(document, "pointermove", (e) => { if (e.buttons && over && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 10) { held = false; hide(); } }, true);
  p.registerDomEvent(document, "pointerup", () => { if (!held) { hide(); return; } over = null; timer = window.setTimeout(hide, 1200); window.setTimeout(() => { held = false; }, 80); }, true);
  p.registerDomEvent(document, "pointercancel", () => { held = false; hide(); }, true);
  p.registerDomEvent(document, "pointerout", (e) => { if (!e.relatedTarget && e.pointerType === "pen" && !e.buttons) hide(); }, true);
  // Reading the name does not also press the button.
  p.registerDomEvent(document, "click", (e) => { if (held && of(e)) { held = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  p.registerDomEvent(document, "contextmenu", (e) => { if (held) e.preventDefault(); }, true);
  p.register(hide);
}
