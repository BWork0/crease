import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { PAPER_SIZE, sideColor, type Bits, type PaperSide } from '../../shared/paper';

type PaperEditorProps = {
  /** The side's bits as seen (`sideView`). */
  bits: Bits;
  side: PaperSide;
  palette: readonly string[];
  cellSize: number;
  /** Set the square seen at view index `i` (row-major) to `bit`. */
  onPaint: (i: number, bit: number) => void;
};

/**
 * One side of the paper, paintable: tap a square to swap its color, or drag
 * across squares to paint them all the color the first one turned to.
 * Keyboard: arrows move, Enter or Space swaps.
 */
export const PaperEditor = ({ bits, side, palette, cellSize, onPaint }: PaperEditorProps) => {
  const painting = useRef<number | null>(null);
  const [focus, setFocus] = useState(0);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const indexAt = (e: PointerEvent<HTMLDivElement>): number | null => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) / box.width) * PAPER_SIZE);
    const y = Math.floor(((e.clientY - box.top) / box.height) * PAPER_SIZE);
    return x >= 0 && y >= 0 && x < PAPER_SIZE && y < PAPER_SIZE ? y * PAPER_SIZE + x : null;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    const i = indexAt(e);
    if (i === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const bit = 1 - (bits[i] ?? 0);
    painting.current = bit;
    setFocus(i);
    onPaint(i, bit);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const bit = painting.current;
    const i = indexAt(e);
    if (bit === null || i === null || bits[i] === bit) return;
    onPaint(i, bit);
  };
  const up = () => {
    painting.current = null;
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -PAPER_SIZE, ArrowDown: PAPER_SIZE };
    const step = steps[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const x = i % PAPER_SIZE;
      const edge = (step === -1 && x === 0) || (step === 1 && x === PAPER_SIZE - 1);
      const next = i + step;
      if (edge || next < 0 || next >= bits.length) return;
      setFocus(next);
      cellRefs.current[next]?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPaint(i, 1 - (bits[i] ?? 0));
    }
  };

  return (
    <div
      role="group"
      aria-label={`Paint the ${side}: tap squares to swap their color`}
      className="grid paper-shadow select-none touch-none cursor-pointer"
      style={{ gridTemplateColumns: `repeat(${PAPER_SIZE}, ${cellSize}px)`, gridAutoRows: `${cellSize}px` }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {bits.map((bit, i) => (
        <button
          key={i}
          ref={(el) => {
            cellRefs.current[i] = el;
          }}
          type="button"
          tabIndex={i === focus ? 0 : -1}
          aria-label={`Row ${Math.floor(i / PAPER_SIZE) + 1}, column ${(i % PAPER_SIZE) + 1}: color ${bit + 1}`}
          onKeyDown={(e) => key(e, i)}
          onFocus={() => setFocus(i)}
          className="border border-black/10 focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-[#ffd166] focus-visible:z-10"
          style={{ background: palette[sideColor(side, bit)] }}
        />
      ))}
    </div>
  );
};
