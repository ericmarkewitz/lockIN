/** Returns a copy of `items` with the element at `from` moved to `to`. Out-of-range moves are ignored. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < items.length;
  if (!inRange(from) || !inRange(to) || from === to) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Index a row dragged `dy` points from slot `from` should land in, given the row pitch (height + gap). */
export function dropIndex(from: number, dy: number, rowPitch: number, count: number): number {
  if (rowPitch <= 0 || count <= 0) return from;
  const target = from + Math.round(dy / rowPitch);
  return Math.min(count - 1, Math.max(0, target));
}

/** Clamps a drag of the row at `from` so it can't travel past the first or last slot of its list. */
export function clampDragOffset(from: number, dy: number, rowPitch: number, count: number): number {
  const min = Math.min(0, (0 - from) * rowPitch);
  const max = Math.max(0, (count - 1 - from) * rowPitch);
  return Math.min(max, Math.max(min, dy)) || 0;
}

/**
 * Like `dropIndex`, for rows of different heights: the dragged row passes a neighbour once it has
 * covered half of it. Stops at a row whose height isn't known yet.
 */
export function dropIndexByHeights(from: number, dy: number, heights: readonly (number | undefined)[], gap: number): number {
  const dir = Math.sign(dy);
  let to = from;
  let covered = 0;
  for (let i = from + dir; dir !== 0 && i >= 0 && i < heights.length; i += dir) {
    const h = heights[i];
    if (h === undefined) break;
    if (Math.abs(dy) <= covered + (h + gap) / 2) break;
    covered += h + gap;
    to = i;
  }
  return to;
}

/** How close to the top or bottom of the visible area a drag has to get to scroll the page. */
export const SCROLL_EDGE = 80;
const SCROLL_MIN_SPEED = 60;
const SCROLL_MAX_SPEED = 700;

/**
 * Points per second to scroll a page while a dragged item's finger is at `y`, in a visible area
 * running from `top` to `bottom`: negative scrolls up, 0 holds still. It starts slowly at the
 * inner side of an edge and speeds up toward the very edge, so the user controls the pace.
 */
export function edgeScrollSpeed(y: number, top: number, bottom: number, edge = SCROLL_EDGE): number {
  const zone = Math.min(edge, (bottom - top) / 3);
  if (zone <= 0) return 0;
  const speed = (depth: number) => {
    const d = Math.min(1, depth / zone);
    return SCROLL_MIN_SPEED + (SCROLL_MAX_SPEED - SCROLL_MIN_SPEED) * d * d;
  };
  if (y < top + zone) return -speed(top + zone - y);
  if (y > bottom - zone) return speed(y - (bottom - zone));
  return 0;
}
