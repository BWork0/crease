import { useLayoutEffect, useState } from 'react';

/**
 * Every screen fits the view without scrolling, like a game: the board takes
 * the space that is left, and boxes without a board shrink when they would
 * not fit.
 */
export type Size = { w: number; h: number };

/**
 * The layout size of an element, kept up to date. Pass the returned setter as
 * `ref`. Uses offset sizes, so a `transform` on the element does not count.
 */
export const useSize = () => {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () =>
      setSize((old) =>
        old && old.w === el.offsetWidth && old.h === el.offsetHeight
          ? old
          : { w: el.offsetWidth, h: el.offsetHeight }
      );
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, size] as const;
};

/** Height of the line under the board (its hint text) plus the gap above it. */
export const BOARD_EXTRA_H = 44;

/**
 * The biggest cell size (even px) that fits a `cols`×`rows` board, plus the
 * line under it, into `slot`. Null until the slot is measured.
 */
export const fitCell = (
  slot: Size | null,
  cols: number,
  rows: number,
  max = 72
): number | null => {
  if (!slot) return null;
  const cell = Math.min(slot.w / cols, (slot.h - BOARD_EXTRA_H) / rows, max);
  return Math.max(20, Math.floor(cell / 2) * 2);
};
