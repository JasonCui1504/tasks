"use client";

import { daysBetween, localDateKey, money } from "@/lib/time";
import { contactDueOn } from "@/lib/types";
import type { Data, Tab } from "./shared";
import { trackingCount } from "./Tracking";

// Getting around on the phone: four tabs along the bottom. Calendar holds
// Events too; More holds Travel (Trips, Upcoming, Packing), Planner, Stay
// in touch and Gift cards. Every page keeps its own Tab id, so links can still open it.

type Root = "today" | "tasks" | "calendar" | "more";

/** Each page: its heading, the bottom tab it's under, and the pages it switches between. */
export const TABS: Record<Tab, { title: string; label: string; root: Root; group?: Tab[] }> = {
  today: { title: "Today", label: "Today", root: "today" },
  tasks: { title: "Tasks", label: "Tasks", root: "tasks" },
  calendar: { title: "Calendar", label: "Calendar", root: "calendar", group: ["calendar", "events"] },
  events: { title: "Calendar", label: "Events", root: "calendar", group: ["calendar", "events"] },
  trips: { title: "Travel", label: "Trips", root: "more", group: ["trips", "tracking", "packing"] },
  tracking: { title: "Travel", label: "Upcoming", root: "more", group: ["trips", "tracking", "packing"] },
  packing: { title: "Travel", label: "Packing", root: "more", group: ["trips", "tracking", "packing"] },
  planner: { title: "Planner", label: "Planner", root: "more" },
  people: { title: "Stay in touch", label: "Stay in touch", root: "more" },
  cards: { title: "Gift cards", label: "Gift cards", root: "more" },
  more: { title: "More", label: "More", root: "more" },
};

const ICONS: Record<Root, string> = {
  today: "M12 3a9 9 0 100 18 9 9 0 000-18zM8 12.5l2.7 2.7L16 10",
  tasks: "M4 6h2M9 6h11M4 12h2M9 12h11M4 18h2M9 18h11",
  calendar: "M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M8 3v4M16 3v4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};

export function PhoneNav({ tab, onTab, todayCount, overdue }: { tab: Tab; onTab: (t: Tab) => void; todayCount: number; overdue: boolean }) {
  return (
    <nav className="phone-nav" aria-label="Main">
      {(Object.keys(ICONS) as Root[]).map((r) => (
        <button key={r} className={TABS[tab].root === r ? "on" : ""} aria-current={TABS[tab].root === r ? "page" : undefined} onClick={() => onTab(r)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path d={ICONS[r]} fill="none" stroke="currentColor" strokeWidth={r === "more" ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {TABS[r].label}
          {r === "today" && todayCount > 0 && <span className={`tab-count ${overdue ? "alert" : ""}`}>{todayCount}</span>}
        </button>
      ))}
    </nav>
  );
}

/** The page heading; pages inside More get a way back instead of the date. */
export function TabHead({ tab, dateLine, onTab }: { tab: Tab; dateLine: string; onTab: (t: Tab) => void }) {
  const inMore = TABS[tab].root === "more" && tab !== "more";
  return (
    <div className="brand">
      <h1>{TABS[tab].title}</h1>
      {inMore ? (
        <button className="link small" onClick={() => onTab("more")}>‹ More</button>
      ) : (
        <p className="muted small">{dateLine}</p>
      )}
    </div>
  );
}

/** Calendar | Events, and Trips | Upcoming | Packing. */
export function TabSwitch({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const group = TABS[tab].group;
  if (!group) return null;
  return (
    <div className="seg tab-switch" role="group" aria-label={TABS[tab].title}>
      {group.map((t) => (
        <button key={t} className={t === tab ? "on" : ""} aria-pressed={t === tab} onClick={() => onTab(t)}>
          {TABS[t].label}
        </button>
      ))}
    </div>
  );
}

export function MoreMenu({ data, onTab, onBrief }: { data: Data; onTab: (t: Tab) => void; onBrief: () => void }) {
  const today = localDateKey(data.now, data.tz);
  const trip = data.trips.find((t) => t.endDate >= today);
  const days = trip ? daysBetween(today, trip.startDate) : 0;
  const bookings = trackingCount(data);
  const due = data.contacts.filter((c) => (contactDueOn(c) ?? today) <= today).length;
  const cards = data.cards.filter((c) => c.status === "active");
  const rows = [
    {
      title: "Travel",
      sub: trip
        ? `${trip.name} ${days > 1 ? `in ${days} days` : days === 1 ? "tomorrow" : days === 0 ? "starts today" : "is underway"}`
        : bookings ? `${bookings} upcoming` : "Trips, bookings and packing lists",
      go: () => onTab("trips"),
    },
    { title: "Planner", sub: "PTO, holidays, days off and trips", go: () => onTab("planner") },
    { title: "Stay in touch", sub: due ? `${due} to reach out to` : "No one due", go: () => onTab("people") },
    { title: "Gift cards", sub: cards.length ? `${money(cards.reduce((s, c) => s + c.balance, 0))} left to spend` : "None", go: () => onTab("cards") },
    { title: "Daily summary", sub: "Today, bills & renewals, the week ahead", go: onBrief },
  ];
  return (
    <section className="card-surface">
      <ul className="plain-list">
        {rows.map((r) => (
          <li key={r.title}>
            <button className="more-row" onClick={r.go}>
              <span>
                <span className="mini-title">{r.title}</span>
                <span className="mini-meta">{r.sub}</span>
              </span>
              <span className="muted" aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
