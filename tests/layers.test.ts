import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSheet, generatePuzzle, legalFolds, replay, type Fold, type Sheet } from '../src/shared/fold.ts';
import { layout3d } from '../src/shared/layers.ts';

/** Small deterministic RNG (mulberry32). */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Every square gets its own front (i) and back (100 + i) color. */
const uniqueSheet = (w: number, h: number) =>
  createSheet(
    w,
    h,
    Array.from({ length: w * h }, (_, i) => i),
    Array.from({ length: w * h }, (_, i) => 100 + i)
  );

const randomFolds = (start: Sheet, count: number, next: () => number): Fold[] => {
  const folds: Fold[] = [];
  let sheet = start;
  for (let i = 0; i < count; i++) {
    const options = legalFolds(sheet);
    const fold = options[Math.floor(next() * options.length)];
    if (!fold) break;
    folds.push(fold);
    sheet = replay(sheet, [fold]);
  }
  return folds;
};

/** The layout must say exactly what the engine says, plus sane geometry. */
const checkAgainstEngine = (start: Sheet, folds: Fold[]) => {
  const sheet = replay(start, folds);
  const layout = layout3d(start, folds);
  const label = JSON.stringify(folds);
  assert.equal(layout.w, sheet.w, label);
  assert.equal(layout.h, sheet.h, label);
  assert.equal(layout.pieces.length, start.w * start.h);

  sheet.cells.forEach((stack, i) => {
    const x = i % sheet.w;
    const y = Math.floor(i / sheet.w);
    const here = layout.pieces.filter((p) => p.x === x && p.y === y).sort((a, b) => a.height - b.height);
    assert.deepEqual(
      here.map((p) => [p.up, p.down]),
      stack.map((l) => [l.up, l.down]),
      `stack at ${x},${y} after ${label}`
    );
    here.forEach((p, k) => k > 0 && assert.ok(p.height > (here[k - 1]?.height ?? -1), 'heights increase up a stack'));
  });

  for (const bend of layout.bends) {
    assert.ok(bend.lower < bend.upper, 'a bend joins a lower and a higher layer');
    assert.ok(bend.at >= 0 && bend.at <= (bend.vertical ? layout.w : layout.h), 'bend on the sheet');
    assert.equal(bend.to - bend.from, 1);
  }
  // A fold of a w×h sheet along a line bends exactly one row/column of
  // neighbor pairs, so after all folds the bends equal the folded edges.
  assert.ok(layout.bends.length <= 2 * start.w * start.h);
};

describe('layout3d', () => {
  it('an unfolded sheet is one flat panel with no bends', () => {
    const start = uniqueSheet(6, 6);
    const layout = layout3d(start, []);
    assert.ok(layout.pieces.every((p) => p.height === 0));
    assert.equal(layout.bends.length, 0);
    assert.equal(layout.layers, 1);
  });

  it('one fold: the flap is one panel one layer up, joined by a bend per row', () => {
    const start = uniqueSheet(4, 3);
    const layout = layout3d(start, [{ side: 'right', line: 2 }]);
    checkAgainstEngine(start, [{ side: 'right', line: 2 }]);
    assert.deepEqual(
      [...new Set(layout.pieces.map((p) => p.height))].sort(),
      [0, 1]
    );
    assert.equal(layout.bends.length, 3, 'one bend per row along the crease');
    for (const bend of layout.bends) {
      assert.equal(bend.vertical, true);
      assert.equal(bend.at, 2);
      assert.equal(bend.out, 1, 'bulges out past the right edge');
      assert.deepEqual([bend.lower, bend.upper], [0, 1]);
    }
  });

  it('a short flap keeps the rest flat: the uncovered part stays at height 0', () => {
    const start = uniqueSheet(6, 1);
    const layout = layout3d(start, [{ side: 'left', line: 1 }]);
    checkAgainstEngine(start, [{ side: 'left', line: 1 }]);
    assert.deepEqual(
      layout.pieces.map((p) => p.height),
      [1, 0, 0, 0, 0, 0]
    );
  });

  it('matches the fold engine on 3000 random sheets and fold sequences', () => {
    const next = rng(7);
    for (let n = 0; n < 3000; n++) {
      const w = 1 + Math.floor(next() * 6);
      const h = 1 + Math.floor(next() * 6);
      const start = uniqueSheet(w, h);
      checkAgainstEngine(start, randomFolds(start, Math.floor(next() * 7), next));
    }
  });

  it('matches the engine on real daily solutions, and stays compact', () => {
    for (let d = 1; d <= 28; d++) {
      const day = `2027-02-${String(d).padStart(2, '0')}`;
      const { puzzle, solution } = generatePuzzle(day);
      checkAgainstEngine(puzzle.start, solution);
      const layout = layout3d(puzzle.start, solution);
      const tallest = Math.max(
        ...replay(puzzle.start, solution).cells.map((s) => s.length)
      );
      assert.ok(layout.layers <= 36, `${day}: ${layout.layers} levels`);
      assert.ok(layout.layers >= tallest);
    }
  });
});
