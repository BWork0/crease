import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  CHALLENGE_MAX_FOLDS,
  addDays,
  checkChallenge,
  generatePuzzle,
  isReadableTarget,
  legalFolds,
  matchesPattern,
  replay,
  seededRandom,
  targetProblem,
  type Fold,
} from '../src/shared/fold.ts';

describe('targetProblem', () => {
  const pattern = (w: number, h: number, colors: number[]) => ({ w, h, colors });
  it('names each rule isReadableTarget checks', () => {
    assert.match(targetProblem(pattern(1, 4, [0, 2, 0, 2])) ?? '', /small/);
    assert.match(targetProblem(pattern(2, 2, [2, 3, 2, 3])) ?? '', /back/);
    assert.match(targetProblem(pattern(2, 2, [0, 1, 0, 1])) ?? '', /front/);
    assert.match(targetProblem(pattern(2, 2, [0, 0, 0, 2])) ?? '', /one color/);
    assert.equal(targetProblem(pattern(2, 2, [0, 2, 3, 1])), null);
  });
});

describe('checkChallenge', () => {
  const { puzzle, solution } = generatePuzzle('2026-12-06');

  it('needs at least two folds and at most the maximum', () => {
    assert.equal(checkChallenge(puzzle.start, []).ok, false);
    assert.equal(checkChallenge(puzzle.start, [{ side: 'left', line: 3 }]).ok, false);
    const many: Fold[] = Array.from({ length: CHALLENGE_MAX_FOLDS + 1 }, () => ({ side: 'left', line: 1 }));
    const tooMany = checkChallenge(puzzle.start, many);
    assert.equal(tooMany.ok, false);
    assert.ok(!tooMany.ok && /At most/.test(tooMany.reason));
  });

  it('rejects illegal folds', () => {
    const check = checkChallenge(puzzle.start, [
      { side: 'left', line: 3 },
      { side: 'left', line: 3 },
    ]);
    assert.ok(!check.ok && check.reason === 'Illegal fold');
  });

  it('refuses the puzzle’s own goal', () => {
    const check = checkChallenge(puzzle.start, solution, [puzzle.target]);
    assert.ok(!check.ok && /goal/.test(check.reason));
  });

  it('accepts the daily solution with the daily par', () => {
    const check = checkChallenge(puzzle.start, solution);
    assert.ok(check.ok);
    assert.equal(check.par, puzzle.par);
    assert.deepEqual(check.target, puzzle.target);
  });

  it('gives the shortest par, not the maker’s fold count, and a readable goal', () => {
    const rand = seededRandom('challenge-test');
    let accepted = 0;
    for (let day = 0; day < 6; day++) {
      const { puzzle: p } = generatePuzzle(addDays('2026-12-01', day));
      for (let attempt = 0; attempt < 15; attempt++) {
        const folds: Fold[] = [];
        let sheet = p.start;
        const count = 2 + Math.floor(rand() * 3);
        for (let i = 0; i < count; i++) {
          const options = legalFolds(sheet);
          const fold = options[Math.floor(rand() * options.length)];
          if (!fold) break;
          folds.push(fold);
          sheet = replay(sheet, [fold]);
        }
        const check = checkChallenge(p.start, folds);
        if (!check.ok) continue;
        accepted++;
        assert.ok(check.par >= 2 && check.par <= folds.length);
        assert.ok(isReadableTarget(check.target));
        assert.ok(matchesPattern(replay(p.start, folds), check.target));
      }
    }
    assert.ok(accepted > 10, `only ${accepted} random challenges were postable`);
  });
});
