/** Days side by side with their hours. It only draws what it is given. */
import { moment } from "obsidian";
import { minutes } from "./data";

/** `late`: it goes on past midnight. */
export interface Slot { time: string; end?: string; late?: boolean; name: string; open: () => void }
const HOUR = 44, pad = (n: number) => String(n).padStart(2, "0"), timed = (e: Slot) => /^\d\d:\d\d/.test(e.time);
/** Seven days from Monday, or three on a phone, in blocks counted from today so that a tap on one does not shift them. */
export function weekDays(day: string, phone: boolean): string[] {
  const a = phone ? moment().startOf("day").add(Math.floor(moment(day).diff(moment().startOf("day"), "days") / 3) * 3, "days") : moment(day).startOf("isoWeek");
  return Array.from({ length: phone ? 3 : 7 }, (_, i) => a.clone().add(i, "day").format("YYYY-MM-DD"));
}
/** Where each timed block stands: from and to in minutes, and its place among those that overlap it. */
export function places(list: Slot[]) {
  const out = list.filter(timed).map((e) => { const a = minutes(e.time), z = e.late ? 1440 : e.end ? Math.min(1440, minutes(e.end)) : 0; return { e, a, z: Math.min(1440, z > a ? z : a + 60), lane: 0, of: 1 }; }).sort((x, y) => x.a - y.a || y.z - x.z);
  let group: typeof out = [], ends: number[] = [], to = 0; const close = () => { for (const x of group) x.of = ends.length; group = []; ends = []; };
  for (const x of out) { if (x.a >= to) close(); const low = Math.max(x.z, x.a + 30) /* as high as it is drawn */, free = ends.findIndex((z) => z <= x.a); x.lane = free < 0 ? ends.length : free; ends[x.lane] = low; to = Math.max(to, low); group.push(x); }
  close(); return out;
}
export interface Week { days: string[]; chosen: string; events: (day: string) => Slot[]; pick: (day: string) => void; add: (day: string, time: string) => void; /** Where it was scrolled to. */ top: number | null; scrolled: (top: number) => void }
export function weekView(el: HTMLElement, w: Week) {
  const now = moment().format("YYYY-MM-DD"), all = w.days.map((d) => w.events(d)), box = el.createDiv({ cls: "bd-week" }); box.style.setProperty("--days", String(w.days.length));
  const top = box.createDiv({ cls: "bd-week-top" }), head = top.createDiv({ cls: "bd-week-row" }); head.createDiv();
  const state = (x: HTMLElement, d: string) => { x.toggleClass("is-today", d === now); x.toggleClass("is-on", d === w.chosen); };
  for (const d of w.days) { const b = head.createEl("button", { cls: "bd-week-day", attr: { "data-day": d, "aria-label": moment(d).format("dddd D MMMM YYYY") + (d === now ? ", today" : ""), "aria-pressed": String(d === w.chosen) } }); b.createSpan({ text: moment(d).format("ddd") }); b.createSpan({ cls: "bd-week-date", text: String(moment(d).date()) }); state(b, d); b.onclick = () => w.pick(d); }
  const row = top.createDiv({ cls: "bd-week-row bd-week-all" }); row.createDiv({ cls: "bd-week-hour", text: "All day" });
  w.days.forEach((d, i) => { const c = row.createDiv({ cls: "bd-week-col", attr: { "data-day": d } }); state(c, d); for (const e of all[i].filter((x) => !timed(x))) c.createEl("button", { cls: "bd-week-chip", text: e.name }).onclick = e.open; });
  const grid = box.createDiv({ cls: "bd-week-row" }), hours = grid.createDiv(); for (let h = 0; h < 24; h++) hours.createDiv({ cls: "bd-week-hour", text: `${pad(h)}:00` });
  w.days.forEach((d, i) => {
    const c = grid.createDiv({ cls: "bd-week-col", attr: { "data-day": d } }); state(c, d);
    for (let h = 0; h < 24; h++) c.createEl("button", { cls: "bd-week-free", attr: { "aria-label": `Add at ${pad(h)}:00 on ${moment(d).format("dddd D MMMM")}` } }).onclick = () => w.add(d, `${pad(h)}:00`);
    for (const x of places(all[i])) {
      const b = c.createEl("button", { cls: "bd-week-block" }); b.createSpan({ cls: "bd-week-name", text: x.e.name }); b.createSpan({ cls: "bd-week-when", text: x.e.end ? `${x.e.time}–${x.e.end}` : x.e.time }); b.onclick = x.e.open;
      b.setCssStyles({ top: `${(x.a / 60) * HOUR}px`, height: `${(Math.max(30, x.z - x.a) / 60) * HOUR - 1}px`, left: `${(x.lane / x.of) * 100}%`, width: `${100 / x.of}%` });
    }
  });
  // At first the morning, or earlier when something starts before it.
  const first = Math.min(8 * 60, ...all.flat().filter(timed).map((e) => minutes(e.time)));
  window.requestAnimationFrame(() => { box.scrollTop = w.top ?? Math.floor(first / 60) * HOUR; box.onscroll = () => w.scrolled(box.scrollTop); });
}
