// The merged Today list, and older computer layouts that still have the Urgent / Summary boxes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeOldBoxes, type Box } from "../app/grid-layout";
import { soonPreview, todaySections } from "../app/today-sections";
import type { CalendarEvent, Contact, GiftCard, Task, Trip } from "../lib/types";

const tz = "America/Denver";
const now = new Date("2026-06-10T18:00:00Z"); // noon in Denver
let id = 0;
const task = (title: string, date: string | null, x: Partial<Task> = {}): Task => ({
  id: ++id, title, notes: "", category: "personal", urgency: 1, dueAt: date && `${date}T15:00:00.000Z`, allDay: true, repeat: "none", repeatEvery: 1,
  amount: null, reminders: [], remindAt: null, tripId: null, autoRenew: false, status: "open", completedAt: null, lastDoneAt: null,
  createdAt: "", updatedAt: "", remindersFrom: "", quietUntil: null, ...x,
});
const event = (title: string, startsAt: string) => ({ id: ++id, title, startsAt, endsAt: null, allDay: false, location: "" }) as CalendarEvent;
const run = (x: Partial<Parameters<typeof todaySections>[0]>) => todaySections({ tasks: [], events: [], trips: [], cards: [], contacts: [], now, tz, ...x });
const titles = (l: { title: string }[]) => l.map((t) => t.title);

test("each task shows once, most pressing first, deferred ones last", () => {
  const s = run({
    tasks: [
      task("late", "2026-06-08"),
      task("late, critical", "2026-06-09", { urgency: 3 }),
      task("late, deferred", "2026-06-07", { category: "payment", urgency: 3, quietUntil: "2026-06-12T00:00:00.000Z" }),
      task("today", "2026-06-10"),
      task("tomorrow", "2026-06-11"),
      task("next month", "2026-07-20"),
      task("undated", null),
      task("Netflix", "2026-06-10", { category: "subscription" }),
      task("done", "2026-06-10", { status: "done", completedAt: "2026-06-10T16:00:00.000Z" }),
    ],
    events: [event("lunch", "2026-06-10T19:00:00.000Z"), event("dentist", "2026-06-13T19:00:00.000Z"), event("yesterday", "2026-06-09T19:00:00.000Z")],
  });
  assert.deepEqual(titles(s.overdue), ["late, critical", "late", "late, deferred"]);
  assert.deepEqual(titles(s.today), ["today"]);
  assert.deepEqual(titles(s.events), ["lunch"]);
  assert.deepEqual(titles(s.renewing), ["Netflix"]);
  assert.deepEqual(s.soon.map((i) => (i.kind === "task" ? i.task.title : i.event.title)), ["tomorrow", "dentist"]);
  assert.equal(s.doneToday, 1);
});

test("trips, cards and people show when they need something", () => {
  const trips = [{ id: 1, name: "Tokyo", startDate: "2026-06-12", endDate: "2026-06-20", url: "" }, { id: 2, name: "No prep", startDate: "2026-06-12", endDate: "2026-06-20", url: "" }] as Trip[];
  const card = (store: string, expiresOn: string, balance = 10) => ({ id: ++id, store, expiresOn, balance, status: "active" }) as GiftCard;
  const person = (name: string, lastContactOn: string | null) => ({ id: ++id, name, everyDays: 30, lastContactOn }) as Contact;
  const s = run({
    trips,
    tasks: [task("get yen", "2026-06-20", { tripId: 1 })],
    cards: [card("Target", "2026-06-15"), card("Empty", "2026-06-15", 0), card("Later", "2026-08-01")],
    contacts: [person("Alex", "2026-05-01"), person("Sam", "2026-06-01"), person("New", null)],
  });
  assert.deepEqual(s.nudges.map((n) => n.text), ["Tokyo starts in 2 days", "Spend the Target card", "Reach out to Alex"]);
});

test("the short week-ahead list never hides something critical", () => {
  const tasks = [11, 12, 13, 14, 15, 16].map((d) => task(`d${d}`, `2026-06-${d}`)).concat(task("cancel hotel", "2026-06-17", { urgency: 3 }));
  const shown = soonPreview(run({ tasks }).soon);
  assert.deepEqual(shown.map((i) => i.kind === "task" && i.task.title), ["d11", "d12", "d13", "d14", "d15", "cancel hotel"]);
});

const box = (view: string, x: number, y: number, w: number, h: number) => ({ id: `${view}${x}${y}`, view, x, y, w, h });
const area = (l: Box[]) => l.reduce((s, b) => s + b.w * b.h, 0);

test("the old default layout loses Urgent and Summary, and the rest fill the window", () => {
  const next = mergeOldBoxes([
    box("urgent", 0, 0, 13, 4), box("summary", 13, 0, 11, 4), box("today", 0, 4, 6, 12), box("calendar", 6, 4, 8, 7), box("day", 14, 4, 5, 12),
    box("trips", 19, 4, 5, 6), box("cat:work", 19, 10, 5, 6), box("cards", 6, 11, 4, 5), box("people", 10, 11, 4, 5),
  ]);
  assert.deepEqual(next.find((b) => b.view === "today"), { ...box("today", 0, 4, 6, 12), y: 0, h: 16 });
  assert.equal(next.length, 7);
  assert.equal(area(next), 24 * 16);
});

test("a layout with Urgent but no Today keeps its spot as Today; other gaps and layouts are untouched", () => {
  assert.deepEqual(mergeOldBoxes([box("urgent", 0, 0, 10, 4), box("calendar", 0, 6, 10, 10)]), [
    { ...box("urgent", 0, 0, 10, 4), view: "today" },
    box("calendar", 0, 6, 10, 10),
  ]);
  const same = [box("today", 0, 0, 5, 5), box("cards", 10, 10, 5, 5)];
  assert.equal(mergeOldBoxes(same), same);
});
