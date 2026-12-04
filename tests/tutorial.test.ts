import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyFold,
  createSheet,
  isLegalFold,
  matchesPattern,
  minFolds,
  replay,
  undersidePattern,
  visiblePattern,
} from '../src/shared/fold.ts';
import { TUTORIAL } from '../src/shared/tutorial.ts';

const start = () => createSheet(TUTORIAL.w, TUTORIAL.h, TUTORIAL.front, TUTORIAL.back);

describe('tutorial sheet', () => {
  it('shows a plain front and a plain cream back', () => {
    assert.ok(visiblePattern(start()).colors.every((c) => c === 2));
    assert.ok(undersidePattern(start()).colors.every((c) => c === 0));
  });

  it('first guided fold shows a cream strip (the flap’s back) next to the front', () => {
    const [first] = TUTORIAL.solution;
    assert.ok(first && isLegalFold(start(), first));
    const after = first ? applyFold(start(), first) : start();
    assert.deepEqual(visiblePattern(after).colors, [0, 2, 2, 0, 2, 2, 0, 2, 2, 0, 2, 2]);
  });

  it('the guided folds make the target, and it takes exactly that many folds', () => {
    assert.ok(matchesPattern(replay(start(), TUTORIAL.solution), TUTORIAL.target));
    assert.equal(minFolds(start(), TUTORIAL.target, 4), TUTORIAL.solution.length);
  });
});
