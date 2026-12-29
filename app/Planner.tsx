"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { formatDateKey, localDateKey, money } from "@/lib/time";
import type { PlannerDay, PlannerDayState, PlannerStatus, PlannerYear } from "@/lib/types";
import { api } from "./api-client";
import type { Actions, Data } from "./shared";

// The Planner view: the year's PTO, holidays, days off and trips from
// planning.jascui.com. Read-only; changes are made on the planner itself.

const plural = (n: number, unit: string) => `${n.toLocaleString()} ${unit}${n === 1 ? "" : "s"}`;
const shortDate = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const range = (a: string, b: string) => (a === b ? formatDateKey(a) : `${shortDate(a)} – ${shortDate(b)}`);

type Answer = { status: PlannerStatus; planner: PlannerYear | null };

export function PlannerView({ data, actions }: { data: Data; actions: Actions }) {
  const today = localDateKey(data.now, data.tz);
  const thisYear = Number(today.slice(0, 4));
  // In December you're planning next year, as on the planner itself.
  const [year, setYear] = useState(() => thisYear + (today.slice(5, 7) === "12" ? 1 : 0));
  const [status, setStatus] = useState<PlannerStatus | null>(null);
  const [planner, setPlanner] = useState<PlannerYear | null>(null);
  const [error, setError] = useState("");
  // Only the latest request counts, so switching years quickly can't show the wrong one.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const r = await api<Answer>(`/api/planner?year=${year}`, "GET");
      if (mine !== latest.current) return;
      setStatus(r.status);
      setError(r.status.error ?? "");
      // Keep showing the last good copy when the planner can't be reached.
      if (r.planner || !r.status.connected) setPlanner(r.planner);
    } catch (err) {
      if (mine === latest.current) setError((err as Error).message);
    }
  }, [year]);

  // Like the rest of the dashboard: on opening, on coming back to the app, and every 3 minutes on screen.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set once the answer arrives
    load();
    const visible = () => document.visibilityState === "visible" && load();
    const timer = setInterval(visible, 3 * 60_000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  if (!status) return <p className="muted small panel-empty">{error || "Loading…"}</p>;
  if (!status.connected) return <Connect status={status} onDone={load} />;

  const shown = planner?.year === year ? planner : null;
  return (
    <div className="planner">
      <div className="planner-head">
        <div className="seg" role="group" aria-label="Year">
          {[thisYear, thisYear + 1].map((y) => (
            <button key={y} className={y === year ? "on" : ""} aria-pressed={y === year} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
        <a className="link small" href={status.url} target="_blank" rel="noreferrer">
          Open planner ↗
        </a>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {error.startsWith("Sign in") && <Connect status={status} onDone={load} />}
      {shown ? <Year planner={shown} today={today} data={data} actions={actions} /> : !error && <p className="muted small">Loading…</p>}
      <p className="muted small">
        From planning.jascui.com{status.name && `, signed in as ${status.name}`}.{" "}
        <button
          className="link small"
          onClick={async () => {
            try {
              await api("/api/planner", "DELETE");
              await load();
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          Disconnect
        </button>
      </p>
    </div>
  );
}

function Connect({ status, onDone }: { status: PlannerStatus; onDone: () => Promise<void> }) {
  const [name, setName] = useState(status.name);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/planner", "POST", { name, password });
      setPassword("");
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form className="travel-connect-form" onSubmit={connect}>
      <p className="muted small">
        Sign in once with your planning.jascui.com login to see your PTO, holidays, days off and trips here. Tasks only reads the planner. Your password is
        kept encrypted, only to renew the sign-in every month; Disconnect deletes it.
      </p>
      <div className="row2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" autoComplete="off" aria-label="planning.jascui.com name, optional for the owner" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Planner password" autoComplete="off" aria-label="planning.jascui.com password" />
      </div>
      <div className="inline">
        <button className="btn primary small-btn" disabled={busy || !password}>{busy ? "Connecting…" : "Connect"}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function Balance({ label, value }: { label: string; value: PlannerYear["pto"] }) {
  return (
    <div>
      <span className="muted small">{label}</span>
      <strong className={value.left !== undefined && value.left < 0 ? "danger" : ""}>
        {value.left === undefined ? "Not set" : value.left < 0 ? `${-value.left} over` : value.left}
      </strong>
      <span className="muted small">
        {value.used} used
        {value.shortOn && <span className="danger">, runs out {shortDate(value.shortOn)}</span>}
      </span>
    </div>
  );
}

const USES = { none: "", off: "day off", sick: "sick", pto: "PTO", wfh: "work from home" };

function Year({ planner: p, today, data, actions }: { planner: PlannerYear; today: string; data: Data; actions: Actions }) {
  const longest = [...p.breaks].sort((a, b) => b.days - a.days)[0];
  const past = (end: string) => (end < today ? "past" : "");
  return (
    <>
      <div className="planner-tiles">
        <Balance label="PTO left" value={p.pto} />
        <Balance label="Sick left" value={p.sick} />
        <div>
          <span className="muted small">Days home</span>
          <strong>{p.daysHome}</strong>
          <span className="muted small">in {p.year}</span>
        </div>
        <div>
          <span className="muted small">Longest break</span>
          <strong>{longest ? plural(longest.days, "day") : "None"}</strong>
          <span className="muted small">{longest ? range(longest.start, longest.end) : "No PTO planned"}</span>
        </div>
      </div>
      {p.warnings.map((w) => (
        <p key={w} className="planner-warning small">{w}</p>
      ))}

      <Months planner={p} today={today} selected={data.selectedDay} onPick={actions.selectDay} />

      <div className="planner-lists">
        <List title="Trips" empty={`No trips in ${p.year}.`} items={p.trips.map((t) => ({
          key: t.id,
          title: t.name,
          meta: `${range(t.startDate, t.endDate)} · ${t.status}${t.included ? "" : " · not in the plan"}`,
          side: `${t.pto} PTO`,
          note: t.left === undefined || !t.pto ? "" : t.left < 0 ? `${-t.left} short` : `${t.left} left after`,
          bad: t.left !== undefined && t.pto > 0 && t.left < 0,
          className: t.included ? past(t.endDate) : "past",
        }))} />
        <List title="Paid holidays" empty="None ticked on the planner." items={p.holidays.map((h) => ({ key: h.date, title: h.name, side: formatDateKey(h.date), className: past(h.date) }))} />
        {p.entries.length > 0 && (
          <List title="On the calendar" items={p.entries.map((e) => ({ key: e.id, title: e.name, color: e.color, meta: [e.category, USES[e.uses]].filter(Boolean).join(" · "), side: range(e.start, e.end), className: past(e.end) }))} />
        )}
        {p.breaks.length > 0 && (
          <List title="Your breaks" items={p.breaks.map((b) => ({ key: b.start, title: range(b.start, b.end), side: plural(b.days, "day"), note: `${b.pto} PTO`, className: past(b.end) }))} />
        )}
        {p.notes.map((l) => (
          <List key={l.id} title={l.name} color={l.color} items={l.notes.map((n) => ({ key: n.id, title: n.text || "Dates", meta: n.start && range(n.start, n.end ?? n.start) }))} />
        ))}
        {p.points.length > 0 && (
          <List title="Points" items={p.points.map((x) => ({ key: x.id, title: x.name, side: x.balance.toLocaleString(), note: x.left === x.balance ? "" : x.left < 0 ? `${(-x.left).toLocaleString()} short` : `${x.left.toLocaleString()} after trips`, bad: x.left < 0 }))} />
        )}
        {p.credits.length > 0 && (
          <List title="Card credits" items={p.credits.map((c) => ({ key: c.id, title: c.name, meta: `Expires ${range(c.expires, c.expires)}${c.trip ? ` · for ${c.trip}` : ""}`, side: money(c.amount) }))} />
        )}
      </div>
    </>
  );
}

type Item = { key: string; title: string; color?: string; meta?: string; side?: string; note?: string; bad?: boolean; className?: string };

function List({ title, color, items, empty }: { title: string; color?: string; items: Item[]; empty?: string }) {
  return (
    <section>
      <h3>
        {color && <span className="dot" style={{ background: color }} />} {title}
      </h3>
      {items.length ? (
        <ul className="plain-list">
          {items.map((i) => (
            <li key={i.key} className={`planner-row ${i.className ?? ""}`}>
              <span>
                <span className="planner-title">
                  {i.color && <span className="dot" style={{ background: i.color }} />} {i.title}
                </span>
                {i.meta && <span className="mini-meta">{i.meta}</span>}
              </span>
              {i.side && (
                <span className="planner-side">
                  {i.side}
                  {i.note && <span className={`mini-meta ${i.bad ? "danger" : ""}`}>{i.note}</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{empty}</p>
      )}
    </section>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** What each kind of day is colored, to share a day with categories. Matches the .pd-* styles. */
const STATE_COLORS: Record<PlannerDayState, string[]> = {
  off: ["var(--pd-off)"],
  pto: ["var(--pd-pto)"],
  half: ["var(--pd-pto)", "var(--pd-work)"],
  work: ["var(--pd-work)"],
  travel: [],
  sick: ["var(--pd-sick)"],
  "half-sick": ["var(--surface-2)", "var(--pd-sick)"],
};
/** Equal diagonal stripes, one per color, as on the planner. */
const split = (colors: string[]) => `linear-gradient(135deg, ${colors.map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`).join(", ")})`;

/** A day's categories that fill it, leaving out the outlined ones. */
const fillsOf = (day: PlannerDay) => day.bars.filter((c) => !day.boxes?.includes(c));

type Tip = { day: PlannerDay; x: number; y: number; bottom: number };

/** Only what's on this year's calendar; hovering a day says the rest. */
function legend(p: PlannerYear): { name: string; className?: string; color?: string; box?: boolean }[] {
  const has = (...states: PlannerDayState[]) => p.days.some((d) => d.state && states.includes(d.state));
  const colors = new Set(p.days.flatMap((d) => d.bars));
  return [
    ...(has("pto", "half") ? [{ name: "PTO", className: "pd-pto" }] : []),
    ...(has("sick", "half-sick") ? [{ name: "Sick", className: "pd-sick" }] : []),
    ...(has("off") ? [{ name: "Trip, day off", className: "pd-off" }] : []),
    ...(has("work") ? [{ name: "Trip, working", className: "pd-work" }] : []),
    // Holidays entered under a category already show in its color.
    ...(p.days.some((d) => d.holiday && !fillsOf(d).length) ? [{ name: "Paid holiday", className: "pd-holiday" }] : []),
    ...p.categories.filter((c) => colors.has(c.color)).map((c) => ({ name: c.name, color: c.color, box: c.box })),
  ];
}

/** The year, month by month. Picking a day shows what it is, and opens it in the Day view. */
function Months({ planner, today, selected, onPick }: { planner: PlannerYear; today: string; selected: string; onPick: (date: string) => void }) {
  const byDate = new Map<string, PlannerDay>(planner.days.map((d) => [d.date, d]));
  const picked = selected.startsWith(`${planner.year}-`) ? selected : null;
  const [tip, setTip] = useState<Tip | null>(null);
  const key = legend(planner);
  // The label belongs to a spot on screen, so it goes when that moves.
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [tip]);
  const show = (el: HTMLElement, day: PlannerDay | undefined) => {
    if (!day) return setTip(null);
    const box = el.getBoundingClientRect();
    setTip({ day, x: Math.min(Math.max(box.left + box.width / 2, 130), window.innerWidth - 130), y: box.top, bottom: box.bottom });
  };
  return (
    <section aria-label={`Days off in ${planner.year}`}>
      {key.length > 0 && (
        <ul className="planner-legend muted">
          {key.map((k) => (
            <li key={k.name}><i className={k.box ? "pd-box" : k.className} style={k.box ? ({ "--box": k.color } as CSSProperties) : { background: k.color }} /> {k.name}</li>
          ))}
        </ul>
      )}
      <div className="planner-months">
        {Array.from({ length: 12 }, (_, m) => {
          const first = new Date(Date.UTC(planner.year, m, 1));
          const length = new Date(Date.UTC(planner.year, m + 1, 0)).getUTCDate();
          return (
            <div key={m}>
              <h4>{first.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}</h4>
              <div className="planner-days">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={`h${i}`} className="planner-weekday" aria-hidden>{d}</span>
                ))}
                {Array.from({ length }, (_, i) => {
                  const date = `${planner.year}-${pad(m + 1)}-${pad(i + 1)}`;
                  const day = byDate.get(date);
                  const fills = day ? fillsOf(day) : [];
                  const box = day?.boxes?.[0];
                  const label = `${formatDateKey(date)}${day ? `: ${day.label}` : ""}`;
                  const weekday = (first.getUTCDay() + i) % 7;
                  return (
                    <button
                      key={date}
                      style={{ ...(i === 0 && { gridColumnStart: weekday + 1 }), ...(fills.length > 0 && { background: split([...(day?.state ? STATE_COLORS[day.state] : []), ...fills]) }), ...(box && { "--box": box }) } as CSSProperties}
                      className={["planner-day", day?.state && `pd-${day.state}`, day?.holiday && "pd-holiday", day?.wfh && "pd-wfh", !day?.state && (weekday === 0 || weekday === 6) && "pd-weekend", fills.length > 0 && "filled", box && "pd-box", date === today && "today", date === picked && "picked"].filter(Boolean).join(" ")}
                      aria-label={label}
                      aria-pressed={date === picked}
                      onClick={() => onPick(date)}
                      onPointerEnter={(e) => e.pointerType === "mouse" && show(e.currentTarget, day)}
                      onPointerLeave={() => setTip(null)}
                      onFocus={(e) => e.currentTarget.matches(":focus-visible") && show(e.currentTarget, day)}
                      onBlur={() => setTip(null)}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              {/* For touch screens, where there's no hovering. Under its own month, so it's in sight wherever you tapped. */}
              {picked && Number(picked.slice(5, 7)) === m + 1 && (
                <p className="planner-picked small" role="status">
                  <strong>{formatDateKey(picked)}</strong>: {byDate.get(picked)?.label ?? "nothing planned"}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {tip && createPortal(
        // On the page itself, so the box doesn't cut it off. Below the day when there's no room above.
        <div className={`planner-tip ${tip.y < 90 ? "below" : ""}`} style={{ left: tip.x, top: tip.y < 90 ? tip.bottom : tip.y }} aria-hidden>
          <strong>{formatDateKey(tip.day.date)}</strong>
          {tip.day.label}
        </div>,
        document.body,
      )}
    </section>
  );
}
