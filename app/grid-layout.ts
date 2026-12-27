// The computer grid's boxes, and bringing older saved layouts up to date.

export const COLS = 24;
export const ROWS = 16;

export type BoxView = "today" | "tasks" | "done" | "calendar" | "day" | "events" | "planner" | "trips" | "tracking" | "tobook" | "people" | "cards" | "packing" | "brief" | `cat:${string}`;
export type Box = { id: string; view: BoxView; x: number; y: number; w: number; h: number };
type SavedBox = Omit<Box, "view"> & { view: string };

/** Views that are now part of the Today list. */
const MERGED = ["urgent", "summary"];

/**
 * Layouts saved before Urgent and Summary numbers became part of Today: drop
 * those boxes and let their neighbours grow into the space. With no Today box
 * to take over, the biggest of them becomes it. Other gaps are left alone.
 */
export function mergeOldBoxes(saved: SavedBox[]): Box[] {
  const old = saved.filter((b) => MERGED.includes(b.view));
  if (!old.length) return saved as Box[];
  const heir = saved.some((b) => b.view === "today") ? null : [...old].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const free = new Set<string>();
  for (const b of old) {
    if (b === heir) continue;
    for (let x = b.x; x < b.x + b.w; x++) for (let y = b.y; y < b.y + b.h; y++) free.add(`${x},${y}`);
  }
  const boxes = saved.filter((b) => b === heir || !old.includes(b)).map((b) => ({ ...b, view: b === heir ? "today" : b.view }) as Box);

  /** Grow by one row or column if every cell of it was freed. */
  const grow = (b: Box, side: "up" | "down" | "left" | "right"): boolean => {
    const tall = side === "left" || side === "right";
    const x = side === "left" ? b.x - 1 : side === "right" ? b.x + b.w : b.x;
    const y = side === "up" ? b.y - 1 : side === "down" ? b.y + b.h : b.y;
    const cells = Array.from({ length: tall ? b.h : b.w }, (_, i) => (tall ? `${x},${y + i}` : `${x + i},${y}`));
    if (!cells.every((c) => free.has(c))) return false;
    cells.forEach((c) => free.delete(c));
    if (tall) b.w++;
    else b.h++;
    if (side === "left") b.x--;
    if (side === "up") b.y--;
    return true;
  };
  // Today gets first pick of the space.
  const order = [...boxes].sort((a, b) => Number(b.view === "today") - Number(a.view === "today"));
  for (const side of ["up", "down", "left", "right"] as const) for (const b of order) while (grow(b, side));
  return boxes;
}
