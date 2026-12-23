import { within } from "./late";
import ICAL from "ical.js";
import { Notice, TFile, moment, requestUrl } from "obsidian";
import type BaseDesk from "./main";
import { TASKS } from "./engines";

export interface CalEvent { id: string; day: string; time: string; end: string; name: string; from: string; url?: string; place?: string }
interface Apple { user: string; home: string; into: string; cals: { url: string; name: string; write: boolean }[]; hidden: string[] }
interface Link { url: string; name: string }
export interface CalSettings { apple: Apple | null; links: Link[] }
/** What stands on this device: which calendar it writes to, and what it wrote. */
interface Sent { [uid: string]: { mark: string; path: string; id?: string; at: string } }
export const SECRET = "base-desk-apple-calendar";
const SENT = "base-desk-cal-sent-", WRITES = "base-desk-cal-writes", SEEN = "base-desk-cal-events";
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
/** Long lines are folded at 73 bytes, as the format asks. */
const fold = (l: string) => { const e = new TextEncoder(); let out = "", n = 0; for (const c of l) { const b = e.encode(c).length; if (n + b > 73) { out += "\r\n "; n = 1; } out += c; n += b; } return out; };

export class Calendars {
  events: CalEvent[] = []; error = ""; private timer = 0; private busy: Promise<void> | null = null;
  constructor(private p: BaseDesk) { this.events = (p.app.loadLocalStorage(SEEN) as CalEvent[] | null) ?? []; }
  private get set() { return this.p.settings.cal; }
  private keep(c: Partial<CalSettings>) { return this.p.set({ cal: { ...this.set, ...c } }, false); }
  /** "apple", "google" or nothing: where this device puts tasks and meetings. */
  get writes(): string { return (this.p.app.loadLocalStorage(WRITES) as string | null) ?? ""; }
  set writes(v: string) { this.p.app.saveLocalStorage(WRITES, v || null); }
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
    const auth = btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${pass}`)));
    const r = await within(requestUrl({ url, method, body: body || undefined, headers: { Authorization: "Basic " + auth, "Content-Type": body.startsWith("BEGIN") ? "text/calendar; charset=utf-8" : "application/xml; charset=utf-8", ...head }, throw: false }), 45, "The calendar did not answer in time.");
    if (r.status === 401 || r.status === 403) throw new Error("The calendar did not accept this name and password. Apple needs an app-specific password, not your normal one.");
    return r;
  }
  private async props(url: string, ask: string, depth: string, user?: string, pass?: string) {
    const r = await this.dav("PROPFIND", url, `<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${ask}</d:prop></d:propfind>`, { Depth: depth }, user, pass);
    if (r.status >= 400) throw new Error(`The calendar answered ${r.status}.`);
    return new DOMParser().parseFromString(r.text, "application/xml");
  }
  async connect(user: string, pass: string, server = "https://caldav.icloud.com/") {
    const href = (d: Document | Element, tag: string) => d.getElementsByTagNameNS("*", tag)[0]?.getElementsByTagNameNS("*", "href")[0]?.textContent?.trim() ?? "";
    const who = href(await this.props(server, "<d:current-user-principal/>", "0", user, pass), "current-user-principal"); if (!who) throw new Error("This address has no calendars.");
    const principal = new URL(who, server).href, at = href(await this.props(principal, "<c:calendar-home-set/>", "0", user, pass), "calendar-home-set"); if (!at) throw new Error("No calendars were found in this account.");
    const home = new URL(at, principal).href, list = await this.props(home, "<d:resourcetype/><d:displayname/><d:current-user-privilege-set/><c:supported-calendar-component-set/>", "1", user, pass), cals: Apple["cals"] = [];
    for (const r of Array.from(list.getElementsByTagNameNS("*", "response"))) {
      if (!r.getElementsByTagNameNS("urn:ietf:params:xml:ns:caldav", "calendar").length) continue; const comp = Array.from(r.getElementsByTagNameNS("*", "comp")).map((c) => c.getAttribute("name")); if (comp.length && !comp.includes("VEVENT")) continue;
      const rights = r.getElementsByTagNameNS("*", "current-user-privilege-set")[0], write = !rights || !!rights.getElementsByTagNameNS("DAV:", "write").length || !!rights.getElementsByTagNameNS("DAV:", "write-content").length || !!rights.getElementsByTagNameNS("DAV:", "all").length;
      cals.push({ url: new URL(r.getElementsByTagNameNS("DAV:", "href")[0].textContent!.trim(), home).href, name: r.getElementsByTagNameNS("DAV:", "displayname")[0]?.textContent?.trim() || "Calendar", write });
    }
    if (!cals.length) throw new Error("No calendars were found in this account.");
    this.p.app.secretStorage.setSecret(SECRET, pass); await this.keep({ apple: { user, home, into: cals.find((c) => c.write)?.url ?? "", cals, hidden: [] } }); await this.pull();
  }
  async leave() { if (this.writes === "apple") this.writes = ""; this.p.app.secretStorage.setSecret(SECRET, ""); await this.keep({ apple: null }); await this.pull(); }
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
      const b = moment(s.toJSDate()), f = moment(n?.toJSDate?.() ?? s.toJSDate()), day = s.isDate, first = day ? moment(s.toString().slice(0, 10)) : b, last = day ? moment((n ?? s).toString().slice(0, 10)).subtract(1, "day") : f.clone().subtract(1, "second");
      for (let d = first.clone().startOf("day"), i = 0; (i === 0 || !d.isAfter(last)) && i < 60; d.add(1, "day"), i++) if (!d.isBefore(a, "day") && !d.isAfter(z, "day"))
        out.push({ id: tag + e.uid, day: d.format("YYYY-MM-DD"), time: day || i ? "" : b.format("HH:mm"), end: day ? "" : f.format("HH:mm"), name: e.summary || "Event", from, place: e.location || undefined });
    };
    for (const e of main) {
      single.filter((x) => x.uid === e.uid).forEach((x) => e.relateException(x));
      if (!e.isRecurring()) { put(e, e.startDate, e.endDate); continue; }
      const it = e.iterator(); for (let n = 0, t = it.next(); t && n < 4000; t = it.next(), n++) { const j = moment(t.toJSDate()); if (j.isAfter(z)) break; if (j.isBefore(a.clone().subtract(31, "days"))) continue; const o = e.getOccurrenceDetails(t); put(o.item, o.startDate, o.endDate); }
    }
    return out;
  }

  /** Gets what is new, takes over changes made there, then sends ours. */
  pull(): Promise<void> { return (this.busy ??= this.work().finally(() => { this.busy = null; })); }
  private async work() {
    const got: CalEvent[] = [], bad: string[] = [], ours = new Map<string, { day: string; time: string; name: string }>(), ap = this.set.apple;
    if (ap && this.pass()) try {
      const utc = (m: moment.Moment) => m.utc().format("YYYYMMDD[T]HHmmss[Z]"), when = `<c:time-range start="${utc(moment().subtract(35, "days"))}" end="${utc(moment().add(370, "days"))}"/>`;
      for (const c of ap.cals.filter((x) => !ap.hidden.includes(x.url) || x.url === ap.into)) {
        const r = await this.dav("REPORT", c.url, `<?xml version="1.0"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">${when}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`, { Depth: "1" });
        if (r.status >= 400) throw new Error(`${c.name} answered ${r.status}.`);
        for (const d of Array.from(new DOMParser().parseFromString(r.text, "application/xml").getElementsByTagNameNS("*", "calendar-data"))) for (const e of Calendars.read(d.textContent ?? "", c.name, "a:")) { const uid = e.id.slice(2); if (uid.endsWith("@base-desk")) { if (!ours.has(uid)) ours.set(uid, e); } else if (!ap.hidden.includes(c.url)) got.push(e); }
      }
    } catch (e) { bad.push("Apple: " + (e as Error).message); }
    for (const l of this.set.links) try { got.push(...Calendars.read(await this.fetch(l.url), l.name, "l:").filter((e) => !e.id.endsWith("@base-desk"))); } catch (e) { bad.push(`${l.name}: ${(e as Error).message}`); }
    if (this.google.on) try {
      await this.g.refreshAllCalendars?.(); const mine = new Set(Object.values(this.sent("google")).map((s) => s.id));
      for (const e of this.g.getAllEvents() as any[]) { if (mine.has(e.id)) continue; const day = String(e.start).slice(0, 10), at = e.allDay ? null : moment(e.start); got.push({ id: "g:" + e.id, day: at ? at.format("YYYY-MM-DD") : day, time: at ? at.format("HH:mm") : "", end: at && e.end ? moment(e.end).format("HH:mm") : "", name: e.title, from: "Google", url: e.url, place: e.location }); }
    } catch (e) { bad.push("Google: " + (e as Error).message); }
    // A calendar that did not answer keeps what was last seen of it.
    if (!bad.length) this.events = got; else { const has = new Set(got.map((e) => e.from)); this.events = [...got, ...this.events.filter((e) => !has.has(e.from))]; }
    this.error = bad.join("\n"); this.p.app.saveLocalStorage(SEEN, this.events.slice(0, 3000));
    if (this.writes === "apple" && !bad.some((b) => b.startsWith("Apple"))) await this.back(ours);
    if (this.writes) await this.push().catch((e) => { this.error = (e as Error).message; });
    this.p.eachDesk((d) => d.refresh());
  }
  /** A task moved or renamed in Apple Calendar changes here too, unless it was changed here since. */
  private async back(there: Map<string, { day: string; time: string; name: string }>) {
    const sent = this.sent("apple"), now = this.items(); let any = false;
    for (const [uid, e] of there) {
      const s = sent[uid], it = now.find((i) => i.uid === uid); if (!s || !it || it.kind !== "task" || it.mark !== s.mark) continue;
      const at = `${e.day}|${e.time}|${e.name}`; if (at === s.at) continue;
      await this.p.app.fileManager.processFrontMatter(it.file, (m) => { m.scheduled = e.day + (e.time ? "T" + e.time : ""); if (e.name !== it.name) m.title = e.name; }); s.at = at; s.mark = `${it.file.path}|${e.day}|${e.time}|${e.name}|`; any = true;
    }
    if (any) { this.p.app.saveLocalStorage(SENT + "apple", sent); await sleep(300); }
  }

  private sent(to: string) { return (this.p.app.loadLocalStorage(SENT + to) as Sent | null) ?? {}; }
  /** What goes out: open tasks with a day, and meetings. */
  private items() {
    const s = this.p.store, out: { uid: string; file: TFile; kind: "task" | "meeting"; name: string; day: string; time: string; mark: string }[] = [];
    const add = (file: TFile, kind: "task" | "meeting", name: string, day: string, time: string) => { const uid = String(s.fm(file).calendar ?? ""); out.push({ uid, file, kind, name, day, time, mark: `${file.path}|${day}|${time}|${name}|` + (kind === "task" ? this.p.work.alarmMinutes(file, moment(`${day}T${time || "00:00"}`)).map((n) => n + ";").join("") : "") }); };
    for (const t of s.tasks()) if (t.date && t.line === null && !t.done) add(t.file, "task", t.title, t.date, t.time ?? "");
    for (const m of s.all("meeting")) { const fm = s.fm(m); add(m, "meeting", s.name(m), s.dayOf(m), String(fm.time ?? "").slice(0, 5)); }
    return out;
  }
  /** Something here changed. */
  touch() { if (!this.writes) return; window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.push().catch((e) => { this.error = (e as Error).message; }), 4000); }
  private pushing: Promise<void> = Promise.resolve();
  push(): Promise<void> { return (this.pushing = this.pushing.catch(() => {}).then(() => this.out())); }
  private async out() {
    const to = this.writes; if (!to) return; const sent = this.sent(to), list = this.items(), old = moment().subtract(30, "days").format("YYYY-MM-DD"), live = new Set<string>(), save = () => this.p.app.saveLocalStorage(SENT + to, sent);
    const into = to === "apple" ? this.set.apple?.into : (this.google.cals().find((c) => c.primary && c.canWrite !== false) ?? this.google.cals().find((c) => c.canWrite))?.id; if (!into) return;
    for (const i of list) {
      if (i.day < old && !i.uid) continue;
      if (!i.uid) { i.uid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}@base-desk`; await this.p.app.fileManager.processFrontMatter(i.file, (m) => { m.calendar ??= i.uid; i.uid = m.calendar; }); }
      live.add(i.uid); const had = sent[i.uid]; if (had?.mark === i.mark) continue;
      const a = moment(`${i.day}T${i.time || "00:00"}`), z = a.clone().add(i.time ? (i.kind === "meeting" ? 60 : 30) : 1440, "minutes"), at = `${i.day}|${i.time}|${i.name}`; let id = had?.id;
      if (to === "apple") {
        const utc = (m: moment.Moment) => m.clone().utc().format("YYYYMMDD[T]HHmmss[Z]");
        const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Base Desk//EN", "BEGIN:VEVENT", "UID:" + i.uid, "DTSTAMP:" + utc(moment()), ...(i.time ? ["DTSTART:" + utc(a), "DTEND:" + utc(z)] : ["DTSTART;VALUE=DATE:" + a.format("YYYYMMDD"), "DTEND;VALUE=DATE:" + a.clone().add(1, "day").format("YYYYMMDD")]), "SUMMARY:" + esc(i.name), ...(i.kind === "task" ? this.p.work.alarms(i.file, a, i.name) : []), "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
        const r = await this.dav("PUT", this.at(into, i.uid), ics); if (r.status >= 400) throw new Error(`Apple Calendar did not take "${i.name}" (${r.status}).`);
      } else {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, rings = i.kind === "task" ? this.p.work.alarmMinutes(i.file, a).filter((n) => n <= 0 && n >= -40320) : [], ev = { ...(rings.length ? { reminders: { useDefault: false, overrides: rings.slice(0, 5).map((n) => ({ method: "popup", minutes: -n })) } } : {}), summary: i.name, start: i.time ? { dateTime: a.format(), timeZone: zone } : { date: i.day }, end: i.time ? { dateTime: z.format(), timeZone: zone } : { date: a.clone().add(1, "day").format("YYYY-MM-DD") } };
        const raw = id ? this.googleId(id) : null; const got = raw ? await this.g.updateEvent(raw[0], raw[1], ev) : await this.g.createEvent(into, ev); id = got?.id ?? id;
      }
      sent[i.uid] = { mark: i.mark, path: i.file.path, id, at }; save();
    }
    // Done, trashed or without a day any more: it leaves the calendar.
    for (const [uid, s] of Object.entries(sent)) if (!live.has(uid)) {
      // A file that is there but not read yet is not a file that is gone.
      const f = this.p.app.vault.getFileByPath(s.path); if (f && !this.p.app.metadataCache.getFileCache(f)) continue;
      if (to === "apple") { const r = await this.dav("DELETE", this.at(into, uid)); if (r.status >= 400 && r.status !== 404 && r.status !== 410) throw new Error(`Apple Calendar answered ${r.status}.`); }
      else if (s.id) { const raw = this.googleId(s.id); if (raw) await this.g.deleteEvent(raw[0], raw[1]); }
      delete sent[uid]; save();
    }
  }
  private at(cal: string, uid: string) { return new URL(encodeURIComponent(uid.replace("@", "-")) + ".ics", cal.endsWith("/") ? cal : cal + "/").href; }
  private googleId(id: string): [string, string] | null { const cal = this.google.cals().find((c) => id.includes(c.id)); return cal ? [cal.id, id.slice(id.indexOf(cal.id) + cal.id.length + 1)] : null; }
  start() { void this.pull().catch((e) => new Notice((e as Error).message)); return window.setInterval(() => { if (document.visibilityState === "visible" && this.any) void this.pull(); }, 15 * 60000); }
  on(day: string) { return this.events.filter((e) => e.day === day); }
}
