import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyFold,
  createSheet,
  generatePuzzle,
  legalFolds,
  matchesPattern,
  minFolds,
  nextHint,
  replay,
  solvePath,
  visiblePattern,
  type Fold,
  type Pattern,
  type Sheet,
} from '../src/shared/fold.ts';

const days = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-09', '2026-12-11', '2026-12-13'];

describe('solvePath', () => {
  it('finds a par-length way that really makes the target', () => {
    for (const day of days) {
      const { puzzle } = generatePuzzle(day);
      const path = solvePath(puzzle.start, puzzle.target, puzzle.par);
      assert.ok(path, day);
      assert.equal(path.length, puzzle.par, day);
      assert.ok(matchesPattern(replay(puzzle.start, path), puzzle.target), day);
      assert.equal(minFolds(puzzle.start, puzzle.target, puzzle.par), puzzle.par);
    }
  });

  it('is null when the target is out of reach, [] when already there', () => {
    const { puzzle } = generatePuzzle('2026-12-06');
    assert.equal(solvePath(puzzle.start, puzzle.target, puzzle.par - 1), null);
    const solved = replay(puzzle.start, solvePath(puzzle.start, puzzle.target, puzzle.par) ?? []);
    assert.deepEqual(solvePath(solved, puzzle.target, 3), []);
  });
});

describe('nextHint', () => {
  it('following the hints from the start solves in par', () => {
    for (const day of days) {
      const { puzzle } = generatePuzzle(day);
      const folds: Fold[] = [];
      for (let i = 0; i < 10; i++) {
        const hint = nextHint(puzzle.start, folds, puzzle.target, puzzle.par + 2);
        if (!hint) break;
        assert.equal(hint.kind, 'fold', `${day} after ${folds.length}`);
        if (hint.kind === 'fold') {
          assert.equal(hint.left, puzzle.par - folds.length);
          folds.push(hint.fold);
        }
      }
      assert.equal(folds.length, puzzle.par, day);
      assert.ok(matchesPattern(replay(puzzle.start, folds), puzzle.target), day);
      assert.equal(nextHint(puzzle.start, folds, puzzle.target, puzzle.par + 2), null, 'no hint once solved');
    }
  });

  it('after any first fold, the hint either continues within budget or says undo it', () => {
    for (const day of days.slice(0, 4)) {
      const { puzzle } = generatePuzzle(day);
      for (const first of legalFolds(puzzle.start)) {
        const hint = nextHint(puzzle.start, [first], puzzle.target, puzzle.par + 2);
        assert.ok(hint);
        const after = replay(puzzle.start, [first]);
        if (hint.kind === 'undo') {
          assert.equal(hint.count, 1);
          assert.equal(solvePath(after, puzzle.target, puzzle.par + 1), null, 'undo only when stuck');
        } else {
          assert.ok(hint.left <= puzzle.par + 1);
          assert.ok(matchesPattern(replay(after, solvePath(after, puzzle.target, hint.left) ?? []), puzzle.target));
        }
      }
    }
  });

  it('counts how many folds to undo to get back on track', () => {
    const { puzzle } = generatePuzzle('2026-12-04');
    // Find a first fold that leaves the goal out of reach, then fold more.
    const stuck = legalFolds(puzzle.start).find(
      (f) => solvePath(replay(puzzle.start, [f]), puzzle.target, puzzle.par + 1) === null
    );
    assert.ok(stuck, 'some first fold is a dead end');
    const more = legalFolds(replay(puzzle.start, [stuck]))[0];
    assert.ok(more);
    assert.deepEqual(nextHint(puzzle.start, [stuck, more], puzzle.target, puzzle.par + 2), { kind: 'undo', count: 2 });
  });
});

/** The old search, over full layer stacks: the reference for solvePath. */
const fullDepth = (start: Sheet, target: Pattern, maxDepth: number): number | null => {
  if (matchesPattern(start, target)) return 0;
  const key = (s: Sheet) => `${s.w}x${s.h}:` + s.cells.map((st) => st.map((l) => `${l.up}.${l.down}`).join(' ')).join('|');
  let frontier = [start];
  const seen = new Set([key(start)]);
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: Sheet[] = [];
    for (const sheet of frontier) {
      for (const fold of legalFolds(sheet)) {
        const n = applyFold(sheet, fold);
        if (matchesPattern(n, target)) return depth;
        if (seen.has(key(n))) continue;
        seen.add(key(n));
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
};

describe('solvePath (faces search) agrees with a full-stack search', () => {
  it('on random small two-color sheets and targets made by random folds', () => {
    let seed = 11;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let n = 0; n < 300; n++) {
      const w = 2 + Math.floor(next() * 3);
      const h = 2 + Math.floor(next() * 3);
      const start = createSheet(
        w,
        h,
        Array.from({ length: w * h }, () => 2 + Math.floor(next() * 2)),
        Array.from({ length: w * h }, () => Math.floor(next() * 2))
      );
      let sheet = start;
      for (let k = Math.floor(next() * 4); k > 0; k--) {
        const options = legalFolds(sheet);
        const fold = options[Math.floor(next() * options.length)];
        if (fold) sheet = applyFold(sheet, fold);
      }
      const target = visiblePattern(sheet);
      const path = solvePath(start, target, 5);
      assert.equal(path?.length ?? null, fullDepth(start, target, 5), `case ${n}`);
      if (path) assert.ok(matchesPattern(replay(start, path), target));
    }
  });
});
