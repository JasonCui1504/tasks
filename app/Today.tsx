"use client";

import { useState } from "react";
import { formatDateKey, localDateKey } from "@/lib/time";
import type { CalendarEvent, Task } from "@/lib/types";
import { TaskRow, type Actions, type Data } from "./shared";
import { soonPreview, todaySections, type Nudge } from "./today-sections";

/** The one list to work from: overdue, today, things not to let slip, and the week ahead. */
export function TodayList({ data, actions, compact }: { data: Data; actions: Actions; compact?: boolean }) {
  const [quick, setQuick] = useState("");
  const [allSoon, setAllSoon] = useState(false);
  const { now, tz } = data;
  const today = localDateKey(now, tz);
  const s = todaySections(data);
  const preview = soonPreview(s.soon);
  const soon = allSoon ? s.soon : preview;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    // Due today, all day.
    await actions.addTask({ title, dueAt: new Date(`${today}T09:00`).toISOString(), allDay: true });
  }

  const taskRow = (t: Task) => (
    <TaskRow key={`t${t.id}`} task={t} now={now} tz={tz} compact={compact} onToggle={() => actions.toggleTask(t)} onOpen={() => actions.openTask(t)} onDefer={() => actions.deferTask(t, 24 * 60)} />
  );

  const eventRow = (e: CalendarEvent) => {
    const start = new Date(e.startsAt);
    const day = localDateKey(start, tz);
    const time = e.allDay ? "All day" : start.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
    return (
      <li key={`e${e.id}`} className="mini-row today-event">
        <button onClick={() => actions.openEvent(e)}>
          <span className="mini-title">{e.title}</span>
          <span className="mini-meta">
            Event · {day !== today && `${formatDateKey(day)} · `}
            {time}
            {e.location && ` · ${e.location}`}
          </span>
        </button>
      </li>
    );
  };

  const openNudge = (n: Nudge) =>
    n.kind === "trip" ? actions.goTab("trips", { trip: n.trip.id }) : n.kind === "card" ? actions.openCard(n.card) : actions.openContact(n.contact);

  const section = (label: string, count: number, rows: React.ReactNode, danger?: boolean) =>
    count > 0 && (
      <section className="today-section">
        <h4 className={danger ? "danger" : ""}>
          {label} <span className="muted">{count}</span>
        </h4>
        <ul className="plain-list">{rows}</ul>
      </section>
    );

  const clear = !s.overdue.length && !s.today.length;

  return (
    <div className="today-list">
      <form className="inline-add" onSubmit={add}>
        <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Add something for today…" aria-label="Add a task for today" enterKeyHint="done" />
      </form>

      {section("Overdue", s.overdue.length, s.overdue.map(taskRow), true)}
      {section("Today", s.events.length + s.today.length, [...s.events.map(eventRow), ...s.today.map(taskRow)])}
      {clear && <p className="muted small panel-empty">Nothing due today.{s.doneToday ? ` ${s.doneToday} done so far.` : ""}</p>}
      {!clear && s.doneToday > 0 && <p className="muted small">✓ {s.doneToday} done today</p>}
      {section("Renewing today", s.renewing.length, s.renewing.map(taskRow))}
      {section(
        "Don’t forget",
        s.nudges.length,
        s.nudges.map((n) => (
          <li key={n.key} className="mini-row with-action">
            <button onClick={() => openNudge(n)}>
              <span className="mini-title">{n.text}</span>
              <span className="mini-meta">{n.sub}</span>
            </button>
            {n.kind === "person" && (
              <button className="panel-btn text" onClick={() => actions.logContact(n.contact)} title="Log that you reached out today">
                ✓ Done
              </button>
            )}
          </li>
        )),
      )}
      {section("Coming up", s.soon.length, soon.map((i) => (i.kind === "task" ? taskRow(i.task) : eventRow(i.event))))}
      {s.soon.length > preview.length && (
        <button className="link small" onClick={() => setAllSoon(!allSoon)}>
          {allSoon ? "Show less" : `Show all ${s.soon.length} in the next 7 days`}
        </button>
      )}
    </div>
  );
}
