/**
 * Crease fold engine and daily puzzle generator.
 *
 * Shared by client (to play) and server (to generate puzzles and verify
 * submissions). Keep this file free of relative imports so the Node test
 * runner can load it directly.
 */

/** Index into a puzzle's palette. */
export type ColorId = number;

/** One thickness of paper in a cell: the color facing the viewer and the one facing the table. */
export type Layer = { up: ColorId; down: ColorId };

/**
 * A folded sheet. Folding a rectangle along a full grid line always yields a
 * rectangle, so the sheet is always w x h with every cell occupied.
 */
export type Sheet = {
  w: number;
  h: number;
  /** Row-major stacks, bottom layer first. */
  cells: Layer[][];
};

/** The side of the sheet that is lifted and folded over the top. */
export type Side = 'left' | 'right' | 'top' | 'bottom';

export type Fold = {
  side: Side;
  /**
   * Crease position. For left/right it is the vertical line between columns
   * line-1 and line (1..w-1); for top/bottom the horizontal line between rows
   * line-1 and line (1..h-1).
   */
  line: number;
};

/** What the player sees from above: shape plus top colors. */
export type Pattern = { w: number; h: number; colors: ColorId[] };

/** Everything the client needs to play a day. Never includes the solution. */
export type Puzzle = {
  dayKey: string;
  number: number;
  palette: string[];
  start: Sheet;
  target: Pattern;
  par: number;
};

const SIDES: readonly Side[] = ['left', 'right', 'top', 'bottom'];

export const isVertical = (side: Side): boolean =>
  side === 'left' || side === 'right';

export const createSheet = (
  w: number,
  h: number,
  front: ColorId[],
  back: ColorId[]
): Sheet => {
  if (front.length !== w * h || back.length !== w * h) {
    throw new RangeError('front/back must have w*h colors');
  }
  return {
    w,
    h,
    cells: front.map((up, i) => [{ up, down: back[i] ?? up }]),
  };
};

const flip = (layer: Layer): Layer => ({ up: layer.down, down: layer.up });

export const isLegalFold = (sheet: Sheet, fold: Fold): boolean => {
  const size = isVertical(fold.side) ? sheet.w : sheet.h;
  return Number.isInteger(fold.line) && fold.line >= 1 && fold.line < size;
};

export const legalFolds = (sheet: Sheet): Fold[] => {
  const folds: Fold[] = [];
  for (let line = 1; line < sheet.w; line++) {
    folds.push({ side: 'left', line }, { side: 'right', line });
  }
  for (let line = 1; line < sheet.h; line++) {
    folds.push({ side: 'top', line }, { side: 'bottom', line });
  }
  return folds;
};

/** True if the given column (left/right) or row (top/bottom) is lifted by the fold. */
export const isFlapIndex = (fold: Fold, c: number): boolean =>
  fold.side === 'left' || fold.side === 'top' ? c < fold.line : c >= fold.line;

/**
 * Where the folded sheet's first column (left/right) or row (top/bottom) sits,
 * in the old sheet's cells. Lets the UI keep the paper in place while it folds.
 */
export const foldShift = (sheet: Sheet, fold: Fold): number => {
  const size = isVertical(fold.side) ? sheet.w : sheet.h;
  return fold.side === 'left' || fold.side === 'top'
    ? fold.line
    : Math.min(0, 2 * fold.line - size);
};

/** Lift one side of the sheet and fold it over the crease, on top. */
export const applyFold = (sheet: Sheet, fold: Fold): Sheet => {
  if (!isLegalFold(sheet, fold)) {
    throw new RangeError(`Illegal fold ${fold.side}@${fold.line}`);
  }
  const vertical = isVertical(fold.side);
  const size = vertical ? sheet.w : sheet.h;
  const isFlap = (c: number) => isFlapIndex(fold, c);
  const dest = (c: number) => (isFlap(c) ? 2 * fold.line - 1 - c : c);

  const lo = foldShift(sheet, fold);
  const newSize = Math.max(fold.line, size - fold.line);
  const w = vertical ? newSize : sheet.w;
  const h = vertical ? sheet.h : newSize;
  const cells: Layer[][] = Array.from({ length: w * h }, () => []);

  // Staying cells first, then flaps land on top of them.
  for (const flapPass of [false, true]) {
    for (let y = 0; y < sheet.h; y++) {
      for (let x = 0; x < sheet.w; x++) {
        const c = vertical ? x : y;
        if (isFlap(c) !== flapPass) continue;
        const d = dest(c) - lo;
        const nx = vertical ? d : x;
        const ny = vertical ? y : d;
        const from = sheet.cells[y * sheet.w + x] ?? [];
        const to = cells[ny * w + nx];
        if (!to) throw new Error('fold destination out of range');
        if (flapPass) {
          for (let i = from.length - 1; i >= 0; i--) {
            const layer = from[i];
            if (layer) to.push(flip(layer));
          }
        } else {
          to.push(...from);
        }
      }
    }
  }
  return { w, h, cells };
};

export const replay = (start: Sheet, folds: readonly Fold[]): Sheet =>
  folds.reduce(applyFold, start);

export const visiblePattern = (sheet: Sheet): Pattern => ({
  w: sheet.w,
  h: sheet.h,
  colors: sheet.cells.map((stack) => stack[stack.length - 1]?.up ?? -1),
});

/** The sheet seen from below (turned over left-to-right): bottom faces, mirrored. */
export const undersidePattern = (sheet: Sheet): Pattern => {
  const colors: ColorId[] = [];
  for (let y = 0; y < sheet.h; y++) {
    for (let x = 0; x < sheet.w; x++) {
      colors.push(sheet.cells[y * sheet.w + (sheet.w - 1 - x)]?.[0]?.down ?? -1);
    }
  }
  return { w: sheet.w, h: sheet.h, colors };
};

export const matchesPattern =(sheet: Sheet, target: Pattern): boolean => {
  if (sheet.w !== target.w || sheet.h !== target.h) return false;
  return sheet.cells.every(
    (stack, i) => stack[stack.length - 1]?.up === target.colors[i]
  );
};

const sheetKey = (sheet: Sheet): string =>
  `${sheet.w}x${sheet.h}:` +
  sheet.cells
    .map((stack) => stack.map((l) => `${l.up}${l.down}`).join(''))
    .join('|');

/**
 * Fewest folds that turn `start` into something that looks like `target`,
 * or null if it takes more than `maxDepth`. Breadth-first over sheet states.
 */
export const minFolds = (
  start: Sheet,
  target: Pattern,
  maxDepth: number
): number | null => {
  if (matchesPattern(start, target)) return 0;
  let frontier = [start];
  const seen = new Set([sheetKey(start)]);
  for (let depth = 1; depth <= maxDepth; depth++) {
    const remaining = maxDepth - depth;
    const next: Sheet[] = [];
    for (const sheet of frontier) {
      for (const fold of legalFolds(sheet)) {
        const n = applyFold(sheet, fold);
        // Folds never grow a dimension, and each fold shrinks only one.
        if (n.w < target.w || n.h < target.h) continue;
        if (matchesPattern(n, target)) return depth;
        const dimsLeft = Number(n.w !== target.w) + Number(n.h !== target.h);
        if (dimsLeft > remaining) continue;
        const key = sheetKey(n);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
};

/** Validate an untrusted fold (e.g. from a request body). */
export const parseFold = (value: unknown): Fold | null => {
  if (typeof value !== 'object' || value === null) return null;
  const side: unknown = Reflect.get(value, 'side');
  const line: unknown = Reflect.get(value, 'line');
  const knownSide = SIDES.find((s) => s === side);
  if (!knownSide || typeof line !== 'number' || !Number.isInteger(line)) {
    return null;
  }
  return { side: knownSide, line };
};

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

/** Puzzle #1. */
export const EPOCH_DAY = '2026-12-01';
const DAY_MS = 86_400_000;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDayKey = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY_KEY_RE.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** UTC calendar day, e.g. "2026-12-03". */
export const dayKeyOf = (date: Date): string => date.toISOString().slice(0, 10);

export const addDays = (dayKey: string, days: number): string =>
  dayKeyOf(new Date(Date.parse(`${dayKey}T00:00:00Z`) + days * DAY_MS));

export const puzzleNumber = (dayKey: string): number =>
  Math.round(
    (Date.parse(`${dayKey}T00:00:00Z`) - Date.parse(`${EPOCH_DAY}T00:00:00Z`)) /
      DAY_MS
  ) + 1;

// ---------------------------------------------------------------------------
// Daily generator
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32 seeded with FNV-1a of the seed string). */
export const seededRandom = (seed: string): (() => number) => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Folds needed, by UTC weekday (Sunday first): easy Monday, hard weekend. */
const FOLDS_BY_WEEKDAY = [5, 2, 2, 3, 3, 4, 4] as const;

export const foldsForDay = (dayKey: string): number =>
  FOLDS_BY_WEEKDAY[new Date(`${dayKey}T00:00:00Z`).getUTCDay()] ?? 3;

// TODO(tuning): pick palettes and front patterns that read well when folded.
const PALETTES: readonly string[][] = [
  ['#f4ead9', '#e4572e', '#2e86ab'],
  ['#f4ead9', '#3a7d44', '#f3a712'],
  ['#f4ead9', '#6c4ab6', '#ef767a'],
];

const SHEET_SIZE = 6;
const MIN_TARGET_CELLS = 4;
const MAX_ATTEMPTS = 40;

export type GeneratedPuzzle = { puzzle: Puzzle; solution: Fold[] };

/**
 * Same day key, same puzzle, on every server. The back of the paper is
 * palette[0]; the front mixes palette[1] and palette[2].
 */
export const generatePuzzle = (dayKey: string): GeneratedPuzzle => {
  const rand = seededRandom(`crease:${dayKey}`);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[Math.floor(rand() * items.length)];
    if (item === undefined) throw new Error('pick from empty list');
    return item;
  };

  const palette = pick(PALETTES);
  const n = SHEET_SIZE * SHEET_SIZE;
  const front = Array.from({ length: n }, () => (rand() < 0.5 ? 1 : 2));
  const back = Array.from({ length: n }, () => 0);
  const start = createSheet(SHEET_SIZE, SHEET_SIZE, front, back);
  const wanted = foldsForDay(dayKey);

  let best: GeneratedPuzzle | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const solution: Fold[] = [];
    let sheet = start;
    for (let i = 0; i < wanted; i++) {
      const options = legalFolds(sheet);
      if (options.length === 0) break;
      const fold = pick(options);
      solution.push(fold);
      sheet = applyFold(sheet, fold);
    }
    if (sheet.w * sheet.h < MIN_TARGET_CELLS) continue;
    const target = visiblePattern(sheet);
    const par = minFolds(start, target, solution.length) ?? solution.length;
    const candidate: GeneratedPuzzle = {
      puzzle: {
        dayKey,
        number: puzzleNumber(dayKey),
        palette: [...palette],
        start,
        target,
        par,
      },
      solution,
    };
    if (par === wanted) return candidate;
    if (!best || par > best.puzzle.par) best = candidate;
  }
  if (!best) throw new Error(`Could not generate a puzzle for ${dayKey}`);
  return best;
};
