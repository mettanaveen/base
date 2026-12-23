import { Modal, Notice } from "obsidian";
import type BaseDesk from "./main";
import { PROVIDERS } from "./ai";
import { keyOf } from "./bring";
import { SECRET } from "./cal";
import { GSYNC } from "./engines";
import { Confirm } from "./modals";

const some = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** Why is my note not there? One look, plain words, and the button that puts it right. */
export class SyncSheet extends Modal {
  constructor(private p: BaseDesk) { super(p.app); }
  private get g() { return this.p.engines.get(GSYNC); }
  onOpen() { this.modalEl.addClass("bd-modal"); this.titleEl.setText("Check sync"); void this.draw(); }
  onClose() { this.contentEl.empty(); }

  private async draw() {
    const el = this.contentEl, g = this.g; el.empty();
    const say = el.createEl("p", { cls: "bd-strong", attr: { "aria-live": "polite" } }), more = el.createDiv(), foot = el.createDiv({ cls: "bd-modal-foot" });
    const button = (t: string, solid: boolean, run: () => void) => { const b = foot.createEl("button", { cls: solid ? "bd-solid" : "bd-button", text: t }); b.onclick = run; return b; };
    const s = g?.settings;
    if (!g || !s?.clientId || !s.clientSecret || !s.refreshToken) {
      say.setText(!g ? "Google Drive sync is off on this device." : !s?.clientId || !s.clientSecret ? "The Google key is missing on this device." : "This device is not signed in to Google.");
      button("Sync settings", false, () => { this.close(); this.p.openSettings(g ? GSYNC : undefined); }); button("Copy from my other device", true, () => { this.close(); new SetupSheet(this.p).open(); }); return;
    }
    if (typeof g.compare !== "function") {
      say.setText("An older, separate GSync plugin is doing the sync. The one inside Base Desk is faster and takes big PDFs.");
      button("Use the one inside", true, () => void (async () => { await (this.app as any).plugins.disablePluginAndSave(GSYNC); await this.p.engines.turn(GSYNC, true); await this.draw(); })().catch((e) => new Notice((e as Error).message))); return;
    }
    say.setText("Comparing with Google Drive…");
    let c: { found: boolean; here: number; there: number; toSend: string[]; toGet: string[]; big: string[] };
    try { c = await g.compare(); }
    catch (e) { if (!this.contentEl.contains(say)) return; const m = (e as Error).message; say.setText(/invalid_grant|Sign in again/.test(m) ? "Google asks you to sign in again." : navigator.onLine === false ? "This device has no internet." : "Google Drive did not answer."); more.createDiv({ cls: "bd-under", text: m }); if (/invalid_grant|Sign in again/.test(m)) { more.createEl("p", { text: "Every 7 days? Then your Google project is still a test. Open Google Cloud, Audience, and press Publish app. Sign in once more, and it stays." }); button("Google Cloud", false, () => void window.open("https://console.cloud.google.com/auth/audience")); } button("Sync settings", false, () => { this.close(); this.p.openSettings(GSYNC); }); button("Try again", true, () => void this.draw()); return; }
    if (!this.contentEl.contains(say)) return;
    const left = c.toSend.length + c.toGet.length, failed = [...new Set((g.lastReport?.notes?.errors ?? []) as string[])];
    say.setText(g.syncing ? `Syncing now. ${some(left)} to go.` : !c.found ? "The Drive folder of this device does not exist yet." : !left && !failed.length ? "Everything is in Drive and on this device." : left ? `${some(left)} still to sync.` : "Some files could not be synced.");
    more.createDiv({ cls: "bd-under", text: `On this device: ${c.here}. In Drive: ${c.there}.` });
    const list = (t: string, l: string[]) => { if (!l.length) return; const d = more.createEl("details"); d.createEl("summary", { text: `${t} (${l.length})` }); for (const x of l.slice(0, 50)) d.createDiv({ cls: "bd-under", text: x }); if (l.length > 50) d.createDiv({ cls: "bd-under", text: `And ${l.length - 50} more.` }); };
    list("Still to send from here", c.toSend); list("Still to come from Drive", c.toGet); list("Too big for your limit", c.big); list("Did not work last time", failed);
    if (c.big.length) button("Take files of any size", false, () => void (async () => { g.settings.maxFileSizeMB = 0; await g.saveAll(); await this.now(); })());
    // A device that looks in another folder says "up to date" and shows nothing.
    const other = button("Use another Drive folder", false, () => { other.disabled = true; other.setText("Looking…"); void this.folders(more).then(() => other.remove(), (e) => { other.disabled = false; other.setText("Use another Drive folder"); new Notice((e as Error).message); }); });
    button("Look again", false, () => void this.draw());
    if (!g.syncing) button("Sync now", true, () => void this.now());
  }
  private async now() { const run = this.g.sync(false); await this.draw(); await run; if (this.contentEl.isConnected) await this.draw(); }

  private async folders(at: HTMLElement) {
    const g = this.g, all = (await g.vaultFolders() as { id: string; name: string; now: boolean; files: number }[]).sort((a, b) => b.files - a.files);
    const box = at.createDiv(); box.createEl("h3", { text: "Which folder has your notes?" });
    if (!all.length) box.createDiv({ cls: "bd-under", text: "There is no folder inside Obsidian in this Google Drive. Check that the Google account is the right one." });
    for (const f of all) {
      const r = box.createDiv({ cls: "bd-row" }), b = r.createEl("button", { cls: "bd-row-main" }); b.createSpan({ cls: "bd-row-title", text: f.name }); b.createSpan({ cls: "bd-row-note", text: some(f.files) + (f.now ? ", used here" : "") });
      b.disabled = f.now; b.onclick = () => new Confirm(this.app, `Use "${f.name}" on this device?`, "The notes in that folder come here, and the notes on this device go into it. Nothing is deleted.", "Use it", () => void (async () => { if (g.syncing) { new Notice("Wait until the sync that is running is done."); return; } await g.useFolder(f.id); await this.now(); })().catch((e) => new Notice((e as Error).message))).open();
    }
  }
}

const HEAD = "BASESETUP1.", PASS = "abcdefghjkmnpqrstuvwxyz23456789", KEEP = ["clientId", "clientSecret", "refreshToken", "redirectUri", "remoteFolder", "autoSyncMinutes", "syncOnStartup", "propagateDeletes", "excludes", "maxFileSizeMB", "bigFiles"];
const LOOK = ["home", "tools", "toolsOff", "toolsOn", "toolsOrder", "strips", "stripRight", "navOff", "navOn", "navOrder", "grayPages", "paper", "quiet", "bar", "foot"] as const;
const text64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const from64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Everything a new device needs, locked with a password that is shown only once. */
export async function giveSetup(p: BaseDesk): Promise<{ text: string; password: string; what: string[] }> {
  const g = p.engines.get(GSYNC)?.settings, what: string[] = [], out: any = { v: 1, keys: {} };
  if (g?.clientId && g.refreshToken) { out.gsync = Object.fromEntries(KEEP.filter((k) => g[k] !== undefined).map((k) => [k, g[k]])); what.push("Google Drive sync"); }
  for (const v of PROVIDERS) { const k = p.ai.key(v.id); if (k) out.keys[v.id] = k; }
  if (Object.keys(out.keys).length || p.settings.ai.server) what.push("AI keys and choices"); out.ai = p.settings.ai;
  out.look = Object.fromEntries(LOOK.map((k) => [k, p.settings[k]]));
  if (p.settings.cal.apple || p.settings.cal.links.length) { out.cal = p.settings.cal; try { out.pass = p.app.secretStorage.getSecret(SECRET) ?? ""; } catch { /* no keychain */ } what.push("Calendars"); }
  if (!what.length) throw new Error("There is nothing set up on this device yet.");
  const bytes = crypto.getRandomValues(new Uint8Array(64)), raw = [...bytes].filter((x) => x < 248).slice(0, 12).map((x) => PASS[x % 31]).join(""), password = raw.replace(/(.{4})(?=.)/g, "$1-");
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(raw, salt), new TextEncoder().encode(JSON.stringify(out))));
  const all = new Uint8Array(28 + body.length); all.set(salt); all.set(iv, 16); all.set(body, 28); return { text: HEAD + text64(all), password, what };
}
export async function takeSetup(p: BaseDesk, text: string, password: string): Promise<string[]> {
  const t = text.replace(/\s+/g, ""), at = t.indexOf(HEAD); if (at < 0) throw new Error("This is not a setup text from Base Desk. Copy all of it.");
  let x: any; try { const b = from64(t.slice(at + HEAD.length)); x = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(16, 28) }, await keyOf(tidy(password), b.slice(0, 16)), b.slice(28)))); } catch { throw new Error("The password does not fit, or the text is not complete."); }
  const done: string[] = [];
  for (const v of PROVIDERS) if (typeof x.keys?.[v.id] === "string") p.ai.setKey(v.id, x.keys[v.id]);
  if (Object.keys(x.keys ?? {}).length || x.ai?.server) done.push("AI keys");
  if (x.ai) await p.set({ ai: { ...p.settings.ai, ...x.ai } }, false);
  if (x.look) await p.set(Object.fromEntries(LOOK.filter((k) => typeof x.look[k] === typeof p.settings[k] && Array.isArray(x.look[k]) === Array.isArray(p.settings[k])).map((k) => [k, x.look[k]])));
  if (x.cal) { if (x.pass) p.app.secretStorage.setSecret(SECRET, x.pass); await p.set({ cal: x.cal }, false); done.push("calendars"); void p.cal.pull(); }
  if (x.gsync?.refreshToken) {
    const fs = p.app.vault.adapter, dir = `${p.app.vault.configDir}/plugins/${GSYNC}`, file = `${dir}/data.json`; let g = p.engines.get(GSYNC); if (g?.syncing) throw new Error("Wait until the sync that is running is done, then try again.");
    const set = Object.fromEntries(KEEP.filter((k) => x.gsync[k] !== undefined).map((k) => [k, x.gsync[k]]));
    if (g) { const same = g.settings.remoteFolder === x.gsync.remoteFolder; Object.assign(g.settings, set); if (!same) { g.state = {}; g.configState = {}; } g.setAccessToken?.("", 0); await g.saveAll(); }
    else {
      let d: any = {}; if (await fs.exists(file)) { try { d = JSON.parse(await fs.read(file)); } catch { d = {}; } } else if (!(await fs.exists(dir))) await fs.mkdir(dir);
      if (d.settings?.remoteFolder !== x.gsync.remoteFolder) { d.state = {}; d.configState = {}; }
      d.settings = { ...d.settings, ...set }; await fs.write(file, JSON.stringify(d)); await p.engines.turn(GSYNC, true); g = p.engines.get(GSYNC);
    }
    g?.scheduleAutoSync?.(); void g?.sync(false); done.unshift("Google Drive sync");
  }
  return done;
}

export class SetupSheet extends Modal {
  constructor(private p: BaseDesk) { super(p.app); }
  onOpen() {
    this.modalEl.addClass("bd-modal"); this.modalEl.addClass("bd-setup"); this.titleEl.setText("Set up another device"); const el = this.contentEl;
    el.createEl("h3", { text: "On the device that works" }); el.createDiv({ cls: "bd-under", text: "Makes one locked text with your Google Drive sync, AI keys and calendars. Send it to yourself, and type the password on the new device." });
    const make = el.createEl("button", { cls: "bd-solid", text: "Make the setup text" }), box = el.createDiv();
    make.onclick = () => { make.disabled = true; void giveSetup(this.p).then(({ text, password, what }) => {
      make.remove(); box.createDiv({ text: "Takes along: " + what.join(", ") + "." });
      const r = box.createDiv({ cls: "bd-chips" }); r.createSpan({ text: "Password:" }); r.createEl("code", { cls: "bd-code", text: password });
      const c = box.createEl("button", { cls: "bd-solid", text: "Copy the setup text" }); c.onclick = () => void navigator.clipboard.writeText(text).then(() => c.setText("Copied"), () => new Notice("Copying is not allowed here."));
      box.createDiv({ cls: "bd-under", text: "Do not send the password together with the text: with both, anyone can use your Drive and keys. Only for your own devices." });
    }).catch((e) => { make.disabled = false; new Notice((e as Error).message, 9000); }); };
    el.createEl("h3", { text: "On the new device" }); const f = el.createDiv({ cls: "bd-form" });
    const t = f.createEl("textarea", { attr: { placeholder: "Paste the setup text", "aria-label": "Setup text", rows: "3", autocomplete: "off", spellcheck: "false" } }), w = f.createEl("input", { type: "text", attr: { placeholder: "The password", "aria-label": "Password", autocomplete: "off", autocapitalize: "off", spellcheck: "false" } }), ok = f.createEl("button", { cls: "bd-solid", text: "Set up this device" });
    ok.onclick = () => { if (!t.value.trim() || !w.value.trim()) { new Notice("Paste the text and type the password."); return; } ok.disabled = true; void takeSetup(this.p, t.value, w.value).then((d) => { this.close(); new Notice(`Set up: ${d.join(", ")}.` + (d[0]?.startsWith("Google") ? " Your notes are coming now. Keep Obsidian open." : ""), 12000); }).catch((e) => { ok.disabled = false; new Notice((e as Error).message, 9000); }); };
  }
  onClose() { this.contentEl.empty(); }
}
