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

export const legalFolds = (sheet: Pick<Sheet, 'w' | 'h'>): Fold[] => {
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
export const foldShift = (sheet: Pick<Sheet, 'w' | 'h'>, fold: Fold): number => {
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

/**
 * Fewest folds that turn `start` into something that looks like `target`,
 * or null if it takes more than `maxDepth`. Breadth-first over sheet states.
 */
export const minFolds = (
  start: Sheet,
  target: Pattern,
  maxDepth: number
): number | null => solvePath(start, target, maxDepth)?.length ?? null;

/**
 * What a search needs of a sheet: each cell's top color (what is seen) and
 * bottom color (the underside). A fold only ever brings a stack's *bottom*
 * face to the top (the flap turns over), so middle layers never show again,
 * and sheets with the same tops and bottoms have the same futures. Searching
 * over these merges look-alike sheets: same answers, far fewer states.
 */
type Faces = { w: number; h: number; top: ColorId[]; bottom: ColorId[] };

const facesOf = (sheet: Sheet): Faces => ({
  w: sheet.w,
  h: sheet.h,
  top: sheet.cells.map((stack) => stack[stack.length - 1]?.up ?? -1),
  bottom: sheet.cells.map((stack) => stack[0]?.down ?? -1),
});

/** `applyFold` for faces: a flap shows its bottom on top; on bare table it keeps its top underneath. */
const foldFaces = (f: Faces, fold: Fold): Faces => {
  const vertical = isVertical(fold.side);
  const size = vertical ? f.w : f.h;
  const lo = foldShift(f, fold);
  const newSize = Math.max(fold.line, size - fold.line);
  const w = vertical ? newSize : f.w;
  const h = vertical ? f.h : newSize;
  const top: ColorId[] = Array.from({ length: w * h }, () => -1);
  const bottom: ColorId[] = Array.from({ length: w * h }, () => -1);
  for (const flapPass of [false, true]) {
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const c = vertical ? x : y;
        const flap = isFlapIndex(fold, c);
        if (flap !== flapPass) continue;
        const d = (flap ? 2 * fold.line - 1 - c : c) - lo;
        const to = vertical ? y * w + d : d * w + x;
        const from = y * f.w + x;
        if (!flap) {
          top[to] = f.top[from] ?? -1;
          bottom[to] = f.bottom[from] ?? -1;
        } else {
          if (top[to] === -1) bottom[to] = f.top[from] ?? -1;
          top[to] = f.bottom[from] ?? -1;
        }
      }
    }
  }
  return { w, h, top, bottom };
};

const facesKey = (f: Faces): string => `${f.w}x${f.h}:${f.top.join(',')}/${f.bottom.join(',')}`;
const facesMatch = (f: Faces, target: Pattern): boolean =>
  f.w === target.w && f.h === target.h && f.top.every((c, i) => c === target.colors[i]);

type SearchNode = { faces: Faces; fold: Fold | null; prev: SearchNode | null };

/**
 * Fewest folds that can shrink a side from `size` to `goal`: a fold leaves
 * at least half (rounded up), so each fold at most halves it.
 */
const foldsToShrink = (size: number, goal: number): number => {
  let folds = 0;
  for (let s = size; s > goal; s = Math.ceil(s / 2)) folds++;
  return folds;
};

/**
 * A shortest fold sequence from `start` to `target` (BFS over `Faces`), or
 * null if none is within maxDepth. Nodes link back to their parent, so the
 * path is only built once, for the match.
 */
export const solvePath = (start: Sheet, target: Pattern, maxDepth: number): Fold[] | null => {
  if (matchesPattern(start, target)) return [];
  const pathTo = (node: SearchNode): Fold[] => {
    const path: Fold[] = [];
    for (let n: SearchNode | null = node; n?.fold; n = n.prev) path.unshift(n.fold);
    return path;
  };
  const first = facesOf(start);
  let frontier: SearchNode[] = [{ faces: first, fold: null, prev: null }];
  const seen = new Set([facesKey(first)]);
  for (let depth = 1; depth <= maxDepth; depth++) {
    const remaining = maxDepth - depth;
    const next: SearchNode[] = [];
    for (const node of frontier) {
      for (const fold of legalFolds(node.faces)) {
        const n = foldFaces(node.faces, fold);
        // Folds never grow a side, and each fold at most halves one.
        if (n.w < target.w || n.h < target.h) continue;
        if (facesMatch(n, target)) return pathTo({ faces: n, fold, prev: node });
        if (foldsToShrink(n.w, target.w) + foldsToShrink(n.h, target.h) > remaining) continue;
        const key = facesKey(n);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ faces: n, fold, prev: node });
      }
    }
    frontier = next;
  }
  return null;
};

/** What a hint suggests: the next fold of a shortest way, or undoing first. */
export type Hint = { kind: 'fold'; fold: Fold; left: number } | { kind: 'undo'; count: number };

/**
 * The hint for a player who made `folds` so far: the next fold of a shortest
 * way to the target, if one finishes within `maxTotal` folds in all;
 * otherwise how many folds to undo to get back on such a way. Null once the
 * sheet matches. Works from any position, not just the day's solution.
 */
export const nextHint = (
  start: Sheet,
  folds: readonly Fold[],
  target: Pattern,
  maxTotal: number,
  /** Optional cache of searches (per fold prefix), kept across calls. */
  memo?: Map<string, Fold[] | null>
): Hint | null => {
  for (let undo = 0; undo <= folds.length; undo++) {
    const done = folds.length - undo;
    const key = `${maxTotal}:${JSON.stringify(folds.slice(0, done))}`;
    const known = memo?.get(key);
    const path =
      known !== undefined
        ? known
        : solvePath(replay(start, folds.slice(0, done)), target, Math.max(0, maxTotal - done));
    memo?.set(key, path);
    if (!path) continue;
    if (undo > 0) return { kind: 'undo', count: undo };
    const [fold] = path;
    return fold ? { kind: 'fold', fold, left: path.length } : null;
  }
  return null;
};

/** A drag shorter than this (in cells) is a tap, not a fold. */
export const DRAG_MIN_CELLS = 0.4;

/**
 * The fold a drag makes, like real paper: the grabbed point lands where it
 * is released, so the crease is the grid line nearest the midpoint and the
 * side holding the grabbed point is lifted. Coordinates are in cells from
 * the sheet's top-left. Null for short drags, or when the nearest legal
 * crease would not lift the grabbed point (e.g. a tiny drag at the edge).
 */
export const foldFromDrag = (
  sheet: Pick<Sheet, 'w' | 'h'>,
  from: { x: number; y: number },
  to: { x: number; y: number }
): Fold | null => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_MIN_CELLS) return null;
  const vertical = Math.abs(dx) >= Math.abs(dy);
  const size = vertical ? sheet.w : sheet.h;
  if (size < 2) return null;
  const start = vertical ? from.x : from.y;
  const delta = vertical ? dx : dy;
  const line = Math.min(size - 1, Math.max(1, Math.round(start + delta / 2)));
  // Dragging toward + lifts the side before the crease (left/top), and back.
  const liftsLow = delta > 0;
  if (liftsLow ? start >= line : start <= line) return null;
  const side: Side = vertical ? (liftsLow ? 'left' : 'right') : liftsLow ? 'top' : 'bottom';
  return { side, line };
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

/** Milliseconds until the next UTC day (and puzzle) starts. */
export const msUntilNextDay = (now: Date): number =>
  Date.parse(`${addDays(dayKeyOf(now), 1)}T00:00:00Z`) - now.getTime();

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

/**
 * Palettes are [back, back accent, front A, front B]. The back is paper-like
 * (cream plus a muted second tone); the front colors are saturated, so a
 * target always shows which cells are face-up and which were flipped.
 */
export const PALETTES: readonly string[][] = [
  ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab'],
  ['#f4ead9', '#b9c4cc', '#3a7d44', '#f3a712'],
  ['#f4ead9', '#d2b48c', '#6c4ab6', '#ef767a'],
  ['#f4ead9', '#b9c4cc', '#d1495b', '#1d6f72'],
];

const SHEET_SIZE = 6;
/** A target must be at least this wide and tall, so it reads as a picture. */
const MIN_TARGET_SIDE = 2;
/** Reject targets where one color covers this share or more of the cells. */
const MAX_COLOR_SHARE = 0.75;
/** Fold sequences tried per front pattern before picking a new one. */
const ATTEMPTS_PER_FRONT = 60;
const MAX_FRONTS = 6;

/** A 0/1 motif on the sheet's grid. */
type Motif = (x: number, y: number) => number;

const last = SHEET_SIZE - 1;
const ring = (x: number, y: number) => Math.min(x, y, last - x, last - y);

/**
 * Structured front patterns: stripes, blocks, rings, diagonals and small
 * mirrored or repeated tiles. Each takes the PRNG for its own parameters.
 */
const FRONT_MOTIFS: readonly ((rand: () => number) => Motif)[] = [
  (rand) => {
    const k = 1 + Math.floor(rand() * 2);
    return rand() < 0.5 ? (x) => Math.floor(x / k) % 2 : (_x, y) => Math.floor(y / k) % 2;
  },
  (rand) => {
    const k = 1 + Math.floor(rand() * 3);
    return (x, y) => (Math.floor(x / k) + Math.floor(y / k)) % 2;
  },
  () => (x, y) => ring(x, y) % 2,
  () => (x, y) => Number(ring(x, y) === 1),
  (rand) => {
    const k = 1 + Math.floor(rand() * 2);
    return rand() < 0.5
      ? (x, y) => Math.floor((x + y) / k) % 2
      : (x, y) => Math.floor((x + last - y) / k) % 2;
  },
  () => (x, y) => Number(x === 2 || x === 3 || y === 2 || y === 3),
  () => (x, y) => Number(Math.abs(x - 2.5) + Math.abs(y - 2.5) <= 2),
  // A random 3x3 tile, mirrored into the four quarters (kaleidoscope).
  (rand) => {
    const tile = Array.from({ length: 9 }, () => Number(rand() < 0.5));
    return (x, y) => {
      const tx = x < 3 ? x : last - x;
      const ty = y < 3 ? y : last - y;
      return tile[ty * 3 + tx] ?? 0;
    };
  },
  // A random 2x2 or 3x3 tile repeated across the sheet.
  (rand) => {
    const k = 2 + Math.floor(rand() * 2);
    const tile = Array.from({ length: k * k }, () => Number(rand() < 0.5));
    return (x, y) => tile[(y % k) * k + (x % k)] ?? 0;
  },
];

/** Back patterns, in the two back colors. Plain cream is the most common. */
const BACK_MOTIFS: readonly ((rand: () => number) => Motif)[] = [
  () => () => 0,
  () => () => 0,
  (rand) => {
    const k = 2 + Math.floor(rand() * 2);
    return rand() < 0.5 ? (x) => Math.floor(x / k) % 2 : (_x, y) => Math.floor(y / k) % 2;
  },
  () => (x, y) => Number(ring(x, y) === 0),
  () => (x, y) => (Math.floor(x / 3) + Math.floor(y / 3)) % 2,
];

const motifCells = (motif: Motif, a: ColorId, b: ColorId): ColorId[] =>
  Array.from({ length: SHEET_SIZE * SHEET_SIZE }, (_, i) =>
    motif(i % SHEET_SIZE, Math.floor(i / SHEET_SIZE)) ? b : a
  );

/**
 * Large enough, no single color dominates, and it shows both sides of the
 * paper (a back color, 0/1, and a front color, 2/3), so it is never just
 * "hide the front" or "fold nothing over".
 */
export const isReadableTarget = (target: Pattern): boolean => targetProblem(target) === null;

/** Why a target is not readable (see `isReadableTarget`), in words for the player; null if it is. */
export const targetProblem = (target: Pattern): string | null => {
  if (target.w < MIN_TARGET_SIDE || target.h < MIN_TARGET_SIDE) return 'Too small: keep it at least 2×2';
  if (!target.colors.some((c) => c <= 1)) return 'Fold some of the back over the front';
  if (!target.colors.some((c) => c >= 2)) return 'Keep some of the front showing';
  const counts = new Map<ColorId, number>();
  for (const color of target.colors) counts.set(color, (counts.get(color) ?? 0) + 1);
  const top = Math.max(...counts.values());
  if (top / target.colors.length >= MAX_COLOR_SHARE) return 'Too much of one color';
  return null;
};

export const samePattern = (a: Pattern, b: Pattern): boolean =>
  a.w === b.w && a.h === b.h && a.colors.every((c, i) => c === b.colors[i]);

// ---------------------------------------------------------------------------
// Player-made challenges
// ---------------------------------------------------------------------------

/** A challenge takes this many folds at least (par 1 is no puzzle)... */
export const CHALLENGE_MIN_PAR = 2;
/** ...and the maker may fold at most this often (keeps the par search quick). */
export const CHALLENGE_MAX_FOLDS = 5;

export type ChallengeCheck =
  | { ok: true; target: Pattern; par: number }
  | { ok: false; reason: string };

/**
 * Whether folding `start` with `folds` makes a postable challenge: a
 * readable goal (same rules as the daily puzzles), not one of `taken`
 * (e.g. the day's own goal), and at least CHALLENGE_MIN_PAR folds by the
 * shortest way. Par comes from the BFS, so a roundabout fold sequence still
 * gets the true par. Used by the client (live feedback) and the server.
 */
export const checkChallenge = (
  start: Sheet,
  folds: readonly Fold[],
  taken: readonly Pattern[] = []
): ChallengeCheck => {
  if (folds.length > CHALLENGE_MAX_FOLDS) return { ok: false, reason: `At most ${CHALLENGE_MAX_FOLDS} folds` };
  if (folds.length < CHALLENGE_MIN_PAR) {
    return { ok: false, reason: `Fold at least ${CHALLENGE_MIN_PAR} times` };
  }
  let sheet = start;
  for (const fold of folds) {
    if (!isLegalFold(sheet, fold)) return { ok: false, reason: 'Illegal fold' };
    sheet = applyFold(sheet, fold);
  }
  const target = visiblePattern(sheet);
  const problem = targetProblem(target);
  if (problem) return { ok: false, reason: problem };
  if (taken.some((t) => samePattern(t, target))) return { ok: false, reason: 'That is this puzzle’s goal: make a new one' };
  const par = minFolds(start, target, folds.length) ?? folds.length;
  if (par < CHALLENGE_MIN_PAR) return { ok: false, reason: 'Too easy: it takes just 1 fold' };
  return { ok: true, target, par };
};

export type GeneratedPuzzle = { puzzle: Puzzle; solution: Fold[] };

/**
 * Same day key, same puzzle, on every server. The front is a structured
 * motif in palette[2]/[3], the back a plain or patterned palette[0]/[1].
 * Random fold sequences are tried until one gives a readable target whose
 * shortest solution (BFS) is exactly the day's fold count; if a front makes
 * that hard (symmetric motifs allow shortcuts), a new front is drawn.
 */
export const generatePuzzle = (dayKey: string): GeneratedPuzzle => {
  const rand = seededRandom(`crease:${dayKey}`);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[Math.floor(rand() * items.length)];
    if (item === undefined) throw new Error('pick from empty list');
    return item;
  };

  const palette = pick(PALETTES);
  const wanted = foldsForDay(dayKey);
  const number = puzzleNumber(dayKey);

  let best: GeneratedPuzzle | null = null;
  for (let f = 0; f < MAX_FRONTS; f++) {
    const swap = rand() < 0.5;
    const front = motifCells(pick(FRONT_MOTIFS)(rand), swap ? 3 : 2, swap ? 2 : 3);
    const back = motifCells(pick(BACK_MOTIFS)(rand), 0, 1);
    const start = createSheet(SHEET_SIZE, SHEET_SIZE, front, back);

    for (let attempt = 0; attempt < ATTEMPTS_PER_FRONT; attempt++) {
      const solution: Fold[] = [];
      let sheet = start;
      for (let i = 0; i < wanted; i++) {
        const fold = pick(legalFolds(sheet));
        solution.push(fold);
        sheet = applyFold(sheet, fold);
      }
      const target = visiblePattern(sheet);
      if (!isReadableTarget(target)) continue;
      const par = minFolds(start, target, solution.length) ?? solution.length;
      const candidate: GeneratedPuzzle = {
        puzzle: { dayKey, number, palette: [...palette], start, target, par },
        solution,
      };
      if (par === wanted) return candidate;
      if (!best || par > best.puzzle.par) best = candidate;
    }
  }
  if (!best) throw new Error(`Could not generate a puzzle for ${dayKey}`);
  return best;
};
