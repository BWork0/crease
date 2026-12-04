import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  addDays,
  applyFold,
  createSheet,
  foldFromDrag,
  foldShift,
  foldsForDay,
  generatePuzzle,
  isFlapIndex,
  isReadableTarget,
  legalFolds,
  matchesPattern,
  minFolds,
  parseFold,
  puzzleNumber,
  replay,
  undersidePattern,
  visiblePattern,
} from '../src/shared/fold.ts';

// Front colors 1..n, back colors 11..(10+n), so every face is distinguishable.
const strip = (w: number, h: number) =>
  createSheet(
    w,
    h,
    Array.from({ length: w * h }, (_, i) => i + 1),
    Array.from({ length: w * h }, (_, i) => i + 11)
  );

describe('applyFold', () => {
  it('folds the left cell over and shows its back', () => {
    const folded = applyFold(strip(2, 1), { side: 'left', line: 1 });
    assert.deepEqual(visiblePattern(folded), { w: 1, h: 1, colors: [11] });
    assert.deepEqual(folded.cells[0], [
      { up: 2, down: 12 },
      { up: 11, down: 1 },
    ]);
  });

  it('folds the right cell over', () => {
    const folded = applyFold(strip(2, 1), { side: 'right', line: 1 });
    assert.deepEqual(visiblePattern(folded).colors, [12]);
  });

  it('handles a short flap (left@1 on width 3)', () => {
    const folded = applyFold(strip(3, 1), { side: 'left', line: 1 });
    assert.deepEqual(visiblePattern(folded), { w: 2, h: 1, colors: [11, 3] });
  });

  it('handles a long flap that overhangs (left@2 on width 3)', () => {
    const folded = applyFold(strip(3, 1), { side: 'left', line: 2 });
    assert.deepEqual(visiblePattern(folded), { w: 2, h: 1, colors: [12, 11] });
    assert.equal(folded.cells[0]?.length, 2);
    assert.equal(folded.cells[1]?.length, 1);
  });

  it('handles a long flap from the right (right@1 on width 3)', () => {
    const folded = applyFold(strip(3, 1), { side: 'right', line: 1 });
    assert.deepEqual(visiblePattern(folded), { w: 2, h: 1, colors: [13, 12] });
  });

  it('folds vertically', () => {
    const top = applyFold(strip(1, 2), { side: 'top', line: 1 });
    const bottom = applyFold(strip(1, 2), { side: 'bottom', line: 1 });
    assert.deepEqual(visiblePattern(top).colors, [11]);
    assert.deepEqual(visiblePattern(bottom).colors, [12]);
  });

  it('stacks flaps in order, flipping each layer once per fold', () => {
    const sheet = replay(strip(4, 1), [
      { side: 'left', line: 2 },
      { side: 'left', line: 1 },
    ]);
    assert.equal(sheet.w, 1);
    // Bottom to top: col 3, col 0 (flipped once), col 1 (twice), col 2 (once).
    assert.deepEqual(sheet.cells[0], [
      { up: 4, down: 14 },
      { up: 11, down: 1 },
      { up: 2, down: 12 },
      { up: 13, down: 3 },
    ]);
  });

  it('rejects illegal folds', () => {
    assert.throws(() => applyFold(strip(2, 1), { side: 'left', line: 2 }));
    assert.throws(() => applyFold(strip(2, 1), { side: 'top', line: 1 }));
  });
});

describe('undersidePattern', () => {
  it('shows bottom faces mirrored left-to-right', () => {
    assert.deepEqual(undersidePattern(strip(2, 1)), { w: 2, h: 1, colors: [12, 11] });
    const folded = applyFold(strip(3, 1), { side: 'left', line: 1 });
    // Bottom layers are col 1 and col 2 (unflipped): backs 12, 13, mirrored.
    assert.deepEqual(undersidePattern(folded).colors, [13, 12]);
  });
});

describe('foldShift', () => {
  it('matches every legal fold on assorted sheets without throwing', () => {
    for (const [w, h] of [[1, 6], [5, 3], [6, 6]] as const) {
      const sheet = strip(w, h);
      for (const fold of legalFolds(sheet)) {
        const out = applyFold(sheet, fold);
        const shift = foldShift(sheet, fold);
        const vertical = fold.side === 'left' || fold.side === 'right';
        // Cells that stay put keep their bottom layer at (old index - shift).
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (isFlapIndex(fold, vertical ? x : y)) continue;
            const nx = vertical ? x - shift : x;
            const ny = vertical ? y : y - shift;
            assert.deepEqual(out.cells[ny * out.w + nx]?.[0], sheet.cells[y * w + x]?.[0]);
          }
        }
        assert.equal(out.cells.length, out.w * out.h);
        assert.ok(out.cells.every((stack) => stack.length > 0));
      }
    }
    assert.equal(foldShift(strip(6, 1), { side: 'left', line: 2 }), 2);
    assert.equal(foldShift(strip(6, 1), { side: 'right', line: 1 }), -4);
    assert.equal(foldShift(strip(6, 1), { side: 'right', line: 4 }), 0);
  });
});

describe('minFolds', () => {
  it('finds the shortest route', () => {
    const start = strip(4, 4);
    const target = visiblePattern(
      replay(start, [
        { side: 'left', line: 2 },
        { side: 'top', line: 2 },
      ])
    );
    assert.equal(minFolds(start, target, 4), 2);
  });

  it('returns null when out of reach', () => {
    const start = strip(4, 1);
    const target = visiblePattern(replay(start, [{ side: 'left', line: 2 }]));
    assert.equal(minFolds(start, target, 0), null);
  });
});

describe('parseFold', () => {
  it('accepts well-formed folds only', () => {
    assert.deepEqual(parseFold({ side: 'top', line: 3 }), {
      side: 'top',
      line: 3,
    });
    assert.equal(parseFold({ side: 'up', line: 3 }), null);
    assert.equal(parseFold({ side: 'top', line: 1.5 }), null);
    assert.equal(parseFold(null), null);
  });
});

describe('days', () => {
  it('numbers puzzles from the epoch', () => {
    assert.equal(puzzleNumber('2026-12-01'), 1);
    assert.equal(puzzleNumber(addDays('2026-12-01', 30)), 31);
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  });
});

describe('generatePuzzle', () => {
  it('is deterministic and solvable at par for a full week', () => {
    for (let i = 0; i < 7; i++) {
      const day = addDays('2026-12-07', i);
      const started = performance.now();
      const { puzzle, solution } = generatePuzzle(day);
      const ms = performance.now() - started;
      assert.deepEqual(generatePuzzle(day).puzzle, puzzle);
      assert.ok(matchesPattern(replay(puzzle.start, solution), puzzle.target));
      assert.equal(puzzle.par, foldsForDay(day), `par for ${day}`);
      assert.ok(ms < 2000, `${day} took ${Math.round(ms)}ms`);
    }
  });

  it('makes readable targets that show both sides, for four weeks', () => {
    for (let i = 0; i < 28; i++) {
      const day = addDays('2026-12-01', i);
      const { puzzle } = generatePuzzle(day);
      const { target, palette } = puzzle;
      assert.equal(puzzle.par, foldsForDay(day), `par for ${day}`);
      assert.ok(isReadableTarget(target), `${day} target is readable`);
      assert.ok(target.w >= 2 && target.h >= 2, `${day} target is at least 2x2`);
      assert.equal(palette.length, 4);
      const counts = new Map<number, number>();
      for (const c of target.colors) counts.set(c, (counts.get(c) ?? 0) + 1);
      assert.ok(Math.max(...counts.values()) / target.colors.length < 0.8, `${day} not one color`);
    }
  });

  it('puts the front on palette[2]/[3] and the back on palette[0]/[1]', () => {
    const { puzzle } = generatePuzzle('2026-12-07');
    for (const stack of puzzle.start.cells) {
      assert.equal(stack.length, 1);
      assert.ok(stack[0] && stack[0].up >= 2 && stack[0].down <= 1);
    }
  });
});

describe('isReadableTarget', () => {
  const pattern = (w: number, h: number, colors: number[]) => ({ w, h, colors });
  it('rejects one-wide strips', () => {
    assert.equal(isReadableTarget(pattern(1, 4, [0, 2, 0, 2])), false);
  });
  it('rejects targets dominated by one color', () => {
    assert.equal(isReadableTarget(pattern(2, 2, [0, 0, 0, 2])), false);
  });
  it('rejects targets that hide the whole front or show no back', () => {
    assert.equal(isReadableTarget(pattern(2, 2, [0, 1, 0, 1])), false);
    assert.equal(isReadableTarget(pattern(2, 2, [2, 3, 2, 3])), false);
  });
  it('accepts a mixed 2x2', () => {
    assert.equal(isReadableTarget(pattern(2, 2, [0, 2, 3, 1])), true);
  });
});

describe('foldFromDrag', () => {
  const six = { w: 6, h: 6 };
  const at = (x: number, y: number) => ({ x, y });

  it('drags the right edge to the middle: folds the right half over line 3', () => {
    assert.deepEqual(foldFromDrag(six, at(5.9, 3), at(0.1, 3)), { side: 'right', line: 3 });
  });

  it('puts the crease halfway between grab and release', () => {
    assert.deepEqual(foldFromDrag(six, at(0.5, 2), at(3.5, 2)), { side: 'left', line: 2 });
    assert.deepEqual(foldFromDrag(six, at(0.5, 2), at(4.5, 2)), { side: 'left', line: 3 });
  });

  it('uses the dominant direction: vertical drags make horizontal creases', () => {
    assert.deepEqual(foldFromDrag(six, at(2, 0.5), at(2.4, 4.5)), { side: 'top', line: 3 });
    assert.deepEqual(foldFromDrag(six, at(2, 5.5), at(2.3, 3.5)), { side: 'bottom', line: 5 });
  });

  it('ignores short drags (they are taps)', () => {
    assert.equal(foldFromDrag(six, at(2, 2), at(2.3, 2.1)), null);
  });

  it('clamps to a legal crease, and refuses one that would not lift the grabbed point', () => {
    // Dragging far past the edge still folds at the last line.
    assert.deepEqual(foldFromDrag(six, at(0.5, 1), at(14, 1)), { side: 'left', line: 5 });
    // A short drag at the far edge: the nearest line (6) is clamped to 5,
    // but the grabbed point (5.5) is not on the lifted left side.
    assert.equal(foldFromDrag(six, at(5.5, 1), at(6.2, 1)), null);
  });

  it('cannot fold a sheet one cell wide sideways', () => {
    assert.equal(foldFromDrag({ w: 1, h: 6 }, at(0.5, 1), at(0.5, 4)) !== null, true);
    assert.equal(foldFromDrag({ w: 1, h: 6 }, at(0.2, 1), at(3, 1.2)), null);
  });

  it('always returns a legal fold that lifts the grabbed point', () => {
    for (let i = 0; i < 2000; i++) {
      const w = 2 + (i % 5);
      const h = 2 + ((i * 7) % 5);
      const from = at(((i * 37) % 100) / 100 * w, ((i * 53) % 100) / 100 * h);
      const to = at(((i * 71) % 140) / 100 * w - 0.2 * w, ((i * 89) % 140) / 100 * h - 0.2 * h);
      const fold = foldFromDrag({ w, h }, from, to);
      if (!fold) continue;
      const sheet = createSheet(w, h, Array(w * h).fill(1), Array(w * h).fill(0));
      assert.ok(legalFolds(sheet).some((f) => f.side === fold.side && f.line === fold.line));
      const c = fold.side === 'left' || fold.side === 'right' ? from.x : from.y;
      assert.ok(isFlapIndex(fold, Math.floor(c)), `grabbed point lifts for ${JSON.stringify({ w, h, from, to, fold })}`);
    }
  });
});

