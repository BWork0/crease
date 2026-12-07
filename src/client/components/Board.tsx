import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  DRAG_MIN_CELLS,
  foldFromDrag,
  isFlapIndex,
  isVertical,
  undersidePattern,
  type Fold,
  type Layer,
  type Sheet,
  type Side,
} from '../../shared/fold';
import { buzz } from '../haptics';
import { sfx } from '../sfx';

type Crease = { vertical: boolean; line: number };

export type Offset = { dx: number; dy: number };

type BoardProps = {
  sheet: Sheet;
  palette: string[];
  cellSize: number;
  disabled: boolean;
  /** Show the underside instead of the top. Folding is off while peeking. */
  peek: boolean;
  /** Pixel offset to glide in from (where the paper landed after the last fold). */
  enterFrom: Offset | null;
  /**
   * Show a pointing hand on where to tap next: `true` for the middle line and
   * then a side of whatever line is picked; a fold to guide exactly that one.
   */
  coach?: boolean | Fold;
  /** Replaces the hint shown while nothing is selected (first-visit tips). */
  idleHint?: string | undefined;
  /**
   * The sheet matches the goal: pop it once and keep a yellow outline. The
   * line under the board then shows `idleHint` big (the "Matched" line).
   */
  celebrate?: boolean;
  /** A hint: this fold's crease pulses (the side is not shown). */
  hintLine?: Fold | null;
  /** Focus the sheet on mount (the previous fold was made with the keyboard). */
  autoFocus?: boolean;
  onFold: (fold: Fold, via: 'pointer' | 'keyboard') => void;
};

export const FOLD_MS = 420;
/** With a crease selected, taps this close (in cells) to it unselect it. */
const PICK_RADIUS = 0.22;
/**
 * With a crease selected, taps this close to a *different* line switch to it.
 * Small, so taps meant for a side (most of its area is near some line) fold.
 */
const SWITCH_RADIUS = 0.12;
/** Side arrows: 44px circles; a tap within this many px of one always folds. */
const ARROW_HIT_PX = 28;

/** Turns the fold arrow (drawn for the top side, folding down) toward each side's fold. */
const ARROW_TURN: Record<Side, number> = {
  top: 0,
  bottom: 180,
  left: -90,
  right: 90,
};

/** Arrow keys as grid steps. */
const ARROW_KEYS: Record<string, { dx: number; dy: number } | undefined> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
};

const sameCrease = (a: Crease | null, b: Crease | null) =>
  a !== null && b !== null && a.vertical === b.vertical && a.line === b.line;

/**
 * Two ways to fold. Tap: tap near a crease to select it (the nearest one
 * wins, so crossings are not ambiguous), then tap a side to lift it over.
 * Drag: grab the paper and drag; the grabbed side folds over the crease
 * halfway along the drag (`foldFromDrag`), previewed while dragging.
 * Remount (key) after each fold so selection clears.
 */
export const Board = ({
  sheet,
  palette,
  cellSize,
  disabled,
  peek,
  enterFrom,
  coach = false,
  idleHint,
  celebrate = false,
  hintLine = null,
  autoFocus = false,
  onFold,
}: BoardProps) => {
  const [crease, setCrease] = useState<Crease | null>(null);
  // A small paper tick when a crease is picked or moved (tap or arrow keys).
  const creaseId = crease
    ? `${crease.vertical ? 'v' : 'h'}${crease.line}`
    : null;
  useEffect(() => {
    if (creaseId) sfx.select();
  }, [creaseId]);
  const [folding, setFolding] = useState<Fold | null>(null);
  /** The fold the current drag would make, shown as a preview. */
  const [dragFold, setDragFold] = useState<Fold | null>(null);
  /** Set once a press moves far enough to be a drag (drives the hint). */
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  /** A drag just ended: swallow the click the browser may send after it. */
  const swallowClick = useRef(false);
  const timer = useRef<number | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  /** The player is using the keyboard: show key hints instead of tap hints. */
  const [keys, setKeys] = useState(autoFocus);
  useEffect(() => {
    if (autoFocus) sheetRef.current?.focus();
  }, [autoFocus]);
  const width = sheet.w * cellSize;
  const height = sheet.h * cellSize;

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const nearestCrease = (
    px: number,
    py: number
  ): { crease: Crease; dist: number } | null => {
    let best: { crease: Crease; dist: number } | null = null;
    for (let line = 1; line < sheet.w; line++) {
      const dist = Math.abs(px - line * cellSize);
      if (!best || dist < best.dist)
        best = { crease: { vertical: true, line }, dist };
    }
    for (let line = 1; line < sheet.h; line++) {
      const dist = Math.abs(py - line * cellSize);
      if (!best || dist < best.dist)
        best = { crease: { vertical: false, line }, dist };
    }
    return best;
  };

  const startFold = (fold: Fold, via: 'pointer' | 'keyboard' = 'pointer') => {
    buzz(8);
    sfx.fold();
    setFolding(fold);
    setCrease(null);
    timer.current = window.setTimeout(() => onFold(fold, via), FOLD_MS);
  };

  /**
   * Arrows pick a line (the first press takes the middle one, more presses
   * move it); Shift+arrow folds over it in that direction; Esc unselects.
   */
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || peek || folding) return;
    if (e.key === 'Escape') {
      if (crease) {
        e.preventDefault();
        setCrease(null);
      }
      return;
    }
    const step = ARROW_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    setKeys(true);
    const vertical = step.dx !== 0;
    const size = vertical ? sheet.w : sheet.h;
    if (size < 2) return;
    if (e.shiftKey) {
      if (!crease || crease.vertical !== vertical) return;
      const side: Side = vertical
        ? step.dx > 0
          ? 'left'
          : 'right'
        : step.dy > 0
          ? 'top'
          : 'bottom';
      startFold({ side, line: crease.line }, 'keyboard');
      return;
    }
    if (!crease || crease.vertical !== vertical) {
      setCrease({ vertical, line: Math.floor(size / 2) });
      return;
    }
    const line = Math.min(
      size - 1,
      Math.max(1, crease.line + (vertical ? step.dx : step.dy))
    );
    setCrease({ vertical, line });
  };

  const cellsAt = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / cellSize,
      y: (e.clientY - rect.top) / cellSize,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    swallowClick.current = false;
    setKeys(false);
    if (disabled || peek || folding || !e.isPrimary) return;
    const { x, y } = cellsAt(e);
    drag.current = { pointer: e.pointerId, x, y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || e.pointerId !== start.pointer) return;
    const at = cellsAt(e);
    if (
      !start.moved &&
      Math.hypot(at.x - start.x, at.y - start.y) >= DRAG_MIN_CELLS
    ) {
      start.moved = true;
      setDragging(true);
    }
    if (!start.moved) return;
    const next = foldFromDrag(sheet, start, at);
    setDragFold((prev) =>
      prev?.side === next?.side && prev?.line === next?.line ? prev : next
    );
  };

  const endDrag = () => {
    drag.current = null;
    setDragging(false);
    setDragFold(null);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || e.pointerId !== start.pointer) return;
    const fold = start.moved ? foldFromDrag(sheet, start, cellsAt(e)) : null;
    endDrag();
    if (!start.moved) return; // a tap: onClick handles it
    swallowClick.current = true;
    if (fold) startFold(fold);
  };

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (disabled || peek || folding) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const near = nearestCrease(px, py);
    if (!near) return;

    if (!crease) {
      setCrease(near.crease); // any tap picks the closest crease
      return;
    }
    const creaseAt = crease.line * cellSize;
    const lifted: Side = crease.vertical
      ? px < creaseAt
        ? 'left'
        : 'right'
      : py < creaseAt
        ? 'top'
        : 'bottom';
    // The arrow sits in the middle of its side, often right on another line.
    const arrow = arrowCenter(lifted, creaseAt, width, height);
    if (Math.hypot(px - arrow.x, py - arrow.y) <= ARROW_HIT_PX) {
      startFold({ side: lifted, line: crease.line });
      return;
    }
    const fromSelected = crease.vertical
      ? Math.abs(px - creaseAt)
      : Math.abs(py - creaseAt);
    if (fromSelected <= PICK_RADIUS * cellSize) {
      setCrease(null);
      return;
    }
    if (
      near.dist <= SWITCH_RADIUS * cellSize &&
      !sameCrease(near.crease, crease)
    ) {
      setCrease(near.crease);
      return;
    }
    startFold({ side: lifted, line: crease.line });
  };

  const top = (stack: Layer[] | undefined) => stack?.[stack.length - 1];
  const cellStyle = (x: number, y: number) => ({
    left: x * cellSize,
    top: y * cellSize,
    width: cellSize,
    height: cellSize,
  });
  const depthShadow = (stack: Layer[] | undefined) => {
    const depth = Math.min((stack?.length ?? 1) - 1, 4);
    return depth ? `inset 0 0 0 ${depth}px rgba(0,0,0,0.14)` : undefined;
  };

  const underside = peek ? undersidePattern(sheet) : null;

  // Cells, split into the part that stays and the flap that flips over.
  const stays: ReactNode[] = [];
  const flap: ReactNode[] = [];
  sheet.cells.forEach((stack, i) => {
    const x = i % sheet.w;
    const y = Math.floor(i / sheet.w);
    if (underside) {
      stays.push(
        <div
          key={i}
          className="absolute border border-black/10"
          style={{
            ...cellStyle(x, y),
            background: palette[underside.colors[i] ?? 0],
          }}
        />
      );
      return;
    }
    const lifting =
      folding && isFlapIndex(folding, isVertical(folding.side) ? x : y);
    if (!lifting) {
      stays.push(
        <div
          key={i}
          className="absolute border border-black/10"
          style={{
            ...cellStyle(x, y),
            background: palette[top(stack)?.up ?? 0],
            boxShadow: depthShadow(stack),
          }}
        />
      );
      return;
    }
    flap.push(
      <div
        key={i}
        className="absolute"
        style={{ ...cellStyle(x, y), transformStyle: 'preserve-3d' }}
      >
        <div
          className="face border border-black/10"
          style={{
            background: palette[top(stack)?.up ?? 0],
            boxShadow: depthShadow(stack),
          }}
        />
        <div
          className="face face-back border border-black/10"
          style={{ background: palette[stack[0]?.down ?? 0] }}
        />
      </div>
    );
  });

  const shown = folding ?? dragFold;
  const crease0 = shown
    ? { vertical: isVertical(shown.side), line: shown.line }
    : crease;
  const creasePx = crease0 ? crease0.line * cellSize : 0;
  const flapOrigin = folding
    ? { left: '100% 50%', right: '0% 50%', top: '50% 100%', bottom: '50% 0%' }[
        folding.side
      ]
    : undefined;
  const flapBox = folding
    ? {
        left: { left: 0, top: 0, width: creasePx, height },
        right: { left: creasePx, top: 0, width: width - creasePx, height },
        top: { left: 0, top: 0, width, height: creasePx },
        bottom: { left: 0, top: creasePx, width, height: height - creasePx },
      }[folding.side]
    : undefined;

  // Side hints: both sides once a crease is selected, only the lifted side
  // while a drag previews a fold.
  const both: { side: Side; box: CSSProperties }[] =
    crease0 && !folding
      ? crease0.vertical
        ? [
            { side: 'left', box: { left: 0, top: 0, width: creasePx, height } },
            {
              side: 'right',
              box: { left: creasePx, top: 0, width: width - creasePx, height },
            },
          ]
        : [
            { side: 'top', box: { left: 0, top: 0, width, height: creasePx } },
            {
              side: 'bottom',
              box: { left: 0, top: creasePx, width, height: height - creasePx },
            },
          ]
      : [];
  const halves = dragFold ? both.filter((h) => h.side === dragFold.side) : both;

  const sheetStyle: CSSProperties & Record<'--dx' | '--dy', string> = {
    width,
    height,
    perspective: 1200,
    animation:
      [
        enterFrom ? 'slide-in 260ms ease-out' : null,
        celebrate
          ? `matched-pop 600ms ease-out ${enterFrom ? 260 : 0}ms forwards`
          : null,
      ]
        .filter(Boolean)
        .join(', ') || undefined,
    '--dx': `${enterFrom?.dx ?? 0}px`,
    '--dy': `${enterFrom?.dy ?? 0}px`,
  };

  // Coach mark: first the crease, then the side to lift. `true` means the
  // middle vertical crease, then the left/top side of whichever is picked.
  // The fingertip always sits on a cell center (or on the crease itself),
  // well outside PICK_RADIUS of every other line, so tapping it does what the
  // hint says.
  const coachFold: Fold | null =
    coach === true
      ? crease
        ? { side: crease.vertical ? 'left' : 'top', line: crease.line }
        : { side: 'left', line: Math.floor(sheet.w / 2) }
      : coach === false
        ? null
        : coach;
  const midX = (Math.floor(sheet.w / 2) + 0.5) * cellSize;
  const midY = (Math.floor(sheet.h / 2) + 0.5) * cellSize;
  const coachVertical = coachFold ? isVertical(coachFold.side) : false;
  const onCoachLine =
    coachFold !== null &&
    crease !== null &&
    crease.vertical === coachVertical &&
    crease.line === coachFold.line;
  const coachAt =
    coachFold && !peek && !folding && !disabled
      ? onCoachLine
        ? {
            left: { x: (coachFold.line - 0.5) * cellSize, y: midY },
            right: { x: (coachFold.line + 0.5) * cellSize, y: midY },
            top: { x: midX, y: (coachFold.line - 0.5) * cellSize },
            bottom: { x: midX, y: (coachFold.line + 0.5) * cellSize },
          }[coachFold.side]
        : coachVertical
          ? { x: coachFold.line * cellSize, y: midY - cellSize }
          : { x: midX - cellSize, y: coachFold.line * cellSize }
      : null;

  const hint = celebrate
    ? (idleHint ?? '')
    : peek
      ? 'Viewing the back of the sheet'
      : folding
        ? 'Folding…'
        : keys
          ? crease
            ? crease.vertical
              ? 'Shift+→ or Shift+← folds a side over · Esc cancels'
              : 'Shift+↓ or Shift+↑ folds a side over · Esc cancels'
            : (idleHint ?? 'Arrow keys pick a line')
          : dragFold
            ? 'Let go to fold'
            : dragging
              ? 'Drag across a line to fold'
              : crease
                ? coach === false
                  ? 'Tap a side to fold it over the line'
                  : onCoachLine || coach === true
                    ? 'Now tap where the hand points: that side flips over'
                    : 'Tap the line the hand points at'
                : coach === false
                  ? (idleHint ?? 'Tap a crease line, or drag the paper over')
                  : 'Tap the dashed line under the hand';

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        ref={sheetRef}
        tabIndex={disabled ? -1 : 0}
        className="relative select-none touch-none cursor-pointer paper-shadow focus-visible:outline-solid focus-visible:outline-4 focus-visible:outline-offset-6 focus-visible:outline-glow"
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={endDrag}
        role="application"
        aria-label={`Paper sheet, ${sheet.w} by ${sheet.h}. Tap a crease, then a side to fold, or drag a side over. Keyboard: arrow keys pick a line, Shift plus an arrow folds.`}
        style={sheetStyle}
      >
        {stays}

        {/* Faint crease guides; the selected or folding crease is bold. */}
        <svg
          className="absolute inset-0 pointer-events-none"
          width={width}
          height={height}
        >
          {!peek &&
            Array.from({ length: sheet.w - 1 }, (_, i) => (
              <line
                key={`v${i}`}
                x1={(i + 1) * cellSize}
                x2={(i + 1) * cellSize}
                y1={0}
                y2={height}
                stroke="rgba(0,0,0,0.18)"
                strokeDasharray="4 5"
              />
            ))}
          {!peek &&
            Array.from({ length: sheet.h - 1 }, (_, i) => (
              <line
                key={`h${i}`}
                y1={(i + 1) * cellSize}
                y2={(i + 1) * cellSize}
                x1={0}
                x2={width}
                stroke="rgba(0,0,0,0.18)"
                strokeDasharray="4 5"
              />
            ))}
          {hintLine &&
            !peek &&
            !folding &&
            !(
              crease0 &&
              crease0.vertical === isVertical(hintLine.side) &&
              crease0.line === hintLine.line
            ) &&
            (isVertical(hintLine.side) ? (
              <g strokeLinecap="round" className="hint-pulse" data-hint-line>
                <line
                  x1={hintLine.line * cellSize}
                  x2={hintLine.line * cellSize}
                  y1={-8}
                  y2={height + 8}
                  stroke="rgba(0,0,0,0.45)"
                  strokeWidth={8}
                />
                <line
                  x1={hintLine.line * cellSize}
                  x2={hintLine.line * cellSize}
                  y1={-8}
                  y2={height + 8}
                  stroke="#ffffff"
                  strokeWidth={4}
                  strokeDasharray="10 6"
                />
              </g>
            ) : (
              <g strokeLinecap="round" className="hint-pulse" data-hint-line>
                <line
                  y1={hintLine.line * cellSize}
                  y2={hintLine.line * cellSize}
                  x1={-8}
                  x2={width + 8}
                  stroke="rgba(0,0,0,0.45)"
                  strokeWidth={8}
                />
                <line
                  y1={hintLine.line * cellSize}
                  y2={hintLine.line * cellSize}
                  x1={-8}
                  x2={width + 8}
                  stroke="#ffffff"
                  strokeWidth={4}
                  strokeDasharray="10 6"
                />
              </g>
            ))}
          {/* The picked crease: a highlighter stroke with a pencil line in it. */}
          {crease0 &&
            (crease0.vertical ? (
              <g strokeLinecap="round">
                <line
                  x1={creasePx}
                  x2={creasePx}
                  y1={-8}
                  y2={height + 8}
                  stroke="#ffe45c"
                  strokeOpacity={0.85}
                  strokeWidth={12}
                />
                <line
                  x1={creasePx}
                  x2={creasePx}
                  y1={-8}
                  y2={height + 8}
                  stroke="#2b2118"
                  strokeWidth={1.5}
                />
              </g>
            ) : (
              <g strokeLinecap="round">
                <line
                  y1={creasePx}
                  y2={creasePx}
                  x1={-8}
                  x2={width + 8}
                  stroke="#ffe45c"
                  strokeOpacity={0.85}
                  strokeWidth={12}
                />
                <line
                  y1={creasePx}
                  y2={creasePx}
                  x1={-8}
                  x2={width + 8}
                  stroke="#2b2118"
                  strokeWidth={1.5}
                />
              </g>
            ))}
        </svg>

        {halves.map(({ side, box }) => (
          <div
            key={side}
            className="absolute pointer-events-none flex items-center justify-center bg-white/15"
            style={box}
          >
            <FoldArrow side={side} />
          </div>
        ))}

        {coachAt && <CoachHand x={coachAt.x} y={coachAt.y} />}

        {folding && flapBox && (
          <div
            className="absolute z-10"
            style={{
              ...flapBox,
              transformStyle: 'preserve-3d',
              transformOrigin: flapOrigin,
              animation: `fold-${folding.side} ${FOLD_MS}ms cubic-bezier(.45,.05,.35,1) forwards`,
            }}
          >
            <div
              className="absolute"
              style={{
                left: -(flapBox.left ?? 0),
                top: -(flapBox.top ?? 0),
                width,
                height,
                transformStyle: 'preserve-3d',
              }}
            >
              {flap}
            </div>
          </div>
        )}
      </div>
      <p
        className={`h-6 text-center whitespace-nowrap ${celebrate ? 'font-marker text-2xl leading-6 text-accent' : 'text-base leading-6 text-ink/90'}`}
        aria-live="polite"
      >
        {hint}
      </p>
    </div>
  );
};

/**
 * A chalk-white curved arrow (44px, the old arrow chip's size, so taps on it
 * still fold) showing the half swinging over the crease.
 */
const FoldArrow = ({ side }: { side: Side }) => (
  <svg
    width={44}
    height={44}
    viewBox="0 0 44 44"
    aria-hidden="true"
    style={{
      transform: `rotate(${ARROW_TURN[side]}deg)`,
      animation: 'pulse-arrow 1.2s ease-in-out infinite',
    }}
  >
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M10 7C33 7 39 27 24 38M34 38H24l3-9"
        stroke="#2b2118"
        strokeWidth={8}
      />
      <path
        d="M10 7C33 7 39 27 24 38M34 38H24l3-9"
        stroke="#fffdf6"
        strokeWidth={4}
      />
    </g>
  </svg>
);

/** A pulsing ring with a pointing hand whose fingertip sits at (x, y). */
const CoachHand = ({ x, y }: { x: number; y: number }) => (
  <div
    className="absolute pointer-events-none z-20"
    style={{ left: x, top: y }}
    aria-hidden="true"
    data-coach
  >
    <span className="absolute -left-4 -top-4 w-8 h-8 rounded-full border-4 border-glow animate-ping" />
    <span className="absolute -left-2 -top-2 w-4 h-4 rounded-full bg-[#ffd166]" />
    <span
      className="absolute text-4xl leading-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]"
      style={{
        left: -14,
        top: 6,
        animation: 'coach-tap 1.2s ease-in-out infinite',
      }}
    >
      👆
    </span>
  </div>
);

/** Center of a side's arrow: the middle of that side of the crease. */
const arrowCenter = (
  side: Side,
  creaseAt: number,
  width: number,
  height: number
) => {
  switch (side) {
    case 'left':
      return { x: creaseAt / 2, y: height / 2 };
    case 'right':
      return { x: (creaseAt + width) / 2, y: height / 2 };
    case 'top':
      return { x: width / 2, y: creaseAt / 2 };
    case 'bottom':
      return { x: width / 2, y: (creaseAt + height) / 2 };
  }
};
