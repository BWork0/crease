import { foldShift, isVertical, type Fold, type Sheet } from '../shared/fold';
import type { Offset } from './components/Board';

/**
 * Where the sheet after `fold` should glide in from (for `enterFrom`): the
 * spot the paper physically landed, relative to the centered new sheet.
 */
export const landingOffset = (
  before: Sheet,
  fold: Fold,
  after: Sheet,
  cellSize: number
): Offset => {
  const shift = foldShift(before, fold);
  return isVertical(fold.side)
    ? { dx: (shift + (after.w - before.w) / 2) * cellSize, dy: 0 }
    : { dx: 0, dy: (shift + (after.h - before.h) / 2) * cellSize };
};
