import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { FLAIR_TIERS, isStreakFlair, nextTier, tierFor } from '../src/shared/flair.ts';

describe('streak flair tiers', () => {
  it('has no flair before 3 days', () => {
    assert.equal(tierFor(0), null);
    assert.equal(tierFor(2), null);
  });

  it('gives the highest tier reached', () => {
    assert.equal(tierFor(3)?.days, 3);
    assert.equal(tierFor(6)?.days, 3);
    assert.equal(tierFor(7)?.days, 7);
    assert.equal(tierFor(29)?.days, 7);
    assert.equal(tierFor(30)?.days, 30);
    assert.equal(tierFor(400)?.days, 30);
  });

  it('counts down to the next tier, and stops after the last', () => {
    assert.deepEqual(nextTier(0), { tier: FLAIR_TIERS[0], daysLeft: 3 });
    assert.equal(nextTier(4)?.daysLeft, 3);
    assert.equal(nextTier(4)?.tier.days, 7);
    assert.equal(nextTier(30), null);
  });

  it('recognises only its own flair, so a player\'s own flair is kept', () => {
    assert.ok(isStreakFlair('Crease 🔥7'));
    assert.ok(!isStreakFlair('Origami nerd'));
    assert.ok(!isStreakFlair(''));
  });

  it('keeps flair text short and comma-free (Reddit limits)', () => {
    for (const tier of FLAIR_TIERS) {
      assert.ok(tier.text.length <= 64 && !tier.text.includes(','), tier.text);
    }
  });
});
