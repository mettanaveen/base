import { App, Notice, Plugin } from "obsidian";

/** FineNotes, Excalidraw, TaskNotes, Git and GSync, whole, packed into this plugin by build.mjs. */
declare const __ENGINES__: Record<string, { manifest: any; run: (module: any, exports: any, require: any) => void }>;
declare const require: any;

export const FINE = "finenotes", EXCAL = "obsidian-excalidraw-plugin", TASKS = "tasknotes", GIT = "obsidian-git", GSYNC = "gsync";
export const ENGINE_NAMES: Record<string, string> = { [FINE]: "Notebooks", [EXCAL]: "Drawing", [TASKS]: "Tasks (TaskNotes)", [GIT]: "Git", [GSYNC]: "Google Drive sync (GSync)" };

export class Engines {
  private running = new Map<string, Plugin>();
  constructor(private app: App) {}

  private get plugins() { return (this.app as any).plugins; }
  isOurs(id: string) { return this.running.has(id); }
  get(id: string): any { return this.plugins.plugins[id]; }

  /** Git and Drive sync run only where they were turned on. Files of an earlier setup count as turned on; a choice made here goes first. */
  async wanted(id: string) {
    if (id !== GIT && id !== GSYNC) return this.app.loadLocalStorage("base-desk-engine-" + id) !== "off";
    const said = this.app.loadLocalStorage("base-desk-engine-" + id);
    return said ? said === "on" : id === GSYNC && this.app.vault.adapter.exists(`${this.app.vault.configDir}/plugins/${id}/data.json`);
  }
  /** On this device only. */
  async turn(id: string, on: boolean) {
    this.app.saveLocalStorage("base-desk-engine-" + id, on ? "on" : "off");
    if (on) { await this.start(id); return; }
    const inst = this.running.get(id); if (!inst) return;
    try { inst.unload(); } finally { if (this.plugins.plugins[id] === inst) delete this.plugins.plugins[id]; this.running.delete(id); }
  }

  /** Git adds every file. Those that hold sign-ins and secret calendar links are named in .gitignore before it runs; lines are only added. */
  private async hidden() {
    const a = this.app.vault.adapter, secret = [GSYNC, "base-desk", TASKS].map((id) => `${this.app.vault.configDir}/plugins/${id}/data.json`);
    const has = await a.exists(".gitignore"), is = has ? await a.read(".gitignore") : "", named = new Set(is.split("\n").map((l) => l.trim().replace(/^\//, ""))), more = secret.filter((p) => !named.has(p));
    if (more.length) { const text = (is && !is.endsWith("\n") ? "\n" : "") + "# Sign-ins and secret links: never in Git\n" + more.join("\n") + "\n"; if (has) await a.append(".gitignore", text); else await a.write(".gitignore", text); }
    // Naming a file does not help once Git holds it: its list of files spells out each path.
    const index = (await a.exists(".git/index")) ? new TextDecoder().decode(await a.readBinary(".git/index")) : "", held = secret.filter((p) => index.includes(p + "\0"));
    if (held.length) new Notice(`Git already holds ${held.join(" and ")}, with your Google sign-in or secret calendar links. Take the file out of the repository (git rm --cached), then renew the key and the links: older versions still hold them.`, 0);
  }

  /** A separately installed copy wins, so nothing is ever loaded twice. */
  async start(id: string, first?: Record<string, unknown>) {
    if (id === GIT) try { await this.hidden(); } catch (e) { new Notice(`Git was not started: .gitignore could not be written (${(e as Error).message}), so your sign-ins would go into the repository.`, 0); return; }
    if (this.plugins.plugins[id] || this.plugins.enabledPlugins?.has(id)) return;
    const packed = __ENGINES__[id];
    if (!packed) return;
    // Same folder the separate plugin uses: settings, pens and models carry over both ways.
    const dir = `${this.app.vault.configDir}/plugins/${id}`;
    const manifest = { ...packed.manifest, dir };
    let inst: Plugin | null = null;
    try {
      if (!(await this.app.vault.adapter.exists(dir))) await this.app.vault.adapter.mkdir(dir);
      if (first && !(await this.app.vault.adapter.exists(dir + "/data.json"))) await this.app.vault.adapter.write(dir + "/data.json", JSON.stringify(first, null, 2));
      const module = { exports: {} as any };
      packed.run(module, module.exports, require);
      const Main = module.exports.default ?? module.exports;
      inst = new Main(this.app, manifest) as Plugin;
      const x = inst as any;
      // Their own welcome windows, news and start pages would lie over the Desk.
      if (id === FINE) { if (x.showWelcome) x.showWelcome = () => {}; if (x.makeHomeFile) x.makeHomeFile = async () => {}; }
      if (id === EXCAL && x.loadSettings) { const load = x.loadSettings.bind(x); x.loadSettings = async (...a: unknown[]) => { const r = await load(...a); if (x.settings) { x.settings.showReleaseNotes = false; x.settings.showNewVersionNotification = false; } return r; }; }
      this.plugins.plugins[id] = inst;
      this.running.set(id, inst);
      await (inst as any).load();
    } catch (e) {
      console.error("Base Desk: engine did not start", id, e);
      if (inst) { try { inst.unload(); } catch { /* half loaded */ } }
      if (this.plugins.plugins[id] === inst) delete this.plugins.plugins[id];
      this.running.delete(id);
      new Notice(`${ENGINE_NAMES[id] ?? id} could not start: ${(e as Error).message}`, 0);
    }
  }

  stop() {
    for (const [id, inst] of [...this.running].reverse()) {
      try { inst.unload(); } catch (e) { console.error("Base Desk: engine did not stop cleanly", id, e); }
      if (this.plugins.plugins[id] === inst) delete this.plugins.plugins[id];
    }
    this.running.clear();
  }
}
