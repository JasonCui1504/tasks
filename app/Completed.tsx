"use client";

import { useEffect, useMemo, useState } from "react";
import { daysBetween, formatDateKey, formatDue, localDateKey } from "@/lib/time";
import { categoryInfo, isSubscription, type Task } from "@/lib/types";
import { api } from "./api-client";
import type { Actions, Data } from "./shared";

// Completed tasks, newest first, grouped by the day they were ticked off. The
// dashboard only holds the last 30 days, so the full history is fetched here and
// overlaid with the dashboard's own copy (which has any tick or untick made since).

const PAGE = 100;

/** When a task was last ticked off, if it counts as completed (mirrors `listCompleted` in lib/tasks.ts). */
function doneAt(t: Task): string | null {
  if (isSubscription(t)) return null;
  if (t.status === "done") return t.completedAt ?? t.lastDoneAt;
  return t.repeat !== "none" && !t.autoRenew ? t.lastDoneAt : null;
}

export function CompletedView({ data, actions, filter, compact }: { data: Data; actions: Actions; filter?: (t: Task) => boolean; compact?: boolean }) {
  const { tasks, now, tz } = data;
  const [history, setHistory] = useState<Task[] | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let live = true;
    api<{ tasks: Task[] }>("/api/tasks/completed", "GET")
      .then((r) => live && setHistory(r.tasks))
      .catch(() => live && setHistory([]));
    return () => {
      live = false;
    };
  }, []);

  const items = useMemo(() => {
    const local = new Map(tasks.map((t) => [t.id, t]));
    const recent = now.getTime() - 29 * 86_400_000;
    const merged = new Map<number, Task>();
    for (const t of history ?? []) {
      const mine = local.get(t.id);
      // The dashboard has every open task and everything done in the last 30 days, so a
      // newer one it doesn't have was deleted since.
      if (!mine && (t.status === "open" || Date.parse(t.completedAt ?? "") >= recent)) continue;
      merged.set(t.id, mine ?? t);
    }
    for (const t of tasks) merged.set(t.id, t);
    const q = query.trim().toLowerCase();
    return [...merged.values()]
      .map((t) => ({ t, at: doneAt(t) }))
      .filter((x): x is { t: Task; at: string } => x.at != null)
      .filter(({ t }) => (!filter || filter(t)) && (!q || t.title.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q)))
      .sort((a, b) => b.at.localeCompare(a.at) || b.t.id - a.t.id);
  }, [history, tasks, now, filter, query]);

  const groups = useMemo(() => {
    const today = localDateKey(now, tz);
    const out: { key: string; label: string; items: { t: Task; at: string }[] }[] = [];
    for (const x of items.slice(0, shown)) {
      const key = localDateKey(new Date(x.at), tz);
      let g = out[out.length - 1];
      if (g?.key !== key) {
        const ago = daysBetween(key, today);
        const label = ago === 0 ? "Today" : ago === 1 ? "Yesterday" : formatDateKey(key) + (key.slice(0, 4) !== today.slice(0, 4) ? `, ${key.slice(0, 4)}` : "");
        g = { key, label, items: [] };
        out.push(g);
      }
      g.items.push(x);
    }
    return out;
  }, [items, shown, now, tz]);

  if (!history && !items.length) return <p className="muted small panel-empty">Loading…</p>;

  return (
    <>
      <form className="inline-add completed-search" onSubmit={(e) => e.preventDefault()}>
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder="Search completed tasks…" aria-label="Search completed tasks" enterKeyHint="search" />
      </form>
      <div className="list">
        {groups.length === 0 && (
          <div className="empty">
            <p>{query.trim() ? "No completed tasks match." : "Nothing completed yet. Tasks you tick off show up here."}</p>
          </div>
        )}
        {groups.map((g) => (
          <section key={g.key} className="group">
            <h2>
              {g.label} <span className="muted">{g.items.length}</span>
            </h2>
            <ul>
              {g.items.map(({ t, at }) => (
                <CompletedRow key={t.id} task={t} at={at} tz={tz} compact={compact} actions={actions} />
              ))}
            </ul>
          </section>
        ))}
        {items.length > shown && (
          <button className="link show-more" onClick={() => setShown((n) => n + PAGE)}>
            Show more ({items.length - shown} older)
          </button>
        )}
      </div>
    </>
  );
}

function CompletedRow({ task: t, at, tz, compact, actions }: { task: Task; at: string; tz: string; compact?: boolean; actions: Actions }) {
  const info = categoryInfo(t.category);
  // A repeating task stays open for its next date, so there's nothing to untick.
  const repeating = t.status === "open";
  const time = new Date(at).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  return (
    <li className={`task u${t.urgency} done ${compact ? "compact" : ""}`}>
      <button
        className="check"
        onClick={repeating ? () => actions.openTask(t) : () => actions.toggleTask(t)}
        aria-label={repeating ? `${t.title} repeats; open it` : "Mark as not done"}
        title={repeating ? "Repeats — it's open again for its next date" : "Mark as not done"}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
          <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button className="task-main" onClick={() => actions.openTask(t)}>
        <span className="task-title">{t.title}</span>
        <span className="task-meta">
          <span className="cat">
            <span className="dot" style={{ background: info.color }} />
            {info.label}
          </span>
          <span>Done {time}</span>
          {repeating && t.dueAt && !compact && <span>↻ Next {formatDue(new Date(t.dueAt), tz, t.allDay)}</span>}
        </span>
      </button>
    </li>
  );
}
