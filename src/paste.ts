import { type App, Component, MarkdownRenderer, htmlToMarkdown } from "obsidian";

/** Pasted text keeps its tables and lists, in any box for words. */
export function pastes(t: HTMLTextAreaElement) {
  t.addEventListener("paste", (e) => {
    const d = e.clipboardData; if (!d || e.defaultPrevented || t.readOnly) return; let md = copied(d); if (!md) return; e.preventDefault();
    const at = t.selectionStart, before = t.value.slice(0, at), block = /^(\||[-*+] |\d+[.)] |#{1,6} )/.test(md);
    // A table or list starts after an empty line.
    if (block && before && !before.endsWith("\n\n")) md = (before.endsWith("\n") ? "\n" : "\n\n") + md;
    // Typed in by the browser, so that Undo takes it out again. It tells the box by itself.
    const put = md + (block ? "\n" : ""); if (t.ownerDocument.execCommand?.("insertText", false, put)) return;
    t.setRangeText(put, at, t.selectionEnd, "end"); t.dispatchEvent(new Event("input"));
  });
}

const RICH = /^[ \t]*([-*+] |\d+[.)] |#{1,6} |> |\||```)|\*\*\S|\[\[|\]\(https?:/m;
/** While a box is not being typed in, its tables and lists show as they are meant. The words themselves stay as written. Gives what to call when they were changed from outside. */
export function preview(app: App, t: HTMLTextAreaElement, path: () => string, edited: () => void = () => {}) {
  const shown = createDiv({ cls: "bd-shown markdown-rendered", attr: { tabindex: "0", title: "Tap to edit" } });
  let part: Component | null = null, was: string | null = null;
  const drop = () => { const had = t.hasClass("bd-hid"); shown.remove(); t.removeClass("bd-hid"); part?.unload(); part = null; was = null; return had; };
  const look = () => {
    if (!t.parentElement || t.ownerDocument.activeElement === t || t.style.display === "none" || !RICH.test(t.value)) { drop(); return; }
    if (shown.previousSibling !== t) t.after(shown);
    t.addClass("bd-hid"); if (was === t.value) return;
    part?.unload(); part = new Component(); part.load(); was = t.value; shown.empty(); void MarkdownRenderer.render(app, was, shown.createDiv(), path(), part);
  };
  const focus = t.focus.bind(t);
  t.focus = (o?: FocusOptions) => { const had = drop(); focus(o); if (had) edited(); };
  t.addEventListener("blur", look);
  shown.onclick = (e) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) t.focus(); else if (a.hasClass("internal-link")) { e.preventDefault(); void app.workspace.openLinkText(a.getAttribute("data-href") ?? a.getAttribute("href") ?? "", path(), false); }
  };
  shown.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); t.focus(); } };
  return look;
}

const BREAK = "\u200b";
/** The start of HTML. A bare line break, sub or sup stays: AI tables and formulas are full of them. */
const TAG = /<(?!(?:https?|mailto):[^\s<>]*>)(?!\/?(?:br|sub|sup)[ \t]*\/?>)(?=[A-Za-z!/?])/gi;
/** Where a "<" was that starts HTML, until it is known whether it stands in a formula. */
const MARK = "\u0001";
/** A dollar sign of its own, code, or (second) a formula. */
const MATH = /\\\$|(`{3,}|~{3,})[\s\S]*?\1|`[^`\n]*`|(\$\$[\s\S]*?\$\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$(?![\s$])(?:\\.|[^$\\\n])*?(?<!\s)\$(?!\d))/g;
/** In a formula a space breaks HTML and leaves the formula as it was; "out" is for everywhere else. A wrong guess is still no HTML. */
const unmark = (t: string, out: string) => t.replace(MATH, (all, _, math?: string) => math?.split(MARK).join("< ") ?? all).split(MARK).join(out);
/** Markdown from elsewhere, safe to draw: nothing in it loads from the web or runs. A sign of no width breaks HTML, pictures, the languages of blocks and inline queries. */
export const inert = (md: string) => unmark(md.split(MARK).join("").replace(TAG, MARK).replace(/!(?=\[)|(?:`{3,}|~{3,})(?=[ \t]*[^\s`~])|`(?=[ \t]*\$?=)/g, "$&" + BREAK), "<" + BREAK);
export async function drawInert(app: App, md: string, el: HTMLElement, path: string, part: Component) {
  await MarkdownRenderer.render(app, inert(md), el, path, part);
  // Code is shown, and copied, as it was.
  el.querySelectorAll("code").forEach((c) => { const all = c.ownerDocument.createTreeWalker(c, 4); for (let n = all.nextNode(); n; n = all.nextNode()) if (n.textContent!.includes(BREAK)) n.textContent = n.textContent!.split(BREAK).join(""); });
}
/** Languages that are only coloured. A block in any other may be run by Obsidian or a plugin. */
const PLAIN = /^(?:js|javascript|jsx|ts|typescript|tsx|python|py|java|kotlin|swift|c|cpp|cs|csharp|go|rust|ruby|php|html|css|scss|json|yaml|yml|toml|xml|sql|bash|sh|shell|zsh|powershell|r|matlab|julia|latex|tex|markdown|md|text|txt|diff|csv|ini|dockerfile)$/i;
const plainBlocks = (t: string) => t.replace(/(`{3,}|~{3,})([ \t]*)([^\s`~]+)/g, (all, fence, gap, lang) => (PLAIN.test(lang) ? all : `${fence}${gap}text ${lang}`));
const noQueries = (t: string) => t.replace(/`(?=[ \t]*\$?=)/g, "`" + BREAK);
/** Words outside code: a picture from elsewhere is a link, HTML is shown as written, nothing hides or runs. */
const still = (t: string) => noQueries(plainBlocks(t))
  .replace(/!(?=\[)(?!\[\[[^\]\n:]*\]\](?!\()|\[[^[\]\n]*\]\((?![ \t]*(?:<[ \t]*)?(?:[a-z][\w+.-]*:|\/\/))[^)\n&\\]*\))/gi, "")
  .replace(TAG, MARK).replace(/%%/g, `%${BREAK}%`);
/** A line break or the like alone on its line would start a block of HTML, in which code is not code. */
const LONE = /^((?:[ \t>]|[-*+] |\d+[.)] |\[\^[^\]]*\]:)*)<(?=\/?(?:br|sub|sup)[ \t]*\/?>[ \t]*$)/gim;
/** What the AI wrote, for a note, so that opening the note sends and runs nothing. Code stays as written where it is surely code. */
export function linked(md: string): string {
  const lines = md.split(MARK).join("").split("\n"), out: string[] = []; let loose = false, sure = true, math = false;
  for (let i = 0; i < lines.length; i++) {
    const m = /^((?:[ \t]*>)*)([ \t]*)(`{3,}(?=[^`]*$)|~{3,})/.exec(lines[i]);
    if (m && sure && !math) {
      // A block counts when it is closed and every line stands as deep as its first; after one that does not, nothing is taken for code.
      const [, quote, deep, fence] = m, close = new RegExp(`^[ \\t]{0,3}${fence[0]}{${fence.length},}[ \\t\\r]*$`); let end = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].startsWith(quote)) break; const rest = lines[j].slice(quote.length); if (!rest.trim()) continue; if (!rest.startsWith(deep)) break;
        if (close.test(rest.slice(deep.length))) { end = j; break; }
      }
      if (end >= 0) { out.push(plainBlocks(lines[i]), ...lines.slice(i + 1, end + 1)); i = end; continue; }
      sure = false;
    }
    const l = lines[i]; if (!l.trim()) { loose = false; out.push(l); continue; }
    let done = "", prose = "", from = 0; const span = /(`+)((?:(?!\1(?!`))[\s\S])+?)\1(?!`)/g;
    for (let c = span.exec(l); c && sure && !loose && !math; c = span.exec(l)) {
      const before = l.slice(from, c.index); prose += before; if (/[\\`]$/.test(before) || prose.includes("$$") || (prose.includes("$") && l.slice(c.index).includes("$")) || c[0].includes("|")) break; // one dollar sign with no other after it starts no formula
      done += still(before) + noQueries(c[0]); from = span.lastIndex;
    }
    const rest = l.slice(from); if (rest.includes("`")) loose = true; if ((rest.split("$$").length - 1) % 2) math = !math;
    out.push((done + still(rest)).replace(LONE, "$1" + MARK));
  }
  return unmark(out.join("\n"), "&lt;");
}

/** Rows as a Markdown table. */
export function grid(rows: string[][]): string {
  const wide = Math.max(1, ...rows.map((q) => q.length)), line = (q: string[]) => "| " + Array.from({ length: wide }, (_, i) => (q[i] ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, "<br>")).join(" | ") + " |";
  return [line(rows[0]), "|" + " --- |".repeat(wide), ...rows.slice(1).map(line)].join("\n");
}
/** The words of one cell, with its line breaks, links and bold. */
function words(n: Node): string {
  if (n.nodeType === 3) return (n.textContent ?? "").replace(/\s+/g, " ");
  const e = n as HTMLElement, tag = e.nodeName, inner = [...n.childNodes].map(words).join(""), bare = inner.trim();
  if (tag === "BR") return "\n";
  if (tag === "STYLE" || tag === "SCRIPT") return "";
  // The spaces at the ends stay outside the marks, so words do not run together.
  const around = (a: string, z: string) => inner.slice(0, inner.length - inner.trimStart().length) + a + bare + z + inner.slice(inner.trimEnd().length);
  if (tag === "A" && bare && /^https?:/i.test(e.getAttribute("href") ?? "")) return around("[", `](${e.getAttribute("href")!.replace(/ /g, "%20").replace(/\)/g, "%29")})`);
  if ((tag === "B" || tag === "STRONG") && bare && !e.parentElement?.closest("b,strong")) return around("**", "**");
  return /^(P|DIV|LI|UL|OL|H[1-6]|TR)$/.test(tag) ? `\n${inner}\n` : inner;
}
/** The rows of a table. A cell over several columns or rows keeps the others of them empty, so every value stays under its head. */
function cells(t: Element): string[][] {
  const out: string[][] = [];
  [...t.querySelectorAll("tr")].forEach((tr, y) => {
    out[y] ??= []; let x = 0;
    for (const c of tr.querySelectorAll<HTMLTableCellElement>(":scope > th, :scope > td")) {
      while (out[y][x] !== undefined) x++;
      const wide = Math.min(Number(c.getAttribute("colspan")) || 1, 100), tall = Math.min(Number(c.getAttribute("rowspan")) || 1, 1000);
      for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) (out[y + j] ??= [])[x + i] = "";
      out[y][x] = words(c).replace(/ *\n\s*/g, "\n").replace(/ {2,}/g, " ").trim(); x += wide;
    }
  });
  return Array.from(out, (r) => Array.from(r ?? [], (c) => c ?? "")).filter((r) => r.some(Boolean));
}
/** A table on the clipboard, as Excel, Numbers, Google Sheets and web pages put it there. */
export function copied(data: DataTransfer): string {
  const text = data.getData("text/plain"); let html = data.getData("text/html");
  // Google Docs wraps all of it in a <b> that is not bold.
  if (/docs-internal-guid/.test(html)) { const d = new DOMParser().parseFromString(html, "text/html"); d.querySelectorAll('b[id^="docs-internal-guid"]').forEach((b) => b.replaceWith(...b.childNodes)); html = d.body.innerHTML; }
  if (/<table/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, "text/html"), first = doc.querySelector("table"), rows = first ? cells(first) : [];
    const other = doc.body.cloneNode(true) as HTMLElement; other.querySelectorAll("table,style,script").forEach((x) => x.remove());
    if (doc.querySelectorAll("table").length === 1 && !(other.textContent ?? "").trim() && rows.length && (rows.length > 1 || rows[0].length > 1)) return grid(rows);
  }
  // An answer copied from an AI chat, or part of a web page: headings, lists, tables and links stay.
  if (/<(h[1-6]|ul|ol|table|pre|blockquote|a|strong|b)[\s>]/i.test(html) && !/^https?:\/\/\S+$/.test(text.trim())) { const md = htmlToMarkdown(html).trim(); if (md) return md; }
  // Every line a sign or a letter and a tab, as word processors copy a list: not a table. Signs become bullets, "a)" stays.
  const lines = text.split(/\r\n?|\n/).filter((l) => l.trim());
  if (lines.length && lines.every((l) => /^ *(?:[·–—o]|[A-Za-z][.)])\t/.test(l))) return lines.some((l) => /^ *[·–—o]\t/.test(l)) ? text.replace(/\r\n?/g, "\n").replace(/^( *)[·–—o]\t/gm, "$1- ") : "";
  // A line that starts with a tab, a bullet or a number is code or a list, not a row.
  if (/\t/.test(text) && !/^(?:\t| *[•◦▪●‣]| *(?:[-*+]|\d+[.)])[ \t])/m.test(text)) { const rows = table(text, "\t"); if (rows.length && rows.every((q) => q.length === rows[0].length) && rows[0].length > 1) return grid(rows); }
  // Bullet signs that came as plain text become a list.
  if (/^[ \t]*[•◦▪●‣]/m.test(text)) return text.replace(/\r\n?/g, "\n").replace(/^([ \t]*)[•◦▪●‣][ \t]*/gm, "$1- ");
  return "";
}
/** Rows of a CSV or TSV file; quoted cells may hold commas and line breaks. */
export function table(text: string, by = ""): string[][] {
  const first = text.split("\n")[0], cut = by || (first.split(";").length > first.split(",").length ? ";" : ","), out: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true; else if (c === cut) { row.push(cell.trim()); cell = ""; } else if (c === "\n") { row.push(cell.trim()); if (row.some(Boolean)) out.push(row); row = []; cell = ""; } else cell += c;
  }
  row.push(cell.trim()); if (row.some(Boolean)) out.push(row); return out;
}
