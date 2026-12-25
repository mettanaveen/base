import { TimeSheet, Work } from "./work";
import { Asker } from "./asker";
import { DeviceEar } from "./live";
import { Connect, openRelated } from "./connect";
import { Calendars, CalSettings } from "./cal";
import { REMINDS } from "./work";
import { openVocabulary } from "./study";
import { drawIcons } from "./icons";
import { moment, ItemView, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf, normalizePath, setIcon, MarkdownView, debounce, Menu, View } from "obsidian";
import { Store, readTaskSettings, today } from "./data";
import { Recorder } from "./recorder";
import { DeskView, VIEW, chooseRail } from "./view";
import { keepPlaces, placeGone, placeMoved, stopGoingBack } from "./resume";
import { tips } from "./tips";
import { type Place, Shared, fit, mix, newer, said } from "./shared";
import { rescue } from "./rescue";
import { offer } from "./drafts";
import { unsaved } from "./keeper";
import { SetupSheet, SyncSheet } from "./sync";
import { ENGINE_NAMES, EXCAL, Engines, FINE, GIT, GSYNC, TASKS } from "./engines";
import { History } from "./history";
import { Previews } from "./previews";
import { AI, AISettings, AI_DEFAULTS, PROVIDERS } from "./ai";
import { CHAT, ChatView, PickFile, PickText } from "./chat";
import { Win } from "./window";
import { Sums } from "./sums";
import type { Strip } from "./choose";
import { awake, showLight } from "./extras";
import { BackupSheet, CompareSheet, StorageSheet, daily } from "./bring";
import { UpdateSheet, look, news } from "./update";
import { watch } from "./backup";
import { finish } from "./beside";
import { twins } from "./twins";
import { RecordingsSheet } from "./recordings";
import { Column, GoTo, fileOptions } from "./column";
import { Translate } from "./translate";
import { Web } from "./web";
import { SelectBar } from "./select";
import { Dictionary } from "./dictionary";
import { Sticky } from "./sticky";
import { Keyboard } from "./keyboard";
import { Seek } from "./seek";
import { NewPen } from "./newpen";
import { PenView } from "./pen/view";
import { lost } from "./held";
import { AcceptTasks, PickCommand, TaskSheet, Tool, Pick, Ask, Confirm } from "./modals";

interface Settings extends Place { oldTasks: boolean; quiet: boolean; paper: boolean; oneTab: boolean; tabs: boolean; openOnStart: boolean; bar: boolean; leftBar: boolean; keyboard: boolean; home: string[]; marks: Record<string, number[]>; inked: Record<string, string>; older: Record<string, string>; hidden: string[]; toolsOff: string[]; toolsOn: string[]; toolsOrder: string[]; strips: Record<string, Strip>; stripRight: boolean; navOff: string[]; navOn: string[]; navOrder: string[]; seen: string[]; margins: string[]; sidePaper: { left: boolean; below: boolean; wide: number; tall: number }; dress: number; foot: boolean; grayPages: boolean; newPen: boolean; weekly: boolean; oldCalc: boolean; tools: string[]; dressed: boolean; ai: AISettings; cal: CalSettings }
/** Whether this device is signed in to Google Calendar through TaskNotes. */
const GOOGLE = "base-desk-google-cal";
const DEFAULTS: Settings = { root: "Base", oldTasks: false, quiet: true, paper: true, oneTab: true, tabs: false, openOnStart: true, bar: true, leftBar: true, keyboard: true, home: [], marks: {}, inked: {}, older: {}, hidden: [], toolsOff: [], toolsOn: [], toolsOrder: [], strips: {}, stripRight: false, navOff: [], navOn: [], navOrder: [], seen: [], margins: [], sidePaper: { left: false, below: false, wide: 0.48, tall: 0.42 }, dress: 0, foot: true, grayPages: false, newPen: false, weekly: true, oldCalc: false,
  tools: ["notebook", "board", "record", "import", "web", "ai"], dressed: false, ai: AI_DEFAULTS, cal: { apple: null, links: [], remind: 0 } };

/** The settings as this device knew them last, for when data.json is reset or cut in half. */
const KNOWN = "base-desk-settings";
/** All settings, with the parts that are missing. */
const whole = (x: Record<string, any>): Settings => { const d = structuredClone(DEFAULTS) as any, s = { ...d, ...fit(x, d) }; for (const k of ["ai", "cal", "sidePaper"]) s[k] = { ...d[k], ...fit(s[k], d[k]) }; if (!s.root.trim() || s.root === "/") s.root = d.root; if (typeof s.chosen?.at !== "number" || typeof s.chosen.to !== "string") delete s.chosen; return s; };

const AI_NOTE = (root: string) => `# How an AI writes here

Everything is plain Markdown. Only add new files. Do not edit, move or delete anything else unless asked.

**From a chat or a talk, everything goes in one place:** \`${root}/Inbox/YYYY-MM-DD HHmm short title.md\`. It is sorted by hand later, so do not guess a project or make other folders.

\`\`\`
---
created: "2026-12-21T22:55"
by: "ai"
---

- One important idea, decision or fact on one line, in the words that were used
- [ ] Something to do 2026-12-24
\`\`\`

- Keep only what matters: ideas, decisions, numbers, names of things to look up, and things to do. Leave out small talk, explanations and anything that was dropped.
- Usually 3 to 10 lines. One idea on each line, clear without the chat.
- Mark what the AI suggested itself with "(AI)" at the end of the line.
- A to-do is a \`- [ ]\` line. Add a date only if one was said.
- A longer text that was asked for goes in \`${root}/Notes\`, with the same \`by\` line.
- Never touch files ending in \`.notebook.md\` or \`.excalidraw.md\`. They hold handwriting and drawings.
`;

const AROUND = ["#ffffff", "#161616"];
export default class BaseDesk extends Plugin {
  settings: Settings = DEFAULTS;
  engines!: Engines;
  store!: Store;
  recorder!: Recorder;
  shared!: Shared;
  history!: History;
  previews!: Previews;
  ai!: AI;
  dictionary!: Dictionary;
  translate!: Translate;
  select!: SelectBar;
  asker = new Asker(this);
  ear = new DeviceEar(this);
  cal!: Calendars;
  connect = new Connect(this);
  private webWin!: Web;
  private homeButton: HTMLElement | null = null;
  work!: Work;
  private waiting: { kind: "notebook" | "board"; to: TFile; until: number } | null = null;

  async onload() {
    (globalThis as any).bdPlainPaste = Platform.isIosApp;
    drawIcons();
    await this.begin();
    this.engines = new Engines(this.app);
    await this.engines.start(FINE);
    await this.engines.start(EXCAL);
    // Tasks stay in our folder; its own extra pages go beside them.
    const views = this.settings.root + "/Tasks/Views/", views5: Record<string, string> = {};
    for (const [k, f] of [["open-calendar-view", "mini-calendar-default"], ["open-kanban-view", "kanban-default"], ["open-tasks-view", "tasks-default"], ["open-advanced-calendar-view", "calendar-default"], ["open-agenda-view", "agenda-default"], ["relationships", "relationships"], ["pomodoro-stats-base", "pomodoro-stats"]]) views5[k] = views + f + ".base";
    await readTaskSettings(this.app); this.work = new Work(this);
    // TaskNotes only runs where it is still wanted: as the earlier tasks, or for its Google sign-in.
    if (await this.engines.wanted(TASKS) && (this.settings.oldTasks || this.app.loadLocalStorage(GOOGLE) !== "off")) await this.engines.start(TASKS, this.taskStart = { tasksFolder: this.settings.root + "/Tasks", archiveFolder: this.settings.root + "/Tasks/Archive", showReleaseNotesOnUpdate: false, enableMdbaseSpec: false, commandFileMapping: views5 }); else this.taskStart = { tasksFolder: this.settings.root + "/Tasks", archiveFolder: this.settings.root + "/Tasks/Archive", showReleaseNotesOnUpdate: false, enableMdbaseSpec: false, commandFileMapping: views5 };
    for (const id of [GIT, GSYNC]) if ((await this.engines.wanted(id)) || (id === GIT && (this.app as any).plugins.enabledPlugins?.has(GIT))) await this.engines.start(id);
    this.store = new Store(this.app, () => this.settings.root);
    this.cal = new Calendars(this);
    this.history = new History(this.app, this.store, this.deviceId());
    this.history.person = () => this.me; this.shared = new Shared(this, this.deviceId());
    const path = (p?: string) => this.app.vault.getFileByPath(p ?? "");
    this.store.hid = (p) => this.settings.hidden.some((d) => p === d || p.startsWith(d + "/"));
    this.store.older = (f) => { const own = Object.entries(this.settings.older).find(([, t]) => t === f.path)?.[0]; return own ? path(own) : null; };
    this.store.twinOf = (pdf) => path(this.settings.inked[pdf.path]) ?? path(this.settings.older[pdf.path]) ?? this.app.vault.getMarkdownFiles().find((f) => f.path.startsWith(this.store.keptDir() + "/") && /\.notebook\.md$/.test(f.path) && this.store.bookOf(f)?.path === pdf.path) ?? null;
    this.store.bookOf = (f) => {
      if (f.extension === "basepen") return this.newPen.bookOf(f);
      if (f.extension !== "md" || !/\.notebook\.md$/.test(f.path)) return null;
      const own = Object.entries(this.settings.inked).find(([, t]) => t === f.path)?.[0]; if (own && path(own)) return path(own);
      const old = this.store.older(f); if (old) return old;
      const l = /\[\[([^\]|#]+)/.exec(String(this.store.fm(f).book ?? ""))?.[1]; return l ? this.app.metadataCache.getFirstLinkpathDest(l, f.path) : null;
    };
    this.dictionary = new Dictionary(this.app, this);
    this.translate = new Translate(this);
    this.newPen = new NewPen(this);
    this.seek = new Seek(this); this.seek.changed = () => this.eachDesk((v) => v.readMore()); this.registerDomEvent(document, "pointerdown", (e) => { if (e.pointerType === "pen") this.seek.wrote(); }, { capture: true, passive: true }); this.registerDomEvent(document, "pointermove", (e) => { if (e.pointerType === "pen" && e.buttons) this.seek.wrote(); }, { capture: true, passive: true });
    this.column = new Column(this);
    this.keyboard = new Keyboard(this);
    this.webWin = new Web(this);
    this.work.begin(); this.register(() => this.work.end());
    this.addCommand({ id: "focus", name: "Focus timer", callback: () => this.work.focus() }); this.addCommand({ id: "all-tasks", name: "All tasks", callback: () => void this.openDesk().then(() => this.eachDesk((v) => v.go("tasks"))) });
    this.registerDomEvent(document, "visibilitychange", () => void awake.hold()); this.register(() => awake.end());
    this.register(() => { if (this.calc?.calculator?.isOpen) this.calc.toggleCalculator(); Win.closeAll(); this.sideBar?.remove(); });
    this.history.onChange = () => this.eachDesk((v) => v.historyChanged());
    this.previews = new Previews(this.app, this.engines);
    this.previews.twin = (f) => this.store.twinOf(f);
    this.ai = new AI(this.app, () => this.settings.ai);
    this.registerView(CHAT, (leaf) => new ChatView(leaf, this));
    this.select = new SelectBar(this);
    this.recorder = new Recorder(this, this.app, this.store, (f) => void this.openFile(f));
    this.registerView(VIEW, (leaf) => new DeskView(leaf, this));
    this.addRibbonIcon("layout-dashboard", "Open Desk", () => void this.openDesk());
    this.addCommand({ id: "open", name: "Open Desk", callback: () => void this.openDesk() });
    // obsidian://base-desk?text=… lets Shortcuts and Siri drop words in the Inbox. It can only add.
    this.registerObsidianProtocolHandler("base-desk", (q) => {
      const text = String(q.text ?? "").trim();
      if (text) void this.store.thought(text, null).then(() => new Notice("Kept in Inbox."), (e) => new Notice(`This could not be kept in Inbox: ${(e as Error).message}\n\n${text}`, 0)); else void this.openDesk().then(() => this.eachDesk((v) => v.memo()));
    });
    this.addCommand({ id: "ask", name: "Ask AI", callback: () => void this.openChat() });
    this.addCommand({ id: "dictionary", name: "Look up a word", callback: () => void this.dictionary.show(this.select.words()) });
    this.addCommand({ id: "translate", name: "Translate", callback: () => this.translate.show(this.select.words()) });
    this.addCommand({ id: "web", name: "Open the web", callback: () => this.web() });
    this.addCommand({ id: "tidy", name: "Close all other tabs", callback: () => this.tidy() });
    this.addSettingTab(new DeskSettings(this));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.look()));
    this.registerEvent(this.app.workspace.on("layout-change", () => { this.fillEmpty(); this.look(); }));
    const rooms = debounce(() => { for (const l of this.rootLeaves()) if (l.view instanceof MarkdownView) this.column.room(l.view); }, 250, true);
    this.registerEvent(this.app.workspace.on("resize", rooms)); this.registerEvent(this.app.workspace.on("editor-change", rooms));

    this.app.workspace.onLayoutReady(() => {
      const root = this.store.root(); if (root !== this.settings.root || this.owed) void this.set({ root }, false); // the folder that is there has other capitals
      window.setTimeout(() => daily(this, true), 60000); watch(this); void Promise.race([finish(this.app), sleep(10000)]).then(() => { if (!this.gone) twins(this); });
      // Registered late: at start-up Obsidian reports every old file as created.
      this.registerEvent(this.app.vault.on("create", (f) => { if (f instanceof TFile) { void this.arrived(f); void this.history.created(f); } }));
      this.registerEvent(this.app.vault.on("modify", (f) => { if (f instanceof TFile) void this.history.changed(f); }));
      this.registerEvent(this.app.vault.on("delete", (f) => { placeGone(this.app, f.path); void this.seek.moved(f.path); this.store.went(); })); this.register(stopGoingBack); this.registerInterval(window.setInterval(() => keepPlaces(this.app), 1000)); this.store.onBin = () => { if (!this.gone) this.eachDesk((v) => v.refresh()); };
      this.registerEvent(this.app.vault.on("rename", (f, from) => { if (f instanceof TFile) { placeMoved(this.app, from, f.path); void this.seek.moved(from, f.path); this.connect.moved(from, f.path); void this.history.moved(f, from); void this.followed(f.path, from); this.store.followed(f, from); } if (this.settings.hidden.includes(from)) void this.set({ hidden: this.settings.hidden.map((d) => d === from ? f.path : d) }, false); }));
      this.registerEvent(this.app.workspace.on("file-open", (f) => { if (f && this.store.kind(f)) { this.last = f.path; void this.history.say("opened", f); } }));
      // The metadata cache may still be filling just after start.
      window.setTimeout(() => this.registerInterval(this.cal.start()), 6000);
      this.registerEvent(this.app.metadataCache.on("changed", () => { this.work.touch(); this.cal.touch(); })); window.setTimeout(() => this.hush(), 3000);
      window.setTimeout(() => { if (!this.gone && this.engines.isOurs(TASKS)) this.app.saveLocalStorage(GOOGLE, this.cal.google.on ? "on" : "off"); }, 25000); this.registerEvent(this.app.vault.on("delete", (f) => { this.cal.touch(); lost(f); })); this.registerEvent(this.app.vault.on("rename", () => this.cal.touch()));
      window.setTimeout(() => void this.history.start().catch((e) => console.error("Base Desk: history", e)), 1500);
      this.registerDomEvent(document, "visibilitychange", () => { if (document.hidden) void this.history.flush(); else void this.history.load(); });
      this.registerEvent(this.app.workspace.on("quit", (tasks) => tasks.add(() => this.history.flush())));
      this.listenToPen();
      this.registerEvent((this.app.workspace as any).on("finenotes:api-ready", () => this.listenToPen()));
      void this.dress();
      this.look();
      if (this.settings.quiet) this.fold();
      if (this.settings.openOnStart) void this.openDesk();
      void this.aiNote();
      // Moving and renaming must never wait for a question about links. Set once; it can be changed back in Obsidian.
      const vault = this.app.vault as any; if (!this.app.loadLocalStorage("base-desk-links")) { this.app.saveLocalStorage("base-desk-links", "1"); if (!vault.getConfig?.("alwaysUpdateLinks")) vault.setConfig?.("alwaysUpdateLinks", true); }
      this.registerEvent(this.app.workspace.on("css-change", () => void this.followLook().catch(() => {})));
      tips(this);
      // Bookmarks and hidden folders from the other devices.
      const others = debounce(() => void this.shared.load(), 1500, true), heard = (f: { path: string }) => { if (this.shared.isOurs(f.path)) others(); };
      window.setTimeout(() => void this.shared.load(), 5000); this.registerEvent(this.app.vault.on("create", heard)); this.registerEvent(this.app.vault.on("modify", heard)); this.register(() => this.shared.stop());
      this.registerDomEvent(document, "visibilitychange", () => { if (document.hidden) this.shared.note(0); else others(); });
      this.registerInterval(window.setInterval(() => this.shared.note(0), 120000)); // where you are reading
      window.setTimeout(() => { if (!this.gone) void offer(this).catch((e) => console.error("Base Desk: drafts", e)); }, 4000);
      for (const ms of [6000, 100000]) window.setTimeout(() => { if (!this.gone) void rescue(this).catch((e) => console.error("Base Desk: rescue", e)); }, ms);
      this.registerEvent((this.app.workspace as any).on("base-desk:signed-out", () => { const n = new Notice("Google signed this device out, so nothing is synced. ", 0); n.messageEl.createEl("button", { cls: "bd-notice-button", text: "Put it right" }).onclick = () => { n.hide(); new SyncSheet(this).open(); }; }));
      window.setTimeout(() => void look(this), 20000); this.registerDomEvent(document, "visibilitychange", () => { if (!document.hidden) void look(this); });
      // Books that arrive by sync are tied to their notes at once, so no book stands on the shelf twice.
      let pairing = 0; const pair = (f: { path: string }) => { if (!/\.(pdf|notebook\.md)$/i.test(f.path) || this.store.kept(f.path)) return; window.clearTimeout(pairing); pairing = window.setTimeout(() => void this.pairOlder().catch((e) => console.error("Base Desk: books and notes", e)), 2000); };
      this.registerEvent(this.app.vault.on("create", pair)); this.registerEvent(this.app.vault.on("rename", pair)); this.register(() => window.clearTimeout(pairing));
      window.setTimeout(() => void this.tuckIn().then(() => this.pairOlder()).then(() => this.putAside()).then(() => this.dropOld()).catch((e) => console.error("Base Desk: writing on PDFs", e)), 4000);
    });
    this.register(() => {
      document.body.removeClasses([...document.body.classList].filter((c) => c.startsWith("bd-")));
      this.homeButton?.remove();
      this.gone = true;
      void this.recorder.stop();
      void this.history.flush();
      this.previews.stop();
      this.engines.stop();
    });
  }

  // ---- small helpers the screens share ----

  private last = "";
  private penOn: unknown = null;
  private deviceId() {
    let id = this.app.loadLocalStorage("base-desk-device") as string | null;
    if (!id) this.app.saveLocalStorage("base-desk-device", (id = Math.random().toString(36).slice(2, 8)));
    return id;
  }
  /** Kept per device, because a shared vault shares its settings too. */
  get me() { return String(this.app.loadLocalStorage("base-desk-name") ?? ""); }
  setMe(n: string) { this.app.saveLocalStorage("base-desk-name", n.trim() || null); this.eachDesk((v) => v.refresh()); }
  eachDesk(w: (v: DeskView) => void) { for (const l of this.app.workspace.getLeavesOfType(VIEW)) if (l.view instanceof DeskView) w(l.view); }
  lastFile() { return this.app.workspace.getActiveFile() ?? this.app.vault.getFileByPath(this.last); }

  private listenToPen() {
    const api = this.engines.get(FINE)?.api;
    if (!api || api === this.penOn) return;
    this.penOn = api;
    this.register(api.on("stroke-saved", (e: { notebook: string; page: number }) => { const f = this.app.vault.getFileByPath(e.notebook); this.history.pen((f && this.store.bookOf(f)?.path) || e.notebook, e.page); }));
  }
  /** The page a notebook is open at, or was last. */
  pageOf(f: TFile): number {
    for (const l of this.rootLeaves()) if (this.pathOf(l) === f.path) { if (f.extension === "basepen") return (l.view as any).pageNow ?? 1; const n = (l.view as any).surface?.currentPage; if (typeof n === "number") return n + 1; }
    return 1;
  }

  /** Once: give the built-in FineNotes the same line look, with its tools down the left. */
  private async dress() {
    const fine = this.engines.get(FINE);
    if (!fine) return;
    try {
      if (!this.settings.dressed && this.engines.isOurs(FINE)) await this.dressFine();
      if (this.settings.dress < 4) await this.dressColumn();
      // How the pen writes, its gestures and pressure are the person's own FineNotes settings. They are never changed here.
    } catch (e) { console.warn("Base Desk: FineNotes kept its own look", e); return; }
    await this.followLook().catch((e) => console.warn("Base Desk: colour around the pages", e));
    await this.set({ dressed: true, dress: 5 });
  }
  async dressFine() {
    const fine = this.engines.get(FINE);
    await fine?.setLook?.("brutalist", "obsidian", false);
    fine?.setBarDock?.("left");
    const f = fine?.settings;
    if (!f) return;
    for (const v of Object.values(f) as any[]) if (v?.coverColor === "navy") v.coverColor = "charcoal";
    await fine.saveSettings?.();
  }
  /** The colour around the pages goes along with light and dark. A colour the person chose in FineNotes stays. */
  private async followLook() {
    const fine = this.engines.get(FINE), now = AROUND[document.body.hasClass("theme-dark") ? 1 : 0], f = fine?.settings;
    if (!f || f.desk !== "custom" || f.deskColor === now || !AROUND.includes(f.deskColor)) return;
    f.deskColor = now; await fine.applyPageAppearance?.(); await fine.saveSettings?.();
  }
  /** The one column on the left, and white around the pages. Once only: what is changed later in FineNotes stays. */
  async dressColumn() {
    const fine = this.engines.get(FINE);
    if (!fine) return;
    fine.setBarDock?.("left");
    fine.settings.desk = "custom"; fine.settings.deskColor = AROUND[document.body.hasClass("theme-dark") ? 1 : 0];
    await fine.applyPageAppearance?.();
    await fine.saveSettings?.();
  }

  /** Projects, meetings and tasks have their own screens; the rest open as files. */
  async open(f: TFile) {
    const k = this.store.kind(f);
    if (k === "task") { new TaskSheet(this, f).open(); return; }
    if (k === "project" || k === "meeting") { await this.openDesk(); this.eachDesk((v) => v.go(k === "project" ? "projects" : "meetings", f.path)); return; }
    await this.openFile(f);
  }

  async trash(files: TFile[]) {
    const names = files.map((f) => this.store.name(f)), at = files.map((f) => f.path), before = new Set((await this.store.trashed()).map((t) => t.dir));
    for (const f of files) { await this.history.say("removed", f); await this.store.trash(f); }
    // What these became in Trash: something else may go there before Undo is pressed.
    const made = (await this.store.trashed()).filter((t) => !before.has(t.dir) && t.paths.some((p) => at.includes(p)));
    const n = new Notice(files.length === 1 ? `"${names[0]}" is in Trash. ` : `${files.length} things are in Trash. `, 7000);
    n.messageEl.createEl("button", { cls: "bd-notice-button", text: "Undo" }).onclick = () => {
      n.hide();
      void (async () => { for (const t of made) await this.putBack(t); })().catch((e) => new Notice((e as Error).message));
    };
    this.eachDesk((v) => v.refresh());
  }
  async putBack(t: { dir: string; path: string; paths: string[]; folder?: boolean }) {
    const path = await this.store.restore(t);
    if (t.folder) return;
    for (let i = 0; i < 30 && !this.app.vault.getFileByPath(path); i++) await sleep(100);
    const f = this.app.vault.getFileByPath(path);
    if (f) { for (let i = 0; i < 20 && f.extension === "md" && !this.app.metadataCache.getFileCache(f); i++) await sleep(50); await this.history.say("restored", f); }
  }

  async acceptTasks(text: string, project: TFile | null, from: TFile | null) {
    const rows = [...text.matchAll(/^\s*[-*]\s+(?:\[ \]|☐)\s+(.*\S)/gm)].map((m) => m[1]);
    if (!rows.length) { new Notice("There are no checkboxes in that."); return; }
    new AcceptTasks(this.app, rows, async (keep, steps) => {
      for (const [i, r] of keep) {
        const day = r.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] ?? null;
        await steps.once("task " + i, r, () => this.store.task(r.replace(/\s*\(?\b\d{4}-\d\d-\d\d\b\)?/, ""), day, project, from ? { from } : {}));
      }
      if (keep.length) new Notice(keep.length === 1 ? "Added 1 task." : `Added ${keep.length} tasks.`);
    }).open();
  }

  // ---- small windows over the page: AI, translate, web, dictionary ----

  private chatWin: { win: Win; view: ChatView } | null = null;
  /** The chat as a small window, or its page if it is open as one. */
  async openChat(): Promise<ChatView> {
    const leaf = this.app.workspace.getLeavesOfType(CHAT)[0];
    if (leaf) { await this.show(leaf); if (leaf.view instanceof ChatView) return leaf.view; }
    if (this.chatWin) { this.chatWin.win.show(); return this.chatWin.view; }
    return this.chatWindow();
  }
  private chatWindow(from?: ChatView) {
    // The view is made without a tab of its own, so it can live in the window.
    const view = new ChatView(new (WorkspaceLeaf as any)(this.app) as WorkspaceLeaf, this);
    view.small = true;
    if (from) view.take(from);
    const win = new Win(this.app, { key: "chat", title: "Ask AI", w: 420, h: 560, onClose: () => { this.chatWin = null; view.unload(); void view.onClose(); },
      buttons: [{ icon: "panels-top-left", label: "Open as a page", run: () => void this.chatAsPage(view) }] });
    win.body.appendChild(view.containerEl);
    this.chatWin = { win, view };
    view.load(); void view.onOpen();
    return view;
  }
  closeChat(v: ChatView) { if (v.small) this.chatWin?.win.close(); else v.leaf.detach(); }
  /** Move the chat between its window and a tab. It keeps what was said. */
  async chatAsPage(v: ChatView) {
    if (!v.small) { const w = this.chatWindow(v); v.leaf.detach(); w.draw(); return; }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: CHAT, active: true });
    if (leaf.view instanceof ChatView) { leaf.view.take(v); leaf.view.draw(); }
    this.chatWin?.win.close();
    await this.show(leaf);
  }
  pickModel(done: () => void = () => {}) {
    const s = this.settings.ai;
    this.ai.list().then((list) => {
      if (!list.length) throw new Error("The provider sent no models.");
      new PickText(this, list, "Which model?", (v) => { s.models[s.provider] = v; void this.set({}).then(done); }).open();
    }).catch((e) => new Notice((e as Error).message, 8000));
  }
  web(url = "") { this.webWin.show(url); }
  /** The same page in a full tab. Computers only: Obsidian's Web viewer does not run on tablets. */
  webPage(url: string) {
    const all = (this.app as any).internalPlugins, core = all?.plugins?.webviewer;
    if (Platform.isMobile || !core) { window.open(url); return; }
    void (async () => {
      if (!all.getEnabledPluginById?.("webviewer")) await core.enable(true);
      const leaf = this.rootLeaves().find((l) => l.view.getViewType() === "webviewer") ?? this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: "webviewer", active: true, state: { url, navigate: true } });
      await this.show(leaf);
    })();
  }
  /** Put words at the end of a note of your choice. */
  addToNote(text: string, source = "") {
    const files = this.app.vault.getMarkdownFiles().filter((f) => !this.store.hid(f.path) && ["note", "thought", "project", "meeting"].includes(this.store.kind(f) ?? "")).sort((a, b) => b.stat.mtime - a.stat.mtime);
    if (!files.length) { new Notice("There are no notes yet."); return; }
    new PickFile(this, files, "Add to which note?", (f) => void this.store.change(f, (t) => t.replace(/\s*$/, "\n\n") + text.trim() + (source ? "\n\n" + source : "") + "\n").then(() => new Notice(`Added to ${this.store.name(f)}.`), (e: Error) => new Notice(`Not added: ${e.message}`, 9000))).open();
  }
  search(q: string) { this.web("https://www.google.com/search?q=" + encodeURIComponent(q)); }
  /** @param part a tab of our own settings */
  openSettings(id = "base-desk") { const s = (this.app as any).setting; s?.open(); s?.openTabById?.(id); }

  /** Everything both engines can do from outside a page, in one list. */
  tools(): Tool[] {
    const cmd = (this.app as any).commands.commands;
    const desk = (w: (v: DeskView) => void) => () => void this.openDesk().then(() => this.eachDesk(w));
    const out: Tool[] = [
      { id: "notebook", name: "Notebook", icon: "notebook-pen", group: "Make", run: () => this.make("notebook", null) },
      { id: "board", name: "Drawing", icon: "shapes", group: "Make", run: () => this.make("board", null) },
      { id: "note", name: "Text note", icon: "file-text", group: "Make", run: desk((v) => v.askNote(null)) },
      { id: "memo", name: "Memo", icon: "feather", group: "Make", run: desk((v) => v.memo()) },
      { id: "ink", name: "Write by hand", icon: "pen-line", group: "Make", run: desk((v) => v.inkThought(null)) },
      { id: "record", name: "Record", icon: "mic", group: "Make", run: desk((v) => v.askMeeting(null)) }, { id: "recordings", name: "Recordings", icon: "audio-lines", group: "Look things up", run: () => new RecordingsSheet(this).open() },
      { id: "import", name: "Import", icon: "download", group: "Make", run: desk((v) => v.importFiles(null)) },
      { id: "ai", name: "Ask AI", icon: "message-circle", group: "Look things up", run: () => void this.openChat() },
      { id: "web", name: "Web", icon: "globe", group: "Look things up", run: () => this.web() },
      { id: "translate", name: "Translate", icon: "languages", group: "Look things up", run: () => this.translate.show() },
      { id: "dictionary", name: "Dictionary", icon: "book-a", group: "Look things up", run: () => void this.dictionary.show("") },
      { id: "sticky", name: "Sticky note", icon: "sticky-note", group: "Make", run: () => this.sticky() },
      { id: "calculator", name: "Calculator", icon: "calculator", group: "Look things up", run: () => this.calculator() },
      { id: "search", name: "Search", icon: "search", group: "Look things up", run: () => this.command("global-search:open", "Search is off in Core plugins.") },
    ];
    const add = (id: string, name: string, icon: string, group: string) => { if (cmd[id]) out.push({ id, name, icon, group, run: () => this.command(id, "") }); };
    for (const [c, n, i] of [["create-notebook-from-pdf", "Notebook from PDF", "file-input"], ["scan", "Scan paper", "scan-line"], ["create-text-note", "Note with ink", "file-pen"],
      ["paper", "Paper designs", "layout-template"], ["template-gallery", "Template gallery", "layout-grid"], ["open-library", "Notebook library", "library-big"],
      ["learn-handwriting", "Learn my writing", "graduation-cap"], ["generate-ai", "Make a picture", "image-plus"], ["show-tips", "Tips", "lightbulb"]]) add("finenotes:" + c, n, i, "Notebooks");
    for (const [c, n, i] of [["excalidraw-open", "Open a drawing", "folder-open"], ["convert-to-excalidraw", "Note to drawing", "replace"], ["import-svg", "Import SVG", "file-image"], ["insert-lucide-icon", "Insert icon", "smile"],
      ["visual-resources", "Shape libraries", "library"], ["scriptengine-store", "Drawing scripts", "wand-sparkles"], ["thinking-frameworks-new-drawing", "Thinking frameworks", "network"]]) add(EXCAL + ":" + c, n, i, "Drawing");
    const own = (id: string, name: string, icon: string, run: () => void) => out.push({ id, name, icon, group: "Tasks", run }), choose = (hint: string, act: (f: TFile) => void) => { const all = this.store.tasks().filter((t) => !t.done && t.line === null).map((t) => t.file); if (all.length) new Pick(this.app, all, (f) => this.store.name(f), hint, act).open(); else new Notice("No open tasks."); };
    own("task-new", "New task", "circle-plus", () => new Ask(this.app, "New task", "What is it?", "Make", async (n) => { const f = await this.store.task(n, today(), null); return async () => { await sleep(300); new TaskSheet(this, f).open(); }; }).open());
    own("all-tasks", "All tasks", "list-checks", desk((v) => v.go("tasks"))); own("focus", "Focus timer", "timer", () => this.work.focus()); own("time-log", "Time log", "chart-no-axes-column", () => new TimeSheet(this).open());
    own("track", "Track time", "play", () => choose("Start the timer on which task?", (f) => void this.work.start(f).then(() => new Notice("Timer started.")))); if (this.work.running().length) own("track-stop", "Stop the timer", "square", () => { for (const t of this.work.running()) void this.work.stop(t.file).then(() => new Notice("Timer stopped.")); });
    own("overdue", "Move overdue to today", "calendar-arrow-down", () => void this.work.overdue()); own("tasks-ics", "All tasks to a calendar file", "calendar-plus", () => void this.work.export().catch((e: Error) => new Notice(e.message)));
    if (this.oldTasks) for (const [c, n, i] of [["open-today", "Today's tasks", "calendar-check"], ["open-agenda-view", "Agenda", "list"], ["open-advanced-calendar-view", "Task calendar", "calendar-range"], ["open-kanban-view", "All tasks as a board", "columns-3"],
      ["create-new-task", "Task with all details", "circle-plus"], ["open-pomodoro-view", "Pomodoro", "timer"], ["open-pomodoro-stats", "Pomodoro log", "chart-no-axes-column"], ["start-time-tracking-with-selector", "Track time", "play"], ["stop-active-time-tracking", "Stop the timer", "square"], ["edit-time-entries", "Time entries", "clock"],
      ["rollover-overdue-scheduled-tasks", "Move overdue to today", "calendar-arrow-down"], ["export-all-tasks-ics", "All tasks to calendar file", "calendar-plus"]]) add(TASKS + ":" + c, n, i, "TaskNotes");
    if (this.engines.get(GSYNC)) for (const [c, n, i] of [["sync-now", "Sync now", "refresh-cw"], ["show-sync-progress", "Sync progress", "loader"], ["show-last-sync-report", "Last sync", "file-clock"]]) add(GSYNC + ":" + c, n, i, "Google Drive");
    if (this.engines.get(GSYNC)) out.push({ id: "sync-check", name: "Check sync", icon: "list-checks", group: "Google Drive", run: () => new SyncSheet(this).open() });
    out.push({ id: "device", name: "Set up another device", icon: "copy-plus", group: "Google Drive", run: () => new SetupSheet(this).open() });
    if (!this.engines.get(GSYNC)) out.push({ id: "gsync-on", name: "Set up Drive sync", icon: "refresh-cw", group: "Google Drive", run: () => this.openSettings() });
    if (this.engines.get(GIT)) for (const [c, n, i] of [["push", "Commit and sync", "git-commit-horizontal"], ["pull", "Pull", "arrow-down-to-line"], ["commit-smart-specified-message", "Commit with a message", "message-square-text"], ["open-git-view", "Changed files", "git-compare"], ["open-history-view", "Git history", "history"], ["open-diff-view", "What changed here", "diff"],
      ["switch-branch", "Switch branch", "git-branch"], ["clone-repo", "Clone a repository", "copy-plus"], ["init-repo", "Start a repository", "folder-git-2"]]) add(GIT + ":" + c, n, i, "Git");
    else out.push({ id: "git-on", name: "Set up Git", icon: "git-branch", group: "Git", run: () => this.openSettings() });
    add("canvas:new-file", "Canvas", "layout-dashboard", "Obsidian");
    out.push({ id: "plan", name: "Project from a plan", icon: "list-tree", group: "Make", run: desk((v) => v.askPlan()) },
      { id: "related", name: "Related pages", icon: "bd-related", group: "Look things up", run: () => { const f = this.app.workspace.getActiveFile(); if (f && this.connect.fits(f)) void openRelated(this, f); else new Notice("Open a page first."); } },
      { id: "vocabulary", name: "Vocabulary", icon: "book-plus", group: "Look things up", run: () => void openVocabulary(this) },
      { id: "compare", name: "Compare two files", icon: "columns-2", group: "Look things up", run: () => new CompareSheet(this).open() },
      { id: "backup", name: "Backup", icon: "lock", group: "Keep safe", run: () => new BackupSheet(this).open() }, { id: "update", name: "Update Base Desk", icon: "download", group: "Keep safe", run: () => new UpdateSheet(this).open() }, { id: "storage", name: "Storage and clean-up", icon: "hard-drive", group: "Keep safe", run: () => new StorageSheet(this).open() });
    out.push({ id: "commands", name: "Every command", icon: "list", group: "Obsidian", run: () => new PickCommand(this).open() });
    out.push({ id: "files", name: "Files", icon: "folder-tree", group: "Obsidian", run: () => this.app.workspace.leftSplit.toggle() },
      { id: "links", name: "Links", icon: "link", group: "Obsidian", run: () => this.app.workspace.rightSplit.toggle() });
    return out;
  }

  private async aiNote() {
    const path = normalizePath(this.settings.root + "/How AI writes here.md");
    try {
      if (await this.app.vault.adapter.exists(path)) return;
      await this.store.folder(this.settings.root);
      await this.app.vault.create(path, AI_NOTE(this.settings.root));
    } catch (e) { console.warn("Base Desk: AI note not written", e); }
  }

  /** A floating note. Inside a notebook the page's own sticky note is used instead. */
  sticky(from: TFile | null = this.app.workspace.getActiveFile()) { new Sticky(this).show(from); }
  /** What TaskNotes knows about a task: repeats, reminders, time spent. */
  private async noted<T>(f: TFile, act: (tn: any, info: any) => Promise<T> | T): Promise<T | undefined> {
    const tn = this.engines.get(TASKS) as any; try { tn?.cacheManager?.pendingTaskInfoByPath?.delete(f.path); /* the file is right, not its memory of it */ } catch { /* another version */ }
    const info = await tn?.cacheManager?.getTaskInfo?.(f.path);
    if (!info) { new Notice(tn ? "This task is not ready yet. Try again in a moment." : "Turn on Tasks in Settings, Base Desk."); return; }
    return act(tn, info);
  }
  /** A repeating task is finished for one day; the next day is set by TaskNotes. */
  finishDay(f: TFile): Promise<unknown> { return this.oldTasks ? this.noted(f, (tn, i) => tn.toggleRecurringTaskComplete(i)) : this.work.finish(f); }
  /** TaskNotes in charge: chosen in Settings, or installed as a plugin of its own. */
  get oldTasks() { return !!this.engines.get(TASKS) && (this.settings.oldTasks || !this.engines.isOurs(TASKS)); }
  get device() { return this.deviceId(); }
  private taskStart: Record<string, unknown> = {};
  async taskNotes(on: boolean) { if (on && !this.engines.get(TASKS)) { this.app.saveLocalStorage("base-desk-engine-" + TASKS, "on"); await this.engines.start(TASKS, this.taskStart); } else if (!on && this.engines.isOurs(TASKS) && !this.cal.google.on) { await this.engines.turn(TASKS, false); this.app.saveLocalStorage("base-desk-engine-" + TASKS, null); await readTaskSettings(this.app); } if (!this.settings.oldTasks) this.hush(); }
  /** While it only signs in to Google, it must not remind as well. */
  private hush() { if (this.engines.isOurs(TASKS) && !this.settings.oldTasks) try { (this.engines.get(TASKS) as any)?.notificationService?.destroy?.(); } catch { /* nothing to quieten */ } }
  taskDetails(f: TFile) { return this.noted(f, (tn, i) => tn.openTaskEditModal(i)); }
  /** Pomodoro, with this task already chosen. */
  focus(f: TFile) { if (!this.oldTasks) { this.work.focus(f); return; } return this.noted(f, async (tn, i) => { this.command("tasknotes:open-pomodoro-view", ""); await tn.pomodoroService?.startPomodoro?.(i); }); }
  timer(f: TFile): Promise<unknown> {
    if (!this.oldTasks) return this.work.timer(f);
    return this.noted(f, async (tn, i) => { const on = (i.timeEntries ?? []).some((e: any) => e.startTime && !e.endTime); await (on ? tn.stopTimeTracking(i) : tn.startTimeTracking(i)); new Notice(on ? "Timer stopped." : "Timer started."); });
  }
  /** A page and a task belong together; the task keeps the link. */
  linkToTask(note: TFile) {
    const open = this.store.tasks().filter((t) => t.line === null && !t.done), by = new Map(open.map((t) => [t.file.path, t]));
    if (!open.length) { new Notice("There are no open tasks yet."); return; }
    new Pick(this.app, open.map((t) => t.file), (f) => { const t = by.get(f.path)!, p = t.project ? this.app.vault.getFileByPath(t.project) : null; return t.title + (p ? "  ·  " + this.store.name(p) : ""); }, "Which task?",
      (f) => void this.store.linkNote(f, note).then(() => new Notice(`Linked to "${by.get(f.path)!.title}".`))).open();
  }
  /** Make a task about this page. */
  taskFor(note: TFile) { new Ask(this.app, "New task about this page", "What needs doing?", "Add", (n) => this.store.task(n, null, this.store.homeOf(note), { from: note }).then(() => { new Notice("Added, with a link to this page."); }), "", false, { at: note }).open(); }
  keyboard!: Keyboard;
  private calc: any = null;
  /** Our calculator, over whatever page is open. The earlier one stays for who wants it. */
  calculator() {
    if (!this.settings.oldCalc) { Sums.toggle(this); return; }
    const view = this.app.workspace.getMostRecentLeaf()?.view, fine = this.engines.get(FINE) as any;
    if (!view) return;
    if (view.getViewType() === "goodobsidian-view") { (view as any).toggleCalculator(); this.clear(view.containerEl); return; }
    if (this.calc?.calculator?.isOpen) { this.calc.toggleCalculator(); return; }
    try {
      // The calculator needs a page to float over and a place for its answer; a notebook that is never shown lends the rest.
      const book = (this.app as any).viewRegistry.viewByType["goodobsidian-view"](view.leaf);
      const put = (text: string) => {
        if (view instanceof PenView && view.box.isConnected) { view.things.words(view.pageNow - 1, text); return true; }
        const note = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (note?.getMode() === "source") note.editor.replaceSelection(text); else void navigator.clipboard.writeText(text).then(() => new Notice("Copied. Paste it where you like."));
        return true;
      };
      const own = (value: unknown) => ({ value, writable: true, configurable: true });
      this.calc = Object.create(Object.getPrototypeOf(book), {
        contentEl: own(view.containerEl), calculator: own(null), graphWindow: own(null), file: own(null), plugin: own(fine), settings: own(fine.settings), app: own(this.app),
        insertCalculation: own(put), insertGraph: own((...given: unknown[]) => { if (view instanceof PenView && view.box.isConnected && view.things.plotted(given)) return true; new Notice("Graphs go into a notebook. Open one, then insert it there."); return false; }),
      });
      this.calc.toggleCalculator();
      this.clear(view.containerEl);
    } catch (e) { console.error(e); new Notice("The calculator could not open. Look in Settings, Base Desk, Notebooks."); }
  }

  /** Moves the calculator off the tool column. */
  private clear(host: HTMLElement) {
    const win = document.querySelector<HTMLElement>(".goodobsidian-calc-window"), tools = (host.querySelector(".bd-tools, .bd-rail") ?? document.querySelector(".mod-root .bd-tools"))?.getBoundingClientRect(); if (!win || !tools) return;
    const left = win.getBoundingClientRect().left; if (left < tools.right && window.innerWidth > 600) win.style.left = parseFloat(win.style.left || "0") + tools.right + 10 - left + "px";
  }

  // ---- the settings, which another device may change too ----

  /** data.json as it was last read or written here. */
  private disk?: string; private owed = false; private turns?: Promise<unknown>;
  private turn<T>(go: () => Promise<T>): Promise<T> { const p = (this.turns ?? Promise.resolve()).then(go); this.turns = p.catch(() => {}); return p; }
  /** data.json. cut: it is there, but not whole; the sync may still be writing it, so it gets a moment. */
  private async stored(): Promise<{ all: Record<string, any> | null; cut?: string }> {
    const fs = this.app.vault.adapter, at = (this.manifest?.dir ?? this.app.vault.configDir + "/plugins/base-desk") + "/data.json"; let cut = "";
    for (let n = 0; n < 2; n++) { if (n) await sleep(500); try { if (!(await fs.exists(at))) return { all: null }; cut = await fs.read(at); } catch { continue; } const all = said(cut); if (all) return { all }; } return { all: null, cut };
  }
  /** The settings to write. One that is as it comes with the Desk, and that no file named so far, is left out: a new device that could not read data.json must not tell the others that everything is reset. */
  private told(): Record<string, any> {
    const s = this.settings as any, had = JSON.parse(this.disk ?? "null") ?? s, keep = (x: any, h: any, d: any) => Object.fromEntries(Object.entries(x).filter(([k, v]) => (h && typeof h === "object" && k in h) || JSON.stringify(v) !== JSON.stringify(d[k])));
    const out = keep(s, had, DEFAULTS); for (const k of ["ai", "cal", "sidePaper"]) if (k in out) out[k] = keep(s[k], had[k], (DEFAULTS as any)[k]); return out;
  }
  private known() { try { this.app.saveLocalStorage(KNOWN, this.told()); } catch { /* full: data.json has it */ } }
  /** At the start. Settings that are reset, older or damaged do not move the folder: what this device knew counts then. */
  private async begin() {
    const { all, cut } = await this.stored(), k = this.app.loadLocalStorage(KNOWN), had = k && typeof k === "object" && !Array.isArray(k) ? whole(k) : null;
    const s = (this.settings = whole(all ?? (cut !== undefined ? had : null) ?? {})); this.disk = JSON.stringify(all ?? (had ? k : cut !== undefined ? {} : s));
    if (had) { const from = s.root; if (newer(s, had, DEFAULTS.root) && !newer(had, s, DEFAULTS.root)) { s.root = had.root; if (had.chosen) s.chosen = had.chosen; else delete s.chosen; this.stays(from); } else if (s.root.toLowerCase() !== had.root.toLowerCase()) this.moved(); s.inked = { ...had.inked, ...s.inked }; s.older = { ...had.older, ...s.older }; this.owed = !all || from !== s.root; }
    else if (!all || (s.root === DEFAULTS.root && !s.chosen && !(await this.app.vault.adapter.exists(s.root)))) { const r = all ? "" : /^\s*\{\s*"root"\s*:\s*("(?:[^"\\]|\\.)+")/.exec(cut ?? "")?.[1], to = r ? JSON.parse(r) as string : await this.found(); if (to && to !== s.root) { s.root = to; this.moved(); } }
    this.known();
  }
  /** Nothing says which folder was chosen: the only one with our note in it. */
  private async found() { const fs = this.app.vault.adapter, l: string[] = []; try { for (const d of (await fs.list("/")).folders) if (await fs.exists(d + "/How AI writes here.md")) l.push(d); } catch { return ""; } return l.length === 1 ? l[0] : ""; }
  private moved() { new Notice(`Base Desk now uses the folder "${this.settings.root}".`, 9000); }
  private stays(not: string) { new Notice(`The settings now name the folder "${not}", as if they were reset. Base Desk still uses "${this.settings.root}".`, 9000); }
  /** Takes over what another device wrote in data.json. What was changed here since then stays. Bookmarks and hidden folders come through Shared alone. */
  private async take(mine = false): Promise<"" | "new" | "folder"> {
    const { all } = await this.stored(), text = JSON.stringify(all); if (!all || text === this.disk) return "";
    const s = this.settings as any, base = JSON.parse(this.disk ?? JSON.stringify(s)), t = fit(all, DEFAULTS) as any, there = whole("root" in all ? all : { ...all, root: s.root, chosen: s.chosen }), from = s.root; this.disk = text;
    for (const k of Object.keys(t)) {
      if (["root", "chosen", "marks", "margins", "hidden"].includes(k)) continue; const like = (DEFAULTS as any)[k], came = ["ai", "cal", "sidePaper"].includes(k) ? fit(t[k], like) : t[k], was = like && typeof like === "object" && !Array.isArray(like) ? { ...like, ...base[k] } : base[k] ?? like, now = k === "strips" && JSON.stringify(s[k]) === JSON.stringify(was) ? came : mix(was, s[k], came); if (now === s[k]) continue;
      if (["ai", "sidePaper"].includes(k)) Object.assign(s[k], now); else s[k] = now; // the screens hold on to these two
    }
    if (newer(s, there, DEFAULTS.root)) { s.root = there.root; if (there.chosen) s.chosen = there.chosen; else delete s.chosen; this.moved(); return "folder"; }
    if (from.toLowerCase() === there.root.toLowerCase()) { if (there.chosen && there.chosen.to === there.root && !(s.chosen?.at >= there.chosen.at)) s.chosen = { ...there.chosen, to: s.root }; } else { this.owed = true; if (!mine) this.stays(there.root); }
    if (!("root" in all)) { const o = this.told(); if (Object.keys(o).some((k) => !(k in all))) this.owed = true; } // from a new device that knew nothing: the file gets the rest again
    return "new";
  }
  /** Writes them. This device remembers them first: writing can fail. */
  private async put() { this.known(); const out = this.told(), now = JSON.stringify(out); await this.saveData(out); this.disk = now; this.owed = false; }
  private folder() { void this.shared?.load(); void this.history?.load(); }
  /** Obsidian calls this when a sync or another program changed data.json. */
  async onExternalSettingsChange() {
    const came = await this.turn(async () => { const c = await this.take(); if (c && this.owed) await this.put(); else if (c) this.known(); return c; }); if (!came || this.gone) return;
    if (came === "folder") this.folder(); this.column?.again(); void this.keyboard?.refresh(); this.look(); this.eachDesk((v) => v.refresh());
  }
  async set(change: Partial<Settings>, draw = true) {
    const s = this.settings, to = change.root, had = s.chosen; this.disk ??= JSON.stringify(s);
    if (to !== undefined && to !== s.root) { if (to.toLowerCase() !== s.root.toLowerCase()) change = { ...change, chosen: { to, at: Math.max(Date.now(), (had?.at ?? 0) + 1) } }; else if (had) change = { ...change, chosen: { to, at: had.at } }; }
    Object.assign(s, change); if (change.marks || change.margins || change.hidden) this.shared?.note(); this.known();
    const came = await this.turn(async () => { const c = await this.take(to !== undefined); await this.put(); return c; });
    if (came === "folder" || (to !== undefined && to !== "" && change.chosen)) this.folder(); if (came) { this.column?.again(); draw = true; }
    if (!draw) return;
    if (change.quiet) this.fold();
    this.look();
    this.eachDesk((v) => v.refresh());
  }

  private fold() {
    // On an iPad a panel can be pinned, and a pinned one ignores collapse().
    for (const d of [this.app.workspace.leftSplit, this.app.workspace.rightSplit] as any[]) { if (d?.isPinned) d.setPinned?.(false); d?.collapse(); }
  }

  column!: Column; newPen!: NewPen; seek!: Seek;
  goToPage(at: number, of: number, go: (n: number) => void) { new GoTo(this, { at, of, go }, []).open(); }
  fileMenu(v: View, f: TFile) { const m = new Menu(), at = v.containerEl.getBoundingClientRect(); fileOptions(this, m, v, f, v.leaf); m.showAtPosition({ x: at.left + 60, y: at.top + 60 }); }
  private sideBar: HTMLElement | null = null;
  /** The Desk's left bar, beside typed pages, PDFs and the web. */
  private side() {
    const now = this.app.workspace.getMostRecentLeaf()?.view, type = now?.getViewType() ?? "empty";
    const draws = !!now?.containerEl.querySelector(".goodobsidian-view, .excalidraw") || /notebook|goodobsidian|excalidraw|finenotes|base-desk-pen/i.test(type);
    const desk = this.app.workspace.getLeavesOfType(VIEW).map((l) => l.view).find((v): v is DeskView => v instanceof DeskView);
    this.column?.sync();
    // Notebooks, PDFs and typed notes have the column of tools instead.
    const want = this.settings.leftBar && !Column.kind(now) && !Platform.isPhone && type !== VIEW && !draws && !!desk;
    this.sideBar?.remove(); this.sideBar = null;
    if (!want) return;
    this.sideBar = createDiv({ cls: "bd bd-side" });
    const ws = this.app.workspace as any;
    ws.containerEl.insertBefore(this.sideBar, ws.rootSplit.containerEl);
    desk!.rail(this.sideBar, true);
  }

  /** Downloads wait in Settings; a card that asks by itself would lie over the page. */
  private calm() {
    const m = this.engines.isOurs(FINE) ? (this.engines.get(FINE) as any)?.models : null; if (!m?.offer || m.bdCalm) return;
    const offer = m.offer.bind(m); m.bdCalm = true; m.offer = (id: string, how: string, x: unknown) => { if (how !== "auto") offer(id, how, x); };
  }
  private look() {
    this.side(); this.calm();
    const on = !!this.app.workspace.getActiveViewOfType(DeskView);
    document.body.toggleClass("bd-quiet", this.settings.quiet);
    document.body.toggleClass("bd-paper", this.settings.paper);
    document.body.toggleClass("bd-gray", this.settings.grayPages); document.body.toggleClass("bd-right", this.settings.stripRight); showLight(this);
    document.body.toggleClass("bd-active", on);
    document.body.toggleClass("bd-notabs", (this.settings.quiet || Platform.isTablet) && !this.settings.tabs && !Platform.isPhone);
    document.body.toggleClass("bd-solo", this.settings.quiet);
    // Obsidian's panels and its command list slide in on a swipe; a hand on the page would open them.
    const root = (this.app.workspace.rootSplit as any)?.containerEl as HTMLElement | undefined;
    if (root) { if (this.settings.quiet) root.dataset.ignoreSwipe = "true"; else delete root.dataset.ignoreSwipe; }
    if (this.sideBar) this.sideBar.dataset.ignoreSwipe = "true";
    document.body.toggleClass("bd-nofoot", !this.settings.foot);
    if (on) document.body.removeClass("bd-full");
    // Phones have no tab bar, so they need another way back.
    const paged = Platform.isPhone && this.settings.quiet && this.settings.leftBar && !on && !!document.querySelector(".workspace-leaf.mod-active .bd-tools");
    document.body.toggleClass("bd-phonepage", paged);
    const want = Platform.isPhone && this.settings.quiet && !on && !paged;
    if (want && !this.homeButton) {
      this.homeButton = document.body.createEl("button", { cls: "bd-back", attr: { "aria-label": "Back to Desk" } });
      setIcon(this.homeButton, "house");
      this.homeButton.onclick = () => void this.openDesk();
    } else if (!want) { this.homeButton?.remove(); this.homeButton = null; }
  }

  /** A blank new tab becomes the Desk, unless one is already open. */
  private fillEmpty() {
    if (!this.settings.quiet || !this.app.workspace.layoutReady || this.app.workspace.getLeavesOfType(VIEW).length) return;
    const leaf = this.app.workspace.getMostRecentLeaf();
    if (leaf?.view.getViewType() === "empty") void leaf.setViewState({ type: VIEW, active: true });
  }

  async openDesk() {
    const ws = this.app.workspace;
    keepPlaces(this.app);
    this.eachDesk((v) => v.refresh());
    // The Desk fills the screen; a page left at the side would stand without its tools.
    if (this.settings.quiet && !this.settings.tabs) { const all = this.rootLeaves(), first = all[0]?.parent; for (const l of all) if (l.parent !== first) l.detach(); }
    let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = this.rootLeaves().find((l) => l.view.getViewType() === "empty") ?? ws.getLeaf("tab");
      await leaf.setViewState({ type: VIEW, active: true });
    }
    leaf.setPinned(true);
    await this.show(leaf);
  }

  /** On phones, revealing a tab does not make it the active one. */
  private async show(leaf: WorkspaceLeaf) {
    await this.app.workspace.revealLeaf(leaf);
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
    this.look();
  }

  /** Page bookmarks and a PDF's notebook follow a rename. */
  private async followed(to: string, from: string) {
    // Whatever belongs to a PDF or page keeps pointing at it, also when it changes folder.
    const base = from.split("/").pop()!, mine: [TFile, string][] = [], links = (v: unknown) => /^\[\[([^\]|#]+)/.exec(String(v ?? ""))?.[1] ?? "";
    for (const f of this.app.vault.getMarkdownFiles()) if (this.store.kept(f.path)) {
      const fm = this.store.fm(f); for (const k of ["of", "beside", "book"]) { const l = links(fm[k]); if (l === from || (l === base && (this.settings.inked[from] === f.path || this.store.resolve(l, f.path)?.path === to))) mine.push([f, k]); }
    }
    const put = async () => { if (!this.app.vault.getFileByPath(to)) return; for (const [f, k] of mine) if (this.app.vault.getFileByPath(f.path) === f && links(this.store.fm(f)[k]) !== to) await this.store.props(f, (m) => { m[k] = String(m[k] ?? "[[]]").replace(/^\[\[[^\]|#]*/, () => "[[" + to); }); };
    await put();
    // Obsidian shortens links a moment later. Two books can have the same name, so the whole path is put back.
    if (mine.length) window.setTimeout(() => void put().catch((e) => console.error("Base Desk: link to the book", e)), 1500);
    const { marks, inked, older, margins } = this.settings;
    if (!margins.includes(from) && !marks[from] && !inked[from] && !older[from] && ![...Object.values(inked), ...Object.values(older)].includes(from)) return;
    const go = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k === from ? to : k, v === from ? to : v])) as Record<string, T>;
    await this.set({ margins: margins.map((x) => x === from ? to : x), marks: go(marks), inked: go(inked as any) as Record<string, string>, older: go(older as any) as Record<string, string> }, false);
  }

  rootLeaves(): WorkspaceLeaf[] {
    const out: WorkspaceLeaf[] = [];
    this.app.workspace.iterateRootLeaves((l) => { out.push(l); });
    return out;
  }

  private pathOf(l: WorkspaceLeaf) { return l.getViewState().state?.file as string | undefined; }

  /** Writing on PDFs from before moves out of sight, next to nothing changes for the PDF. */
  /** Old downloads and our own page for AIs are not things you made: hidden once. "Show again" is respected afterwards. */
  async putAside() {
    const { hidden, seen } = this.settings, guide = this.store.root() + "/How AI writes here.md", fresh = [...this.store.downloads().map((d) => d.path), ...(this.app.vault.getFileByPath(guide) ? [guide] : [])].filter((p) => !seen.includes(p));
    if (fresh.length) { await this.set({ seen: [...seen, ...fresh], hidden: [...new Set([...hidden, ...fresh])] }, false); this.eachDesk((v) => v.refresh()); }
  }
  /** Notebooks that FineNotes made from a PDF before Base Desk was here. They stay where they are and are shown with their PDF. */
  async pairOlder() {
    const files = this.app.vault.getFiles(), low = (s: string) => s.toLowerCase(), pdfs = files.filter((f) => f.extension === "pdf"), found: Record<string, string> = {};
    for (const [a, b] of Object.entries(this.settings.older)) if (this.app.vault.getFileByPath(a) && this.app.vault.getFileByPath(b)) found[a] = b;
    const names = new Set(pdfs.map((f) => low(f.basename)));
    const old = files.filter((f) => /\.notebook\.md$/i.test(f.name) && !this.store.kept(f.path) && names.has(low(f.name.replace(/\.notebook\.md$/i, "")))).sort((a, b) => b.stat.mtime - a.stat.mtime);
    for (const f of old) {
      if (this.store.bookOf(f)) continue;
      const from = await pdfOf(await this.app.vault.cachedRead(f)); if (!from) continue;
      const same = pdfs.filter((x) => low(x.name) === low(from.split("/").pop()!)), pdf = this.app.vault.getFileByPath(from) ?? (same.length === 1 ? same[0] : null); // the PDF may have changed folder since
      if (pdf && low(pdf.basename) === low(f.name.replace(/\.notebook\.md$/i, "")) && !found[pdf.path] && !this.store.twinOf(pdf)) found[pdf.path] = f.path;
    }
    if (JSON.stringify(found) !== JSON.stringify(this.settings.older)) await this.set({ older: found });
  }
  private async tuckIn() {
    for (const [pdf, to] of Object.entries(this.settings.inked)) {
      const f = this.app.vault.getFileByPath(to); if (!f || !this.app.vault.getFileByPath(pdf)) continue;
      if (!this.store.fm(f).book) await this.store.props(f, (fm) => { fm.book = `[[${pdf}]]`; }); // so other devices know it too
      if (this.store.kept(to)) continue;
      const own = this.store.ownDir(f); if (!own) continue;
      await this.store.folder(this.store.keptDir()); let at = `${this.store.keptDir()}/${own.name}`; for (let n = 2; this.store.taken(at); n++) at = `${this.store.keptDir()}/${own.name} ${n}`;
      await this.app.fileManager.renameFile(own, at);
    }
  }
  async openFile(file: TFile, edit = false) {
    if (file.extension === "pdf") file = (await this.newPen.pick(file)) ?? file;
    const ws = this.app.workspace;
    const leaves = this.rootLeaves();
    const open = leaves.find((l) => this.pathOf(l) === file.path);
    if (open) { await this.show(open); return; }
    // Reuse one tab, so tabs do not pile up. Pinned tabs are left alone.
    const reuse = this.settings.oneTab
      ? leaves.find((l) => ![VIEW, CHAT, "webviewer"].includes(l.view.getViewType()) && !l.getViewState().pinned) : undefined;
    const leaf = reuse ?? ws.getLeaf("tab");
    await leaf.openFile(file, edit ? { active: true, state: { mode: "source" } } : { active: true });
    await this.show(leaf);
  }

  tidy() {
    const close = this.rootLeaves().filter((l) => l.view.getViewType() !== VIEW);
    void this.openDesk().then(() => { close.forEach((l) => l.detach()); this.fold(); });
  }

  command(id: string, missing: string) {
    const c = (this.app as any).commands;
    if (!c.commands[id]) { new Notice(missing); return false; }
    return c.executeCommandById(id) as boolean;
  }

  /** What was made here and left without a mark goes to Trash, so a tap by mistake leaves nothing behind. */
  async dropBlank(f: TFile, quiet = false) {
    const KEY = "base-desk-fresh", list = () => (this.app.loadLocalStorage(KEY) as string[] | null) ?? [], s = this.store, done = () => this.app.saveLocalStorage(KEY, list().filter((x) => x !== f.path)), late = () => unsaved(f) && !!this.app.vault.getFileByPath(f.path); // what was written in it is not in the file yet
    if (list().includes(f.path) && !quiet && this.watched.has(f.path)) return;
    this.watched.add(f.path); this.app.saveLocalStorage(KEY, [...new Set([...list(), f.path])].slice(-30)); // looked at again after Obsidian was closed
    try {
      for (let i = 0; i < 40 && !s.isShown(f); i++) await sleep(150);
      for (;;) {
        while (s.isShown(f) || late() || this.recorder.file === f && this.recorder.active) { await sleep(1500); if (this.gone) return; }
        await sleep(2500); if (this.gone) return; // the editors save as they close
        if (!s.isShown(f) && !late()) break;
      }
      const now = this.app.vault.getFileByPath(f.path); if (!now || !(await s.isBlank(now)) || s.pointed(now)) { done(); return; }
      const at = /^\d\d:\d\d/.exec(String(s.fm(now).time ?? ""))?.[0], on = moment(s.dayOf(now) + (at ? " " + at : "")); // without a time the whole day counts
      if (s.kind(now) === "meeting" && (s.name(now) !== "Meeting" || (at ? on.isAfter(moment()) : !on.isBefore(moment(), "day")))) { done(); return; } // named, or planned for later
      if (s.isShown(now)) return;
      for (const p of s.all("project")) await s.detach(p, now);
      done(); const pdf = Object.entries(this.settings.inked).find(([, t]) => t === now.path)?.[0];
      if (pdf || quiet) { if (pdf) { const { [pdf]: _, ...inked } = this.settings.inked; await this.set({ inked }, false); } await s.trash(now); } else await this.trash([now]);
    } finally { this.watched.delete(f.path); }
  }
  private watched = new Set<string>();
  /** Things that were blank when Obsidian was closed. */
  private dropOld() { for (const p of (this.app.loadLocalStorage("base-desk-fresh") as string[] | null) ?? []) { const f = this.app.vault.getFileByPath(p); if (f) void this.dropBlank(f).catch((e) => console.error("Base Desk: blank page", e)); else this.app.saveLocalStorage("base-desk-fresh", ((this.app.loadLocalStorage("base-desk-fresh") as string[] | null) ?? []).filter((x) => x !== p)); } }
  gone = false;
  make(kind: "notebook" | "board", to: TFile | null) {
    if (kind === "notebook" && this.settings.newPen) { void this.newPen.make().then(async (f) => { void this.dropBlank(f).catch((e) => console.error("Base Desk: blank page", e)); if (to) await this.store.attach(to, f); }).catch((e) => { console.error("Base Desk: new pen", e); new Notice("The notebook could not be made: " + (e as Error).message, 8000); }); return; }
const right = (f: TFile) => kind === "board" ? f.extension === "canvas" || /\.excalidraw(\.md)?$/i.test(f.name) : /\.(notebook|page)\.md$/i.test(f.name) && !this.store.kept(f.path);
    const off = this.app.vault.on("create", (f) => { if (f instanceof TFile && right(f)) { this.app.vault.offref(off); void this.dropBlank(f).catch((e) => console.error("Base Desk: blank page", e)); } }); window.setTimeout(() => this.app.vault.offref(off), kind === "board" ? 15000 : 180000); // a notebook is made after its window
    this.waiting = to ? { kind, to, until: Date.now() + 3 * 60 * 1000 } : null;
    // The old pen puts a new notebook beside the page in front. Beside the writing on a PDF nobody would find it.
    const fine = kind === "notebook" ? (this.engines.get(FINE) as any)?.settings : null, front = this.app.workspace.getActiveFile();
    if (fine && !String(fine.newNotebookFolder ?? "").trim() && front && this.store.kept(front.path)) { fine.newNotebookFolder = this.settings.root + "/Notebooks"; void this.store.folder(fine.newNotebookFolder); const back = () => { if (fine.newNotebookFolder === this.settings.root + "/Notebooks") fine.newNotebookFolder = ""; }; const made = this.app.vault.on("create", (f) => { if (f instanceof TFile && right(f)) { this.app.vault.offref(made); window.setTimeout(back, 1500); } }); window.setTimeout(() => { this.app.vault.offref(made); back(); }, 180000); this.register(back); }
    if (kind === "notebook") this.command("finenotes:create-handwriting-note", "Notebooks could not start. Look in Settings, Base Desk.");
    else if ((this.app as any).commands.commands["obsidian-excalidraw-plugin:excalidraw-autocreate-newtab"])
      this.command("obsidian-excalidraw-plugin:excalidraw-autocreate-newtab", "");
    else this.command("canvas:new-file", "Turn on Excalidraw first.");
  }

  /** The notebook or board just asked for from a project page: tie it to that project. */
  private async arrived(file: TFile) {
    const w = this.waiting;
    if (!w || Date.now() > w.until) return;
    for (let i = 0; i < 10 && this.store.kind(file) !== w.kind; i++) await sleep(150);
    if (this.waiting !== w || this.store.kind(file) !== w.kind) return;
    this.waiting = null;
    try { await this.store.attach(w.to, file); }
    catch (e) { console.error("Base Desk", e); new Notice(`Made, but not added to ${this.store.name(w.to)}. Use the link button on the project.`); }
  }
}

class DeskSettings extends PluginSettingTab {
  private part = "Sync";
  constructor(private plugin: BaseDesk) { super(plugin.app, plugin); }
  display() {
    const { containerEl: el, plugin: p } = this, ai = p.settings.ai;
    el.empty();
    const bar = el.createDiv({ cls: "bd-set-tabs", attr: { role: "tablist" } });
    for (const n of ["Sync", "Calendar", "AI", "Look", "Languages", "Files", "Parts"]) { const b = bar.createEl("button", { text: n, attr: { role: "tab", "aria-selected": String(n === this.part) } }); b.toggleClass("is-on", n === this.part); b.onclick = () => { this.part = n; this.display(); }; }
    const toggle = (key: "newPen" | "oldCalc" | "quiet" | "paper" | "oneTab" | "tabs" | "openOnStart" | "bar" | "leftBar" | "grayPages", name: string, desc: string) =>
      new Setting(el).setName(name).setDesc(desc).addToggle((t) => t.setValue(p.settings[key]).onChange((v) => void p.set({ [key]: v })));
    const engine = (id: string, what: string) => {
      const ours = p.engines.isOurs(id), other = !ours && !!p.engines.get(id), row = new Setting(el).setName(ENGINE_NAMES[id]).setDesc(what + (ours ? "On, on this device." : other ? "Running from your separately installed plugin." : "Off on this device."));
      if (!other) row.addToggle((t) => t.setValue(ours).onChange((v) => void p.engines.turn(id, v).then(() => this.display())));
      if (ours || other) row.addButton((b) => b.setButtonText(id === GSYNC ? "Sign in and set up" : "Its settings").onClick(() => p.openSettings(id)));
    };
    if (this.part === "Sync") {
    engine(GSYNC, "Keeps this vault the same on all your devices through your own Google Drive. Turn on only one sync for a vault. GSync, by dg0988 (MIT). ");
    if (p.engines.get(GSYNC)) new Setting(el).setName("Check sync").setDesc("Shows what is still missing and why, and puts it right.").addButton((b) => b.setButtonText("Check").onClick(() => new SyncSheet(p).open()));
    new Setting(el).setName("Set up another device").setDesc("Takes Google Drive, your AI keys and calendars to a new device in one go, so nothing is typed twice.").addButton((b) => b.setButtonText("Open").onClick(() => new SetupSheet(p).open()));
    engine(GIT, "Keeps every version in a repository of yours. On one computer only when Drive sync is on too. Obsidian Git, by Vinzent (MIT). ");
    new Setting(el).setName("Your name").setDesc("Only needed when you share this vault. It marks your changes in the history and which tasks are yours. Set on each device.")
      .addText((t) => { t.setValue(p.me); t.inputEl.onblur = () => p.setMe(t.getValue()); });
    }
    if (this.part === "AI") {
    new Setting(el).setName("AI").setHeading().setDesc("Your own keys, kept in this device's keychain and not in your notes. Questions go only to the one you pick. FineNotes uses the same keys.");
    for (const v of PROVIDERS) {
      if (v.id === "custom") new Setting(el).setName("My own server: address").setDesc("For example Ollama or LM Studio. It must speak the OpenAI format.")
        .addText((t) => { t.setPlaceholder("http://192.168.0.10:11434/v1").setValue(ai.server); t.inputEl.onblur = () => { ai.server = t.getValue().trim(); void p.set({}); }; });
      const s = new Setting(el).setName(v.name + (v.id === "custom" ? ": key" : "")).setDesc(p.ai.key(v.id) ? "Key saved, ends in " + p.ai.key(v.id).slice(-4) : v.id === "custom" ? "Only if it asks for one" : "No key");
      s.addText((t) => {
        t.inputEl.type = "password"; t.inputEl.autocomplete = "off"; t.setPlaceholder("Paste a key");
        t.inputEl.onblur = () => {
          const k = t.getValue().trim(); if (!k) return;
          try { p.ai.setKey(v.id, k); t.setValue(""); if (!p.ai.ready()) ai.provider = v.id; if (v.hears && !p.ai.ready(ai.hear)) ai.hear = v.id; void p.set({}, false); this.display(); } catch (e) { new Notice("Key not saved: " + (e as Error).message); }
        };
      });
      if (p.ai.key(v.id)) s.addButton((b) => b.setButtonText("Check").onClick(() => { b.setDisabled(true).setButtonText("Checking…"); void p.ai.list(v.id).then((l) => { b.setButtonText(l.length ? "Works" : "No models"); }, (e) => { b.setButtonText("Check"); new Notice(`${v.name}: ${(e as Error).message}`, 9000); }).then(() => { b.setDisabled(false); }); }));
      s.addExtraButton((b) => b.setIcon("trash-2").setTooltip("Forget this key").onClick(() => { p.ai.setKey(v.id, ""); s.setDesc("No key"); }));
    }
    new Setting(el).setName("Use").setDesc("Which one answers, and with which model.")
      .addDropdown((d) => { for (const v of PROVIDERS) d.addOption(v.id, v.name); d.setValue(ai.provider).onChange((v) => { ai.provider = v; void p.set({}).then(() => this.display()); }); })
      .addButton((b) => b.setButtonText(p.ai.model() || "Choose a model").onClick(() => p.pickModel(() => this.display())));
    new Setting(el).setName("Speech to text").setDesc("Used for recordings and for speaking to the AI. The audio is sent to this service only when you press the button.")
      .addDropdown((d) => { for (const v of PROVIDERS) if (v.hears) d.addOption(v.id, v.name); d.setValue(ai.hear).onChange((v) => { ai.hear = v; void p.set({}); }); });
    new Setting(el).setName("AI commands").setDesc("One per line: name, colon, what to send.")
      .addTextArea((t) => {
        t.inputEl.rows = 6; t.setValue(ai.commands.map((c) => `${c.name}: ${c.prompt}`).join("\n"));
        t.inputEl.onblur = () => { ai.commands = t.getValue().split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^([^:]{1,30}):\s*(\S.*)$/.exec(l); return m ? { name: m[1].trim(), prompt: m[2] } : { name: l.slice(0, 30), prompt: l }; }); /* a line without a colon is kept, not dropped */ void p.set({}); };
      });

    }
    if (this.part === "Look") {
    toggle("quiet", "Hide Obsidian", "Only Base Desk is on screen: no icon strip, tabs, side panels, page heads or status bar, and no panels that slide in. Everything in them is still under All tools.");
    toggle("leftBar", "Tools on the left", "One column of tools beside notebooks, PDFs and typed notes, with the name and page along the bottom.");
    toggle("paper", "Paper look everywhere", "Black, white and gray in all of Obsidian, not only on the Desk.");
    toggle("grayPages", "Show pages in gray too", "Coloured ink, highlights and PDF pictures look gray on screen. The colours stay in the file. May make the pen slower.");
    toggle("bar", "Bar for selected words", "Ask, Translate, Look up, Copy, Highlight, Thought and Task, in notes and PDFs.");
    new Setting(el).setName("Tools you see").setDesc("Hide what you do not use, or add more. Also on any page: More, Choose tools.").addButton((b) => b.setButtonText("Tools on a page").onClick(() => p.column.choose())).addButton((b) => b.setButtonText("Left bar").onClick(() => chooseRail(p)));
    toggle("tabs", "Show tabs", "A row of tabs above the page. Off, Home in the left bar or the arrow at the top left goes back to the Desk.");
    toggle("oneTab", "Use one tab for files", "Opening a file from the Desk reuses the same tab. Pinned tabs are left alone.");
    toggle("openOnStart", "Open the Desk on start", "");
    new Setting(el).setName("Tablet keyboard").setDesc("Black and white keys beside the box you write in, on iPad and Android tablets, in English and German. Off, or on a phone or computer, the normal keyboard is used.")
      .addToggle((t) => t.setValue(p.settings.keyboard).onChange((v) => void p.set({ keyboard: v }).then(() => p.keyboard.refresh())));
    }
    if (this.part === "Calendar") {
      const c = p.cal, ap = p.settings.cal.apple, again = () => this.display(), fail = (e: unknown) => { new Notice((e as Error).message, 9000); again(); };
      if (c.error) el.createDiv({ cls: "bd-under", text: c.error });
      new Setting(el).setName("Apple Calendar").setHeading().setDesc("Shows your events here, and your tasks and meetings there. Works on every device.");
      if (!ap) {
        let user = "", pass = "", at = "";
        new Setting(el).setName("Apple Account").setDesc("The email of your Apple Account.").addText((t) => { t.setPlaceholder("name@example.com").onChange((v) => { user = v.trim(); }); });
        new Setting(el).setName("App-specific password").setDesc("Not your normal password. Make one at account.apple.com, Sign-In and Security, App-Specific Passwords. It is kept in this device's keychain.").addText((t) => { t.inputEl.type = "password"; t.setPlaceholder("xxxx-xxxx-xxxx-xxxx").onChange((v) => { pass = v.trim(); }); });
        new Setting(el).setName("Another calendar server").setDesc("Only for other CalDAV calendars, such as Nextcloud or Fastmail. Leave empty for Apple.").addText((t) => { t.setPlaceholder("https://").onChange((v) => { at = v.trim(); }); });
        new Setting(el).addButton((b) => b.setButtonText("Connect").setCta().onClick(() => { if (!user || !pass) { new Notice("Type both first."); return; } b.setDisabled(true).setButtonText("Connecting…"); void c.connect(user, pass, at || undefined).then(again, fail); }));
      } else {
        new Setting(el).setName("Connected").setDesc(ap.user).addButton((b) => b.setButtonText("Disconnect").onClick(() => { void c.leave().then(again, fail); }));
        if (!c.known) { let pass = ""; new Setting(el).setName("App-specific password on this device").setDesc("Each device keeps its own.").addText((t) => { t.inputEl.type = "password"; t.onChange((v) => { pass = v.trim(); }); }).addButton((b) => b.setButtonText("Connect").onClick(() => { void c.connect(ap.user, pass, ap.home).then(again, fail); })); }
        for (const x of ap.cals) new Setting(el).setName(x.name).setDesc(x.url === ap.into ? "Your tasks and meetings go here." : "").addToggle((t) => t.setValue(!ap.hidden.includes(x.url)).onChange((v) => { void c.apple({ hidden: v ? ap.hidden.filter((h) => h !== x.url) : [...ap.hidden, x.url] }); }));
        new Setting(el).setName("Put tasks and meetings in").addDropdown((d) => { for (const x of ap.cals.filter((y) => y.write)) d.addOption(x.url, x.name); d.setValue(ap.into).onChange((v) => { void c.apple({ into: v }).then(again, fail); }); });
      }
      new Setting(el).setName("Google Calendar").setHeading().setDesc("Two ways. The private link only shows Google's events here. Signing in also puts your tasks and meetings there, without reminders.");
      const g = c.google;
      if (g.there) new Setting(el).setName(g.on ? "Signed in" : "Sign in with Google").setDesc(g.on ? g.cals().map((x) => x.summary).join(", ") : "The sign-in comes with TaskNotes and runs through its server, calendar.tasknotes.dev.").addButton((b) => b.setButtonText(g.on ? "Sign out" : "Sign in").onClick(() => {
        if (g.on) { void g.out().then(again, fail); return; } b.setDisabled(true);
        void g.sign(() => new Promise((done) => { let had = false; const m = new Ask(this.app, "Code from Google", "Paste the code here", "Continue", (v) => { had = true; done(v); }, "", false, null); const shut = m.onClose.bind(m); m.onClose = () => { shut(); window.setTimeout(() => { if (!had) done(null); }, 50); }; m.open(); })).then(() => c.pull()).then(again, fail);
      }));
      else new Setting(el).setName("Sign in with Google").setDesc("The sign-in comes with TaskNotes and runs through its server, calendar.tasknotes.dev.").addButton((b) => b.setButtonText("Get ready").onClick(() => { b.setDisabled(true); p.app.saveLocalStorage(GOOGLE, "on"); void p.taskNotes(true).then(() => this.display()); }));
      let link = "";
      new Setting(el).setName("Calendar by link").setDesc("Google: Settings of the calendar, Integrate calendar, Secret address in iCal format. Apple and Outlook share links work too. Shown here only.").addText((t) => { t.setPlaceholder("https:// or webcal://").onChange((v) => { link = v; }); }).addButton((b) => b.setButtonText("Add").onClick(() => { void c.addLink(link).then((n) => { new Notice(`${n} is shown in your calendar.`); again(); }, fail); }));
      for (const l of p.settings.cal.links) new Setting(el).setName(l.name).setDesc(new URL(l.url).hostname).addButton((b) => b.setButtonText("Remove").onClick(() => { void c.dropLink(l.url).then(again, fail); }));
      new Setting(el).setName("Remind before events and meetings").setDesc("For new ones with a time. Also goes to Apple Calendar as an alarm.").addDropdown((d) => { for (const n of REMINDS) d.addOption(String(n), n ? `${n} minutes before` : "No reminder"); d.setValue(String(p.settings.cal.remind ?? 0)).onChange((v) => void p.set({ cal: { ...p.settings.cal, remind: Number(v) } })); });
      new Setting(el).setName("This device").setHeading();
      new Setting(el).setName("Send my tasks and meetings").setDesc("Turn this on for one device only. Open tasks with a day and meetings go out; done, deleted or undated ones leave the calendar again.").addDropdown((d) => { d.addOption("", "No"); if (ap) d.addOption("apple", "To Apple Calendar"); if (g.on) d.addOption("google", "To Google Calendar"); const set = (v: string) => { c.writes = v; void c.pull(); }; d.setValue(c.writes).onChange((v) => { if (v && c.sender) { d.setValue(""); new Confirm(this.app, "Send from this device instead?", "Another device sends your tasks and meetings. It stops when it next sees this change; let your sync run first.", "Send from here", () => { set(v); again(); }).open(); } else set(v); }); });
      new Setting(el).setName("Update now").setDesc("Otherwise Apple every minute while Obsidian is open, Google and links every 15 minutes.").addButton((b) => b.setButtonText("Update").onClick(() => { b.setDisabled(true); void c.pull().then(again, fail); }));
    }
    if (this.part === "Languages") {
    new Setting(el).setName("Without internet").setHeading().setDesc("Download once on each device. After that they work offline and nothing you look up, say or translate leaves the device.");
    new Setting(el).setName("Translate into").addText((t) => { t.setValue(ai.language); t.inputEl.onblur = () => { ai.language = t.getValue().trim() || "English"; void p.set({}); }; });
    const dict = new Setting(el).setName("English dictionary").setDesc("Works offline once it is on this device. About 60 MB. By Wordset, CC BY-SA 4.0.");
    void p.dictionary.has().then((has) => { dict.addButton((b) => b.setButtonText(has ? "Remove" : "Download").onClick(() => {
      b.setDisabled(true);
      void (has ? p.dictionary.remove() : p.dictionary.download((t) => b.setButtonText(t))).then(() => this.display()).catch((e) => { new Notice((e as Error).message); this.display(); });
    })); }); // not returned: a Setting has a then() of its own and would never settle

    if (p.ear.there) {
      const ear = new Setting(el).setName("Speech to text (Whisper)").setDesc("For the live transcript and for recordings.");
      ear.addDropdown((d) => { d.addOption("whisper-tiny", "Faster, 45 MB").addOption("whisper-base", "More exact, 83 MB"); d.setValue(p.ear.model).onChange((v) => void p.ear.choose(v).then(() => this.display())); });
      void p.ear.ready().then((ok) => { ear.addButton((b) => b.setButtonText(ok ? "Ready" : "Download").setDisabled(ok).onClick(() => { b.setDisabled(true); void p.ear.get((t) => b.setButtonText(t)).then(() => this.display(), (e) => { new Notice((e as Error).message); this.display(); }); })); }).catch(() => {});
    }
    const grape = (p.engines.get(FINE) as any)?.grape?.model;
    if (grape?.check) {
      const hand = new Setting(el).setName("Handwriting to text").setDesc("Lets search find what you wrote by hand, and gives handwritten notes a title. About 6 MB.");
      void Promise.resolve(grape.check()).then(() => { const ok = grape.state?.kind === "ready"; hand.addButton((b) => b.setButtonText(ok ? "Ready" : "Download").setDisabled(ok).onClick(() => { b.setDisabled(true).setButtonText("Downloading…"); void grape.download().then((done: boolean) => { if (!done) new Notice("The download did not finish."); this.display(); }); })); }).catch(() => {});
    }
    new Setting(el).setName("Translation").setDesc("Each pair of languages downloads the first time you use it in Translate.").addButton((b) => b.setButtonText("Open Translate").onClick(() => { (this.app as any).setting.close(); p.translate.show(""); }));
    }
    if (this.part === "Files") {
    new Setting(el).setName("Base Desk " + p.manifest.version).setDesc("Update from GitHub or from a file. Nothing is put among your notes.").addButton((b) => b.setButtonText("Update").onClick(() => new UpdateSheet(p).open()));
    new Setting(el).setName("Folder").setDesc("Where thoughts, projects, notes, meetings, recordings and history are kept. Changing this does not move what is already there.")
      .addText((t) => {
        let shown = p.settings.root; t.setValue(shown); // only a name that was typed counts: another one may have come in meanwhile
        t.inputEl.onblur = () => { const v = normalizePath(t.getValue().trim()); if (v === shown) return; if (v && v !== "/") void p.set({ root: (shown = v) }); else t.setValue(p.settings.root); };
      });

    new Setting(el).setName("Obsidian's own settings").setDesc("Hotkeys, files and links, other plugins.").addButton((b) => b.setButtonText("Open").onClick(() => p.openSettings("file")));
    }
    if (this.part === "Parts") {
    toggle("newPen", "New pen (trial)", "Our own pen for new notebooks. For a PDF or an old notebook, look under More for Write with the new pen, or Open a copy in the new pen. Old notebooks are never changed, and switching this off brings the old pen back.");
    toggle("oldCalc", "Earlier calculator", "Opens the calculator of the old notebooks in place of ours.");
    new Setting(el).setName("Tell me about new versions").setDesc("Looks on GitHub once a day. Nothing is installed until you tap Update.").addToggle((t) => t.setValue(news(p)).onChange((v) => void news(p, v)));
    new Setting(el).setName("Earlier tasks (TaskNotes)").setDesc("Its own pages, reminders and Pomodoro in place of ours. Both write tasks the same way, so you can change your mind at any time. TaskNotes, by Callum Alpass (MIT)." + (p.engines.get(TASKS) && !p.engines.isOurs(TASKS) ? " Running from your separately installed plugin." : "")).addToggle((t) => t.setValue(p.oldTasks).setDisabled(!!p.engines.get(TASKS) && !p.engines.isOurs(TASKS)).onChange((v) => void p.set({ oldTasks: v }).then(() => p.taskNotes(v)).then(() => this.display()).catch((e: Error) => new Notice(e.message)))).addButton((b) => b.setButtonText("Its settings").setDisabled(!p.oldTasks).onClick(() => p.openSettings(TASKS)));
    for (const [id, name, by] of [[FINE, "Notebooks", "FineNotes, by Joost (GPL-3.0)"], [EXCAL, "Drawing", "Excalidraw for Obsidian, by Zsolt Viczian (AGPL-3.0)"]])
      new Setting(el).setName(name).setDesc(by + (p.engines.isOurs(id) ? ". Running from inside Base Desk." : p.engines.get(id) ? ". Running from your separately installed plugin." : ". Not running."))
        .addButton((b) => b.setButtonText("Its settings").onClick(() => p.openSettings(id)));
    new Setting(el).setName("Match the notebook's bars to the Desk").setDesc("Line style, with the tools down the left side.").addButton((b) => b.setButtonText("Match").onClick(() => void p.dressFine().then(() => new Notice("Done."))));
    }
  }
}

/** The one PDF that a notebook's pages are printed on, if there is exactly one. */
async function pdfOf(text: string): Promise<string | null> {
  const packed = /%%[^%]*?v2[^:%]*:([A-Za-z0-9+/=\s]+)%%/.exec(text)?.[1]; if (!packed) return null;
  try {
    const raw = Uint8Array.from(atob(packed.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
    const json = JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))).text()), seen = new Set<string>();
    const walk = (x: any) => { if (!x || typeof x !== "object") return; if (x.kind === "pdf" && typeof x.path === "string") seen.add(x.path); for (const v of Object.values(x)) walk(v); }; walk(json);
    return seen.size === 1 ? [...seen][0] : null;
  } catch { return null; }
}
