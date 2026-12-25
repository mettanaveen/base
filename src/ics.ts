/** One event of a calendar file: what it says, and changes to it that leave every other line as it was. No Obsidian here. */
import ICAL from "ical.js";

export interface Facts { uid: string; title: string; /** YYYY-MM-DD, or with THH:mm, by the clock of this device. */ start: string; /** The instant of a time, or 0 for a day. It stays when the zone of this device changes. */ at: number; minutes: number; allDay: boolean; /** Why it is only read, or nothing. */ locked: string }
export interface Change { start?: string; minutes?: number; title?: string; /** Minutes from the start, before is negative: those sent before and those wanted now. */ rings?: { was: number[]; now: number[]; name: string } }
export const GUESTS = "it has guests";
/** Whether an event starts at another time than it did. Instants are compared where both are known, not the clock of a device. */
export const moved = (f: Facts, was: { start: string; at?: number }) => f.start.length !== was.start.length || (f.at && was.at ? f.at !== was.at : f.start !== was.start);

export const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
/** Long lines are folded at 73 bytes, as the format asks. */
export const fold = (l: string) => { const e = new TextEncoder(); let out = "", n = 0; for (const c of l) { const b = e.encode(c).length; if (n + b > 73) { out += "\r\n "; n = 1; } out += c; n += b; } return out; };
const two = (n: number) => String(n).padStart(2, "0"), span = (n: number) => { const a = Math.abs(n), s = n < 0 ? "-" : ""; return a && a % 1440 === 0 ? `${s}P${a / 1440}D` : a && a % 60 === 0 ? `${s}PT${a / 60}H` : `${s}PT${a}M`; };
/** A day and time of this device as a Date, and back. */
const local = (s: string) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13) || 0, +s.slice(14, 16) || 0);
const shown = (d: Date, day = false) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` + (day ? "" : `T${two(d.getHours())}:${two(d.getMinutes())}`);
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, "");

/** A line as it is read (unfolded), and as it stands in the file. */
interface Line { raw: string; name: string; params: string; value: string }
const line = (raw: string): Line => { const t = raw.replace(/\r?\n[ \t]/g, "").replace(/\r?\n$/, ""), m = /^([\w-]+)((?:;(?:"[^"]*"|[^;:"])*)*):([\s\S]*)$/.exec(t); return m ? { raw, name: m[1].toUpperCase(), params: m[2], value: m[3] } : { raw, name: "", params: "", value: t }; };
function lines(ics: string) { const out: string[] = []; for (const l of ics.split(/(?<=\n)/)) if (/^[ \t]/.test(l) && out.length) out[out.length - 1] += l; else out.push(l); return out.map(line); }
const is = (l: Line, name: string, value: string) => l.name === name && l.value.trim().toUpperCase() === value;
/** The lines of each VEVENT, those of its alarms and other parts inside it aside. */
function events(all: Line[]) {
  const out: { end: number; own: number[]; alarms: [number, number][] }[] = [];
  for (let i = 0; i < all.length; i++) {
    if (!is(all[i], "BEGIN", "VEVENT")) continue; const e = { end: i, own: [] as number[], alarms: [] as [number, number][] }; let depth = 0, at = 0;
    for (i++; i < all.length && !(depth === 0 && is(all[i], "END", "VEVENT")); i++) {
      if (all[i].name === "BEGIN") { if (depth++ === 0) at = i; }
      else if (all[i].name === "END") { if (--depth === 0 && is(all[i], "END", "VALARM")) e.alarms.push([at, i]); }
      else if (!depth) e.own.push(i);
    }
    e.end = i; out.push(e);
  }
  return out;
}
const tzid = (l?: Line) => /;TZID=("([^"]*)"|[^;:]*)/i.exec(l?.params ?? "")?.slice(1).reverse().find((x) => x !== undefined) ?? "";
function zones(ics: string) { const out = new Map<string, ICAL.Timezone>(); try { for (const z of new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents("vtimezone")) out.set(String(z.getFirstPropertyValue("tzid")), new ICAL.Timezone(z)); } catch { /* not readable: then no zone is known */ } return out; }
type Zones = ReturnType<typeof zones>;
/** A time of the file as a Date. */
function when(l: Line, z: Zones) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?/.exec(l.value.trim()); if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((x) => Number(x ?? 0)), day = m[4] === undefined, zone = z.get(tzid(l));
  const date = m[7] ? new Date(Date.UTC(y, mo - 1, d, h, mi, s)) : !day && zone ? new ICAL.Time({ year: y, month: mo, day: d, hour: h, minute: mi, second: s, isDate: false }, zone).toJSDate() : new Date(y, mo - 1, d, h, mi, s);
  return { date, day, utc: !!m[7], unknown: !day && !!tzid(l) && !zone };
}
const length = (l: Line) => ICAL.Duration.fromString(l.value.trim()).toSeconds() / 60;
function main(all: Line[]) { const e = events(all); return { all: e, one: e.find((x) => !x.own.some((i) => all[i].name === "RECURRENCE-ID")) ?? e[0] }; }

export function facts(ics: string): Facts {
  const all = lines(ics), { all: every, one } = main(all); if (!one) throw new Error("That is not an event.");
  const get = (name: string) => one.own.map((i) => all[i]).find((l) => l.name === name), has = (re: RegExp) => every.some((e) => e.own.some((i) => re.test(all[i].name)));
  const z = zones(ics), a = get("DTSTART"), s = a && when(a, z); if (!a || !s) throw new Error("That event has no start.");
  const b = get("DTEND"), n = b && when(b, z), long = get("DURATION");
  const minutes = n ? (s.day ? Math.round((n.date.getTime() - s.date.getTime()) / 864e5) * 1440 : Math.round((n.date.getTime() - s.date.getTime()) / 6e4)) : long ? length(long) : s.day ? 1440 : 0;
  return { uid: get("UID")?.value.trim() ?? "", title: (get("SUMMARY")?.value ?? "").replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? " " : c)).trim(), start: shown(s.date, s.day), at: s.day ? 0 : s.date.getTime(), minutes, allDay: s.day,
    locked: has(/^(RRULE|RDATE|RECURRENCE-ID)$/) ? "it repeats" : every.length > 1 ? "it has several parts" : s.unknown || n?.unknown ? "its time zone is unknown" : has(/^(ATTENDEE|ORGANIZER)$/) ? GUESTS : "" };
}

/** Changes the lines of the event that the change is about. Every other line stays byte for byte. */
export function patch(ics: string, c: Change, now = new Date()): string {
  const all = lines(ics), { one } = main(all); if (!one) throw new Error("That is not an event.");
  const eol = ics.includes("\r\n") ? "\r\n" : "\n", made = (text: string) => line(fold(text).replace(/\r\n/g, eol) + eol), z = zones(ics), old = facts(ics);
  const at = (name: string) => one.own.find((i) => all[i].name === name), put = new Map<number, Line | null>(), more: Line[] = []; let after: Line | null = null, changed = false;
  const set = (name: string, text: string) => { const i = at(name); if (i === undefined) more.push(made(text)); else put.set(i, made(text)); changed = true; };
  const start = c.start ?? old.start, allDay = start.length === 10, turned = allDay !== old.allDay, minutes = c.minutes ?? (turned ? (allDay ? 1440 : 60) : old.minutes);
  if (start !== old.start || minutes !== old.minutes) {
    const a = all[at("DTSTART")!], s = when(a, z)!, moved = start !== old.start, from = moved ? local(start) : s.date;
    // A time as the line it replaces wrote it: a date, UTC, a named zone or floating.
    const write = (name: string, like: Line, date: Date) => {
      const bare = like.params.replace(/;(TZID|VALUE)=("[^"]*"|[^;:]*)/gi, "");
      if (allDay) return `${name};VALUE=DATE${bare}:${shown(date, true).replace(/-/g, "")}`;
      if (turned || /Z\s*$/i.test(like.value)) return `${name}${bare}:${stamp(date)}`;
      const zone = z.get(tzid(like)); if (!zone) return `${name}${like.params}:${shown(date).replace(/[-:]/g, "")}00`;
      const t = ICAL.Time.fromJSDate(date, true).convertToZone(zone); return `${name}${like.params}:${t.year}${two(t.month)}${two(t.day)}T${two(t.hour)}${two(t.minute)}${two(t.second)}`;
    };
    if (moved) set("DTSTART", write("DTSTART", a, from));
    const to = allDay ? new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.max(1, Math.ceil(minutes / 1440))) : new Date(from.getTime() + minutes * 6e4), d = at("DURATION"), b = at("DTEND");
    if (d !== undefined) { if (minutes !== old.minutes || turned) set("DURATION", "DURATION:" + span(minutes)); }
    else if (b !== undefined) set("DTEND", write("DTEND", all[b], to));
    else if (minutes !== (allDay ? 1440 : 0)) after = made(write("DTEND", a, to));
    changed = true;
  }
  if (c.title !== undefined && c.title !== old.title) set("SUMMARY", `SUMMARY${all[at("SUMMARY") ?? -1]?.params ?? ""}:${esc(c.title)}`);
  const rings: Line[] = [];
  if (c.rings) {
    const there = new Set<number>();
    for (const [a, b] of one.alarms) {
      const inside = all.slice(a, b + 1), t = inside.find((l) => l.name === "TRIGGER"), n = t && !/DATE-TIME|RELATED=END/i.test(t.params) ? offsetOf(t.value) : null;
      const ours = inside.some((l) => l.name === "X-BASE-DESK") || (n !== null && c.rings.was.includes(n) && inside.some((l) => is(l, "ACTION", "DISPLAY")));
      if (ours && (n === null || !c.rings.now.includes(n))) { for (let i = a; i <= b; i++) put.set(i, null); changed = true; } else if (n !== null) there.add(n);
    }
    for (const n of c.rings.now) if (!there.has(n)) { rings.push(...["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(c.rings.name), "TRIGGER:" + span(n), "X-BASE-DESK:1", "END:VALARM"].map(made)); changed = true; }
  }
  if (!changed) return ics;
  set("DTSTAMP", "DTSTAMP:" + stamp(now)); set("LAST-MODIFIED", "LAST-MODIFIED:" + stamp(now)); set("SEQUENCE", "SEQUENCE:" + ((Number(all[at("SEQUENCE") ?? -1]?.value) || 0) + 1));
  // New properties go before the first alarm, new alarms before the end.
  const first = one.alarms[0]?.[0] ?? one.end, begin = at("DTSTART")!, out: string[] = [];
  all.forEach((l, i) => {
    if (i === first) out.push(...more.map((x) => x.raw));
    if (i === one.end) out.push(...rings.map((x) => x.raw));
    const x = put.has(i) ? put.get(i) : l; if (x) out.push(x.raw);
    if (i === begin && after) out.push(after.raw);
  });
  return out.join("");
}
const offsetOf = (v: string) => { try { return ICAL.Duration.fromString(v.trim()).toSeconds() / 60; } catch { return null; } };
