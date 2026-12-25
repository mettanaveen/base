import { Notice, moment, normalizePath } from "obsidian";
import type BaseDesk from "./main";
import { alike, whole } from "./bring";

// The plugin folder can sync, so the name says which device records. The sync can be late: another device never knows whether that recording still runs.
// It brings one back only after 30 days: then the first one was not started again, and the sound is nowhere else.
const live = new Set<string>(), LONG = 30 * 864e5, OLD = "base-desk-old-recordings";
const home = (p: BaseDesk) => `${p.manifest.dir ?? p.app.vault.configDir + "/plugins/base-desk"}/rescue`;

/** While a recording runs, what was heard goes to the disk every few seconds. If the app is closed, it is still there. */
export class Rescue {
  private id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${this.p.device}`; private wait: Blob[] = []; private n = 0; private at = Date.now(); private busy: Promise<void>; private over = false; private owed: Blob[] = []; private owedAt: string | null = null;
  private off = () => {};
  constructor(private p: BaseDesk, about: { ext: string; name: string; note?: string }) {
    live.add(this.id); const fs = p.app.vault.adapter, dir = home(p);
    const say = async () => { if (!(await fs.exists(dir))) await fs.mkdir(dir); await fs.write(`${dir}/${this.id}.json`, JSON.stringify(about)); }, bad = (e: unknown) => console.error("Base Desk: rescue copy", e); this.busy = say().catch(bad);
    // The note can get another name while it records.
    const ref = p.app.vault.on("rename", (f, from) => { if (this.over || about.note !== from) return; about.note = f.path; this.busy = this.busy.then(say).catch(bad); }); this.off = () => p.app.vault.offref(ref);
    document.addEventListener("visibilitychange", this.hid);
  }
  private hid = () => { if (document.hidden) this.put(); };
  add(b: Blob) { this.wait.push(b); if (Date.now() - this.at > 8000) this.put(); }
  private put(last = false) {
    if (this.over || !(this.wait.length || (last && this.owed.length))) return; const l = this.wait, n = this.n++; this.wait = []; this.at = Date.now();
    const at = `${home(this.p)}/${this.id}.${String(n).padStart(5, "0")}`, fs = this.p.app.vault.adapter; // a piece that is missing spoils the rest, the first above all: what failed goes with the next one, under its own earlier number
    this.busy = this.busy.then(async () => { const all = [...this.owed, ...l], to = this.owedAt ?? at; try { await fs.writeBinary(to, await new Blob(all).arrayBuffer()); this.owed = []; this.owedAt = null; } catch (e) { this.owed = all; this.owedAt = to; console.error("Base Desk: rescue copy", e); } });
  }
  /** The recording is saved in its place; the copy is not needed. */
  async done(saved: boolean) {
    this.off(); if (!saved) { this.put(); await this.busy; this.put(true); } this.over = true; document.removeEventListener("visibilitychange", this.hid); await this.busy;
    if (saved) await drop(this.p, this.id); live.delete(this.id);
  }
}
async function drop(p: BaseDesk, id: string) { const fs = p.app.vault.adapter; for (const f of (await fs.list(home(p))).files) if (f.split("/").pop()!.startsWith(id + ".")) await fs.remove(f); }

/** After a start: recordings that were cut off by a crash or a closed app come back. */
export async function rescue(p: BaseDesk) {
  const fs = p.app.vault.adapter, dir = home(p); if (!(await fs.exists(dir))) return;
  const files = (await fs.list(dir)).files.map((f) => f.split("/").pop()!);
  let old = p.app.loadLocalStorage(OLD) as string[] | null; if (!old) p.app.saveLocalStorage(OLD, (old = [...new Set(files.map((f) => f.split(".")[0]).filter((x) => /^\d+-\w+$/.test(x)))])); // once after the update: those without a device in the name count as ours
  let failed: unknown = null; for (const id of new Set(files.map((f) => f.split(".")[0]))) try { await back(p, id, files, id.endsWith("-" + p.device) || old.includes(id)); } catch (e) { failed ??= e; console.error("Base Desk: rescue", id, e); } // one that fails stays for the next start and does not hold up the others
  if (failed) throw failed;
}
async function back(p: BaseDesk, id: string, files: string[], ours: boolean) {
  const fs = p.app.vault.adapter, dir = home(p);
  if (live.has(id)) return; const parts = files.filter((f) => new RegExp(`^${id}\\.\\d{5}$`).test(f)).sort();
  const last = Math.max(...(await Promise.all(files.filter((f) => f.startsWith(id + ".")).map(async (f) => (await fs.stat(`${dir}/${f}`))?.mtime ?? 0)))); if (Date.now() - last < (ours ? 60000 : LONG)) return; // perhaps another window records
  if (!parts.length) { await drop(p, id); return; }
  let about = { ext: "m4a", name: "recording", note: "" }; try { about = { ...about, ...JSON.parse(await fs.read(`${dir}/${id}.json`)) }; } catch { /* the sound is what counts */ }
  const s = p.store, folder = s.root() + "/Recordings", name = `${moment(+id.split("-")[0]).format("YYYY-MM-DD HHmmss")} ${about.name} (rescued)`, data = await new Blob(await Promise.all(parts.map((x) => fs.readBinary(`${dir}/${x}`)))).arrayBuffer();
  const first = normalizePath(`${folder}/${name}.${about.ext}`), had = (await fs.stat(first))?.size === data.byteLength && alike(await fs.readBinary(first), data), path = had ? first : await s.free(folder, name, about.ext); if (!had) await whole(p, path, data); // there already when only the line in the note could not be written the last time
  const note = about.note ? p.app.vault.getFileByPath(about.note) : null; if (note) await s.insertUnder(note, "Recording", `![[${path}]]`);
  await drop(p, id); new Notice(`Obsidian was closed while recording. The recording is safe: ${note ? "in " + s.name(note) : "All tools, Recordings"}.`, 0);
}
