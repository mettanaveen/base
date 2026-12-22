import { Modal, Notice, normalizePath, requestUrl } from "obsidian";
import type BaseDesk from "./main";
import { unzip } from "./bring";

const HOME = "mettanaveen/base", NAMES = ["main.js", "styles.css", "manifest.json"] as const;
type Parts = Record<(typeof NAMES)[number], ArrayBuffer>;
const newer = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

/** Puts a new version straight into the plugin's own folder. No unzipped folder among the notes, no other app. */
export class UpdateSheet extends Modal {
  constructor(private p: BaseDesk) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.titleEl.setText("Update Base Desk"); const el = this.contentEl;
    el.createEl("p", { text: `This device has ${this.p.manifest.version}. Your notes and settings stay as they are.` });
    const say = el.createDiv({ cls: "bd-under", attr: { "aria-live": "polite" } }), foot = el.createDiv({ cls: "bd-modal-foot" });
    const run = (w: () => Promise<Parts | null>) => async () => {
      for (const b of foot.findAll("button")) (b as HTMLButtonElement).disabled = true;
      try { const got = await w(); if (got) { const v = await this.put(got, (t) => say.setText(t)); say.setText(`${v} is installed. Reopen Obsidian to use it.`); foot.empty(); foot.createEl("button", { cls: "bd-solid", text: "Reopen now" }).onclick = () => (this.app as any).commands.executeCommandById("app:reload"); return; } }
      catch (e) { say.setText((e as Error).message); }
      for (const b of foot.findAll("button")) (b as HTMLButtonElement).disabled = false;
    };
    foot.createEl("button", { cls: "bd-button", text: "From a file" }).onclick = () => {
      const i = createEl("input", { type: "file", attr: { multiple: "true" } });
      i.onchange = () => void run(() => this.fromFiles([...(i.files ?? [])]))(); i.click();
    };
    foot.createEl("button", { cls: "bd-solid", text: "From GitHub" }).onclick = () => void run(() => this.fromWeb((t) => say.setText(t)))();
    el.createDiv({ cls: "bd-under", text: `From a file: choose the zip, or main.js, styles.css and manifest.json together. From GitHub: github.com/${HOME}.` });
  }
  onClose() { this.contentEl.empty(); }

  private async fromZip(data: ArrayBuffer): Promise<Parts> {
    const z = await unzip(data), at = z.names.find((n) => /(^|\/)base-desk\/manifest\.json$/.test(n))?.slice(0, -"manifest.json".length);
    if (at === undefined) throw new Error("This zip is not a Base Desk download.");
    const out = {} as Parts; for (const n of NAMES) { const b = await z.bytes(at + n); if (!b) throw new Error(`${n} is missing in this zip.`); out[n] = b; } return out;
  }
  private async fromFiles(files: File[]): Promise<Parts | null> {
    if (!files.length) return null; const zip = files.find((f) => /\.zip$/i.test(f.name)); if (zip) return this.fromZip(await zip.arrayBuffer());
    const out = {} as Parts; for (const n of NAMES) { const f = files.find((x) => x.name === n); if (!f) throw new Error("Choose the zip, or main.js, styles.css and manifest.json together."); out[n] = await f.arrayBuffer(); } return out;
  }
  private async fromWeb(say: (t: string) => void): Promise<Parts | null> {
    say("Looking on GitHub…"); const r = await requestUrl({ url: `https://api.github.com/repos/${HOME}/releases/latest`, throw: false });
    if (r.status === 404) throw new Error("There is no download on GitHub yet."); if (r.status !== 200) throw new Error("GitHub did not answer. Try again later.");
    const tag = String(r.json.tag_name ?? "").replace(/^v/, ""), zip = (r.json.assets ?? []).find((a: any) => /^base-desk.*\.zip$/.test(a.name));
    if (!newer(tag, this.p.manifest.version)) { say(`You have the newest version. GitHub has ${tag}.`); return null; }
    if (!zip || !String(zip.browser_download_url).startsWith(`https://github.com/${HOME}/`)) throw new Error("The download on GitHub has no zip.");
    say(`Downloading ${tag}…`); return this.fromZip((await requestUrl(zip.browser_download_url)).arrayBuffer);
  }
  /** The old files come back if anything goes wrong while writing. */
  private async put(got: Parts, say: (t: string) => void): Promise<string> {
    const m = JSON.parse(new TextDecoder().decode(got["manifest.json"])), fs = this.app.vault.adapter, dir = normalizePath(this.p.manifest.dir ?? `${this.app.vault.configDir}/plugins/base-desk`);
    if (m.id !== "base-desk" || !/^\d+\.\d+\.\d+$/.test(m.version) || got["main.js"].byteLength < 1e6) throw new Error("This is not a complete Base Desk.");
    if (newer(this.p.manifest.version, m.version)) throw new Error(`This is an older version (${m.version}). Nothing was changed.`);
    say(`Installing ${m.version}…`); const old = {} as Parts; for (const n of NAMES) old[n] = await fs.readBinary(`${dir}/${n}`);
    try { for (const n of NAMES) { await fs.writeBinary(`${dir}/${n}`, got[n]); if ((await fs.stat(`${dir}/${n}`))?.size !== got[n].byteLength) throw new Error(`${n} was not written completely.`); } }
    catch (e) { for (const n of NAMES) await fs.writeBinary(`${dir}/${n}`, old[n]).catch(() => new Notice(`Copy ${n} into the plugin folder again.`)); throw new Error(`Not updated, the old version is back. ${(e as Error).message}`); }
    return m.version as string;
  }
}
