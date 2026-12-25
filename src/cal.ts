import { ahead, taskConfig, after, clockEnd, lasting, plus, ownEnd, copiesLast } from "./data";
import { within } from "./late";
import { GUESTS, esc, facts, fold, moved, patch, type Change, type Facts } from "./ics";
import ICAL from "ical.js";
import { Notice, TFile, moment, requestUrl } from "obsidian";
import type BaseDesk from "./main";
import { TASKS } from "./engines";

export interface CalEvent { id: string; day: string; time: string; end: string; name: string; from: string; url?: string; place?: string; href?: string; etag?: string; uid?: string; /** Why it is only read, or nothing. */ locked?: string; start?: string; at?: number; minutes?: number }
interface Apple { user: string; home: string; into: string; cals: { url: string; name: string; write: boolean }[]; hidden: string[] }
interface Link { url: string; name: string }
export interface CalSettings { apple: Apple | null; links: Link[]; /** The device that sends tasks and meetings. */ sender?: string; /** Minutes before a new event or meeting with a time that it reminds; 0 or none: not. */ remind?: number }
/** What stands on this device for Google: which event it wrote, and how. Apple records of before have the same shape. */
interface Sent { mark: string; path: string; id?: string; at: string; /** It was not there at the last read. */ miss?: boolean; /** Left alone: Google has one of this name and start that is not known to be ours. */ left?: boolean; /** While it is being made: those of this name and start that were there before. */ before?: string[] }
/** For Apple: what was here and what was there when both last agreed, so that a change can be told from either side. */
interface Here { start: string; end: string; title: string; rings: string }
interface There { start: string; at?: number; minutes: number; title: string }
/** `resend`: a record of an earlier version whose file changed since it was sent, so that version would have sent it again. */
/** `again`: written before this device stopped or started sending, so what it says was agreed counts no more. */
interface Rec { path: string; href: string; etag: string; here: Here; there: There; resend?: boolean; again?: boolean }
/** What a write that was not answered yet would leave on both sides. */
interface Tried { here: Here; there: There }
interface Item { uid: string; file: TFile; kind: "task" | "meeting"; repeats: boolean; name: string; day: string; time: string; end: string; rings: string; mark: string; /** A repeating event whose day passed: the day in the file, while `day` is the one it goes on with. */ from?: string }
/** An event as a calendar gave it. `raw`: as it stands on the server, so it can be changed and written back. */
interface Got { href: string; etag: string; ics: string; raw?: boolean }
type Listed = Apple["cals"][number] & { ctag: string };
interface Kept { ctag: string; next: string; day: string; at: number; list: Got[]; events: CalEvent[] }
export const SECRET = "base-desk-apple-calendar";
const SENT = "base-desk-cal-sent-", WRITES = "base-desk-cal-writes", SEEN = "base-desk-cal-events", GONE = "base-desk-cal-gone", STAYS = "base-desk-cal-stays", TRIED = "base-desk-cal-tried";
const SLOW = 15 * 60000, AHEAD = 110, FAILED = "base-desk-cal-failed", NOWRITE = "this calendar cannot be changed";
const hereOf = (i: Item): Here => ({ start: i.day + (i.time ? "T" + i.time : ""), end: i.end, title: i.name, rings: i.rings });
const thereOf = (f: Facts): There => ({ start: f.start, at: f.at, minutes: f.minutes, title: f.title });
/** The length that is written down here, or 0; and the length a calendar gets when none is. */
const own = (h: Here) => lasting(h.start.slice(11), h.end), /** The minutes it really takes: a night on which the clocks change is an hour shorter or longer. */ long = (h: Here) => (own(h) ? clockEnd(h.start.slice(0, 10), h.end).diff(moment(h.start), "minutes") : 0), std = (kind: Item["kind"], start: string) => (start.length === 10 ? 1440 : kind === "meeting" ? 60 : 30);
const rings = (s: string) => s.split(";").filter(Boolean).map(Number);
const path = (href: string) => { try { return decodeURIComponent(new URL(href).pathname); } catch { return href; } };
const when = (start: string, long: number) => moment(start).format(start.length === 10 ? "D MMM" : "D MMM HH:mm") + (start.length === 10 ? (long > 1440 ? `, ${Math.round(long / 1440)} days` : "") : `, ${long} min`);

/** A time of a zone that the calendar names and does not describe, by the zones the device knows. */
function inZone(t: ICAL.Time, zone: string): Date | null {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }), wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
    const off = (ms: number) => { const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, Number(x.value)])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms; };
    return new Date(wall - off(wall - off(wall)));
  } catch { return null; /* no zone of this name */ }
}
/** The days from the first to the last that lie between a and z; at least the first. */
function spread(first: moment.Moment, last: moment.Moment, a: moment.Moment, z: moment.Moment) {
  const out: moment.Moment[] = [], start = first.clone().startOf("day");
  for (const d = moment.max(start.clone(), a.clone().startOf("day")); (d.isSame(start, "day") || !d.isAfter(last)) && !d.isAfter(z, "day"); d.add(1, "day")) out.push(d.clone());
  return out;
}

export class Calendars {
  events: CalEvent[] = []; error = ""; private timer = 0; private busy: Promise<void> | null = null; private busyAll = false;
  /** What Daily says when the calendar is not what it shows: a refused password at once, anything else after an hour. */
  get behind(): string {
    const since = this.p.app.loadLocalStorage(FAILED) as number | null;
    if (this.set.apple && !this.pass()) return "Apple Calendar is not shown: this device has no password for it. Use Set up another device, in Settings.";
    return this.halt.until === Infinity ? "Calendar not up to date: the password was not accepted." : this.error && since && Date.now() - since > 36e5 ? `Calendar not up to date since ${moment(since).format("D MMM HH:mm")}.` : "";
  }
  /** Pull and push go one after the other. */
  private line: Promise<unknown> = Promise.resolve();
  private queue<T>(go: () => Promise<T>): Promise<T> { const p = this.line.then(go); this.line = p.catch(() => {}); return p; }
  private cache = new Map<string, Kept>(); private listed: Listed[] | null = null;
  private halt = { until: 0, why: "" }; private slow = 0; private others: { events: CalEvent[]; bad: string[] } = { events: [], bad: [] };
  private said = new Set<string>(); private moved = false;
  /** A calendar did not answer the last time it was asked. Nothing is made until all have. */
  private unanswered = false;
  private say(t: string) { if (!this.said.has(t)) { this.said.add(t); new Notice(t, 15000); } }
  constructor(private p: BaseDesk) { this.events = (p.app.loadLocalStorage(SEEN) as CalEvent[] | null) ?? []; }
  private get set() { return this.p.settings.cal; }
  private keep(c: Partial<CalSettings>) { return this.p.set({ cal: { ...this.set, ...c } }, false); }
  /** "apple", "google" or nothing: where this device puts tasks and meetings. */
  get writes(): string { return (this.p.app.loadLocalStorage(WRITES) as string | null) ?? ""; }
  set writes(v: string) { if (v === "apple" && (this.writes !== v || this.sender)) this.again(); this.p.app.saveLocalStorage(WRITES, v || null); if (v ? this.set.sender !== this.p.device : this.set.sender === this.p.device) void this.keep({ sender: v ? this.p.device : "" }); }
  /** Sending starts anew: what is still open is found by its id and compared as if seen for the first time, so no old day comes back. The rest keeps its record, to leave the calendar. */
  private again() {
    const sent = this.sent<Rec>("apple"); if (!Object.keys(sent).length) return; const open = new Set(this.items().map((i) => i.uid));
    for (const [uid, r] of Object.entries(sent)) if (open.has(uid) && r.here) { r.again = true; r.etag = ""; this.trying(uid); }
    this.save("apple", sent);
  }
  /** Another device sends. Two that do would each make their own events. */
  get sender(): boolean { return !!this.set.sender && this.set.sender !== this.p.device; }
  private async claim() {
    if (!this.writes) return;
    if (this.sender) { this.p.app.saveLocalStorage(WRITES, null); this.say("Another device now sends your tasks and meetings to the calendar, so this one stopped. To send from here, choose it in Settings, Base Desk, Calendar."); }
    else if (!this.set.sender) await this.keep({ sender: this.p.device });
  }
  get any() { return !!this.set.apple || !!this.set.links.length || this.google.on; }

  // ---- Google, through the sign-in TaskNotes brings ----
  private get g() { return (this.p.engines.get(TASKS) as any)?.hostedGoogleCalendarService as any; }
  get google() {
    const g = this.g;
    return { there: !!g?.connect, on: !!g?.isConnected?.(), cals: () => (g?.getAvailableCalendars?.() ?? []) as { id: string; summary: string; primary?: boolean; canWrite?: boolean }[],
      sign: async (code: () => Promise<string | null>) => { await g.connect(code); this.p.eachDesk((d) => d.refresh()); }, out: async () => { if (this.writes === "google") this.writes = ""; await g.signOut(); } };
  }

  // ---- Apple, by CalDAV ----
  get known() { return !!this.pass(); }
  private pass() { try { return this.p.app.secretStorage.getSecret(SECRET) ?? ""; } catch { return ""; } }
  private async dav(method: string, url: string, body = "", head: Record<string, string> = {}, user = this.set.apple?.user ?? "", pass = this.pass()) {
    if (Date.now() < this.halt.until) throw new Error(this.halt.why);
    const auth = btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${pass}`)));
    const r = await within(requestUrl({ url, method, body: body || undefined, headers: { Authorization: "Basic " + auth, "Content-Type": body.startsWith("BEGIN") ? "text/calendar; charset=utf-8" : "application/xml; charset=utf-8", ...head }, throw: false }), 45, "The calendar did not answer in time.");
    const no = "The calendar did not accept this name and password. Apple needs an app-specific password, not your normal one.";
    if (r.status === 401) { this.halt = { until: Infinity, why: no }; throw new Error(no); }
    if (r.status === 429 || r.status === 503) { this.halt = { until: Date.now() + SLOW, why: "The calendar asked to wait. It is tried again in 15 minutes." }; throw new Error(this.halt.why); }
    if (r.status === 403 && method !== "PUT" && method !== "DELETE") throw new Error(no);
    return r;
  }
  private xml(text: string) { return new DOMParser().parseFromString(text, "application/xml"); }
  private async props(url: string, ask: string, depth: string, user?: string, pass?: string) {
    const r = await this.dav("PROPFIND", url, `<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/"><d:prop>${ask}</d:prop></d:propfind>`, { Depth: depth }, user, pass);
    if (r.status >= 400) throw new Error(`The calendar answered ${r.status}.`);
    return this.xml(r.text);
  }
  /** The calendars of the account, each with the mark that changes when anything in it does. */
  private async calendars(home: string, user?: string, pass?: string): Promise<Listed[]> {
    const list = await this.props(home, "<d:resourcetype/><d:displayname/><d:current-user-privilege-set/><c:supported-calendar-component-set/><cs:getctag/>", "1", user, pass), cals: Listed[] = [];
    for (const r of Array.from(list.getElementsByTagNameNS("*", "response"))) {
      if (!r.getElementsByTagNameNS("urn:ietf:params:xml:ns:caldav", "calendar").length) continue; const comp = Array.from(r.getElementsByTagNameNS("*", "comp")).map((c) => c.getAttribute("name")); if (comp.length && !comp.includes("VEVENT")) continue;
      const rights = r.getElementsByTagNameNS("*", "current-user-privilege-set")[0], write = !rights || !!rights.getElementsByTagNameNS("DAV:", "write").length || !!rights.getElementsByTagNameNS("DAV:", "write-content").length || !!rights.getElementsByTagNameNS("DAV:", "all").length;
      cals.push({ url: new URL(r.getElementsByTagNameNS("DAV:", "href")[0].textContent!.trim(), home).href, name: r.getElementsByTagNameNS("DAV:", "displayname")[0]?.textContent?.trim() || "Calendar", write, ctag: r.getElementsByTagNameNS("*", "getctag")[0]?.textContent?.trim() ?? "" });
    }
    if (!cals.length) throw new Error("No calendars were found in this account.");
    return cals;
  }
  private async query(cal: { url: string; name: string }, filter: string): Promise<Got[]> {
    const r = await this.dav("REPORT", cal.url, `<?xml version="1.0"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">${filter}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`, { Depth: "1" });
    if (r.status >= 400) throw new Error(`${cal.name} answered ${r.status}.`);
    return Array.from(this.xml(r.text).getElementsByTagNameNS("*", "response")).flatMap((x) => {
      const href = x.getElementsByTagNameNS("DAV:", "href")[0]?.textContent?.trim(), ics = x.getElementsByTagNameNS("*", "calendar-data")[0]?.textContent;
      return href && ics ? [{ href: new URL(href, cal.url).href, etag: x.getElementsByTagNameNS("*", "getetag")[0]?.textContent?.trim() ?? "", ics }] : [];
    });
  }
  private async get(href: string): Promise<Got | null> {
    const r = await this.dav("GET", href); if (r.status === 404 || r.status === 410) return null; if (r.status >= 400) throw new Error(`Apple Calendar answered ${r.status}.`);
    return { href, ics: r.text, etag: this.etag(r), raw: true };
  }
  private etag(r: { headers?: Record<string, string> }) { return Object.entries(r.headers ?? {}).find(([k]) => k.toLowerCase() === "etag")?.[1] ?? ""; }
  async connect(user: string, pass: string, server = "https://caldav.icloud.com/") {
    const href = (d: Document | Element, tag: string) => d.getElementsByTagNameNS("*", tag)[0]?.getElementsByTagNameNS("*", "href")[0]?.textContent?.trim() ?? ""; this.halt = { until: 0, why: "" }; this.said.clear();
    const who = href(await this.props(server, "<d:current-user-principal/>", "0", user, pass), "current-user-principal"); if (!who) throw new Error("This address has no calendars.");
    const principal = new URL(who, server).href, at = href(await this.props(principal, "<c:calendar-home-set/>", "0", user, pass), "calendar-home-set"); if (!at) throw new Error("No calendars were found in this account.");
    const home = new URL(at, principal).href, cals = (await this.calendars(home, user, pass)).map(({ url, name, write }) => ({ url, name, write }));
    this.p.app.secretStorage.setSecret(SECRET, pass); this.cache.clear(); this.listed = null; this.unanswered = false; await this.keep({ apple: { user, home, into: cals.find((c) => c.write)?.url ?? "", cals, hidden: [] } }); await this.pull();
  }
  async leave() { if (this.writes === "apple") this.writes = ""; this.p.app.secretStorage.setSecret(SECRET, ""); this.cache.clear(); this.listed = null; this.unanswered = false; await this.keep({ apple: null }); await this.pull(); }
  async apple(c: Partial<Apple>) { if (this.set.apple) { await this.keep({ apple: { ...this.set.apple, ...c } }); await this.pull(); } }

  // ---- any calendar by its private link ----
  async addLink(url: string) {
    url = url.trim().replace(/^webcals?:\/\//i, "https://"); if (!/^https:\/\//i.test(url)) throw new Error("Paste a link that starts with https:// or webcal://");
    const text = await this.fetch(url), name = /^X-WR-CALNAME[^:]*:(.*)$/m.exec(text)?.[1]?.trim() || new URL(url).hostname; await this.keep({ links: [...this.set.links.filter((l) => l.url !== url), { url, name }] }); await this.pull(); return name;
  }
  async dropLink(url: string) { await this.keep({ links: this.set.links.filter((l) => l.url !== url) }); await this.pull(); }
  private async fetch(url: string) { const r = await within(requestUrl({ url, throw: false }), 45, "The calendar did not answer in time."); if (r.status >= 400 || !/BEGIN:VCALENDAR/.test(r.text)) throw new Error("That link is not a calendar" + (r.status >= 400 ? ` (${r.status}).` : ".")); return r.text; }

  /** Events from one month back to a year ahead, repeats laid out. */
  static read(text: string, from: string, tag: string): CalEvent[] {
    const root = new ICAL.Component(ICAL.parse(text)), out: CalEvent[] = [], a = moment().subtract(35, "days"), z = moment().add(370, "days");
    for (const t of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(new ICAL.Timezone(t));
    const all = root.getAllSubcomponents("vevent").map((c) => new ICAL.Event(c)), single = all.filter((e) => e.isRecurrenceException()), main = all.filter((e) => !e.isRecurrenceException());
    const put = (e: ICAL.Event, s: ICAL.Time, n: ICAL.Time) => {
      if (String(e.component.getFirstPropertyValue("status") ?? "") === "CANCELLED") return;
      const date = (t: ICAL.Time, name: string) => { const zone = String((e.component.getFirstProperty(name) ?? e.component.getFirstProperty("dtstart"))?.getParameter("tzid") ?? ""); return (zone && !t.isDate && t.zone?.tzid === "floating" && inZone(t, zone)) || t.toJSDate(); };
      const b = moment(date(s, "dtstart")), f = moment(n ? date(n, "dtend") : b), day = s.isDate, first = day ? moment(s.toString().slice(0, 10)) : b, last = day ? moment((n ?? s).toString().slice(0, 10)).subtract(1, "day") : f.clone().subtract(1, "second");
      for (const d of spread(first, last, a, z))
        out.push({ id: tag + e.uid, day: d.format("YYYY-MM-DD"), time: day || !d.isSame(first, "day") ? "" : b.format("HH:mm"), end: day ? "" : f.format("HH:mm"), name: e.summary || "Event", from, place: e.location || undefined });
    };
    const early = a.clone().subtract(31, "days");
    // One that can't be read does not hide the others. A single day of a series that came alone is shown too.
    for (const e of [...main, ...single.filter((x) => !main.some((m) => m.uid === x.uid))]) try {
      if (!e.isRecurrenceException()) single.filter((x) => x.uid === e.uid).forEach((x) => e.relateException(x));
      if (e.isRecurrenceException() || !e.isRecurring()) { put(e, e.startDate, e.endDate); continue; }
      // Only the days near today count against the limit, so that an old series goes on.
      const it = e.iterator(); for (let n = 0, all = 0, t = it.next(); t && n < 4000 && all < 1e5; t = it.next(), all++) { const j = moment(t.toJSDate()); if (j.isAfter(z)) break; if (j.isBefore(early)) continue; n++; const o = e.getOccurrenceDetails(t); put(o.item, o.startDate, o.endDate); }
    } catch (x) { console.warn("Base Desk: an event was not read", from, x); }
    return out;
  }

  /** Gets what is new, takes over changes made there, then sends ours. Google and links only every 15 minutes, unless asked for all. */
  pull(all = true): Promise<void> {
    if (this.busy && (this.busyAll || !all)) return this.busy;
    this.busyAll = all; const p: Promise<void> = this.queue(() => this.work(all)).finally(() => { if (this.busy === p) this.busy = null; }); return (this.busy = p);
  }
  private async work(all: boolean) {
    const before = JSON.stringify([this.events, this.error]), got: CalEvent[] = [], bad: string[] = [], skip = new Set<string>(), ap = this.set.apple; this.moved = false; await this.claim();
    if (ap && this.pass()) try { await this.fromApple(ap, got, skip); } catch (e) { bad.push("Apple: " + (e as Error).message); if (this.halt.until === Infinity) this.say(`${this.halt.why} Nothing is read or sent until you connect again in Settings, Base Desk, Calendar.`); }
    if (all || Date.now() - this.slow >= SLOW) { this.slow = Date.now(); this.others = await this.fromOthers(); }
    got.push(...this.others.events); bad.push(...this.others.bad);
    // A calendar that did not answer keeps what was last seen of it.
    if (!bad.length) this.events = got; else { const has = new Set(got.map((e) => e.from)); this.events = [...got, ...this.events.filter((e) => !has.has(e.from))]; }
    this.error = bad.join("\n"); const sent = Object.keys(this.sent("apple"));
    if (this.writes) await this.out(skip).catch((e) => { this.error = [this.error, (e as Error).message].filter(Boolean).join("\n"); });
    // What a file here was sent as is shown by the file, not a second time as a calendar's event. So is a finished one, unless it is known to stay in the calendar.
    const items = this.items().filter((i) => i.uid), open = new Set([...sent, ...items.map((i) => i.uid)]), same = new Set(items.map((i) => `${i.day}|${i.time}|${i.name}`)), stays = this.stays();
    const id = (e: CalEvent) => e.uid ?? e.id.slice(2), files = new Set(this.p.app.vault.getMarkdownFiles().map((f) => String(this.p.store.fm(f).calendar ?? "")));
    if (this.events.some((e) => id(e).endsWith("@base-desk") && !open.has(id(e)) && !files.has(id(e)))) for (const u of await this.trashed()) files.add(u);
    this.events = this.events.filter((e) => { const uid = id(e); return uid.endsWith("@base-desk") ? !open.has(uid) && (stays.includes(uid) || !files.has(uid)) : e.id.startsWith("a:") || !same.has(`${e.day}|${e.time}|${e.name}`); });
    this.p.app.saveLocalStorage(SEEN, this.events.slice(0, 3000));
    const failed = this.p.app.loadLocalStorage(FAILED) as number | null; this.p.app.saveLocalStorage(FAILED, this.error ? failed ?? Date.now() : null);
    if (this.moved || JSON.stringify([this.events, this.error]) !== before) this.p.eachDesk((d) => d.refresh());
  }
  private async fromOthers() {
    const got: CalEvent[] = [], bad: string[] = [];
    for (const l of this.set.links) try { got.push(...Calendars.read(await this.fetch(l.url), l.name, "l:").map((e) => ({ ...e, locked: "it comes from a link" }))); } catch (e) { bad.push(`${l.name}: ${(e as Error).message}`); }
    if (this.google.on) try {
      await this.g.refreshAllCalendars?.(); const mine = new Set(Object.values(this.sent<Sent>("google")).map((s) => s.id));
      for (const e of this.g.getAllEvents() as any[]) { if (mine.has(e.id)) continue;
        const at = moment(e.allDay ? String(e.start).slice(0, 10) : e.start), to = e.end ? moment(e.allDay ? String(e.end).slice(0, 10) : e.end) : at.clone();
        for (const d of spread(at, to.clone().subtract(1, e.allDay ? "day" : "second"), moment().subtract(35, "days"), moment().add(370, "days"))) got.push({ id: "g:" + e.id, day: d.format("YYYY-MM-DD"), time: e.allDay || !d.isSame(at, "day") ? "" : at.format("HH:mm"), end: e.allDay || !e.end ? "" : to.format("HH:mm"), name: e.title, from: "Google", url: e.url, place: e.location, locked: "it is from Google" }); }
    } catch (e) { bad.push("Google: " + (e as Error).message); }
    return { events: got, bad };
  }

  /** One question tells which calendars changed; only those are read again. */
  private async fromApple(ap: Apple, got: CalEvent[], skip: Set<string>) {
    this.unanswered = true;
    const first = this.items(), cals = (this.listed = await this.calendars(ap.home)), links = this.writes === "apple", sent = links ? this.sent<Rec | Sent>("apple") : {}, day = moment().format("YYYY-MM-DD"), fresh = new Set<string>();
    const utc = (m: moment.Moment) => m.utc().format("YYYYMMDD[T]HHmmss[Z]"), range = `<c:time-range start="${utc(moment().subtract(35, "days"))}" end="${utc(moment().add(370, "days"))}"/>`;
    const need = cals.filter((c) => !ap.hidden.includes(c.url) || c.url === ap.into || Object.values(sent).some((r) => "href" in r && r.href.startsWith(c.url)));
    for (const c of need) {
      const had = this.cache.get(c.url); if (had && had.day === day && (c.ctag ? had.ctag === c.ctag : Date.now() - had.at < SLOW)) continue;
      const list = await this.query(c, range), events: CalEvent[] = [];
      for (const g of list) try { const f = facts(g.ics); events.push(...Calendars.read(g.ics, c.name, "a:").map((e) => ({ ...e, href: g.href, etag: g.etag, uid: f.uid, locked: c.write ? f.locked : NOWRITE, start: f.start, at: f.at, minutes: f.minutes }))); } catch (e) { console.warn("Base Desk: an event was not read", g.href, e); }
      this.cache.set(c.url, { ctag: "", next: c.ctag, day, at: Date.now(), list, events }); fresh.add(c.url);
    }
    for (const c of need) if (!ap.hidden.includes(c.url)) got.push(...this.cache.get(c.url)!.events);
    this.unanswered = false;
    let whole = false; try { whole = !links || (await this.back(ap, first, need, fresh, sent, skip)); }
    // The mark is kept only when everything in it was taken over.
    finally { for (const u of fresh) { const k = this.cache.get(u)!; if (whole) k.ctag = k.next; else k.at = 0; } }
  }
  private cached(cals: { url: string }[], uid: string, href = "") {
    const all = cals.flatMap((c) => this.cache.get(c.url)?.list ?? []);
    return (href ? all.find((g) => path(g.href) === path(href)) : undefined) ?? all.find((g) => { try { return facts(g.ics).uid === uid; } catch { return false; /* not readable */ } });
  }
  private async find(cals: { url: string; name: string }[], uid: string) {
    let found: Got | undefined; const text = uid.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    for (const c of cals) found ??= (await this.query(c, `<c:prop-filter name="UID"><c:text-match collation="i;octet">${text}</c:text-match></c:prop-filter>`)).find((g) => facts(g.ics).uid === uid);
    return found;
  }
  private tried() { return (this.p.app.loadLocalStorage(TRIED) as Record<string, Tried> | null) ?? {}; }
  private trying(uid: string, t?: Tried) { const all = this.tried(); if (t) all[uid] = t; else delete all[uid]; this.p.app.saveLocalStorage(TRIED, all); }
  /** A write whose answer is lost stays noted, so that it is known again as ours. A refused one was not made. */
  private async send(uid: string, t: Tried, url: string, ics: string, head: Record<string, string>) {
    const had = this.tried()[uid]; this.trying(uid, t);
    const r = await this.dav("PUT", url, ics, head); this.trying(uid, r.status >= 400 ? had : undefined); return r;
  }
  /** Apple holds what was last sent from here and not answered: that is what both agreed on, not a change made there. */
  private ours(uid: string, r: Rec, got: Got, sent: Record<string, Rec | Sent>) {
    const t = this.tried()[uid]; if (!t || got.etag === r.etag) return;
    const f = facts(got.ics);
    if (!moved(f, t.there) && f.minutes === t.there.minutes) { r.here.start = t.here.start; r.here.end = t.here.end; Object.assign(r.there, { start: f.start, at: f.at, minutes: f.minutes }); }
    if (f.title === t.there.title) { r.here.title = t.here.title; r.there.title = f.title; }
    sent[uid] = r; this.save("apple", sent); this.trying(uid);
  }
  /** What was changed or moved in Apple Calendar changes here too. A deletion there changes nothing here but stops the sending. False: something was left for the next time. */
  private async back(ap: Apple, first: Item[], need: Listed[], fresh: Set<string>, sent: Record<string, Rec | Sent>, skip: Set<string>) {
    const cals = this.listed!, now = this.one(this.items(), sent), was = this.one(first, sent), gone: [Item, Rec][] = [], bad: string[] = [], one = async (it: Item, r: Rec, got: Got) => { try { if (!(await this.settle(ap, it, r, sent, skip, got))) whole = false; } catch (e) { whole = false; skip.add(it.uid); bad.push((e as Error).message); } }, fail = () => { if (bad.length) throw new Error([...new Set(bad)].join("\n")); }, from = moment().subtract(30, "days").format("YYYY-MM-DD"), to = moment().add(365, "days").format("YYYY-MM-DD"); let whole = true;
    for (const uid of Object.keys(sent)) {
      const it = now.get(uid); if (!it) continue; const r = this.record(ap, sent, uid, it); if (!r) continue;
      // Changed here while the calendars were read: both are looked at the next time.
      const had = was.get(uid); if (!had || JSON.stringify(hereOf(had)) !== JSON.stringify(hereOf(it))) { skip.add(uid); whole = false; continue; }
      let seen: Got | null | undefined = this.cached(need, uid, r.href);
      if (!seen) {
        const c = cals.find((x) => r.href.startsWith(x.url)), day = r.there.start.slice(0, 10); if (c && (!fresh.has(c.url) || day < from || day > to)) continue;
        seen = await this.get(r.href); if (!seen) { gone.push([it, r]); continue; }
      }
      delete r.resend; r.href = seen.href; if (seen.etag && seen.etag === r.etag) continue;
      await one(it, r, seen);
    }
    // Gone from its place: moved to another calendar, or deleted. Every calendar has to answer before it counts as deleted.
    const lost: [Item, Rec][] = [];
    for (const [it, r] of gone) {
      const found = await this.find(cals, it.uid);
      if (!found) lost.push([it, r]); else { r.href = found.href; await one(it, r, found); }
    }
    const names: string[] = [];
    for (const [it, r] of lost) {
      if (!r.resend) {
        skip.add(it.uid);
        await this.silence(it); names.push(`"${it.name}"`);
      }
      delete sent[it.uid]; this.save("apple", sent);
    }
    if (names.length) this.say(`${names.join(", ")} ${names.length > 1 ? "were" : "was"} deleted in Apple Calendar. ${names.length > 1 ? "They stay" : "It stays"} here as before and ${names.length > 1 ? "are" : "is"} no longer sent.`);
    fail(); return whole;
  }

  /** The record of a task or meeting, also one from an earlier version. None for another account. */
  private record(ap: Apple, sent: Record<string, Rec | Sent>, uid: string, it?: Item): Rec | null {
    let r = sent[uid]; if (!r) return null;
    if (!("here" in r)) {
      const m = /\|(\d{4}-\d\d-\d\d)\|([^|]*)\|(.*)\|([^|]*)$/s.exec(r.mark); if (!m || !ap.into) { delete sent[uid]; return null; }
      const [, day, time, title, tail] = m, end = /^to ([\d:]+);/.exec(tail)?.[1] ?? "", start = day + (time ? "T" + time : "");
      r = sent[uid] = { path: r.path, href: this.at(ap.into, uid), etag: "", resend: !!it && r.mark !== it.mark, here: { start, end: !it || it.end ? end : "", title, rings: tail.replace(/^to [^;]*;/, "") }, there: { start, minutes: lasting(time, end) || std(it?.kind ?? "task", start), title } };
      this.save("apple", sent);
    }
    if (!r.href.startsWith(ap.home)) { delete sent[uid]; return null; }
    return r;
  }
  /** Three ways: here against what it was here, there against what it was there. Changed on both sides, Apple's stays. */
  private async settle(ap: Apple, it: Item, r: Rec, sent: Record<string, Rec | Sent>, skip: Set<string>, seen?: Got): Promise<boolean> {
    let got: Got | null | undefined = seen;
    for (let again = false; ; ) {
      got ??= await this.get(r.href); if (!got) return true;
      if (r.again) { await this.adopt(ap, it, got, sent, skip); return true; }
      this.ours(it.uid, r, got, sent);
      const f = facts(got.ics), now = hereOf(it), write = this.listed?.find((c) => r.href.startsWith(c.url)) ?? ap.cals.find((c) => r.href.startsWith(c.url)), locked = write && !write.write ? NOWRITE : f.locked;
      const read = !f.locked || f.locked === GUESTS, pullT = read && (moved(f, r.there) || f.minutes !== r.there.minutes), pullN = read && !!f.title && f.title !== r.there.title;
      const sendT = !pullT && (now.start !== r.here.start || now.end !== r.here.end), sendN = !pullN && now.title !== r.here.title, sendR = now.rings !== r.here.rings;
      // Writing needs the file as it stands on the server, not as a search gave it.
      if ((sendT || sendN || sendR) && !got.raw) { got = null; continue; }
      if (pullT || pullN) { if (!(await this.take(it, r, f, pullT, pullN))) { skip.add(it.uid); return false; } skip.add(it.uid); r.etag = ""; sent[it.uid] = r; this.save("apple", sent); }
      const after = hereOf(it), done = () => { r.path = it.file.path; sent[it.uid] = r; this.save("apple", sent); return true; };
      if (!sendT && !sendN && !sendR) { r.etag = got.etag; if (read) r.there = thereOf(f); return done(); }
      const mine = () => { if (sendT) { r.here.start = after.start; r.here.end = after.end; } if (sendN) r.here.title = after.title; if (sendR) r.here.rings = after.rings; };
      if (locked) { this.say(`"${it.name}" is read only in Apple Calendar: ${locked}. Your change stays here.`); mine(); r.etag = got.etag; return done(); }
      const c: Change = {};
      // A length that was not changed here stays as the calendar has it.
      if (sendT) { if (after.start !== r.here.start) c.start = after.start; c.minutes = long(after) || (!own(r.here) && after.start.length === r.there.start.length ? r.there.minutes : std(it.kind, after.start)); }
      if (sendN) c.title = after.title;
      if (sendR) c.rings = { was: rings(r.here.rings), now: rings(after.rings), name: after.title };
      const ics = patch(got.ics, c);
      if (ics === got.ics) { mine(); r.etag = got.etag; r.there = thereOf(f); return done(); }
      if (!got.etag) throw new Error(`Apple Calendar gave no version of "${it.name}", so it was not changed.`);
      const put = await this.send(it.uid, { here: after, there: thereOf(facts(ics)) }, r.href, ics, { "If-Match": got.etag });
      if (put.status === 412) { if (again) throw new Error(`"${it.name}" keeps changing in Apple Calendar. It is tried again later.`); again = true; got = null; continue; }
      if (put.status >= 400) throw new Error(`Apple Calendar did not take "${it.name}" (${put.status}).`);
      mine(); r.etag = this.etag(put); r.there = thereOf(facts(ics)); this.remember({ href: r.href, etag: r.etag, ics }); return done();
    }
  }
  /** Writes what Apple has into the file. False: the file changed meanwhile and nothing was written. */
  private async take(it: Item, r: Rec, f: Facts, time: boolean, name: boolean) {
    // A repeating event that went on: the calendar holds the day it went on to, or still the one in the file.
    if (it.from && r.there.start.slice(0, 10) !== it.day) it.day = it.from;
    const file = it.from ?? it.day, onward = file !== it.day, meeting = it.kind === "meeting", c = taskConfig(this.p.app, this.p.settings.root), was = hereOf(it), had = long(was) || std(it.kind, was.start);
    if (time && (was.start !== r.here.start || was.end !== r.here.end) && (was.start !== f.start || (!!own(was) && long(was) !== f.minutes))) this.say(`"${it.name}": the time changed here and in Apple Calendar. Apple's is used: ${when(f.start, f.minutes)}. Here it was ${when(was.start, had)}.`);
    if (name && was.title !== r.here.title && was.title !== f.title) this.say(`The name changed here and in Apple Calendar. Apple's is used: "${f.title}". Here it was "${was.title}".`);
    const day = f.start.slice(0, 10), t = f.start.slice(11), z = moment(f.start).add(f.minutes, "minutes"), clock = z.clone().startOf("day").diff(moment(day), "days") * 1440 + z.hour() * 60 + z.minute(), end = t && f.minutes > 0 && clock < 48 * 60 ? after("00:00", clock) : ""; let same = true, ours = it.end;
    await this.p.store.props(it.file, (m) => {
      const at = meeting ? String(m.date ?? it.day).slice(0, 10) + "T" + (/^\d\d:\d\d/.exec(String(m.time ?? ""))?.[0] ?? "") : String(m[!m[c.scheduled] && m[c.due] ? c.due : c.scheduled] ?? "");
      const tm = meeting ? at.slice(11) : /T(\d\d:\d\d)/.exec(at)?.[1] ?? "", e = ownEnd(m, meeting);
      same = at.slice(0, 10) === file && tm === it.time && (lasting(tm, e) ? e : "") === it.end && (meeting ? this.p.store.name(it.file) : String(m[c.title] ?? it.file.basename)) === it.name; if (!same) return;
      if (time) {
        const had = !!e, longer = f.minutes !== r.there.minutes;
        if (onward) { m[c.scheduled] = it.day + String(m[c.scheduled] || m[c.due]).slice(10); delete m[c.origin]; }
        if (meeting) { m.date = day; if (t) { m.time = t; delete m.allDay; } else { delete m.time; m.allDay = true; if (had) { delete m.end; delete m.calendarEnd; } } } else this.p.store.moveDate(m, f.start);
        // An end of ours follows. Without one, only a length that was changed there is written, and never over another `end`.
        if (t && had) { if (end) m.end = end; else { delete m.end; delete m.calendarEnd; } } else if (t && longer && end && m.end === undefined) { m.end = end; if (!meeting) m.calendarEnd = true; /* not `event`: a to-do stays one, and is late when its day is over */ }
        ours = lasting(t, ownEnd(m, meeting)) ? String(m.end) : "";
      }
      if (name && !meeting) m[c.title] = f.title;
    });
    if (!same) return false;
    if (time) { it.day = day; it.time = t; it.end = ours; r.here.start = hereOf(it).start; r.here.end = ours; r.there.start = f.start; r.there.at = f.at; r.there.minutes = f.minutes; }
    if (name) { if (meeting) await this.p.store.rename(it.file, f.title); it.name = meeting ? this.p.store.name(it.file) : f.title; r.here.title = it.name; r.there.title = f.title; }
    this.moved = true; await sleep(300); return true;
  }
  /** Our own write is what is there now, so an older answer is never taken for a change. */
  private remember(g: Got) { for (const [url, k] of this.cache) if (g.href.startsWith(url)) k.list = [...k.list.filter((x) => path(x.href) !== path(g.href)), g]; }

  private sent<T = Sent>(to: string) { return (this.p.app.loadLocalStorage(SENT + to) as Record<string, T> | null) ?? {}; }
  private save(to: string, sent: unknown) { this.p.app.saveLocalStorage(SENT + to, sent); }
  /** What goes out: open tasks with a day, and meetings. Not what was deleted in the calendar. */
  private items() {
    const s = this.p.store, out: Item[] = [], conf = taskConfig(this.p.app, this.p.settings.root);
    const add = (file: TFile, kind: Item["kind"], name: string, day: string, time: string, repeats: boolean) => {
      // "off" with a day leaves out only that day of a repeating task.
      const fm = s.fm(file), next = kind === "task" ? ahead(fm, conf)[0] : undefined, from = next ? day : undefined; day = next ?? day;
      const was = String(fm.calendar ?? ""), off = /^off (\d{4}-\d\d-\d\d)$/.exec(was)?.[1], uid = off ? "" : was; if (uid === "off" || off === day || !/^\d{4}-\d\d-\d\d$/.test(day)) return;
      const e = ownEnd(fm, kind === "meeting"), end = lasting(time, e) ? e : "", ring = this.p.work.alarmMinutes(file, moment(`${day}T${time || "00:00"}`), next).map((n) => n + ";").join("");
      out.push({ uid, file, kind, repeats, name, day, time, end, from, rings: ring, mark: `${file.path}|${day}|${time}|${name}|` + (end ? `to ${end};` : "") + ring });
    };
    for (const t of s.tasks()) if (t.date && t.line === null && !t.done) add(t.file, "task", t.title, t.date, t.time ?? "", t.recurring);
    for (const m of s.all("meeting")) add(m, "meeting", s.name(m), s.dayOf(m), /^\d\d:\d\d/.exec(String(s.fm(m).time ?? ""))?.[0] ?? "", false);
    return out;
  }
  /** One file for each: the one the record names, and never a copy from another device while the file itself is there. */
  private one(list: Item[], sent: Record<string, { path: string }>) {
    const out = new Map<string, Item>(); for (const i of [...list].sort((a, b) => +(b.file.path === sent[b.uid]?.path) - +(a.file.path === sent[a.uid]?.path) || copiesLast(a.file, b.file))) if (i.uid && !out.has(i.uid)) out.set(i.uid, i);
    return out;
  }
  /** The calendar ids of the files in Trash. */
  private async trashed() {
    const out = new Set<string>(); for (const t of await this.p.store.trashed()) for (const p of t.paths) if (p.endsWith(".md")) { const u = /^calendar:[ \t]*["']?([^"'\r\n]+?)["']?[ \t]*$/m.exec(await this.p.app.vault.adapter.read(`${t.dir}/${p}`))?.[1]; if (u) out.add(u); }
    return out;
  }
  private stays() { return (this.p.app.loadLocalStorage(STAYS) as string[] | null) ?? []; }
  /** Done, without a day, or in Trash. A file that is only missing, or not read yet, deletes nothing. */
  private async over() {
    const s = this.p.store, v = this.p.app.vault, holds = new Map<string, TFile[]>(), tasks = s.tasks(); let trash: Set<string> | null = null;
    for (const f of v.getMarkdownFiles()) { const u = String(s.fm(f).calendar ?? ""); if (u) holds.set(u, [...(holds.get(u) ?? []), f]); }
    return async (uid: string, at: string) => {
      const has = holds.get(uid); if (has) return has.every((f) => tasks.some((t) => t.file === f && t.line === null && (t.done || !t.date)));
      const f = v.getFileByPath(at); if (f && !this.p.app.metadataCache.getFileCache(f)) return false;
      trash ??= await this.trashed();
      return trash.has(uid);
    };
  }

  /** Something here changed. */
  touch() { if (!this.writes) return; window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.push().catch((e) => { this.error = (e as Error).message; }), 4000); }
  push(): Promise<void> { return this.queue(async () => { await this.claim(); await this.out(new Set()); }); }
  private async out(skip: Set<string>) {
    const to = this.writes; if (!to) return; const ap = this.set.apple; if (to === "apple" && (!ap || !this.pass() || Date.now() < this.halt.until)) return;
    const into = to === "apple" ? ap!.into : (this.google.cals().find((c) => c.primary && c.canWrite !== false) ?? this.google.cals().find((c) => c.canWrite))?.id; if (!into) return;
    const sent = this.sent<Rec & Sent>(to), list = this.items(), by = this.one(list, sent), old = moment().subtract(30, "days").format("YYYY-MM-DD"), live = new Set<string>(), bad: string[] = [];
    // One that fails does not hold up the others.
    const each = async (go: () => Promise<unknown>) => { if (Date.now() >= this.halt.until) await go().catch((e) => { bad.push((e as Error).message); }); };
    for (const i of list) {
      if (i.uid) { if (by.get(i.uid) !== i) continue; live.add(i.uid); if (skip.has(i.uid)) continue; }
      await each(async () => {
        if (to === "google") { await this.toGoogle(i, into, sent, old, live); return; }
        const r = this.record(ap!, sent, i.uid, i);
        if (r) { if (JSON.stringify(hereOf(i)) !== JSON.stringify(r.here)) await this.settle(ap!, i, r as Rec & Sent, sent, skip); }
        else if (i.day >= old) await this.create(ap!, i, sent, skip, live);
      });
    }
    // Done, trashed or without a day any more: it leaves the calendar.
    const left = Object.entries(sent).filter(([uid]) => !live.has(uid) && !skip.has(uid)), over = left.length ? await this.over() : null;
    for (const [uid, s] of left) await each(async () => {
      if (!(await over!(uid, s.path))) return;
      if (to === "google") { const raw = s.id ? this.googleId(s.id) : null; if (raw && (await this.reach(s, () => this.g.deleteEvent(raw[0], raw[1]))) === "far") return; delete sent[uid]; this.save(to, sent); }
      else await this.drop(ap!, uid, sent);
    });
    if (bad.length) throw new Error([...new Set(bad)].join("\n"));
  }
  /** Nothing is known of it yet. It is made only where no calendar has one; where one does and differs, both stay as they are. */
  private async create(ap: Apple, i: Item, sent: Record<string, Rec | Sent>, skip: Set<string>, live: Set<string>) {
    if (this.unanswered) return;
    const fresh = !i.uid;
    if (fresh) { const uid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}@base-desk`; await this.p.store.props(i.file, (m) => { if (!m.calendar || String(m.calendar).startsWith("off ")) m.calendar = uid; i.uid = String(m.calendar); }); }
    live.add(i.uid); const now = hereOf(i), back = this.kept()[i.uid], at = back?.href.startsWith(ap.home) ? back.href : this.at(ap.into, i.uid);
    const found = fresh ? undefined : (this.cached(ap.cals, i.uid) ?? (await this.find(this.listed ?? ap.cals, i.uid))); if (found) { await this.adopt(ap, i, found, sent, skip); return; }
    let ics: string;
    if (back) { const f = facts(back.ics); ics = patch(back.ics, { start: now.start, minutes: long(now) || (f.start.length === now.start.length ? f.minutes : std(i.kind, now.start)), title: now.title, rings: { was: [], now: rings(now.rings), name: now.title } }); }
    else {
      const utc = (m: moment.Moment) => m.clone().utc().format("YYYYMMDD[T]HHmmss[Z]"), a = moment(now.start), z = a.clone().add(long(now) || std(i.kind, now.start), "minutes");
      ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Base Desk//EN", "BEGIN:VEVENT", "UID:" + i.uid, "DTSTAMP:" + utc(moment()), ...(i.time ? ["DTSTART:" + utc(a), "DTEND:" + utc(z)] : ["DTSTART;VALUE=DATE:" + a.format("YYYYMMDD"), "DTEND;VALUE=DATE:" + a.clone().add(1, "day").format("YYYYMMDD")]), "SUMMARY:" + esc(i.name), "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
      const ring = rings(i.rings); if (ring.length) ics = patch(ics, { rings: { was: [], now: ring, name: i.name } });
    }
    const put = await this.send(i.uid, { here: now, there: thereOf(facts(ics)) }, at, ics, { "If-None-Match": "*" });
    if (put.status === 412) { const g = await this.get(at); if (g) await this.adopt(ap, i, g, sent, skip); return; }
    if (put.status >= 400) throw new Error(`Apple Calendar did not take "${i.name}" (${put.status}).`);
    const etag = this.etag(put); sent[i.uid] = { path: i.file.path, href: at, etag, here: now, there: thereOf(facts(ics)) }; this.save("apple", sent); this.remember({ href: at, etag, ics });
  }
  /** An event that is there already, of which nothing is agreed: where it differs, both stay as they are. */
  private async adopt(ap: Apple, i: Item, g: Got, sent: Record<string, Rec | Sent>, skip: Set<string>) {
    const f = facts(g.ics), here = hereOf(i), t = this.tried()[i.uid], mine = !!t && !moved(f, t.there) && f.minutes === t.there.minutes && f.title === t.there.title;
    if (mine) { this.trying(i.uid); await this.settle(ap, i, { path: i.file.path, href: g.href, etag: "", here: { ...t.here }, there: thereOf(f) }, sent, skip, g); return; }
    // A repeating event that went on, while the calendar still has the day of the file, only has to be sent.
    const now = { ...here }; if (i.from && f.start === i.from + now.start.slice(10)) now.start = f.start;
    const time = f.start !== now.start || (!!own(now) && long(now) !== f.minutes), name = !!f.title && f.title !== now.title, r: Rec = { path: i.file.path, href: g.href, etag: g.etag, here: { ...now }, there: thereOf(f) };
    if (!time && !name) { r.etag = ""; r.here.rings = ""; await this.settle(ap, i, r, sent, skip, g); return; }
    this.say(`"${i.name}" differs from Apple Calendar, which has "${f.title}", ${when(f.start, f.minutes)}. Here it is ${when(here.start, long(here) || std(i.kind, here.start))}. Nothing was changed. The next change on either side is taken over.`);
    sent[i.uid] = r; this.save("apple", sent);
  }
  /** The events deleted from here, kept for 30 days: a task that is opened again gets its notes and alarms back. */
  private kept() { const all = (this.p.app.loadLocalStorage(GONE) as Record<string, { at: number; href: string; ics: string }> | null) ?? {}; return Object.fromEntries(Object.entries(all).filter(([, x]) => x.at > Date.now() - 30 * 864e5)); }
  private hold(uid: string, g: Got) { this.p.app.saveLocalStorage(GONE, { ...this.kept(), [uid]: { at: Date.now(), href: g.href, ics: g.ics } }); }
  private async drop(ap: Apple, uid: string, sent: Record<string, Rec | Sent>) {
    const r = this.record(ap, sent, uid); if (!r) return; const forget = () => { delete sent[uid]; this.save("apple", sent); };
    for (let n = 0; n < 2; n++) {
      let got = await this.get(r.href); if (!got) { const other = await this.find(this.listed ?? ap.cals, uid); if (other) got = await this.get(other.href); } if (!got) return forget();
      this.ours(uid, r, got, sent);
      const f = facts(got.ics), cal = ap.cals.find((c) => got!.href.startsWith(c.url));
      // Changed or locked there: it stays in the calendar.
      if (f.locked || cal?.write === false || moved(f, r.there) || f.minutes !== r.there.minutes || f.title !== r.there.title) { this.say(`"${f.title}" was changed in Apple Calendar, so it stays there.`); this.p.app.saveLocalStorage(STAYS, [...this.stays().filter((u) => u !== uid), uid].slice(-500)); return forget(); }
      if (!got.etag) throw new Error(`Apple Calendar gave no version of "${f.title}", so it was not deleted.`);
      const x = await this.dav("DELETE", got.href, "", { "If-Match": got.etag }); if (x.status === 412) continue;
      if (x.status >= 400 && x.status !== 404 && x.status !== 410) throw new Error(`Apple Calendar answered ${x.status}.`);
      this.hold(uid, got); this.cache.forEach((k) => (k.list = k.list.filter((g) => path(g.href) !== path(got!.href)))); return forget();
    }
    throw new Error("An event keeps changing in Apple Calendar. It is tried again later.");
  }
  private async toGoogle(i: Item, into: string, sent: Record<string, Sent>, old: string, live: Set<string>) {
    if (i.day < old && !i.uid) return;
    let had: Sent | undefined = sent[i.uid]; if (i.uid) live.add(i.uid); if (had?.mark === i.mark) { delete had.miss; return; }
    // Making it was not answered. One of its name that came since may be ours: none is taken over and no second one made.
    if (had?.before && !had.left && !had.id) await this.reread();
    if (had?.before && this.namesakes(i, into).some((x) => !had!.before!.includes(x.id))) had.left = true;
    // Sent before, and nothing of it is known here: from another device, or before this one lost what it kept.
    if ((!had || had.left) && i.uid) {
      if (i.day < old || i.day > moment().add(AHEAD, "days").format("YYYY-MM-DD")) return; had = await this.theirs(i, into, sent);
      if (had) sent[i.uid] = had;
      if (had?.left) { this.save("google", sent); this.say(`Google Calendar already has "${i.name}" at that time, so Base added none and left it as it is. If it is an old copy from Base, delete it there.`); return; }
    }
    // TaskNotes only knows events up to 120 days ahead and could not change one beyond that, so such a day waits until it is near.
    const far = i.day > moment().add(AHEAD, "days").format("YYYY-MM-DD"); if (far && !had?.id) return;
    if (!i.uid) { i.uid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}@base-desk`; await this.p.store.props(i.file, (m) => { if (!m.calendar || String(m.calendar).startsWith("off ")) m.calendar = i.uid; i.uid = String(m.calendar); }); live.add(i.uid); }
    const a = moment(`${i.day}T${i.time || "00:00"}`), z = i.end ? (i.end < "24" ? moment(`${i.day}T${i.end}`) : moment(`${i.day}T${plus(i.end, -1440)}`).add(1, "day")) : i.time ? a.clone().add(i.kind === "meeting" ? 60 : 30, "minutes") : a.clone().add(1, "days");
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, ev = { summary: i.name, start: i.time ? { dateTime: a.format(), timeZone: zone } : { date: i.day }, end: i.time ? { dateTime: z.format(), timeZone: zone } : { date: a.clone().add(1, "day").format("YYYY-MM-DD") } };
    let id = had?.id; const raw = had && id ? this.googleId(id) : null;
    if (raw) {
      const got = await this.reach(had!, () => (far ? this.g.deleteEvent(raw[0], raw[1]) : this.g.updateEvent(raw[0], raw[1], ev)));
      // Only a second read that does not have it either counts as deleted.
      if (got === "gone" && !had!.miss) { had!.miss = true; this.save("google", sent); return; }
      if (got === "gone") { await this.silence(i); delete sent[i.uid]; this.save("google", sent); this.say(`"${i.name}" is not in Google Calendar any more. It stays here as before and is no longer sent.`); return; }
      if (got === "far") { this.say(`"${i.name}" is more than four months away in Google Calendar and can't be changed from here yet.`); return; }
      if (far) { delete sent[i.uid]; this.save("google", sent); return; }
      if (got !== "past") id = got?.id ?? id;
      else id = (await this.g.createEvent(into, ev))?.id;
    } else if (!far) {
      if (!id) { sent[i.uid] = { mark: "", path: i.file.path, at: `${i.day}|${i.time}|${i.name}`, before: this.namesakes(i, into).map((x) => x.id) }; this.save("google", sent); }
      id = (await this.g.createEvent(into, ev))?.id ?? id;
    }
    sent[i.uid] = { mark: i.mark, path: i.file.path, id, at: `${i.day}|${i.time}|${i.name}` }; this.save("google", sent);
    // Google's id goes into the file, so that another device changes this event and makes no second one.
    if (id && this.p.store.fm(i.file).calendarGoogle !== id) await this.p.store.props(i.file, (m) => { m.calendarGoogle = id; });
  }
  private namesakes(i: Item, into: string) { return (this.g.getAllEvents() as any[]).filter((x) => String(x.id).startsWith(`google-${into}-`) && x.title === i.name && !x.allDay === !!i.time && (i.time ? moment(x.start).format("YYYY-MM-DDTHH:mm") === `${i.day}T${i.time}` : String(x.start).slice(0, 10) === i.day)); }
  private async reread() {
    const read = this.g.lastRead; await this.g.refreshAllCalendars?.({ propagateErrors: true });
    if (read !== undefined && this.g.lastRead === read) throw new Error("Google Calendar was not read. It is tried again.");
  }
  /** The event Google already has for it, only by the id in the file. One of the same name and start may be the user's own: left alone. */
  private async theirs(i: Item, into: string, sent: Record<string, Sent>): Promise<Sent | undefined> {
    await this.reread();
    const claimed = new Set(Object.values(sent).map((s) => s.id)), all = (this.g.getAllEvents() as any[]).filter((e) => !claimed.has(e.id)), id = this.p.store.fm(i.file).calendarGoogle;
    const e = all.find((x) => x.id === id), rec = { path: i.file.path, at: `${i.day}|${i.time}|${i.name}` };
    if (e) return { ...rec, mark: "", id: e.id };
    return this.namesakes(i, into).some((x) => !claimed.has(x.id)) ? { ...rec, mark: i.mark, left: true } : undefined;
  }
  /** A change of an event that Google has. When TaskNotes does not know it: "past" or "far" outside the days it reads, "gone" when it was read again and is not there. */
  private async reach(s: Sent, go: () => Promise<any>): Promise<any> {
    try { return await go(); } catch (e) {
      const read = this.g.lastRead; await this.g.refreshAllCalendars?.({ propagateErrors: true })?.catch(() => { throw e; });
      // A read that another one broke off, or without a connection, returns quietly and has read nothing.
      if (read !== undefined && this.g.lastRead === read) throw e;
      if ((this.g.getAllEvents() as any[]).some((x) => x.id === s.id) || !this.google.cals().some((c) => s.id!.startsWith(`google-${c.id}-`))) throw e;
      const day = s.at.slice(0, 10); return day < moment().subtract(55, "days").format("YYYY-MM-DD") ? "past" : day > moment().add(AHEAD + 5, "days").format("YYYY-MM-DD") ? "far" : "gone";
    }
  }
  /** Deleted in the calendar: the files stay as they are and are not sent again. */
  private async silence(i: Item) {
    for (const f of this.p.app.vault.getMarkdownFiles()) if (String(this.p.store.fm(f).calendar ?? "") === i.uid) await this.p.store.props(f, (m) => { m.calendar = i.repeats ? `off ${i.day}` : "off"; });
    this.moved = true;
  }
  private at(cal: string, uid: string) { return new URL(encodeURIComponent(uid.replace("@", "-")) + ".ics", cal.endsWith("/") ? cal : cal + "/").href; }
  private googleId(id: string): [string, string] | null { const cal = this.google.cals().find((c) => id.includes(c.id)); return cal ? [cal.id, id.slice(id.indexOf(cal.id) + cal.id.length + 1)] : null; }

  // ---- an event made in Apple Calendar, changed or deleted from here ----
  /** Changes it. Where it was changed there since it was shown, theirs stays. */
  edit(e: CalEvent, change: Pick<Change, "title" | "start" | "minutes">) {
    return this.write(e, async (got, f) => {
      const c = { ...change };
      if ((c.start !== undefined || c.minutes !== undefined) && (moved(f, { start: e.start!, at: e.at }) || f.minutes !== e.minutes)) { delete c.start; delete c.minutes; new Notice(`The time was changed in Apple Calendar meanwhile and stays: ${when(f.start, f.minutes)}. Yours was ${when(change.start ?? e.start!, change.minutes ?? e.minutes!)}.`, 15000); }
      if (c.title !== undefined && (f.title || "Event") !== e.name) { delete c.title; new Notice(`The name was changed in Apple Calendar meanwhile and stays: "${f.title}". Yours was "${change.title}".`, 15000); }
      const ics = patch(got.ics, c); return ics === got.ics ? 200 : (await this.dav("PUT", got.href, ics, { "If-Match": got.etag })).status;
    });
  }
  remove(e: CalEvent) {
    return this.write(e, async (got, f) => {
      if (moved(f, { start: e.start!, at: e.at }) || f.minutes !== e.minutes || (f.title || "Event") !== e.name) throw new Error(`"${e.name}" was changed in Apple Calendar meanwhile. Nothing was deleted.`);
      const s = (await this.dav("DELETE", got.href, "", { "If-Match": got.etag })).status; if (s < 300) this.hold(f.uid, got); return s;
    });
  }
  private async write(e: CalEvent, go: (got: Got, f: Facts) => Promise<number>) {
    try {
      await this.queue(async () => {
        for (let n = 0; n < 2; n++) {
          const got = e.href ? await this.get(e.href) : null; if (!got) throw new Error(`"${e.name}" is not in Apple Calendar any more.`);
          const f = facts(got.ics), cal = this.set.apple?.cals.find((c) => got.href.startsWith(c.url)), locked = cal?.write === false ? NOWRITE : f.locked;
          if (locked) throw new Error(`Read only: ${locked}.`);
          if (!got.etag) throw new Error("Apple Calendar gave no version of it, so it was not changed.");
          const s = await go(got, f); if (s === 412) continue; if (s >= 400) throw new Error(`Apple Calendar did not take it (${s}).`); return;
        }
        throw new Error(`"${e.name}" keeps changing in Apple Calendar. Try again.`);
      });
    } finally { this.cache.forEach((k, url) => { if (e.href?.startsWith(url)) this.cache.delete(url); }); this.busy = null; await this.pull(false); }
  }

  /** At once, when Obsidian comes to the front, and every minute while it is seen. */
  start() {
    const look = () => { if (document.visibilityState === "visible" && this.any) void this.pull(false).catch((e) => console.error("Base Desk: calendar", e)); };
    this.p.registerDomEvent(document, "visibilitychange", look); void this.pull().catch((e) => new Notice((e as Error).message)); return window.setInterval(look, 60000);
  }
  on(day: string) { return this.events.filter((e) => e.day === day); }
}
