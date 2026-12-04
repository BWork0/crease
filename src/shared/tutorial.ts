import type { ColorId, Fold, Pattern } from './fold';

/**
 * The practice sheet for the first-visit tutorial (never submitted).
 * 4×4, plain orange front and cream back: fold the left strip over
 * (it now shows its cream back), then the top strip, to get a cream "L"
 * around an orange square. Tests check the steps against the engine.
 */
export type Tutorial = {
  w: number;
  h: number;
  palette: string[];
  front: ColorId[];
  back: ColorId[];
  /** The guided folds, in order. */
  solution: Fold[];
  target: Pattern;
};

export const TUTORIAL: Tutorial = {
  w: 4,
  h: 4,
  palette: ['#f4ead9', '#d2b48c', '#e4572e', '#2e86ab'],
  front: Array.from({ length: 16 }, () => 2),
  back: Array.from({ length: 16 }, () => 0),
  solution: [
    { side: 'left', line: 1 },
    { side: 'top', line: 1 },
  ],
  target: { w: 3, h: 3, colors: [0, 0, 0, 0, 2, 2, 0, 2, 2] },
};
