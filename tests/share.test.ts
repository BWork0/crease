import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { generatePuzzle, msUntilNextDay } from '../src/shared/fold.ts';
import {
  challengeTitle,
  emojiSquare,
  patternEmoji,
  resultsThreadText,
  sharePreview,
  shareText,
} from '../src/shared/share.ts';

describe('emojiSquare', () => {
  it('falls back to the closest square for unknown colors', () => {
    assert.equal(emojiSquare('#ffffff'), '⬜');
    assert.equal(emojiSquare('#1030d0'), '🟦');
  });

  it('maps the paper and ink colors to sensible squares', () => {
    assert.equal(emojiSquare('#f4ead9'), '⬜'); // cream back
    assert.equal(emojiSquare('#d2b48c'), '🟫'); // kraft back
    assert.equal(emojiSquare('#e4572e'), '🟥');
    assert.equal(emojiSquare('#b9c4cc'), '⬛'); // grey back, distinct from cream
    assert.equal(emojiSquare('#2e86ab'), '🟦');
    assert.equal(emojiSquare('#3a7d44'), '🟩');
    assert.equal(emojiSquare('#f3a712'), '🟨');
    assert.equal(emojiSquare('#6c4ab6'), '🟪');
  });
});

describe('patternEmoji', () => {
  it('draws a pattern row by row', () => {
    const rows = patternEmoji({ w: 2, h: 2, colors: [0, 2, 3, 0] }, ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab']);
    assert.deepEqual(rows, ['⬜🟥', '🟦⬜']);
  });

  it('keeps different colors different even if they map to one square', () => {
    const rows = patternEmoji({ w: 2, h: 1, colors: [2, 3] }, ['#fff', '#eee', '#2e86ab', '#1d6f72']);
    const [row] = rows;
    assert.ok(row);
    assert.notEqual([...row][0], [...row][1]);
  });

  it('gives every color of four weeks of puzzles its own square', () => {
    for (let d = 1; d <= 28; d++) {
      const { puzzle } = generatePuzzle(`2026-12-${String(d).padStart(2, '0')}`);
      const colors = new Set(puzzle.target.colors);
      const squares = new Set(patternEmoji(puzzle.target, puzzle.palette).join('').match(/\p{Extended_Pictographic}|./gu));
      assert.equal(squares.size, colors.size, `day ${d}`);
    }
  });
});

describe('shareText', () => {
  const base = { number: 4, folds: 4, par: 4, streak: 1, hints: null, target: { w: 2, h: 1, colors: [0, 2] }, palette: ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab'] };

  it('shows score and the goal, no streak line for a 1-day streak', () => {
    assert.equal(shareText(base), '**Crease #4** 📄 4 folds (⛳ par!)\n\n⬜🟥');
  });

  it('shows strokes over par and a streak', () => {
    const text = shareText({ ...base, folds: 6, streak: 3 });
    assert.match(text, /6 folds \(\+2 over par\)/);
    assert.match(text, /🔥 3-day streak$/);
  });

  it('says how many hints were used, or nothing when unknown', () => {
    assert.match(shareText({ ...base, hints: 0 }), /^\*\*Crease #4\*\* 📄 4 folds \(⛳ par!\) · 🧠 no hints\n/);
    assert.match(shareText({ ...base, hints: 1 }), /· 💡 1 hint\n/);
    assert.match(shareText({ ...base, hints: 3 }), /· 💡 3 hints\n/);
    assert.doesNotMatch(shareText(base), /hint/);
  });

  it('names a player-made challenge instead of the puzzle number', () => {
    const text = shareText({ ...base, title: 'u/paper_crane’s Crease challenge' });
    assert.match(text, /^\*\*u\/paper_crane’s Crease challenge\*\* 📄 4 folds/);
  });

  it('breaks grid rows with two trailing spaces', () => {
    const text = shareText({ ...base, target: { w: 1, h: 2, colors: [0, 2] } });
    assert.match(text, /⬜ {2}\n🟥/);
  });
});

describe('sharePreview', () => {
  it('shows the comment as plain lines: no markdown, no blank lines', () => {
    const text = shareText({
      number: 4,
      folds: 4,
      par: 4,
      streak: 3,
      hints: null,
      target: { w: 2, h: 2, colors: [0, 2, 2, 0] },
      palette: ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab'],
    });
    assert.equal(sharePreview(text), 'Crease #4 📄 4 folds (⛳ par!)\n⬜🟥\n🟥⬜\n🔥 3-day streak');
  });
});

describe('resultsThreadText', () => {
  it('invites replies and says they come from the player', () => {
    const text = resultsThreadText(null);
    assert.match(text, /reply here with your score/);
    assert.match(text, /your own account/);
    assert.doesNotMatch(text, /Bonus/);
  });

  it('announces the bonus puzzle first, then the results line', () => {
    const text = resultsThreadText({ author: 'paper_crane', par: 3, url: 'https://www.reddit.com/r/x/comments/abc' });
    assert.match(text, /^⭐ \*\*Bonus puzzle:\*\* u\/paper_crane’s challenge, par 3\. \[Fold it here\]\(https:\/\/www\.reddit\.com\/r\/x\/comments\/abc\)/);
    assert.match(text, /Results:\*\* solved it\?/);
  });
});

describe('challengeTitle', () => {
  it('names the par', () => {
    assert.equal(challengeTitle(3), 'Crease challenge · par 3: can you fold this?');
  });
});

describe('msUntilNextDay', () => {
  it('counts down to the next UTC midnight', () => {
    assert.equal(msUntilNextDay(new Date('2026-12-04T23:59:00Z')), 60_000);
    assert.equal(msUntilNextDay(new Date('2026-12-31T00:00:00Z')), 86_400_000);
  });
});
