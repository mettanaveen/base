import { Menu, Notice } from "obsidian";
import type BaseDesk from "./main";
import { PROVIDERS } from "./ai";

export interface Said { at: number; text: string; other?: string }
const RATE = 16000, FINE = "finenotes", KEEP = "base-desk-live", INTO = "base-desk-live-into";
export const LANGUAGES = "ar bn bg ca zh hr cs da nl en et fi fr de el gu he hi hu is id it ja kn ko lv lt ms ml mr no fa pl pt ro ru sr sk sl es sv ta te th tr uk ur vi".split(" ");
const named = new Intl.DisplayNames(["en"], { type: "language" });
export const languageName = (c: string) => named.of(c) ?? c;
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

/** 16-bit mono WAV, which every speech service reads. */
export function wav(x: Float32Array): ArrayBuffer {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b), w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + x.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return b;
}

/** Whisper on this device, as FineNotes brings it. Nothing leaves the device. */
export class DeviceEar {
  constructor(private p: BaseDesk) {}
  private get ear() { return this.p.engines.get(FINE)?.speech as any; }
  get there() { return typeof this.ear?.start === "function" && typeof this.ear?.store === "function"; }
  get model(): string { try { return this.ear.modelId(); } catch { return ""; } }
  /** The same model FineNotes uses for recordings. */
  async choose(id: string) { const f = this.p.engines.get(FINE) as any; if (!f?.settings) return; f.settings.speechModel = id; await f.saveSettings?.(); this.ear.client?.dispose?.(); }
  async ready(): Promise<boolean> { if (!this.there) return false; const s = this.ear.store(); await s.check(); return s.state?.kind === "ready"; }
  size() { try { return Math.round(this.ear.store().asset.files.reduce((a: number, f: any) => a + (f.bytes ?? 0), 0) / 1e6); } catch { return 0; } }
  async get(say: (t: string) => void): Promise<void> {
    const s = this.ear.store(), off = s.subscribe?.(() => { const k = s.state ?? {}, f = k.fraction ?? k.progress ?? (k.total ? k.received / k.total : undefined); say(typeof f === "number" ? `Downloading ${Math.round(f * 100)}%` : "Downloading…"); });
    try { if (!(await s.download())) throw new Error("The download did not finish."); } finally { off?.(); }
  }
  /** One recording or a piece of one, through FineNotes' own way in. */
  async file(data: () => Promise<ArrayBuffer>, ms: number, quiet = false): Promise<Said[] | null> {
    const ear = this.ear; let out: any[] | null = null; const mark = "this meeting ";
    if (quiet) ear.showNotice = () => {};
    try { await ear.start({ path: "base-desk", durationMs: ms, read: data, finish: async (s: any[]) => { out = s; return mark; } }); }
    finally { if (quiet) { delete ear.showNotice; document.querySelectorAll<HTMLElement>(".notice").forEach((n) => { if (n.textContent?.includes(mark) || /no speech was heard/.test(n.textContent ?? "")) n.remove(); }); } }
    return out ? (out as any[]).map((s) => ({ at: s.start / 1000, text: String(s.text).trim() })) : null;
  }
  async piece(x: Float32Array): Promise<Said[]> {
    const c = this.ear.client;
    // Once it is warm the pieces go straight to it.
    if (c?.worker && c.loaded === this.model) { const r = await c.transcribe(x.slice(), "auto"); return r.segments.map((s: any) => ({ at: s.start / 1000, text: String(s.text).trim() })); }
    return (await this.file(async () => wav(x), (x.length / RATE) * 1000, true)) ?? [];
  }
}

/** Writes along while something is recorded: a small box that scrolls, on this device or with the service you choose. */
export class Live {
  readonly el: HTMLElement;
  said: Said[] = [];
  private list: HTMLElement; private foot: HTMLElement; private ctx: AudioContext | null = null; private stops: (() => void)[] = [];
  private buf: Float32Array[] = []; private have = 0; private start = 0; private total = 0; private quiet = 0; private work: Promise<void> = Promise.resolve(); private waiting = 0; private ok = false; private held = false;
  constructor(private p: BaseDesk) {
    this.el = createDiv({ cls: "bd-live" });
    const h = this.el.createDiv({ cls: "bd-live-head" }); h.createSpan({ cls: "bd-live-name", text: "Live transcript" });
    const by = h.createEl("button", { cls: "bd-link bd-live-by" }), into = h.createEl("button", { cls: "bd-link bd-live-into" });
    const name = () => { by.setText(this.by === "off" ? "Off" : this.by === "device" ? "On this device" : PROVIDERS.find((x) => x.id === this.by)?.name ?? "Off"); into.setText(this.into ? "+ " + languageName(this.into) : "Translate"); };
    by.onclick = (e) => {
      const m = new Menu(), add = (id: string, t: string) => m.addItem((x) => x.setTitle(t).setChecked(this.by === id).onClick(() => { this.p.app.saveLocalStorage(KEEP, id); name(); void this.prepare(); }));
      if (this.p.ear.there) for (const [id, t] of [["whisper-base", "On this device, more exact"], ["whisper-tiny", "On this device, faster"]]) m.addItem((x) => x.setTitle(t).setChecked(this.by === "device" && this.p.ear.model === id).onClick(() => { this.p.app.saveLocalStorage(KEEP, "device"); void this.p.ear.choose(id).then(() => { name(); return this.prepare(); }); }));
      for (const v of PROVIDERS) if (v.hears && this.p.ai.ready(v.id)) add(v.id, `${v.name}: the sound is sent while you record`);
      add("off", "Off"); m.showAtMouseEvent(e);
    };
    into.onclick = (e) => { const m = new Menu(); for (const c of ["", "en", "de", ...LANGUAGES.filter((c) => c !== "en" && c !== "de")]) m.addItem((x) => x.setTitle(c ? languageName(c) : "No translation").setChecked(this.into === c).onClick(() => { this.p.app.saveLocalStorage(INTO, c || null); name(); })); m.showAtMouseEvent(e); };
    this.list = this.el.createDiv({ cls: "bd-live-list", attr: { role: "log", "aria-live": "polite" } }); this.foot = this.el.createDiv({ cls: "bd-live-foot" }); name();
  }
  get by(): string { const k = this.p.app.loadLocalStorage(KEEP) as string | null; return k ?? (this.p.ear.there ? "device" : "off"); }
  private get into(): string { return (this.p.app.loadLocalStorage(INTO) as string | null) ?? ""; }
  private say(t: string) { this.foot.setText(t); }

  private async prepare() {
    this.ok = false; this.foot.empty();
    if (this.by === "off") { this.say("Only the sound is kept. You can write it out later."); return; }
    if (this.by !== "device") { this.ok = this.p.ai.ready(this.by); this.say(this.ok ? `The sound goes to ${PROVIDERS.find((x) => x.id === this.by)?.name} while you record.` : "Add its key in Settings, AI."); return; }
    if (await this.p.ear.ready().catch(() => false)) { this.ok = true; this.say("Listening…"); return; }
    this.foot.createSpan({ text: `Get the speech model once (${this.p.ear.size() || 82} MB). Then it works without internet. ` });
    const b = this.foot.createEl("button", { cls: "bd-link", text: "Download" });
    b.onclick = () => { b.disabled = true; void this.p.ear.get((t) => b.setText(t)).then(() => this.prepare(), (e) => { b.disabled = false; b.setText("Try again"); new Notice((e as Error).message, 8000); }); };
  }

  begin(stream: MediaStream) {
    void this.prepare();
    try {
      const ctx = (this.ctx = new AudioContext()), src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain(); mute.gain.value = 0;
      const step = ctx.sampleRate / RATE;
      node.onaudioprocess = (e) => {
        if (this.held) return; const x = e.inputBuffer.getChannelData(0), out = new Float32Array(Math.floor(x.length / step)); let loud = 0;
        for (let i = 0; i < out.length; i++) { const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)); let s = 0; for (let j = a; j < b && j < x.length; j++) s += x[j]; out[i] = s / (b - a); loud += out[i] * out[i]; }
        this.take(out, Math.sqrt(loud / out.length));
      };
      src.connect(node); node.connect(mute); mute.connect(ctx.destination); void ctx.resume();
      this.stops.push(() => { node.onaudioprocess = null; src.disconnect(); node.disconnect(); mute.disconnect(); void ctx.close(); });
    } catch (e) { this.say("Live words can't run here: " + (e as Error).message); }
  }
  pause(on: boolean) { this.held = on; if (on) this.cut(); }
  /** A new recording file starts; times count from its beginning. */
  part(offset: number) { this.cut(); this.total = 0; this.base = offset; }
  base = 0;
  /** Set when the recording is thrown away: nothing more is written. */
  quietly = false;

  private peak = 0;
  private take(x: Float32Array, loud: number) {
    if (!this.have) this.start = this.total; this.buf.push(x); this.have += x.length; this.total += x.length; this.peak = Math.max(this.peak, loud);
    this.quiet = loud < Math.max(0.006, this.peak * 0.12) ? this.quiet + x.length : 0;
    const sec = this.have / RATE; // Whisper works as long on a short piece as on a long one, so while it is busy the next piece grows instead of queueing.
    if (sec > 28 || (!this.waiting && ((sec > 6 && this.quiet > RATE * 0.35) || sec > 14))) this.cut();
  }
  private cut() {
    const n = this.have, at = this.start / RATE, part = this.base, loud = this.peak; if (!n) return;
    const x = new Float32Array(n); let o = 0; for (const b of this.buf) { x.set(b, o); o += b.length; } this.buf = []; this.have = 0; this.peak = 0; this.quiet = 0;
    // Silence makes speech models invent words.
    if (loud < 0.008 || n < RATE * 0.6 || !this.ok) return;
    this.waiting++; const by = this.by;
    this.work = this.work.then(async () => {
      if (this.waiting > 1) this.slow(by); const from = Date.now();
      try {
        const got = by === "device" ? await this.p.ear.piece(x) : await this.p.ai.hear(wav(x), "live.wav", by);
        if (!this.quietly) for (const s of got) { const t = s.text.replace(/\[[^\]]*\]|\([^)]*\)|♪/g, "").trim(); if (t) await this.add({ at: at + s.at, text: t }, part); }
        if (by === "device" && Date.now() - from > 25000 && this.ctx) this.slow(by); else this.say(this.ctx ? "Listening…" : "");
      } catch (e) { this.say("A piece could not be written: " + (e as Error).message); }
      this.waiting--;
    });
  }
  private slow(by: string) {
    this.say("The words come later than the voice. Nothing is lost. "); if (by !== "device" || this.p.ear.model === "whisper-tiny") return;
    this.foot.createEl("button", { cls: "bd-link", text: "Use the faster model" }).onclick = () => { void this.p.ear.choose("whisper-tiny").then(() => this.prepare()); };
  }
  private async add(s: Said, part: number) {
    const l = { ...s, part }; this.said.push(l);
    const low = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 40, r = this.list.createDiv({ cls: "bd-live-line" });
    r.createSpan({ cls: "bd-time", text: clock(s.at) }); const w = r.createDiv(); w.createDiv({ text: s.text }); if (low) this.list.scrollTop = this.list.scrollHeight;
    if (this.into) { const t = await this.turn(s.text, this.into).catch((e) => { this.say((e as Error).message); return ""; }); if (t) { l.other = t; w.createDiv({ cls: "bd-live-other", text: t }); if (low) this.list.scrollTop = this.list.scrollHeight; } }
  }
  /** Translated on this device, like the Translate window. */
  private async turn(text: string, to: string): Promise<string> {
    const tr = this.p.engines.get(FINE)?.translator as any; if (!tr) return "";
    const from = (await tr.detect(text, null))?.lang; if (!from || from === to) return "";
    const stores = tr.storesFor(from, to); if (!stores) throw new Error(`${languageName(from)} to ${languageName(to)} is not available on this device.`);
    const miss = await tr.missing(stores); if (miss.length) { this.say(`Getting ${languageName(from)} to ${languageName(to)} once…`); if (!(await tr.download(miss, () => {}))) throw new Error("The translation could not be downloaded."); }
    return tr.translate(text, from, to);
  }
  /** Ends listening and waits for the last words. */
  async end(): Promise<(Said & { part: number })[]> {
    if (this.quietly) this.buf = [], this.have = 0;
    this.cut(); this.stops.splice(0).forEach((f) => f()); this.ctx = null; if (this.waiting) this.say("Writing the last words…"); await this.work; this.say(""); this.el.addClass("is-over");
    return this.said as (Said & { part: number })[];
  }
  static lines(l: (Said & { part: number })[]) { return l.map((s) => `[${s.part}/${clock(s.at)}] ${s.text}${s.other ? ` (${s.other})` : ""}`).join("\n"); }
}
