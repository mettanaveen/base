import { within } from "./late";
import { App, requestUrl } from "obsidian";
import { wav } from "./live";

export interface Provider { id: string; name: string; url: string; hears?: string }
/** The user's own key, sent only to the provider they picked. Nothing falls back to another one. */
export const PROVIDERS: Provider[] = [
  { id: "anthropic", name: "Claude", url: "https://api.anthropic.com/v1" },
  { id: "openai", name: "ChatGPT (OpenAI)", url: "https://api.openai.com/v1", hears: "whisper-1" },
  { id: "google", name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "deepseek", name: "DeepSeek", url: "https://api.deepseek.com" },
  { id: "groq", name: "Groq", url: "https://api.groq.com/openai/v1", hears: "whisper-large-v3-turbo" },
  { id: "nvidia", name: "NVIDIA", url: "https://integrate.api.nvidia.com/v1" },
  { id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { id: "custom", name: "My own server", url: "", hears: "whisper-1" },
];
export interface AISettings { provider: string; models: Record<string, string>; hear: string; server: string; language: string; commands: { name: string; prompt: string }[] }
export const AI_DEFAULTS: AISettings = {
  provider: "anthropic", models: {}, hear: "groq", server: "", language: "English",
  commands: [
    { name: "Explain", prompt: "Explain this simply, step by step." },
    { name: "Summarise", prompt: "Summarise this in short bullet points." },
    { name: "Find tasks", prompt: "List the things that need doing, one per line, as Markdown checkboxes." },
    { name: "Quiz me", prompt: "Ask me five questions about this, one at a time. Wait for my answer each time." },
  ],
};
export interface Piece { name: string; text?: string; image?: string } // image: data URL
export interface Turn { who: "me" | "ai"; text: string; pieces?: Piece[] }

const SHARED = new Set(["anthropic", "openai", "google", "openrouter", "groq", "custom"]);

export const MOST = 24.5e6;
export class AI {
  constructor(private app: App, private get: () => AISettings) {}
  /** FineNotes keeps its keys under these names in Obsidian's keychain, so one key does for both. */
  private slot(id: string) { return SHARED.has(id) ? `goodobsidian-${id}-api-key` : `base-desk-${id}-api-key`; }
  key(id: string) { try { return (this.app.secretStorage.getSecret(this.slot(id)) ?? "").trim(); } catch { return ""; } }
  setKey(id: string, key: string) { this.app.secretStorage.setSecret(this.slot(id), key.trim()); }
  provider(id = this.get().provider) { return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]; }
  model(id = this.get().provider) { return this.get().models[id] ?? ""; }
  ready(id = this.get().provider) { return id === "custom" ? !!this.get().server : !!this.key(id); }

  private base(id: string) {
    const url = (id === "custom" ? this.get().server : this.provider(id).url).replace(/\/+$/, "");
    if (!/^https?:\/\//.test(url)) throw new Error("Add your server's address in Settings, Base Desk.");
    return url;
  }
  private headers(id: string): Record<string, string> {
    const k = this.key(id);
    if (!k && id !== "custom") throw new Error(`Add your ${this.provider(id).name} key in Settings, Base Desk.`);
    return id === "anthropic" ? { "x-api-key": k, "anthropic-version": "2023-06-01" } : k ? { Authorization: "Bearer " + k } : {};
  }

  private async send(id: string, path: string, body?: unknown, raw?: { data: ArrayBuffer; type: string }) {
    const name = this.provider(id).name;
    let r;
    try {
      const most = raw ? 600 : body ? 240 : 30; 
      r = await within(requestUrl({ url: this.base(id) + path, method: body || raw ? "POST" : "GET", throw: false,
        headers: this.headers(id), contentType: raw?.type ?? "application/json", body: raw?.data ?? (body ? JSON.stringify(body) : undefined) }), most, `${name} did not answer in time. Try again.`);
    } catch (e) {
      if (/key|address|in time/.test((e as Error).message)) throw e;
      throw new Error(`Couldn't reach ${name}. Check the internet connection.`);
    }
    let j: any = null;
    try { j = r.json; } catch { /* an HTML error page */ }
    if (r.status >= 400) {
      const why = j?.error?.message ?? j?.[0]?.error?.message ?? j?.message ?? "";
      throw new Error(r.status === 401 || r.status === 403 ? `${name} didn't accept the key. ${why}` : r.status === 429 ? `${name} says too many requests or no credit left. ${why}` : `${name} answered with error ${r.status}. ${why}`);
    }
    return j;
  }

  /** Asked live, so the list is never out of date. */
  async list(id = this.get().provider): Promise<string[]> {
    const j = await this.send(id, "/models" + (id === "anthropic" ? "?limit=100" : ""));
    return (j?.data ?? []).map((m: any) => String(m.id).replace(/^models\//, "")).filter(Boolean);
  }

  /** Whether the chosen service can look things up on the web itself. */
  get webs() { return ["anthropic", "openrouter"].includes(this.get().provider); }
  async chat(turns: Turn[], system: string, web = false): Promise<string> {
    const id = this.get().provider, model = this.model(id);
    if (!model) throw new Error("Pick a model first.");
    const said = (t: Turn) => [...(t.pieces ?? []).filter((p) => p.text).map((p) => `<source name="${p.name}">\n${p.text}\n</source>`), t.text].join("\n\n");
    const pics = (t: Turn) => (t.pieces ?? []).filter((p) => p.image);
    if (id === "anthropic") {
      const j = await this.send(id, "/messages", { model, max_tokens: 8000, system, ...(web ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] } : {}), messages: turns.map((t) => ({
        role: t.who === "me" ? "user" : "assistant",
        content: [...pics(t).map((p) => { const m = p.image!.match(/^data:([^;]+);base64,(.*)$/)!; return { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }; }), { type: "text", text: said(t) }],
      })) });
      const text = (j?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
      if (!text) throw new Error(j?.stop_reason === "refusal" ? "Claude declined to answer this." : "Claude sent an empty answer.");
      return text + (j.stop_reason === "max_tokens" ? "\n\n*(The answer was cut off here. Ask it to go on.)*" : "");
    }
    const j = await this.send(id, "/chat/completions", { model, ...(web && id === "openrouter" ? { plugins: [{ id: "web" }] } : {}), messages: [{ role: "system", content: system }, ...turns.map((t) => ({
      role: t.who === "me" ? "user" : "assistant",
      content: pics(t).length ? [{ type: "text", text: said(t) }, ...pics(t).map((p) => ({ type: "image_url", image_url: { url: p.image } }))] : said(t),
    }))] });
    const text = j?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text) throw new Error(`${this.provider(id).name} sent an empty answer.`);
    return text + (j.choices[0].finish_reason === "length" ? "\n\n*(The answer was cut off here. Ask it to go on.)*" : "");
  }

  /** Services take 25 MB at most, about 50 minutes. A longer recording goes in pieces of ten minutes, cut where it is quiet. */
  private async hearLong(audio: ArrayBuffer, by: string): Promise<{ at: number; text: string }[]> {
    const rate = 16000; let x: Float32Array;
    try { x = (await new OfflineAudioContext(1, 1, rate).decodeAudioData(audio)).getChannelData(0); } catch { throw new Error("This long recording could not be opened on this device. Try it on a computer."); }
    const out: { at: number; text: string }[] = [], step = rate / 2;
    for (let from = 0; from < x.length; ) {
      let to = Math.min(x.length, from + 600 * rate);
      if (to < x.length) { let least = Infinity, best = to; for (let i = to - 20 * rate; i + step <= to; i += step) { let sum = 0; for (let k = i; k < i + step; k += 8) sum += x[k] * x[k]; if (sum < least) { least = sum; best = i + step / 2; } } to = best; }
      const at = from / rate; for (const s of await this.hear(wav(x.subarray(from, to)), "part.wav", by)) out.push({ at: Math.floor(at + s.at), text: s.text });
      from = to;
    }
    return out;
  }

  hearing() { return this.provider(this.get().hear); }
  /** Speech to text, with the second each line starts at. */
  async hear(audio: ArrayBuffer, name: string, by = ""): Promise<{ at: number; text: string }[]> {
    const p = by ? this.provider(by) : this.hearing();
    if (audio.byteLength > MOST) return this.hearLong(audio, p.id);
    const line = "----bd" + Math.random().toString(36).slice(2), enc = new TextEncoder();
    const ext = name.split(".").pop()!.toLowerCase();
    const type = ext === "webm" ? "audio/webm" : ext === "mp3" ? "audio/mpeg" : ext === "wav" ? "audio/wav" : "audio/mp4";
    const field = (k: string, v: string) => `--${line}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
    const head = enc.encode(field("model", p.hears!) + field("response_format", "verbose_json") + `--${line}\r\nContent-Disposition: form-data; name="file"; filename="audio.${ext}"\r\nContent-Type: ${type}\r\n\r\n`);
    const tail = enc.encode(`\r\n--${line}--\r\n`);
    const data = new Uint8Array(head.length + audio.byteLength + tail.length);
    data.set(head); data.set(new Uint8Array(audio), head.length); data.set(tail, head.length + audio.byteLength);
    const j = await this.send(p.id, "/audio/transcriptions", undefined, { data: data.buffer, type: "multipart/form-data; boundary=" + line });
    const seg = (j?.segments ?? []).map((s: any) => ({ at: Math.floor(s.start), text: String(s.text).trim() })).filter((s: any) => s.text);
    return seg.length ? seg : j?.text?.trim() ? [{ at: 0, text: String(j.text).trim() }] : [];
  }
}
