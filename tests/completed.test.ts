// Run: TASKS_DATABASE_URL=file:/tmp/tasks-test.db npx tsx --test --test-concurrency=1 tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDb } from "../lib/db";
import { completeTask, createTask, listCompleted, listTasks, reopenTask } from "../lib/tasks";

const tz = "America/New_York";
const owner = `completed-test-${Date.now()}`;

test("the Completed list keeps everything ticked off, not just the last 30 days", async () => {
  const old = await createTask(owner, { title: "Old one", category: "personal" });
  const recent = await createTask(owner, { title: "Recent one", category: "personal" });
  const open = await createTask(owner, { title: "Still open", category: "personal" });
  const weekly = await createTask(owner, { title: "Water plants", category: "personal", dueAt: "2026-11-20T14:00:00.000Z", repeat: "week", repeatEvery: 1 });
  const sub = await createTask(owner, { title: "Streaming", category: "subscription", dueAt: "2026-11-20T14:00:00.000Z", repeat: "month", repeatEvery: 1 });
  await completeTask(owner, old.id, tz);
  await completeTask(owner, recent.id, tz);
  await completeTask(owner, weekly.id, tz);
  const db = await getDb();
  // Finished long ago; an auto-renewed subscription also has a last_done_at.
  await db.execute({ sql: "UPDATE tasks SET completed_at = '2025-01-02T12:00:00.000Z' WHERE id = ?", args: [old.id] });
  await db.execute({ sql: "UPDATE tasks SET last_done_at = '2026-11-20T14:00:00.000Z' WHERE id = ?", args: [sub.id] });

  assert.ok(!(await listTasks(owner)).some((t) => t.id === old.id), "the dashboard list drops it after 30 days");
  const done = await listCompleted(owner);
  assert.deepEqual(new Set(done.map((t) => t.title)), new Set(["Recent one", "Water plants", "Old one"]));
  assert.equal(done.at(-1)!.id, old.id, "newest first");
  assert.ok(!done.some((t) => t.id === open.id || t.id === sub.id));
  assert.equal(done.find((t) => t.id === weekly.id)!.status, "open", "a repeating task stays open for its next date");

  await reopenTask(owner, recent.id);
  assert.ok(!(await listCompleted(owner)).some((t) => t.id === recent.id), "unticking takes it off");
});
