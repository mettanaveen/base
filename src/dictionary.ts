import { App, Notice, normalizePath, requestUrl } from "obsidian";
import type BaseDesk from "./main";
import { Win } from "./window";

interface Word { word: string; meanings?: { def: string; example?: string; speech_part?: string; synonyms?: string[] }[] }
const FILES = [..."abcdefghijklmnopqrstuvwxyz", "misc"];
const FROM = "https://raw.githubusercontent.com/wordset/wordset-dictionary/master/data/";

/** An English dictionary (Wordset, CC BY-SA) kept on this device, so looking up works offline. */
export class Dictionary {
  private open = new Map<string, Record<string, Word>>();
  constructor(private app: App, private plugin: BaseDesk) {}

  private get dir() { return normalizePath(`${this.app.vault.configDir}/plugins/base-desk/dictionary`); }
  has() { return this.app.vault.adapter.exists(`${this.dir}/misc.json`); }

  async download(say: (t: string) => void = () => {}) {
    const fs = this.app.vault.adapter;
    if (!(await fs.exists(this.dir))) await fs.mkdir(this.dir);
    let n = 0;
    for (const f of FILES) {
      say(`Downloading ${++n} of ${FILES.length}`);
      if (await fs.exists(`${this.dir}/${f}.json`)) continue;
      const r = await requestUrl(FROM + f + ".json");
      JSON.parse(r.text); // a broken download must not be kept
      await fs.write(`${this.dir}/${f}.json`, r.text);
    }
  }
  async remove() { this.open.clear(); if (await this.app.vault.adapter.exists(this.dir)) await this.app.vault.adapter.rmdir(this.dir, true); }

  private async find(word: string): Promise<Word | null> {
    const w = word.toLowerCase().replace(/[’]/g, "'").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
    // Books use "running" and "studies"; the dictionary lists "run" and "study".
    const forms = [w, w.replace(/'s$/, ""), w.replace(/ies$/, "y"), w.replace(/es$/, ""), w.replace(/s$/, ""), w.replace(/ied$/, "y"), w.replace(/ed$/, ""), w.replace(/d$/, ""), w.replace(/(.)\1ed$/, "$1"),
      w.replace(/ing$/, ""), w.replace(/ing$/, "e"), w.replace(/(.)\1ing$/, "$1"), w.replace(/ly$/, ""), w.replace(/er$/, ""), w.replace(/est$/, "")];
    for (const f of new Set(forms)) {
      if (!f) continue;
      const file = /^[a-z]/.test(f) ? f[0] : "misc";
      if (!this.open.has(file)) {
        if (this.open.size > 2) this.open.delete(this.open.keys().next().value!);
        this.open.set(file, JSON.parse(await this.app.vault.adapter.read(`${this.dir}/${file}.json`)));
      }
      const hit = this.open.get(file)![f];
      if (hit?.meanings?.length) return hit;
    }
    return null;
  }

  /** A small window over the page, so the page stays where it is. */
  async show(word: string, from = "") {
    word = word.trim();
    const win = new Win(this.app, { key: "dictionary", title: "Dictionary", w: 380, h: 440 });
    const f = win.body.createEl("form", { cls: "bd-web-bar" }), i = f.createEl("input", { type: "text", attr: { placeholder: "Look up a word", "aria-label": "Look up a word" } });
    i.value = word;
    f.onsubmit = (e) => { e.preventDefault(); word = i.value.trim(); i.blur(); void draw(); };
    const body = win.body.createDiv({ cls: "bd-float-body" }), foot = win.body.createDiv({ cls: "bd-float-foot" });
    const act = (l: string, w: () => void) => { foot.createEl("button", { cls: "bd-link", text: l }).onclick = w; };
    let hit: Word | null = null;
    const draw = async () => {
      body.empty(); foot.empty();
      if (!(await this.has())) {
        body.createEl("p", { text: "Get the English dictionary once (about 60 MB) and it works without internet after that. Each device keeps its own copy." });
        const b = body.createEl("button", { cls: "bd-solid", text: "Download" });
        b.onclick = () => { b.disabled = true; void this.download((t) => b.setText(t)).then(draw).catch((e) => { b.disabled = false; b.setText("Try again"); new Notice("The dictionary could not be downloaded: " + (e as Error).message); }); };
      } else if (word) {
        try { hit = await this.find(word); } catch (e) { hit = null; body.createEl("p", { text: "The dictionary could not be read: " + (e as Error).message }); }
        if (!hit) body.createEl("p", { text: `"${word}" is not in the dictionary. Try the web.` });
        else {
          body.createEl("h2", { text: hit.word });
          let part = "";
          for (const m of hit.meanings!.slice(0, 12)) {
            if (m.speech_part && m.speech_part !== part) body.createDiv({ cls: "bd-part-of", text: (part = m.speech_part) });
            const d = body.createDiv({ cls: "bd-meaning" });
            d.createDiv({ text: m.def });
            if (m.example) d.createDiv({ cls: "bd-under", text: `“${m.example}”` });
            if (m.synonyms?.length) d.createDiv({ cls: "bd-under", text: "Also: " + m.synonyms.slice(0, 6).join(", ") });
          }
        }
      }
      if (!word) return;
      if (hit) act("Keep in Vocabulary", () => void this.keep(hit!, from).then(() => new Notice("Kept in Vocabulary.")).catch((e) => new Notice((e as Error).message)));
      act("On the web", () => this.plugin.web("https://en.wiktionary.org/wiki/" + encodeURIComponent(word.toLowerCase())));
      act("Translate", () => this.plugin.translate.show(word));
      act("Ask AI", () => { void this.plugin.openChat().then((c) => c.attach({ name: `“${word.slice(0, 24)}”`, text: word })); });
    };
    await draw();
    if (!word) i.focus();
  }

  /** Straight from a selected word, with its first meaning when the dictionary is here. */
  async keepWord(word: string, from: string) {
    let w: Word | undefined; try { w = (await this.find(word)) as Word | undefined; } catch { /* No dictionary on this device yet. */ }
    await this.keep(w?.meanings?.length ? w : ({ word, meanings: [{ def: "" }] } as unknown as Word), from); new Notice(`"${word}" is kept in Vocabulary.`);
  }
  private async keep(w: Word, from: string) {
    const path = normalizePath(this.plugin.settings.root + "/Notes/Vocabulary.md"), v = this.app.vault;
    const line = `- **${w.word}**: ${w.meanings![0].def}${from ? ` (${from})` : ""}\n`;
    const f = v.getFileByPath(path);
    if (!f) { await this.plugin.store.folder(this.plugin.settings.root + "/Notes"); await v.create(path, line); return; }
    await v.process(f, (t) => t.includes(`- **${w.word}**:`) ? t : t.replace(/\s*$/, "\n") + line);
  }
}
