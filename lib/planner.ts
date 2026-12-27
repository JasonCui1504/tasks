import { getDb } from "./db";
import { seal, unseal } from "./seal";
import type { PlannerStatus, PlannerYear } from "./types";

// The Planner view: PTO, holidays, days off and trips read from
// planning.jascui.com (repo JasonCui1504/trip_planning) while signed in there.
// That app does the arithmetic (GET /api/planner/year/<year>); it's only read,
// never changed, and nothing from it is stored here. You connect once with the
// planner's own login; the session is kept in planner_link and renewed with
// the (encrypted) password when it expires.

export const PLANNER_URL = (process.env.PLANNER_ORIGIN || "https://planning.jascui.com").replace(/\/$/, "");
const COOKIE = "tw_session=";
const PURPOSE = "planner-link";
const SIGN_IN_AGAIN = "Sign in to planning.jascui.com again.";

type Link = { name: string; secret: string; session: string };

/** The planner turned the saved name and password down, so trying them again won't help. */
class Rejected extends Error {}

/** Sign in to the planner; returns its session. Throws an Error with a readable message. */
async function login(name: string, password: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${PLANNER_URL}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, password }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Couldn't reach planning.jascui.com. Try again in a moment.");
  }
  if (res.status === 401) throw new Rejected(name ? "planning.jascui.com didn't accept that name and password." : "planning.jascui.com didn't accept that password.");
  if (res.status === 429) throw new Error("Too many sign-in attempts on planning.jascui.com. Wait 15 minutes.");
  if (!res.ok) throw new Error(`planning.jascui.com answered ${res.status}.`);
  const token = res.headers.getSetCookie().find((c) => c.startsWith(COOKIE))?.slice(COOKIE.length).split(";")[0];
  if (!token) throw new Error("planning.jascui.com didn't start a session.");
  return token;
}

async function getLink(owner: string): Promise<Link | null> {
  const db = await getDb();
  const rs = await db.execute({ sql: "SELECT name, secret, session FROM planner_link WHERE owner = ?", args: [owner] });
  const row = rs.rows[0];
  return row ? { name: String(row.name), secret: String(row.secret), session: String(row.session) } : null;
}

export async function connectPlanner(owner: string, name: string, password: string): Promise<void> {
  if (!password) throw new Error("Enter your planning.jascui.com password.");
  const session = await login(name.trim(), password);
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO planner_link (owner, name, secret, session, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(owner) DO UPDATE SET name = excluded.name, secret = excluded.secret,
            session = excluded.session, updated_at = excluded.updated_at`,
    args: [owner, name.trim(), seal(PURPOSE, password), session, new Date().toISOString()],
  });
}

export async function disconnectPlanner(owner: string): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "DELETE FROM planner_link WHERE owner = ?", args: [owner] });
}

/** A new session from the saved password. A password the planner no longer accepts is forgotten, so it isn't tried again on every refresh. */
async function renew(owner: string, link: Link): Promise<string> {
  const password = link.secret && unseal(PURPOSE, link.secret);
  if (!password) throw new Error(SIGN_IN_AGAIN);
  const db = await getDb();
  const save = (secret: string, session: string) =>
    // Only if it's still the sign-in we started from, not one just replaced.
    db.execute({ sql: "UPDATE planner_link SET secret = ?, session = ?, updated_at = ? WHERE owner = ? AND secret = ?", args: [secret, session, new Date().toISOString(), owner, link.secret] });
  try {
    const session = await login(link.name, password);
    await save(link.secret, session);
    return session;
  } catch (err) {
    if (!(err instanceof Rejected)) throw err;
    await save("", "");
    throw new Error(SIGN_IN_AGAIN);
  }
}

async function fetchYear(year: number, session: string): Promise<Response> {
  try {
    return await fetch(`${PLANNER_URL}/api/planner/year/${year}`, {
      headers: { Cookie: COOKIE + session },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error("Couldn't reach planning.jascui.com. Try again in a moment.");
  }
}

/** One year of the planner, and whether the sign-in is set up. */
export async function readPlanner(owner: string, year: number): Promise<{ status: PlannerStatus; planner: PlannerYear | null }> {
  const link = await getLink(owner);
  const status: PlannerStatus = { connected: Boolean(link), name: link?.name ?? "", url: PLANNER_URL };
  if (!link) return { status, planner: null };
  try {
    let res = await fetchYear(year, link.session || (await renew(owner, link)));
    if (res.status === 401) res = await fetchYear(year, await renew(owner, link));
    if (res.status === 404) throw new Error("planning.jascui.com needs its latest update before it can show here.");
    if (!res.ok) throw new Error(`planning.jascui.com answered ${res.status}.`);
    return { status, planner: (await res.json()) as PlannerYear };
  } catch (err) {
    return { status: { ...status, error: (err as Error).message }, planner: null };
  }
}
