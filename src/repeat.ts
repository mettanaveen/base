/** Repeating tasks. Days only, as "2026-12-23"; the rule is kept as the calendar standard writes it (RRULE), so other apps can read it. */
export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export interface Rule { freq: Freq; every: number; start: string; days: { n: number; d: number }[]; dates: number[]; months: number[]; pick: number[]; count: number; until: string; week: number }
const NAMES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"], DAY = 864e5, DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const num = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY, str = (n: number) => new Date(n * DAY).toISOString().slice(0, 10), wd = (n: number) => (((n + 4) % 7) + 7) % 7;
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\d/.test(s), dash = (s: string) => s.replace(/^(\d{4})(\d\d)(\d\d).*$/, "$1-$2-$3");
export const plusDays = (d: string, n: number) => str(num(d) + n);
export const gap = (a: string, b: string) => num(b) - num(a);

/** Null when the text is no rule we can follow. */
export function readRule(text: unknown, start?: string): Rule | null {
  if (typeof text !== "string") return null; const m: Record<string, string> = {};
  for (const p of text.replace(/\s*\n\s*/g, ";").replace(/RRULE:/gi, "").split(";")) { const i = p.search(/[=:]/); if (i > 0) m[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim().toUpperCase(); }
  const from = (Object.entries(m).find(([k]) => k === "DTSTART")?.[1] ?? "").replace(/^.*:(?=\d{8})/, ""), begin = /^\d{8}/.test(from) ? dash(from) : isDay(start) ? start.slice(0, 10) : "", freq = m.FREQ as Freq, list = (k: string) => (m[k] ?? "").split(",").filter(Boolean).map(Number).filter((n) => Number.isInteger(n));
  if (!begin || Number.isNaN(num(begin)) || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq) || ["BYWEEKNO", "BYYEARDAY", "BYEASTER"].some((k) => m[k])) return null;
  return { freq, every: Math.max(1, Number(m.INTERVAL) || 1), start: begin, days: (m.BYDAY ?? "").split(",").map((x) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim())).filter((x): x is RegExpExecArray => !!x).map((x) => ({ n: Number(x[1]) || 0, d: NAMES.indexOf(x[2]) })), dates: list("BYMONTHDAY"), months: list("BYMONTH"), pick: list("BYSETPOS"), count: Number(m.COUNT) || 0, until: /^\d{8}/.test(m.UNTIL ?? "") ? dash(m.UNTIL) : "", week: Math.max(0, NAMES.indexOf(m.WKST ?? "MO")) };
}
/** Other parts of an existing rule (a time in its start, for example) stay as they were. */
export function writeRule(r: Rule): string {
  return [`DTSTART:${r.start.replace(/-/g, "")}`, "FREQ=" + r.freq, ...(r.every > 1 ? ["INTERVAL=" + r.every] : []), ...(r.months.length ? ["BYMONTH=" + r.months.join()] : []), ...(r.dates.length ? ["BYMONTHDAY=" + r.dates.join()] : []), ...(r.days.length ? ["BYDAY=" + r.days.map((x) => (x.n || "") + NAMES[x.d]).join()] : []), ...(r.pick.length ? ["BYSETPOS=" + r.pick.join()] : []), ...(r.count ? ["COUNT=" + r.count] : []), ...(r.until ? ["UNTIL=" + r.until.replace(/-/g, "")] : [])].join(";");
}
export const startAt = (text: string, day: string) => { const d = day.replace(/-/g, ""); return /DTSTART[^;]*?:\d{8}/.test(text) ? text.replace(/(DTSTART[^;]*?:)\d{8}/, "$1" + d) : `DTSTART:${d};${text}`; };

function* walk(r: Rule): Generator<number> {
  const s = num(r.start), a = new Date(s * DAY), y = a.getUTCFullYear(), mo = a.getUTCMonth(), date = a.getUTCDate(), end = r.until ? num(r.until) : Infinity; let left = r.count || Infinity;
  const months = r.months.length ? r.months.map((m) => m - 1) : null, day = (Y: number, M: number, D: number) => Date.UTC(Y, M, D) / DAY, size = (Y: number, M: number) => day(Y, M + 1, 1) - day(Y, M, 1);
  /** The nth weekdays, or every one, inside a stretch of days. */
  const weekdays = (from: number, to: number) => { const out: number[] = []; for (const { n, d } of r.days) { const all: number[] = []; for (let i = from + ((d - wd(from) + 7) % 7); i < to; i += 7) all.push(i); if (!n) out.push(...all); else { const x = all[n > 0 ? n - 1 : all.length + n]; if (x !== undefined) out.push(x); } } return out; };
  const inMonth = (Y: number, M: number): number[] => { const f = day(Y, M, 1), z = f + size(Y, M); if (r.dates.length) { const l = r.dates.map((d) => (d > 0 ? f + d - 1 : z + d)).filter((x) => x >= f && x < z); return r.days.length ? l.filter((x) => r.days.some((q) => q.d === wd(x))) : l; } if (r.days.length) return weekdays(f, z); return date <= z - f ? [f + date - 1] : []; };
  for (let i = 0, empty = 0; empty < 1200; i += r.every) {
    let set: number[] = [], over: number;
    if (r.freq === "DAILY") { const x = s + i, d = new Date(x * DAY); over = x; if ((!months || months.includes(d.getUTCMonth())) && (!r.days.length || r.days.some((q) => q.d === wd(x))) && (!r.dates.length || r.dates.includes(d.getUTCDate()) || r.dates.includes(d.getUTCDate() - size(d.getUTCFullYear(), d.getUTCMonth()) - 1))) set = [x]; }
    else if (r.freq === "WEEKLY") { const w = s - ((wd(s) - r.week + 7) % 7) + i * 7; over = w; set = (r.days.length ? r.days.map((q) => q.d) : [wd(s)]).map((d) => w + ((d - r.week + 7) % 7)).filter((x) => !months || months.includes(new Date(x * DAY).getUTCMonth())); }
    else if (r.freq === "MONTHLY") { const M = mo + i, Y = y + Math.floor(M / 12), m = M % 12; over = day(Y, m, 1); if (!months || months.includes(m)) set = inMonth(Y, m); }
    else { const Y = y + i; over = day(Y, 0, 1); if (r.days.length && !months && !r.dates.length) set = weekdays(over, day(Y + 1, 0, 1)); else for (const m of months ?? (r.dates.length ? MONTHS.map((_, k) => k) : [mo])) set.push(...inMonth(Y, m)); }
    if (over > end) return; set = [...new Set(set)].sort((p, q) => p - q); if (r.pick.length) set = [...new Set(r.pick.map((n) => set[n > 0 ? n - 1 : set.length + n]).filter((x) => x !== undefined))].sort((p, q) => p - q);
    empty = set.length ? 0 : empty + 1; for (const x of set) if (x >= s) { if (x > end || left-- <= 0) return; yield x; }
  }
}
/** Every day of the rule from one day to another, both included. */
export function daysOf(r: Rule, from: string, to: string): string[] { const out: string[] = [], a = num(from), z = num(to); for (const x of walk(r)) { if (x > z) break; if (x >= a) out.push(str(x)); } return out; }
export function nextDay(r: Rule, from: string, not: Set<string>): string | null { const a = num(from); let n = 0; for (const x of walk(r)) if (x >= a) { const d = str(x); if (!not.has(d)) return d; if (++n > 5000) break; } return null; }
/** A rule with an end is over when every one of its days is finished or left out. */
export function isOver(r: Rule, not: Set<string>) { if (!r.count && !r.until) return false; for (const x of walk(r)) if (!not.has(str(x))) return false; return true; }

/** For a repeat counted from the day it is done: where it stood before a day was finished, so that it can be taken back. */
export interface Planned { day: string; rule: string; scheduled?: string; due?: string }
export interface Repeating { rule: string; after: boolean; scheduled?: string; due?: string; created?: string; done: string[]; skipped: string[]; planned?: Planned[] }
/** What changes when the day at hand is finished or left out. */
export interface Step { day: string; rule: string; done: string[]; skipped: string[]; scheduled?: string; due?: string; planned?: Planned[]; over: boolean }
const now = (t: Repeating) => (t.scheduled || t.due || "").slice(0, 10), onto = (old: string | undefined, day: string) => day + (old ?? "").slice(10);
export function step(t: Repeating, today: string, how: "done" | "skipped"): Step | null {
  const r = readRule(t.rule, now(t) || t.created?.slice(0, 10) || today); if (!r) return null; const seen = new Set([...t.done, ...t.skipped]); let day: string, rule = t.rule, next: string | null;
  if (t.after) { // counted from the day it was really done
    day = how === "skipped" && now(t) > today ? now(t) : today; if (how === "done") { rule = startAt(t.rule, day); r.start = day; }
    // Its count is what is left: each day finished or left out lowers it.
    next = nextDay({ ...r, count: 0 }, plusDays(day, 1), how === "done" ? new Set() : new Set([...seen, day])); if (r.count === 1) next = null; else if (r.count && next) rule = startAt(rule, next).replace(/COUNT=\d+/, "COUNT=" + (r.count - 1));
  } else {
    // A day that was moved by hand still belongs to the day of the rule it came from.
    const at = now(t) || today, span = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }[r.freq] * r.every * 2 + 30, near = daysOf(r, plusDays(at, -span), at); day = near.at(-1) === at ? at : near.reverse().find((x) => !seen.has(x)) ?? nextDay(r, at, seen) ?? at;
    seen.add(day); if (!/DTSTART/.test(rule)) rule = startAt(rule, r.start); next = nextDay(r, day > today ? day : today, seen);
  }
  const add = (l: string[], d: string) => (l.includes(d) ? l : [...l, d]), off = (l: string[]) => l.filter((d) => d !== day), done = how === "done" ? add(t.done, day) : off(t.done), skipped = how === "skipped" ? add(t.skipped, day) : off(t.skipped), s: Step = { day, rule, done, skipped, planned: t.after ? [...(t.planned ?? []).slice(-19), { day, rule: t.rule, ...(t.scheduled ? { scheduled: t.scheduled } : {}), ...(t.due ? { due: t.due } : {}) }] : t.planned, over: !next || (!t.after && isOver(r, new Set([...done, ...skipped]))) };
  if (next) { if (t.scheduled || !t.due) { s.scheduled = onto(t.scheduled, next); if (t.scheduled && t.due) { const ahead = gap(t.scheduled.slice(0, 10), t.due.slice(0, 10)); s.due = onto(t.due, plusDays(next, t.after ? Math.max(0, ahead) : ahead)); } } else s.due = onto(t.due, next); }
  return s;
}
/** The last finished day is taken back, and the task stands on it again. */
export function back(t: Repeating): Step | null {
  // Counted from the day it is done, the last one taken is the last noted, not the latest day: a later day may have been left out before.
  const noted = t.after ? t.planned?.at(-1)?.day : undefined, day = noted && [...t.done, ...t.skipped].includes(noted) ? noted : [...t.done, ...t.skipped].sort().at(-1); if (!day) return null; const s: Step = { day, rule: t.rule, done: t.done.filter((d) => d !== day), skipped: t.skipped.filter((d) => d !== day), planned: t.planned?.filter((p) => p.day !== day), over: false };
  const was = t.planned?.find((p) => p.day === day), bare = (x: string) => x.replace(/DTSTART:\d+;|;COUNT=\d+/g, "");
  if (was) { if (bare(was.rule) === bare(t.rule)) s.rule = was.rule; s.scheduled = was.scheduled; s.due = was.due; return s; }
  if (t.scheduled || !t.due) { s.scheduled = onto(t.scheduled, day); if (t.scheduled && t.due) s.due = onto(t.due, plusDays(day, gap(t.scheduled.slice(0, 10), t.due.slice(0, 10)))); } else s.due = onto(t.due, day); return s;
}

const th = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"), and = (l: string[]) => (l.length > 1 ? l.slice(0, -1).join(", ") + " and " + l.at(-1) : l[0] ?? ""), nth = (n: number) => (n === -1 ? "last" : n < 0 ? th(-n) + " last" : ["", "first", "second", "third", "fourth", "fifth"][n] ?? th(n));
export function sayRule(text: unknown, after = false, start?: string): string {
  const r = readRule(text, start ?? "2026-01-01"); if (!r) return text ? "By its own rule" : "Never"; const many = r.every > 1, ds = [...r.days].sort((a, b) => ((a.d + 6) % 7) - ((b.d + 6) % 7)), key = ds.map((x) => x.d).join(), week = ds.length === 5 && key === "1,2,3,4,5"; let s = many ? `Every ${r.every} ${{ DAILY: "days", WEEKLY: "weeks", MONTHLY: "months", YEARLY: "years" }[r.freq]}` : { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" }[r.freq];
  const d0 = new Date(num(r.start) * DAY), day = r.dates.length ? "the " + and(r.dates.map((x) => (x === -1 ? "last day" : x < 0 ? th(-x) + " last day" : th(x)))) : r.pick.length && week ? "the " + and(r.pick.map(nth)) + " weekday" : ds.length ? and(ds.map((x) => (x.n || r.pick.length ? "the " + nth(x.n || r.pick[0]) + " " : "") + DAYS[x.d])) : "";
  if (r.freq === "WEEKLY" || r.freq === "DAILY") { if (week && !many) s = "Every weekday"; else if (ds.length === 7 && !many) s = "Every day"; else if (ds.length) s += " on " + and(ds.map((x) => DAYS[x.d])); else if (r.freq === "WEEKLY" && !after && (start || /DTSTART/.test(String(text)))) s += " on " + DAYS[d0.getUTCDay()]; }
  else if (r.freq === "MONTHLY") s += " on " + (day || "the " + th(d0.getUTCDate())); else s += " on " + (day || d0.getUTCDate()) + (r.months.length || !day ? (day ? " in " : " ") + and((r.months.length ? r.months.map((m) => m - 1) : [d0.getUTCMonth()]).map((m) => MONTHS[m])) : "");
  if (after) s += ", counted from the day it is done"; const u = r.until ? new Date(num(r.until) * DAY) : null; if (r.count) s += `, ${r.count} times`; if (u) s += `, until ${u.getUTCDate()} ${MONTHS[u.getUTCMonth()].slice(0, 3)} ${u.getUTCFullYear()}`; return s;
}
