import { currentUser, unauthorized } from "@/lib/auth";
import { connectPlanner, disconnectPlanner, readPlanner } from "@/lib/planner";

export const dynamic = "force-dynamic";

// The Planner view, read from planning.jascui.com through the owner's own sign-in there.
// GET ?year=2027
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const year = new URL(request.url).searchParams.get("year") ?? "";
  if (!/^20\d\d$/.test(year)) return Response.json({ error: "Pick a year." }, { status: 400 });
  return Response.json(await readPlanner(user, Number(year)));
}

// POST { name, password } connects (signs in to planning.jascui.com once). The owner's name can be blank.
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return unauthorized();
  const body = await request.json().catch(() => ({}));
  try {
    await connectPlanner(user, String(body.name ?? ""), String(body.password ?? ""));
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 });
  }
  return Response.json({ ok: true });
}

// DELETE forgets the planner sign-in (and the saved password).
export async function DELETE() {
  const user = await currentUser();
  if (!user) return unauthorized();
  await disconnectPlanner(user);
  return Response.json({ ok: true });
}
