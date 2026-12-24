export interface Grid {
  columns: number;
  rows: number;
  width: number;
  height: number;
}

export const GAP = 10;
const RATIO = 16 / 9;

/** Finds the arrangement that makes tiles as large as possible in the space. */
export function bestGrid(count: number, spaceWidth: number, spaceHeight: number, gap = GAP): Grid {
  let best: Grid = { columns: 1, rows: Math.max(count, 1), width: 0, height: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const cellWidth = Math.max(0, (spaceWidth - gap * (columns - 1)) / columns);
    const cellHeight = Math.max(0, (spaceHeight - gap * (rows - 1)) / rows);
    // Tiles may become square on narrow screens, where 16:9 would waste most of the height.
    const width = Math.min(cellWidth, cellHeight * RATIO);
    const height = Math.min(cellHeight, width);
    const fitted = cellWidth < cellHeight ? height : width / RATIO;
    if (width * fitted > best.width * best.height) {
      best = { columns, rows, width: Math.floor(width), height: Math.floor(fitted) };
    }
  }
  return best;
}

/** Top-left corner of each tile, with a short last row centred. */
export function tilePositions(count: number, grid: Grid, spaceWidth: number, spaceHeight: number, gap = GAP) {
  const stepX = grid.width + gap;
  const stepY = grid.height + gap;
  const top = (spaceHeight - (grid.rows * stepY - gap)) / 2;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / grid.columns);
    const inRow = Math.min(grid.columns, count - row * grid.columns);
    const left = (spaceWidth - (inRow * stepX - gap)) / 2;
    return { x: left + (index % grid.columns) * stepX, y: top + row * stepY };
  });
}

/** How many people to show at once. Everyone else is a page away, and their video is paused. */
export const pageSizeFor = (spaceWidth: number) => (spaceWidth < 640 ? 6 : spaceWidth < 1100 ? 9 : 16);

/**
 * Keeps people where they are, so tiles don't jump around. Someone who starts
 * speaking on a later page takes the place of the quietest person on the first one.
 * The first seat is always your own.
 */
export function seat(
  previous: string[],
  present: string[],
  speaking: string[],
  lastSpoke: (id: string) => number,
  pageSize: number,
): string[] {
  const here = new Set(present);
  const kept = previous.filter((id) => here.has(id));
  const order = [...kept, ...present.filter((id) => !kept.includes(id))];

  for (const speaker of speaking) {
    const from = order.indexOf(speaker);
    if (from < pageSize) continue;
    const candidates = order.slice(1, pageSize).filter((id) => !speaking.includes(id));
    if (candidates.length === 0) break;
    const quietest = candidates.reduce((a, b) => (lastSpoke(b) < lastSpoke(a) ? b : a));
    order[order.indexOf(quietest)] = speaker;
    order[from] = quietest;
  }
  return order;
}
