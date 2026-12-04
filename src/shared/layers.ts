import type { ColorId, Fold, Sheet } from './fold';

/**
 * 3D layout of a folded sheet, for the 3D view. Independent of the fold
 * engine (Node's test runner loads this file directly, so only `import type`
 * from './fold'); tests check it against `replay` on random folds.
 *
 * Every square of the starting sheet is followed through the folds: where
 * it lands, whether it is turned over, and its global layer `level` (a fold
 * puts the flap above everything, in reverse order). Squares that are still
 * flat neighbors form a panel and share one height; panels are stacked as
 * low as their order allows. Where two neighbors were folded onto each
 * other, a `Bend` joins them at the crease.
 */

/** One square of paper: cell (x, y) of the folded sheet, `height` layers up. */
export type Piece = {
  x: number;
  y: number;
  height: number;
  up: ColorId;
  down: ColorId;
};

/** The folded edge between two stacked pieces, at a grid line. */
export type Bend = {
  /** The crease is a vertical line (x = at) or a horizontal one (y = at). */
  vertical: boolean;
  at: number;
  /** Extent along the crease, in cells. */
  from: number;
  to: number;
  /** The two layers it joins (lower < upper). */
  lower: number;
  upper: number;
  /** Which way it bulges, away from the cell (+1: toward larger x / y). */
  out: 1 | -1;
  /** Colors on the outside (lower piece's underside → upper piece's top) and inside. */
  outside: [ColorId, ColorId];
  inside: [ColorId, ColorId];
};

export type Layout3D = {
  w: number;
  h: number;
  pieces: Piece[];
  bends: Bend[];
  layers: number;
};

type Track = {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  level: number;
  flipped: boolean;
};

export const layout3d = (start: Sheet, folds: Fold[]): Layout3D => {
  let w = start.w;
  let h = start.h;
  // Edges of each starting square in current coordinates: x0/x1 are where
  // its original left/right edges are now (mirrored squares swap them).
  const tracks: Track[] = start.cells.map((_, i) => ({
    x0: i % start.w,
    x1: (i % start.w) + 1,
    y0: Math.floor(i / start.w),
    y1: Math.floor(i / start.w) + 1,
    level: 0,
    flipped: false,
  }));

  for (const { side, line } of folds) {
    const vertical = side === 'left' || side === 'right';
    const size = vertical ? w : h;
    const top = Math.max(...tracks.map((t) => t.level));
    for (const t of tracks) {
      const index = vertical ? Math.min(t.x0, t.x1) : Math.min(t.y0, t.y1);
      const flap =
        side === 'left' || side === 'top' ? index < line : index >= line;
      if (!flap) continue;
      if (vertical) {
        t.x0 = 2 * line - t.x0;
        t.x1 = 2 * line - t.x1;
      } else {
        t.y0 = 2 * line - t.y0;
        t.y1 = 2 * line - t.y1;
      }
      t.level = 2 * top + 1 - t.level;
      t.flipped = !t.flipped;
    }
    const lifted = side === 'left' || side === 'top';
    const shift = lifted ? line : Math.min(0, 2 * line - size);
    const next = lifted ? Math.max(size - line, line) : line - shift;
    for (const t of tracks) {
      if (vertical) {
        t.x0 -= shift;
        t.x1 -= shift;
      } else {
        t.y0 -= shift;
        t.y1 -= shift;
      }
    }
    if (vertical) w = next;
    else h = next;
  }

  const colorsOf = (i: number) => {
    const layer = start.cells[i]?.[0] ?? { up: 0, down: 0 };
    const flipped = tracks[i]?.flipped ?? false;
    return flipped
      ? { up: layer.down, down: layer.up }
      : { up: layer.up, down: layer.down };
  };

  // Panels: starting neighbors still lying flat side by side (same level).
  const parent = tracks.map((_, i) => i);
  const find = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r] ?? r;
    return r;
  };
  const neighbors: [number, number, boolean][] = [];
  for (let i = 0; i < tracks.length; i++) {
    const x = i % start.w;
    const y = Math.floor(i / start.w);
    if (x + 1 < start.w) neighbors.push([i, i + 1, true]);
    if (y + 1 < start.h) neighbors.push([i, i + start.w, false]);
  }
  for (const [a, b] of neighbors) {
    if (tracks[a]?.level === tracks[b]?.level) parent[find(a)] = find(b);
  }

  // Stack order per cell gives "panel below panel" edges; heights are the
  // longest chain below each panel.
  const stacks = new Map<number, number[]>();
  tracks.forEach((t, i) => {
    const key = Math.min(t.y0, t.y1) * w + Math.min(t.x0, t.x1);
    stacks.set(key, [...(stacks.get(key) ?? []), i]);
  });
  const below = new Map<number, Set<number>>();
  for (const stack of stacks.values()) {
    stack.sort((a, b) => (tracks[a]?.level ?? 0) - (tracks[b]?.level ?? 0));
    for (let k = 1; k < stack.length; k++) {
      const upper = find(stack[k] ?? 0);
      below.set(
        upper,
        (below.get(upper) ?? new Set()).add(find(stack[k - 1] ?? 0))
      );
    }
  }
  const heights = new Map<number, number>();
  const heightOf = (panel: number): number => {
    const known = heights.get(panel);
    if (known !== undefined) return known;
    let height = 0;
    for (const p of below.get(panel) ?? [])
      height = Math.max(height, heightOf(p) + 1);
    heights.set(panel, height);
    return height;
  };

  const pieces: Piece[] = tracks.map((t, i) => ({
    x: Math.min(t.x0, t.x1),
    y: Math.min(t.y0, t.y1),
    height: heightOf(find(i)),
    ...colorsOf(i),
  }));

  const bends: Bend[] = [];
  for (const [a, b, sideBySide] of neighbors) {
    const ta = tracks[a];
    const pa = pieces[a];
    const pb = pieces[b];
    if (!ta || !pa || !pb || ta.level === tracks[b]?.level) continue;
    // The edge they shared at the start: a's right (or bottom) edge.
    const at = sideBySide ? ta.x1 : ta.y1;
    const cell = sideBySide ? pa.x : pa.y;
    const [lo, hi] = pa.height < pb.height ? [pa, pb] : [pb, pa];
    bends.push({
      vertical: sideBySide,
      at,
      from: sideBySide ? pa.y : pa.x,
      to: (sideBySide ? pa.y : pa.x) + 1,
      lower: lo.height,
      upper: hi.height,
      out: at > cell ? 1 : -1,
      outside: [lo.down, hi.up],
      inside: [lo.up, hi.down],
    });
  }

  const layers = Math.max(...pieces.map((p) => p.height)) + 1;
  return { w, h, pieces, bends, layers };
};
