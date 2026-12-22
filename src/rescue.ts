import { Notice, moment } from "obsidian";
import type BaseDesk from "./main";

const live = new Set<string>();
const home = (p: BaseDesk) => `${p.manifest.dir ?? p.app.vault.configDir + "/plugins/base-desk"}/rescue`;

/** While a recording runs, what was heard goes to the disk every few seconds. If the app is closed, it is still there. */
export class Rescue {
  private id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; private wait: Blob[] = []; private n = 0; private at = Date.now(); private busy: Promise<void>; private over = false;
  constructor(private p: BaseDesk, about: { ext: string; name: string; note?: string }) {
    live.add(this.id); const fs = p.app.vault.adapter, dir = home(p);
    this.busy = (async () => { if (!(await fs.exists(dir))) await fs.mkdir(dir); await fs.write(`${dir}/${this.id}.json`, JSON.stringify(about)); })().catch((e) => console.error("Base Desk: rescue copy", e));
    document.addEventListener("visibilitychange", this.hid);
  }
  private hid = () => { if (document.hidden) this.put(); };
  add(b: Blob) { this.wait.push(b); if (Date.now() - this.at > 8000) this.put(); }
  private put() {
    if (this.over || !this.wait.length) return; const l = this.wait, n = this.n++; this.wait = []; this.at = Date.now();
    this.busy = this.busy.then(async () => { await this.p.app.vault.adapter.writeBinary(`${home(this.p)}/${this.id}.${String(n).padStart(5, "0")}`, await new Blob(l).arrayBuffer()); }).catch((e) => console.error("Base Desk: rescue copy", e));
  }
  /** The recording is saved in its place; the copy is not needed. */
  async done(saved: boolean) {
    if (!saved) this.put(); this.over = true; document.removeEventListener("visibilitychange", this.hid); await this.busy;
    if (saved) await drop(this.p, this.id); live.delete(this.id);
  }
}
async function drop(p: BaseDesk, id: string) { const fs = p.app.vault.adapter; for (const f of (await fs.list(home(p))).files) if (f.split("/").pop()!.startsWith(id + ".")) await fs.remove(f); }

/** After a start: recordings that were cut off by a crash or a closed app come back. */
export async function rescue(p: BaseDesk) {
  const fs = p.app.vault.adapter, dir = home(p); if (!(await fs.exists(dir))) return;
  const files = (await fs.list(dir)).files.map((f) => f.split("/").pop()!);
  for (const id of new Set(files.map((f) => f.split(".")[0]))) {
    if (live.has(id)) continue; const parts = files.filter((f) => new RegExp(`^${id}\\.\\d{5}$`).test(f)).sort();
    const last = Math.max(...(await Promise.all(files.filter((f) => f.startsWith(id + ".")).map(async (f) => (await fs.stat(`${dir}/${f}`))?.mtime ?? 0)))); if (Date.now() - last < 60000) continue; // perhaps another window records
    if (!parts.length) { await drop(p, id); continue; }
    let about = { ext: "m4a", name: "recording", note: "" }; try { about = { ...about, ...JSON.parse(await fs.read(`${dir}/${id}.json`)) }; } catch { /* the sound is what counts */ }
    const s = p.store, path = await s.free(s.root() + "/Recordings", `${moment(+id.split("-")[0]).format("YYYY-MM-DD HHmmss")} ${about.name} (rescued)`, about.ext);
    const f = await p.app.vault.createBinary(path, await new Blob(await Promise.all(parts.map((x) => fs.readBinary(`${dir}/${x}`)))).arrayBuffer());
    const note = about.note ? p.app.vault.getFileByPath(about.note) : null; if (note) await s.insertUnder(note, "Recording", `![[${f.path}]]`);
    await drop(p, id); new Notice(`Obsidian was closed while recording. The recording is safe: ${note ? "in " + s.name(note) : "All tools, Recordings"}.`, 0);
  }
}
