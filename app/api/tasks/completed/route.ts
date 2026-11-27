import { currentUser, unauthorized } from "@/lib/auth";
import { listCompleted } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return unauthorized();
  return Response.json({ tasks: await listCompleted(user) });
}
