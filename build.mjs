import esbuild from "esbuild";
import { readFileSync as read, writeFileSync as write } from "node:fs";
const ids = ["finenotes", "obsidian-excalidraw-plugin", "tasknotes", "obsidian-git", "gsync"];
const out = await esbuild.build({ entryPoints: ["src/main.ts"], bundle: true, external: ["obsidian"], format: "cjs", target: "es2020", write: false });
// The engines are packed as they were released, unparsed, and only run when started.
// One change to FineNotes, made here so its file stays as released: on iPad and iPhone its Paste asks the clipboard for words only, as Base's keys do.
const change = (id, code) => {
  if (id !== "finenotes") return code;
  const from = 'typeof n.read=="function"?n.read().then(', parts = code.split(from);
  if (parts.length !== 2) throw new Error("FineNotes' Paste has moved: look at build.mjs again.");
  return parts.join('typeof n.read=="function"&&!globalThis.bdPlainPaste?n.read().then(');
};
const engines = ids.map((id) => `${JSON.stringify(id)}:{manifest:${JSON.stringify(JSON.parse(read(`engines/${id}/manifest.json`, "utf8")))},run:function(module,exports,require){${change(id, read(`engines/${id}/main.js`, "utf8"))}\n}}`);
write("main.js", `/* Base Desk. Licence: AGPL-3.0-only. Contains FineNotes (GPL-3.0-or-later, github.com/Joost-8/FineNotes)
the Excalidraw plugin (AGPL-3.0, github.com/zsviczian/obsidian-excalidraw-plugin), and TaskNotes
(github.com/callumalpass/tasknotes), Git (github.com/Vinzent03/obsidian-git) and GSync (github.com/dg0988/ObsidianGSync), all three MIT. See README.md. */
var __ENGINES__={${engines.join(",\n")}};\n${out.outputFiles[0].text}`);
const font = (w) => ["latin-ext", "latin"].map((s) => `@font-face{font-family:"Ubuntu";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${read(`fonts/ubuntu-${s}-${w}-normal.woff2`).toString("base64")}) format("woff2");unicode-range:${s === "latin" ? "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215" : "U+0100-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0"}}`).join("\n");
// Everything of ours sits under :root, so Obsidian's own tablet and phone button rules cannot outweigh it.
const css = read("src/styles.css", "utf8") + "\n" + read("src/pen/pen.css", "utf8"), frames = /@keyframes [\w-]+ \{(?:[^{}]|\{[^{}]*\})*\}/g;
const own = (await esbuild.transform(`:root {\n${css.replace(frames, "")}\n}`, { loader: "css", target: ["safari15"] })).code + (css.match(frames) ?? []).join("\n");
write("styles.css", [...ids.map((id) => read(`engines/${id}/styles.css`, "utf8")), [400, 500, 700].map(font).join("\n"), own].join("\n"));
