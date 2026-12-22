import esbuild from "esbuild"; import { readFileSync as read, writeFileSync as write } from "node:fs"; import { resolve } from "node:path";
const js = (await esbuild.build({ entryPoints: ["web/page.ts"], bundle: true, format: "iife", target: "es2020", write: false, alias: { obsidian: resolve("web/obsidian.ts") } })).outputFiles[0].text;
write("web/index.html", `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Pen test</title>
<meta name="claude:search" content="A full-screen handwriting page for trying a stylus: pen with pressure, highlighter, two erasers, lasso, layers, clean shapes, lined and squared paper, writing on a PDF, undo, palm rejection, pinch zoom. A button fills the page with 3000 strokes, and a panel shows how fast the pen reaches the screen. White paper with a narrow black and white tool bar, like a small notebook app.">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
:root{color-scheme:light dark;--background-primary:light-dark(#fff,#1b1b1b);--text-normal:light-dark(#111,#eee);--background-modifier-border:light-dark(#d5d5d5,#3a3a3a);--on:light-dark(#fff,#111)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{height:100%;margin:0;overflow:hidden;overscroll-behavior:none}
body{display:flex;flex-direction:column;background:var(--background-primary);color:var(--text-normal);font:15px/1.45 Ubuntu,system-ui,sans-serif;-webkit-user-select:none;user-select:none}
header{padding:9px 16px;border-bottom:1px solid var(--background-modifier-border)}h1{display:inline;font-size:15px;margin:0 8px 0 0}
#pen{flex:1;min-height:0;display:flex;position:relative;overflow:hidden}
button{font:inherit;color:inherit;cursor:pointer}button:focus-visible{outline:2px solid currentColor;outline-offset:-3px}
.bp .bp-panel{max-width:min(320px,calc(100% - 24px));-webkit-user-select:text;user-select:text}.bp-foot button{min-height:44px;padding:0 14px;background:none;border:1px solid currentColor}
.note{position:fixed;right:12px;bottom:12px;max-width:min(360px,calc(100% - 24px));padding:12px 14px;background:#111;color:#fff;border:1px solid #777;z-index:5}
${read("styles.css", "utf8").replace(/\.workspace-leaf-content\.bp-leaf \.view-content\.bp \{[^}]*\}\n/, "").replace(/\.theme-dark [^}]*\}/, "")}
.bp .bp-bar button.is-on,.bp .bp-menu button.is-on{background:var(--text-normal);color:var(--on)}
</style></head><body>
<header><h1>Pen test</h1>New: write on a PDF. Tap the three dots, then Write on a PDF. The PDF stays on this device.</header>
<main id="pen"></main>
<script>${js.replace(/<\/script/g, "<\\/script")}</script>
</body></html>
`);
