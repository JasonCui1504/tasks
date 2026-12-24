import { daysBetween, localDateKey, money } from "@/lib/time";
import { contactDueOn, isQuiet, isSubscription, isTodo, type CalendarEvent, type Contact, type GiftCard, type Task, type Trip } from "@/lib/types";
import { bucketOf, byDue, type Data } from "./shared";

// What the Today list shows, each thing once: overdue, today, a few things that
// aren't tasks but shouldn't slip, then the week ahead.

/** Something to act on that isn't a task or an event. */
export type Nudge =
  | { kind: "trip"; key: string; text: string; sub: string; trip: Trip }
  | { kind: "card"; key: string; text: string; sub: string; card: GiftCard }
  | { kind: "person"; key: string; text: string; sub: string; contact: Contact };

export type SoonItem = { kind: "task"; at: string; task: Task } | { kind: "event"; at: string; event: CalendarEvent };

export type TodaySections = {
  overdue: Task[];
  events: CalendarEvent[];
  today: Task[];
  /** Subscriptions renewing today: a heads-up, not a to-do. */
  renewing: Task[];
  nudges: Nudge[];
  /** Tasks and events in the next 7 days, soonest first. */
  soon: SoonItem[];
  doneToday: number;
};

type Input = Pick<Data, "tasks" | "events" | "trips" | "cards" | "contacts" | "now" | "tz">;

export function todaySections({ tasks, events, trips, cards, contacts, now, tz }: Input): TodaySections {
  const today = localDateKey(now, tz);
  const dayOf = (iso: string) => localDateKey(new Date(iso), tz);
  const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
  const todo = tasks.filter(isTodo);
  const inBucket = (b: string) => todo.filter((t) => bucketOf(t, now, tz) === b);
  // Deferred or acknowledged ones are greyed out, below what still needs doing.
  const quietLast = (a: Task, b: Task) => Number(isQuiet(a, now)) - Number(isQuiet(b, now));
  const pressing = (a: Task, b: Task) => quietLast(a, b) || b.urgency - a.urgency || byDue(a, b);

  const nudges: Nudge[] = [];
  for (const trip of trips) {
    const days = daysBetween(today, trip.startDate);
    const prep = todo.filter((t) => t.tripId === trip.id && !isQuiet(t, now)).length;
    if (days < 0 || days > 3 || !prep) continue;
    nudges.push({ kind: "trip", key: `trip${trip.id}`, text: `${trip.name} starts ${inDays(days)}`, sub: `${prep} prep task${prep === 1 ? "" : "s"} still open`, trip });
  }
  for (const card of cards) {
    if (card.status !== "active" || !card.expiresOn || card.balance <= 0) continue;
    const days = daysBetween(today, card.expiresOn);
    if (days < 0 || days > 7) continue;
    nudges.push({ kind: "card", key: `card${card.id}`, text: `Spend the ${card.store} card`, sub: `${money(card.balance)} left · expires ${inDays(days)}`, card });
  }
  for (const contact of contacts) {
    const due = contactDueOn(contact);
    if (!due || due >= today) continue;
    const late = daysBetween(due, today);
    nudges.push({ kind: "person", key: `person${contact.id}`, text: `Reach out to ${contact.name}`, sub: `${late} day${late === 1 ? "" : "s"} late`, contact });
  }

  const soon: SoonItem[] = [
    ...[...inBucket("tomorrow"), ...inBucket("week")].filter((t) => !isQuiet(t, now)).map((task) => ({ kind: "task" as const, at: task.dueAt!, task })),
    ...events
      .filter((e) => {
        const d = daysBetween(today, dayOf(e.startsAt));
        return d >= 1 && d <= 7;
      })
      .map((event) => ({ kind: "event" as const, at: event.startsAt, event })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return {
    overdue: inBucket("overdue").sort(pressing),
    events: events.filter((e) => dayOf(e.startsAt) === today),
    today: inBucket("today").sort(pressing),
    renewing: tasks.filter((t) => t.status === "open" && isSubscription(t) && t.dueAt && bucketOf(t, now, tz) === "today").sort(byDue),
    nudges,
    soon,
    doneToday: tasks.filter((t) => (t.status === "done" && t.completedAt && dayOf(t.completedAt) === today) || (t.lastDoneAt && dayOf(t.lastDoneAt) === today && isTodo(t))).length,
  };
}

/** The first few of the week ahead; critical ones always show. */
export function soonPreview(soon: SoonItem[], limit = 5): SoonItem[] {
  return soon.filter((s, i) => i < limit || (s.kind === "task" && s.task.urgency === 3));
}
