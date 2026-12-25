import { Confirm } from "./modals";
import type BaseDesk from "./main";
import { Live } from "./live";
import { Rescue } from "./rescue";
import { App, Notice, TFile, setIcon, moment } from "obsidian";
import { Store } from "./data";

/** Long recordings are cut into parts, so a crash loses minutes and not the meeting. */
const PART_MS = 10 * 60 * 1000;

/** Good for speech, and about 29 MB an hour. Devices would otherwise record as if it were music. */
export const VOICE = 64000;

/** The device ended it, not the person. */
export const ENDED = "The recording stopped by itself, as when a call comes in. What was recorded is kept. Press Record to go on.";

export class Recorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private bar: HTMLElement | null = null;
  private clock = 0;
  private seconds = 0;
  private partStarted = 0;
  private part = 0;
  private saving: Promise<void> = Promise.resolve();
  file: TFile | null = null;

  live: Live | null = null; private first = 0;
  constructor(private plugin: BaseDesk, private app: App, private store: Store, private open: (f: TFile) => void) {}

  get active() { return !!this.stream; }

  private asking = false;
  async start(file: TFile): Promise<boolean> {
    if (this.stream || this.asking) { new Notice("A recording is already running."); return false; }
    this.asking = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); if (this.plugin.gone) { stream.getTracks().forEach((t) => t.stop()); return false; } this.stream = stream;
    } catch {
      new Notice("Couldn't use the microphone. Allow it for Obsidian in your device's settings. You can still type.", 9000);
      return false;
    } finally { this.asking = false; }
    try { await this.begin(file, this.stream); return true; } catch (e) {
      console.error("Base Desk: recording", e); const rec = this.rec, live = this.live; window.clearInterval(this.clock); this.stream?.getTracks().forEach((t) => t.stop()); this.rec = null; this.stream = null; this.live = null; this.file = null; this.bar?.remove(); this.bar = null;
      if (rec && rec.state !== "inactive") rec.stop(); if (live) { live.quietly = true; live.el.remove(); void live.end().catch(() => {}); } new Notice(`The recording could not start: ${(e as Error).message}. You can try again.`, 9000); return false;
    }
  }
  private async begin(file: TFile, stream: MediaStream) {
    this.file = file; this.seconds = 0; this.part = 0; this.made = []; this.short = false;
    stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (this.stream === stream) this.ended(); });
    this.first = [...(await this.app.vault.read(file)).matchAll(/!\[\[[^\]|]+\.(?:m4a|webm|mp3|wav|ogg|aac)/gi)].length; if (this.stream !== stream) return; // it ended while the note was read
    this.live = new Live(this.plugin); this.live.begin(stream);
    this.next();
    this.draw(); this.plugin.eachDesk((d) => d.showLive());
    this.clock = window.setInterval(() => this.tick(), 1000);
  }
  private ended() { if (!this.stream) return; new Notice(ENDED, 0); void this.stop(); }

  private next() {
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(this.stream!, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: VOICE });
    const chunks: Blob[] = [];
    const n = ++this.part;
    const note = this.file!;
    const copy = new Rescue(this.plugin, { ext: rec.mimeType.includes("webm") ? "webm" : "m4a", name: `part ${n}`, note: note.path });
    rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); copy.add(e.data); } };
    rec.onstop = () => { this.saving = this.saving.then(() => this.save(note, chunks, rec.mimeType, n)).then((ok) => copy.done(ok)).catch((e) => console.error("Base Desk: rescue copy", e)); if (this.rec === rec) this.ended(); };
    try { rec.start(1000); } catch (e) { void copy.done(true).catch(() => {}); throw e; } this.live?.part(this.first + n);
    this.rec = rec; this.partStarted = this.seconds;
  }

  private async save(note: TFile, chunks: Blob[], mime: string, n: number): Promise<boolean> {
    if (!chunks.length) return true;
    try {
      const ext = mime.includes("mp4") ? "m4a" : "webm";
      const path = await this.store.free(this.store.root() + "/Recordings", `${moment().format("YYYY-MM-DD HHmmss")} part ${n}`, ext);
      const audio = await this.app.vault.createBinary(path, await new Blob(chunks, { type: mime }).arrayBuffer());
      await this.store.insertUnder(note, "Recording", `![[${audio.path}]]`); this.made.push(audio); return true;
    } catch (e) {
      console.error("Base Desk: recording not saved", e);
      new Notice("Part of the recording could not be saved here: " + (e as Error).message + " A copy is kept and comes back at the next start.", 0); this.short = true; return false;
    }
  }

  private tick() {
    if (this.rec?.state !== "recording") return;
    this.seconds++;
    if ((this.seconds - this.partStarted) * 1000 >= PART_MS) { const rec = this.rec; this.rec = null; rec.stop(); try { this.next(); } catch (e) { console.error("Base Desk: next part", e); this.ended(); } }
    this.time();
  }

  private time() {
    const s = this.seconds;
    this.bar?.querySelector(".bd-rec-time")?.setText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  }

  private draw() {
    this.bar?.remove();
    const bar = (this.bar = document.body.createDiv({ cls: "bd-rec" }));
    bar.createSpan({ cls: "bd-rec-dot" });
    bar.createSpan({ cls: "bd-rec-time" });
    const name = bar.createEl("button", { cls: "bd-rec-name", text: this.file!.basename.replace(/^\d{4}-\d\d-\d\d /, "") });
    name.onclick = () => this.file && this.open(this.file);
    const pause = bar.createEl("button", { attr: { "aria-label": "Pause recording" } });
    setIcon(pause, "pause");
    pause.onclick = () => {
      if (this.rec?.state === "recording") this.rec.pause(); else if (this.rec?.state === "paused") this.rec.resume();
      const paused = this.rec?.state === "paused"; this.live?.pause(paused);
      bar.toggleClass("is-paused", paused);
      pause.setAttribute("aria-label", paused ? "Resume recording" : "Pause recording");
      setIcon(pause, paused ? "play" : "pause");
    };
    const drop = bar.createEl("button", { attr: { "aria-label": "Discard this recording" } }); setIcon(drop, "trash-2");
    drop.onclick = () => new Confirm(this.app, "Discard this recording?", "What was recorded since you pressed Record goes to Trash. Your writing stays.", "Discard", () => void this.discard()).open();
    const stop = bar.createEl("button", { cls: "bd-rec-stop", text: "Stop and save" });
    stop.onclick = () => void this.stop();
    this.time();
  }

  private made: TFile[] = []; /** a part could not be saved */ private short = false;
  private async discard() {
    const note = this.file, live = this.live; if (live) { live.said.length = 0; live.quietly = true; }
    await this.stop();
    for (const f of this.made) { if (note) await this.store.change(note, (t) => t.replace(`![[${f.path}]]\n\n`, "").replace(`![[${f.path}]]\n`, "").replace(`![[${f.path}]]`, "")); await this.store.trash(f); }
    new Notice("The recording is in Trash."); this.plugin.eachDesk((d) => d.refresh());
  }
  async stop() {
    if (!this.stream) return;
    window.clearInterval(this.clock);
    const rec = this.rec, stream = this.stream;
    this.rec = null; this.stream = null;
    this.bar?.remove(); this.bar = null;
    if (rec && rec.state !== "inactive") await new Promise<void>((done) => {
      const save = rec.onstop!;
      rec.onstop = (e) => { save.call(rec, e); done(); };
      rec.stop();
    });
    stream.getTracks().forEach((t) => t.stop());
    await this.saving;
    if (!this.live?.quietly) new Notice(!this.short ? "Recording saved with the note." : this.made.length ? "Only a part of the recording is with the note. The rest comes back at the next start." : "The recording is not with the note yet. It comes back at the next start.", this.short ? 0 : undefined);
    const live = this.live, note = this.file; if (!live || !note) return;
    let kept = 0;
    // What is ready is kept at once; the last words follow when they are written.
    const keep = async () => {
      const said = live.said.slice(kept) as Parameters<typeof Live.lines>[0]; if (!said.length) return; const words = said.map((s) => s.text).join(" ");
      if (this.store.kind(note) === "thought") await this.store.change(note, (t) => /^Voice note$/m.test(t) ? t.replace(/^Voice note$/m, () => words) : /\n## Recording/.test(t) ? t.replace(/\s*\n## Recording/, () => " " + words + "\n\n## Recording") : t.trimEnd() + "\n\n" + words + "\n");
      else await this.store.changeSection(note, "Transcript", (was) => [was.replace(/^\[(\d+:\d\d)\]/gm, "[1/$1]"), Live.lines(said)].filter(Boolean).join("\n"));
      kept += said.length; // only now: what could not be written is tried once more at the end
    };
    try { const rest = live.end(); await keep().catch((e) => console.error("Base Desk: transcript, first try", e)); await rest; await keep(); } catch (e) { new Notice(`The transcript could not be saved: ${(e as Error).message}. It says: ${live.said.slice(kept).map((s) => s.text).join(" ")}`, 0); }
    if (this.live === live) this.live = null;
    live.el.remove(); this.plugin.eachDesk((d) => d.refresh());
  }
}
