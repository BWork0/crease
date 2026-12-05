/**
 * Paper for player-made challenges: a color set plus, for every square of
 * the 6×6 sheet, which of the two front colors and which of the two back
 * colors it has. Compact, so the server can rebuild (and trust) any sheet a
 * player designs. Daily sheets fit it too (front 2/3, back 0/1).
 *
 * Keep this file free of runtime imports (Node's test runner loads it).
 */
import type { Sheet } from './fold';

export const PAPER_SIZE = 6;
const CELLS = PAPER_SIZE * PAPER_SIZE;

/**
 * Color sets the maker offers: [back, back accent, front A, front B]. The
 * first four are the daily palettes (`PALETTES` in fold.ts, checked by a
 * test). Only add at the end, and only colors share.ts knows (`KNOWN`).
 */
export const MAKER_PALETTES: readonly (readonly string[])[] = [
  ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab'],
  ['#f4ead9', '#b9c4cc', '#3a7d44', '#f3a712'],
  ['#f4ead9', '#d2b48c', '#6c4ab6', '#ef767a'],
  ['#f4ead9', '#b9c4cc', '#d1495b', '#1d6f72'],
  ['#f4ead9', '#b9c4cc', '#2e86ab', '#f3a712'],
  ['#f4ead9', '#d2b48c', '#3a7d44', '#ef767a'],
];

/** 0/1 per square, row-major: front 0 = color 2, 1 = color 3; back 0 = color 0, 1 = color 1. */
export type Bits = number[];

export type Paper = {
  /** Index into MAKER_PALETTES. */
  palette: number;
  front: Bits;
  /** By sheet square (not mirrored like the "Flip over" view). */
  back: Bits;
};

export type PaperSide = 'front' | 'back';

const last = PAPER_SIZE - 1;
const ring = (x: number, y: number) => Math.min(x, y, last - x, last - y);

/** One-tap patterns, drawn as the player sees the side (x left to right). */
export const PATTERNS: readonly { name: string; at: (x: number, y: number) => number }[] = [
  { name: 'Plain', at: () => 0 },
  { name: 'Stripes', at: (x) => x % 2 },
  { name: 'Bands', at: (_x, y) => Math.floor(y / 2) % 2 },
  { name: 'Checks', at: (x, y) => (x + y) % 2 },
  { name: 'Big checks', at: (x, y) => (Math.floor(x / 3) + Math.floor(y / 3)) % 2 },
  { name: 'Rings', at: (x, y) => ring(x, y) % 2 },
  { name: 'Frame', at: (x, y) => Number(ring(x, y) === 0) },
  { name: 'Diagonals', at: (x, y) => Math.floor((x + y) / 2) % 2 },
  { name: 'Cross', at: (x, y) => Number(x === 2 || x === 3 || y === 2 || y === 3) },
  { name: 'Diamond', at: (x, y) => Number(Math.abs(x - 2.5) + Math.abs(y - 2.5) <= 2) },
  { name: 'Halves', at: (x) => Number(x >= 3) },
  { name: 'Corner', at: (x, y) => Number(x < 3 && y < 3) },
];

/**
 * The sheet square shown at (x, y) of a side's view. The back is seen
 * turned over left-to-right, like `undersidePattern`.
 */
export const squareAt = (side: PaperSide, x: number, y: number): number =>
  y * PAPER_SIZE + (side === 'back' ? last - x : x);

/** A side's bits as seen (for drawing that side). */
export const sideView = (paper: Paper, side: PaperSide): Bits =>
  Array.from({ length: CELLS }, (_, i) => paper[side][squareAt(side, i % PAPER_SIZE, Math.floor(i / PAPER_SIZE))] ?? 0);

/** A pattern as a side's bits (by sheet square), so it looks right from that side. */
export const patternBits = (side: PaperSide, at: (x: number, y: number) => number): Bits => {
  const bits: Bits = Array.from({ length: CELLS }, () => 0);
  for (let y = 0; y < PAPER_SIZE; y++) {
    for (let x = 0; x < PAPER_SIZE; x++) bits[squareAt(side, x, y)] = at(x, y) ? 1 : 0;
  }
  return bits;
};

/** Palette colors of a side's bits: front 2/3, back 0/1. */
export const sideColor = (side: PaperSide, bit: number): number => (side === 'front' ? 2 : 0) + bit;

export const paperSheet = (paper: Paper): { start: Sheet; palette: string[] } => ({
  start: {
    w: PAPER_SIZE,
    h: PAPER_SIZE,
    cells: paper.front.map((f, i) => [{ up: 2 + f, down: paper.back[i] ?? 0 }]),
  },
  palette: [...(MAKER_PALETTES[paper.palette] ?? MAKER_PALETTES[0] ?? [])],
});

/** A flat 6×6 sheet in a maker palette as Paper (e.g. the day's sheet), else null. */
export const paperOf = (start: Sheet, palette: readonly string[]): Paper | null => {
  const index = MAKER_PALETTES.findIndex((p) => p.every((c, i) => c === palette[i]));
  if (index < 0 || start.w !== PAPER_SIZE || start.h !== PAPER_SIZE) return null;
  const front: Bits = [];
  const back: Bits = [];
  for (const stack of start.cells) {
    const [layer] = stack;
    if (!layer || stack.length !== 1 || (layer.up !== 2 && layer.up !== 3) || (layer.down !== 0 && layer.down !== 1)) {
      return null;
    }
    front.push(layer.up - 2);
    back.push(layer.down);
  }
  return { palette: index, front, back };
};

const isBits = (value: unknown): value is Bits =>
  Array.isArray(value) && value.length === CELLS && value.every((b) => b === 0 || b === 1);

/** Validate untrusted paper (e.g. from a request body). */
export const parsePaper = (value: unknown): Paper | null => {
  if (typeof value !== 'object' || value === null) return null;
  const palette: unknown = Reflect.get(value, 'palette');
  const front: unknown = Reflect.get(value, 'front');
  const back: unknown = Reflect.get(value, 'back');
  if (typeof palette !== 'number' || !Number.isInteger(palette) || palette < 0 || palette >= MAKER_PALETTES.length) {
    return null;
  }
  if (!isBits(front) || !isBits(back)) return null;
  return { palette, front: [...front], back: [...back] };
};

export const samePaper = (a: Paper, b: Paper): boolean =>
  a.palette === b.palette && a.front.every((f, i) => f === b.front[i]) && a.back.every((k, i) => k === b.back[i]);

/** Short id of a paper, e.g. for "this goal on this paper was posted already". */
export const paperKey = (paper: Paper): string =>
  `${paper.palette}:${parseInt(paper.front.join(''), 2).toString(36)}:${parseInt(paper.back.join(''), 2).toString(36)}`;

/**
 * "Surprise me": a random color set, a patterned front and a mostly plain
 * back (a busy back makes goals hard to read). `rand` returns [0, 1).
 */
export const randomPaper = (rand: () => number): Paper => {
  const pick = <T>(items: readonly T[]): T => {
    const item = items[Math.floor(rand() * items.length)];
    if (item === undefined) throw new Error('pick from empty list');
    return item;
  };
  const invert = (bits: Bits) => (rand() < 0.5 ? bits.map((b) => 1 - b) : bits);
  const front = pick(PATTERNS.slice(1));
  const back = rand() < 0.6 ? PATTERNS[0] : pick(PATTERNS.slice(1));
  return {
    palette: Math.floor(rand() * MAKER_PALETTES.length),
    front: invert(patternBits('front', front.at)),
    back: back ? patternBits('back', back.at) : patternBits('back', () => 0),
  };
};
