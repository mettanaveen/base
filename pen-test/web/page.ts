import { TextFileView } from "obsidian";
import { PenView } from "../src/view";
const v = new (PenView as any)(null); void v.onOpen(); v.setViewData((TextFileView as any).load(), true);
new MutationObserver(() => v.measure()).observe(document.documentElement, { attributes: true });
addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? v.again() : v.back(); } });
(window as any).V = v;
