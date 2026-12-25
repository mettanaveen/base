import { Component, Notice, Platform, htmlToMarkdown, requestUrl, setIcon } from "obsidian";
import type BaseDesk from "./main";
import { Win } from "./window";
import { drawInert } from "./paste";

const HOME = "https://www.google.com/";
/** What was typed: an address, or words to search for. */
export function toUrl(t: string) {
  t = t.trim();
  if (!t) return HOME;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/\S*)?$/i.test(t)) return "http://" + t; // a device at home, without a certificate
  return /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(t) ? "https://" + t : "https://www.google.com/search?q=" + encodeURIComponent(t);
}

/** A small browser. Computers get a real one; tablets show pages that allow it, and the words of those that don't. */
export class Web {
  private win: Win | null = null;
  private url = HOME;
  private go: ((u: string) => void) | null = null;
  constructor(private p: BaseDesk) {}

  show(url = "") {
    if (this.win) { this.win.show(); if (url) this.go?.(url); return; }
    const p = this.p, desk = !Platform.isMobile, life = new Component(); life.load();
    let turn = 0;
    const win = (this.win = new Win(p.app, { key: "web", title: "Google", w: 520, h: 600, onClose: () => { turn++; life.unload(); this.win = this.go = null; },
      buttons: [{ icon: desk ? "panels-top-left" : "globe", label: desk ? "Open as a page" : "Open in the browser", run: () => { const u = this.url; if (desk) { win.close(); p.webPage(u); } else window.open(u); } }] }));
    const el = win.body; el.addClass("bd-web");
    const bar = el.createEl("form", { cls: "bd-web-bar" });
    const tap = (icon: string, label: string, run: () => void) => { const b = bar.createEl("button", { cls: "bd-icon", attr: { type: "button", "aria-label": label } }); setIcon(b, icon); b.onclick = run; return b; };
    const back = tap("arrow-left", "Back", () => { if (view) { if (view.canGoBack()) view.goBack(); } else if (past.length > 1) { past.pop(); void load(past.pop()!); } });
    const at = bar.createEl("input", { type: "text", attr: { "aria-label": "Search or address", placeholder: "Search or address", autocapitalize: "off", autocorrect: "off", spellcheck: "false" } });
    tap("rotate-cw", "Reload", () => { if (view) view.reload(); else { past.pop(); void load(this.url); } });
    tap("file-plus", "Keep this page in Reading", () => void this.keep(this.url).catch((e) => new Notice("This page could not be kept: " + (e as Error).message)));
    bar.onsubmit = (e) => { e.preventDefault(); at.blur(); this.go!(toUrl(at.value)); };
    at.onfocus = () => at.select();
    const page = el.createDiv({ cls: "bd-web-page" });
    const seen = (u: string) => { this.url = u; if (document.activeElement !== at) at.value = u.replace(/[?&]igu=1/, ""); };
    const past: string[] = [];

    // ---- computer: the same browser Obsidian's Web viewer uses, with the same sign-ins ----
    let view: any = null;
    if (desk) {
      view = page.createEl("webview" as any);
      const part = (p.app as any).getWebviewPartition?.();
      if (part) view.setAttribute("partition", part);
      view.addEventListener("did-navigate", (e: any) => { seen(e.url); back.disabled = !view.canGoBack(); });
      view.addEventListener("did-navigate-in-page", (e: any) => { if (e.isMainFrame) { seen(e.url); back.disabled = !view.canGoBack(); } });
      view.addEventListener("page-title-updated", (e: any) => win.title(e.title || "Web"));
      view.addEventListener("did-fail-load", (e: any) => { if (e.isMainFrame && e.errorCode !== -3) new Notice("That page did not open: " + e.errorDescription); });
      // Links meant for a new tab open here instead.
      view.addEventListener("dom-ready", () => void view.executeJavaScript(`document.addEventListener("click",e=>{const a=e.target.closest&&e.target.closest('a[target="_blank"]');if(a&&/^https?:/.test(a.href)){e.preventDefault();location.href=a.href}},true);0`).catch(() => {}));
    }

    // ---- tablet and phone ----
    const words = async (html: string, u: string, me: number) => {
      const text = await toWords(html, u);
      if (me !== turn) return;
      page.empty();
      const box = page.createDiv({ cls: "bd-web-text markdown-rendered" });
      const top = box.createDiv({ cls: "bd-web-note" });
      top.createSpan({ text: "This site does not allow small windows, so these are its words. " });
      top.createEl("button", { cls: "bd-link", text: "Open the full page" }).onclick = () => window.open(u);
      await drawInert(p.app, text, box.createDiv(), "", life);
    };
    page.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>(".bd-web-text a");
      if (a && /^https?:/.test(a.href)) { e.preventDefault(); e.stopPropagation(); void load(a.href); }
    }, true);
    const load = async (u: string) => {
      const me = ++turn;
      past.push(u); seen(u); back.disabled = past.length < 2;
      if (view) { view.setAttribute("src", u); return; }
      // Google shows itself in a small window when asked this way.
      const google = /^https:\/\/www\.google\.[a-z.]+\/(search|$|\?|webhp)/.test(u);
      let html = "", shut = false;
      if (!google) {
        page.empty(); page.createEl("p", { cls: "bd-empty", text: "Opening…" });
        try {
          const r = await requestUrl({ url: u, throw: false });
          const h = Object.fromEntries(Object.entries(r.headers).map(([k, v]) => [k.toLowerCase(), v]));
          const rule = h["content-security-policy"]?.match(/frame-ancestors([^;]*)/i)?.[1];
          shut = !!h["x-frame-options"] || (rule !== undefined && !/(^|\s)(\*|https:)(\s|$)/.test(rule)) || u.startsWith("http:");
          if (shut && /html/.test(h["content-type"] ?? "html")) html = r.text;
        } catch { /* let the frame try */ }
        if (me !== turn) return;
      }
      if (shut && html) { await words(html, u, me); return; }
      page.empty();
      page.createEl("iframe", { attr: { src: google ? u + (u.includes("?") ? "&" : "?") + "igu=1" : u, title: "Web page", allow: "clipboard-write; fullscreen", sandbox: "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" } });
    };
    this.go = (u) => void load(u);
    this.go(url || HOME);
    if (!url) { at.value = ""; at.focus(); }
  }

  private async keep(u: string) {
    const r = await requestUrl(u), doc = new DOMParser().parseFromString(r.text, "text/html");
    const title = doc.title.trim() || new URL(u).hostname;
    const f = await this.p.store.note(title.slice(0, 80), null, `${await toWords(r.text, u)}\n\nFrom [${title.replace(/[[\]]/g, "")}](${u})\n`);
    await this.p.store.props(f, (fm) => { fm.source = u; fm.reading = true; });
    new Notice("Kept in Reading.");
  }
}

/** The words of a page, without its menus and scripts. */
async function toWords(html: string, u: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, svg, iframe, nav, header, footer, aside, form, button, template, [hidden], [aria-hidden=true]").forEach((x) => x.remove());
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) { try { a.setAttribute("href", new URL(a.getAttribute("href")!, u).href); } catch { a.removeAttribute("href"); } }
  for (const i of Array.from(doc.querySelectorAll("img"))) { const s = i.getAttribute("src"); try { if (!s || s.startsWith("data:")) i.remove(); else i.setAttribute("src", new URL(s, u).href); } catch { i.remove(); } }
  const best = doc.querySelector("article, main, [role=main]") ?? doc.body;
  return htmlToMarkdown((best.textContent ?? "").trim().length > 200 ? (best as HTMLElement) : doc.body).trim() || "This page has no words to show.";
}
