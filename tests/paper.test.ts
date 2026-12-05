import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { PALETTES, addDays, generatePuzzle, undersidePattern, visiblePattern } from '../src/shared/fold.ts';
import {
  MAKER_PALETTES,
  PATTERNS,
  paperKey,
  paperOf,
  paperSheet,
  parsePaper,
  patternBits,
  randomPaper,
  samePaper,
  sideView,
  type Paper,
} from '../src/shared/paper.ts';
import { emojiSquare } from '../src/shared/share.ts';

const blank = (): Paper => ({ palette: 0, front: Array(36).fill(0), back: Array(36).fill(0) });

describe('maker paper', () => {
  it('starts with the daily palettes, and every color has its own emoji', () => {
    assert.deepEqual(MAKER_PALETTES.slice(0, PALETTES.length), PALETTES);
    for (const palette of MAKER_PALETTES) {
      const squares = palette.map(emojiSquare);
      assert.equal(new Set(squares.slice(2)).size, 2, `front colors of ${palette.join(',')} look different`);
    }
  });

  it('round-trips every daily sheet (so "this puzzle’s sheet" is a paper)', () => {
    for (let i = 0; i < 14; i++) {
      const { puzzle } = generatePuzzle(addDays('2026-12-01', i));
      const paper = paperOf(puzzle.start, puzzle.palette);
      assert.ok(paper);
      assert.deepEqual(paperSheet(paper), { start: puzzle.start, palette: puzzle.palette });
    }
  });

  it('draws back patterns as the player sees the back (Flip over)', () => {
    const halves = PATTERNS.find((p) => p.name === 'Halves');
    assert.ok(halves);
    const paper: Paper = { ...blank(), back: patternBits('back', halves.at) };
    const { start } = paperSheet(paper);
    const seen = undersidePattern(start).colors;
    assert.deepEqual(seen.slice(0, 6), [0, 0, 0, 1, 1, 1]);
    assert.deepEqual(sideView(paper, 'back').slice(0, 6), [0, 0, 0, 1, 1, 1]);
    const front: Paper = { ...blank(), front: patternBits('front', halves.at) };
    assert.deepEqual(visiblePattern(paperSheet(front).start).colors.slice(0, 6), [2, 2, 2, 3, 3, 3]);
  });

  it('accepts only well-formed paper', () => {
    assert.ok(parsePaper(blank()));
    assert.equal(parsePaper(null), null);
    assert.equal(parsePaper({ ...blank(), palette: MAKER_PALETTES.length }), null);
    assert.equal(parsePaper({ ...blank(), palette: 1.5 }), null);
    assert.equal(parsePaper({ ...blank(), front: Array(35).fill(0) }), null);
    assert.equal(parsePaper({ ...blank(), back: [...Array(35).fill(0), 2] }), null);
  });

  it('tells papers apart by key', () => {
    const a = blank();
    const b = { ...blank(), front: [1, ...Array(35).fill(0)] };
    assert.ok(samePaper(a, blank()));
    assert.ok(!samePaper(a, b));
    assert.notEqual(paperKey(a), paperKey(b));
  });

  it('makes valid random paper', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 50; i++) assert.ok(parsePaper(randomPaper(rand)));
  });
});
