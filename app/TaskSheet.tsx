"use client";

import { useEffect, useState } from "react";
import { formatDateKey, money as dollars } from "@/lib/time";
import { DateChips, Field, splitLocal } from "./form";
import {
  REMINDER_PRESETS,
  REPEATS,
  URGENCIES,
  categoryInfo,
  defaultReminders,
  isQuiet,
  isReminderTask,
  isSubscription,
  type RepeatUnit,
  type Task,
  type TaskInput,
  type Trip,
  type Urgency,
} from "@/lib/types";

type Props = {
  task: Task | null;
  draft?: TaskInput;
  trips: Trip[];
  categories: string[];
  tz: string;
  onClose: () => void;
  onSave: (input: TaskInput, existing: Task | null) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
  onSnooze: (task: Task, minutes: number) => Promise<void>;
  onComplete: (task: Task) => Promise<void>;
  /** Payments/subscriptions: acknowledge (or bring back an acknowledged/deferred one). */
  onAcknowledge: (task: Task) => Promise<void>;
  onDefer: (task: Task, minutes: number) => Promise<void>;
};

const ALL_DAY_HOUR = "09:00";

function localInput(iso: string | null): string {
  if (!iso) return "";
  const { date, time } = splitLocal(iso, false);
  return `${date}T${time}`;
}

/** Whether a saved task has anything set beyond its title, date, category and usual reminders. */
function usesMore(t: Task): boolean {
  const bill = isReminderTask(t);
  const usual = defaultReminders(t.category);
  return (
    t.notes.trim() !== "" ||
    t.remindAt != null ||
    (t.urgency !== 1 && !isSubscription(t)) ||
    (!bill && (t.repeat !== "none" || t.amount != null)) ||
    (t.tripId != null && t.category !== "trip") ||
    t.reminders.length !== usual.length ||
    t.reminders.some((m) => !usual.includes(m))
  );
}

export default function TaskSheet({ task, draft, trips, categories, onClose, onSave, onDelete, onSnooze, onComplete, onAcknowledge, onDefer }: Props) {
  const init = task ?? null;
  const initialCategory = init?.category ?? draft?.category ?? "personal";
  const due = splitLocal(init?.dueAt ?? draft?.dueAt ?? null, init?.allDay ?? true);

  const [title, setTitle] = useState(init?.title ?? draft?.title ?? "");
  const [category, setCategory] = useState(initialCategory);
  const [customCategory, setCustomCategory] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [urgency, setUrgency] = useState<Urgency>(init?.urgency ?? draft?.urgency ?? 1);
  const [date, setDate] = useState(due.date);
  const [time, setTime] = useState(due.time);
  // Stays put while a half-typed date reads as empty; only "Clear date" hides the fields again.
  const [dated, setDated] = useState(Boolean(due.date));
  const [repeat, setRepeat] = useState<RepeatUnit>(init?.repeat ?? draft?.repeat ?? "none");
  const [repeatEvery, setRepeatEvery] = useState(init?.repeatEvery ?? 1);
  const [autoRenew, setAutoRenew] = useState(init?.autoRenew ?? false);
  const [amount, setAmount] = useState(init?.amount != null ? String(init.amount) : "");
  const [showAmount, setShowAmount] = useState(false);
  const [reminders, setReminders] = useState<number[]>(init?.reminders ?? defaultReminders(initialCategory));
  const [remindersTouched, setRemindersTouched] = useState(Boolean(init));
  const [remindAt, setRemindAt] = useState(localInput(init?.remindAt ?? null));
  const [tripId, setTripId] = useState<number | null>(init?.tripId ?? draft?.tripId ?? null);
  const [notes, setNotes] = useState(init?.notes ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The rarely-changed fields start folded away, unless this task already uses one of them.
  const [more, setMore] = useState(() => Boolean(init && usesMore(init)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.classList.add("locked");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("locked");
    };
  }, [onClose]);

  function pickCategory(id: string) {
    setCategory(id);
    // New tasks pick up sensible reminders for the kind of thing they are, until you choose your own.
    if (!remindersTouched) setReminders(defaultReminders(id));
    if (!init && (id === "subscription" || id === "payment") && repeat === "none") {
      setRepeat("month");
      if (id === "subscription") setAutoRenew(true);
    }
  }

  function toggleReminder(m: number) {
    setRemindersTouched(true);
    setReminders((r) => (r.includes(m) ? r.filter((x) => x !== m) : [...r, m].sort((a, b) => b - a)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const finalCategory = addingCategory ? customCategory.trim().toLowerCase() || category : category;
    const dueAt = date ? new Date(`${date}T${time || ALL_DAY_HOUR}`).toISOString() : null;
    if (!title.trim()) return setError("Give it a title.");
    if (repeat !== "none" && !dueAt) return setError("A repeating task needs a date to repeat from.");
    setBusy(true);
    setError("");
    try {
      await onSave(
        {
          title: title.trim(),
          category: finalCategory,
          urgency,
          dueAt,
          allDay: !time,
          repeat,
          repeatEvery,
          // Subscriptions are reminders: they always roll forward on their own.
          autoRenew: repeat !== "none" && (autoRenew || isSubscription({ category: finalCategory })),
          amount: amount === "" ? null : Number(amount),
          reminders,
          remindAt: remindAt ? new Date(remindAt).toISOString() : null,
          tripId: tripId,
          notes,
        },
        init,
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const reminder = isSubscription({ category });
  // Bills are about how much and how often, so those two sit up front for them.
  const bill = category === "payment" || category === "subscription";
  const trip = trips.find((t) => t.id === tripId);
  // What's set inside "More options", so nothing folded away is a surprise.
  const summary = [
    !reminder && urgency !== 1 && URGENCIES[urgency].label,
    !bill && repeat !== "none" && (repeatEvery > 1 ? `every ${repeatEvery} ${REPEATS.find((r) => r.value === repeat)?.noun}s` : REPEATS.find((r) => r.value === repeat)?.label.toLowerCase()),
    !bill && amount !== "" && dollars(Number(amount)),
    date && (reminders.length ? `${reminders.length} reminder${reminders.length === 1 ? "" : "s"}` : "no reminders"),
    remindAt && "reminder at a set time",
    category !== "trip" && tripId != null && (trip?.name ?? "past trip"),
    notes.trim() && "notes",
  ].filter(Boolean);

  const repeatFields = (
    <>
      <div className="row2">
        <Field label="Repeat">
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatUnit)}>
            {REPEATS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </Field>
        {repeat !== "none" && (
          <Field label="Every">
            <div className="inline">
              <input type="number" min={1} max={365} value={repeatEvery} onChange={(e) => setRepeatEvery(Math.max(1, Number(e.target.value) || 1))} />
              <span className="muted">{REPEATS.find((r) => r.value === repeat)?.noun}{repeatEvery > 1 ? "s" : ""}</span>
            </div>
          </Field>
        )}
      </div>
      {reminder ? (
        <p className="muted small">
          {repeat !== "none" ? "Rolls to the next renewal on its own if you don't acknowledge it" : "Clears itself once the date passes"}; you get its reminders (under More options) before {repeat !== "none" ? "each renewal" : "it"}.
        </p>
      ) : repeat !== "none" && (
        <label className="toggle wide">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} />
          <span>
            Renews on its own
            <span className="muted small"> — rolls to the next date automatically (subscriptions, autopay). Otherwise it waits for you to tick it off.</span>
          </span>
        </label>
      )}
    </>
  );
  const amountField = (
    <>
      {bill || showAmount || amount !== "" ? (
        <Field label={category === "subscription" ? "Price" : "Amount"}>
          <div className="inline">
            <span className="muted">$</span>
            <input type="number" inputMode="decimal" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </div>
        </Field>
      ) : (
        <button type="button" className="link" onClick={() => setShowAmount(true)}>+ Add an amount</button>
      )}
    </>
  );
  const tripField = (
    <>
      {trips.length > 0 && (
        <Field label="Trip" hint="Links it to a trip on travel.jascui.com">
          <select value={tripId ?? ""} onChange={(e) => setTripId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">None</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>{t.name} · {formatDateKey(t.startDate)}</option>
            ))}
            {tripId != null && !trips.some((t) => t.id === tripId) && <option value={tripId}>Past trip</option>}
          </select>
        </Field>
      )}
    </>
  );

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={submit} aria-label={init ? "Edit task" : "New task"}>
        <div className="sheet-head">
          <button type="button" className="link" onClick={onClose}>Cancel</button>
          <strong>{reminder ? (init ? "Subscription" : "New subscription") : init ? "Edit task" : "New task"}</strong>
          <button className="link strong" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>

        <div className="sheet-body">
          <input
            className="title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={reminder ? "Which subscription?" : "What needs doing?"}
            autoFocus={!init}
            aria-label="Title"
          />

          <Field label={reminder ? "Next renewal" : "When"}>
            {dated && (
              <div className="row2 when">
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time (empty means all day)" />
              </div>
            )}
            <DateChips value={date} onChange={(d) => { setDate(d); setDated(true); }} quick>
              {dated && <button type="button" className="link" onClick={() => { setDate(""); setTime(""); setDated(false); }}>Clear date</button>}
              {date && time && <button type="button" className="link" onClick={() => setTime("")}>Make all-day</button>}
            </DateChips>
          </Field>

          <Field label="Category">
            <div className="chips wrap">
              {categories.map((id) => {
                const info = categoryInfo(id);
                return (
                  <button type="button" key={id} className={`chip ${category === id && !addingCategory ? "active" : ""}`} onClick={() => { setAddingCategory(false); pickCategory(id); }}>
                    <span className="dot" style={{ background: info.color }} />
                    {info.label}
                  </button>
                );
              })}
              {addingCategory ? (
                <input className="chip-input" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="New category" autoFocus />
              ) : (
                <button type="button" className="chip" onClick={() => setAddingCategory(true)}>+ New</button>
              )}
            </div>
          </Field>

          {bill && amountField}
          {bill && repeatFields}
          {category === "trip" && tripField}

          <button type="button" className="more-toggle" onClick={() => setMore(!more)} aria-expanded={more}>
            <span>{more ? "Fewer options" : "More options"}</span>
            {!more && summary.length > 0 && <span className="muted small">{summary.join(" · ")}</span>}
          </button>

          {more && (
            <>
              {!reminder && <Field label="Urgency">
                <div className="seg full" role="radiogroup">
                  {URGENCIES.map((u) => (
                    <button type="button" key={u.value} role="radio" aria-checked={urgency === u.value} className={`${urgency === u.value ? "on" : ""} u${u.value}`} onClick={() => setUrgency(u.value)}>
                      <span className={`udot u${u.value}`} />
                      {u.label}
                    </button>
                  ))}
                </div>
              </Field>}
              {!bill && repeatFields}
              {!bill && amountField}
              <Field label="Remind me" hint={!date ? "Reminders count back from the due date" : undefined}>
                <div className="chips wrap">
                  {REMINDER_PRESETS.map((p) => (
                    <button type="button" key={p.minutes} className={`chip ${reminders.includes(p.minutes) ? "active" : ""}`} onClick={() => toggleReminder(p.minutes)} disabled={!date}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Also remind me at" hint="A one-off reminder at a set moment">
                <input type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
              </Field>
              {category !== "trip" && tripField}
              <Field label="Notes">
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Links, account numbers, details…" />
              </Field>
            </>
          )}

          {error && <p className="error">{error}</p>}

          {init && (
            <div className="sheet-foot">
              {init.status === "open" && isReminderTask(init) && (
                <>
                  {!isQuiet(init, new Date()) && (
                    <div className="snooze">
                      <span className="muted small">Defer</span>
                      <button type="button" className="chip" onClick={() => onDefer(init, 24 * 60)}>1 day</button>
                      <button type="button" className="chip" onClick={() => onDefer(init, 3 * 24 * 60)}>3 days</button>
                      <button type="button" className="chip" onClick={() => onDefer(init, 7 * 24 * 60)}>1 week</button>
                    </div>
                  )}
                  <button type="button" className="btn" onClick={() => onAcknowledge(init)}>
                    {isQuiet(init, new Date()) ? "Bring back now" : init.repeat !== "none" ? "Acknowledge — move to next date" : "Acknowledge"}
                  </button>
                </>
              )}
              {init.status === "open" && !isReminderTask(init) && (
                <>
                  <div className="snooze">
                    <span className="muted small">Snooze</span>
                    <button type="button" className="chip" onClick={() => onSnooze(init, 60)}>1 hour</button>
                    <button type="button" className="chip" onClick={() => onSnooze(init, 24 * 60)}>1 day</button>
                    <button type="button" className="chip" onClick={() => onSnooze(init, 7 * 24 * 60)}>1 week</button>
                  </div>
                  <button type="button" className="btn" onClick={() => onComplete(init)}>
                    {init.repeat !== "none" ? "Done — move to next date" : "Mark done"}
                  </button>
                </>
              )}
              <button type="button" className="btn danger-text" onClick={() => confirm(`Delete “${init.title}”?`) && onDelete(init)}>
                Delete
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}

