"use client";

import { useCallback, useMemo, useState } from "react";
import { money, monthlyCost } from "@/lib/time";
import { URGENCIES, categoryInfo, isSubscription, isTodo, type Task } from "@/lib/types";
import { CompletedView } from "./Completed";
import { BUCKET_LABELS, BUCKET_ORDER, Chip, TaskRow, bucketOf, byDue, type Actions, type Data } from "./shared";

/** The full task list with filters. */
export function TasksTab({ data, actions }: { data: Data; actions: Actions }) {
  const { tasks, now, tz, trips, categories } = data;
  const [category, setCategory] = useState<string>("all");
  const [minUrgency, setMinUrgency] = useState(0);
  const [sort, setSort] = useState<"due" | "urgency">("due");
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");

  const open = useMemo(() => tasks.filter((t) => t.status === "open"), [tasks]);

  const categoryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of open) m.set(t.category, (m.get(t.category) ?? 0) + 1);
    return m;
  }, [open]);

  /** The category and urgency filters, shared by the to-do list and the Completed list. */
  const matches = useCallback(
    (t: Task) => {
      // Reminders (subscriptions) only show when you pick their category.
      if (category === "all" && isSubscription(t)) return false;
      if (category !== "all" && t.category !== category && !(category === "trip" && t.tripId != null)) return false;
      return t.urgency >= minUrgency;
    },
    [category, minUrgency],
  );

  const visible = useMemo(() => open.filter(matches), [open, matches]);

  const groups = useMemo(() => {
    if (sort === "urgency") {
      return [...URGENCIES]
        .reverse()
        .map((u) => ({ key: `u${u.value}`, label: u.label, items: visible.filter((t) => t.urgency === u.value).sort(byDue) }))
        .filter((g) => g.items.length);
    }
    return BUCKET_ORDER.map((b) => ({
      key: b,
      label: BUCKET_LABELS[b],
      items: visible.filter((t) => bucketOf(t, now, tz) === b).sort((a, c) => (b === "none" ? c.urgency - a.urgency || a.id - c.id : byDue(a, c))),
    })).filter((g) => g.items.length);
  }, [visible, sort, now, tz]);

  const recurring = useMemo(() => {
    if (category !== "subscription" && category !== "payment") return null;
    const items = open.filter((t) => t.category === category && t.repeat !== "none" && t.amount != null);
    if (!items.length) return null;
    const perMonth = items.reduce((s, t) => s + monthlyCost(t.amount!, t.repeat, t.repeatEvery), 0);
    return { perMonth, count: items.length };
  }, [open, category]);

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = quick.trim();
    if (!title) return;
    setQuick("");
    await actions.addTask({ title, category: category === "all" ? "personal" : category });
  }

  const filtering = category !== "all" || minUrgency > 0;

  return (
    <>
      <form className="quick" onSubmit={quickAdd}>
        <input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          placeholder={`Add a task${category !== "all" ? ` to ${categoryInfo(category).label}` : ""}…`}
          aria-label="Quick add a task"
          enterKeyHint="done"
        />
        {quick.trim() && (
          <button type="button" className="link" onClick={() => { actions.newTask({ title: quick.trim(), category: category === "all" ? undefined : category }); setQuick(""); }}>
            Details
          </button>
        )}
      </form>

      <nav className="chips" aria-label="Categories">
        <Chip active={category === "all"} onClick={() => setCategory("all")} label="All" count={open.filter((t) => isTodo(t)).length} />
        {categories.map((id) => {
          const info = categoryInfo(id);
          const n = categoryCounts.get(id) ?? 0;
          if (!n && category !== id && !["work", "trip", "subscription", "payment", "personal"].includes(id)) return null;
          return <Chip key={id} active={category === id} color={info.color} onClick={() => setCategory(category === id ? "all" : id)} label={info.label} count={n} />;
        })}
      </nav>

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Show">
          <button className={!showDone ? "on" : ""} aria-pressed={!showDone} onClick={() => setShowDone(false)}>To do</button>
          <button className={showDone ? "on" : ""} aria-pressed={showDone} onClick={() => setShowDone(true)}>Completed</button>
        </div>
        {!showDone && (
          <div className="seg" role="group" aria-label="Sort">
            <button className={sort === "due" ? "on" : ""} onClick={() => setSort("due")}>By date</button>
            <button className={sort === "urgency" ? "on" : ""} onClick={() => setSort("urgency")}>By urgency</button>
          </div>
        )}
        <select value={minUrgency} onChange={(e) => setMinUrgency(Number(e.target.value))} aria-label="Minimum urgency">
          <option value={0}>Any urgency</option>
          <option value={2}>High &amp; critical</option>
          <option value={3}>Critical only</option>
        </select>
        {filtering && (
          <button className="link" onClick={() => { setCategory("all"); setMinUrgency(0); }}>
            Clear filters
          </button>
        )}
      </div>

      {showDone ? (
        <CompletedView data={data} actions={actions} filter={matches} />
      ) : (
        <>
          {recurring && (
            <p className="recurring">
              {recurring.count} recurring {category === "subscription" ? "subscriptions" : "payments"} ≈ <strong>{money(recurring.perMonth)}</strong>/month · {money(recurring.perMonth * 12)}/year
            </p>
          )}

          <div className="list">
            {groups.length === 0 && (
              <div className="empty">
                <p>{filtering ? "Nothing matches these filters." : "All clear. Nothing outstanding."}</p>
                <button className="btn" onClick={() => actions.newTask()}>Add a task</button>
              </div>
            )}
            {groups.map((g) => (
              <section key={g.key} className="group">
                <h2 className={g.key === "overdue" ? "danger" : ""}>
                  {g.label} <span className="muted">{g.items.length}</span>
                </h2>
                <ul>
                  {g.items.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      now={now}
                      tz={tz}
                      trip={t.tripId != null ? trips.find((x) => x.id === t.tripId) : undefined}
                      onToggle={() => actions.toggleTask(t)}
                      onOpen={() => actions.openTask(t)}
                      onDefer={() => actions.deferTask(t, 24 * 60)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
