import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  isFlapIndex,
  isVertical,
  undersidePattern,
  type Fold,
  type Layer,
  type Sheet,
  type Side,
} from '../../shared/fold';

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
  onFold: (fold: Fold) => void;
};

export const FOLD_MS = 420;
/** Taps within this fraction of a cell from a crease pick the crease. */
const PICK_RADIUS = 0.22;

const ARROWS: Record<Side, string> = {
  left: '→',
  right: '←',
  top: '↓',
  bottom: '↑',
};

const sameCrease = (a: Crease | null, b: Crease | null) =>
  a !== null && b !== null && a.vertical === b.vertical && a.line === b.line;

/**
 * Tap near a crease to select it (the nearest one wins, so crossings are not
 * ambiguous), then tap either side to lift that side over it. Remount (key)
 * after each fold so selection clears.
 */
export const Board = ({
  sheet,
  palette,
  cellSize,
  disabled,
  peek,
  enterFrom,
  onFold,
}: BoardProps) => {
  const [crease, setCrease] = useState<Crease | null>(null);
  const [folding, setFolding] = useState<Fold | null>(null);
  const timer = useRef<number | null>(null);
  const width = sheet.w * cellSize;
  const height = sheet.h * cellSize;

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const nearestCrease = (px: number, py: number): { crease: Crease; dist: number } | null => {
    let best: { crease: Crease; dist: number } | null = null;
    for (let line = 1; line < sheet.w; line++) {
      const dist = Math.abs(px - line * cellSize);
      if (!best || dist < best.dist) best = { crease: { vertical: true, line }, dist };
    }
    for (let line = 1; line < sheet.h; line++) {
      const dist = Math.abs(py - line * cellSize);
      if (!best || dist < best.dist) best = { crease: { vertical: false, line }, dist };
    }
    return best;
  };

  const startFold = (fold: Fold) => {
    setFolding(fold);
    setCrease(null);
    timer.current = window.setTimeout(() => onFold(fold), FOLD_MS);
  };

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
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
    if (near.dist <= PICK_RADIUS * cellSize) {
      setCrease(sameCrease(near.crease, crease) ? null : near.crease);
      return;
    }
    const lifted: Side = crease.vertical
      ? px < crease.line * cellSize ? 'left' : 'right'
      : py < crease.line * cellSize ? 'top' : 'bottom';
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
          style={{ ...cellStyle(x, y), background: palette[underside.colors[i] ?? 0] }}
        />
      );
      return;
    }
    const lifting = folding && isFlapIndex(folding, isVertical(folding.side) ? x : y);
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
      <div key={i} className="absolute" style={{ ...cellStyle(x, y), transformStyle: 'preserve-3d' }}>
        <div
          className="face border border-black/10"
          style={{ background: palette[top(stack)?.up ?? 0], boxShadow: depthShadow(stack) }}
        />
        <div
          className="face face-back border border-black/10"
          style={{ background: palette[stack[0]?.down ?? 0] }}
        />
      </div>
    );
  });

  const crease0 = folding ? { vertical: isVertical(folding.side), line: folding.line } : crease;
  const creasePx = crease0 ? crease0.line * cellSize : 0;
  const flapOrigin = folding
    ? { left: '100% 50%', right: '0% 50%', top: '50% 100%', bottom: '50% 0%' }[folding.side]
    : undefined;
  const flapBox = folding
    ? {
        left: { left: 0, top: 0, width: creasePx, height },
        right: { left: creasePx, top: 0, width: width - creasePx, height },
        top: { left: 0, top: 0, width, height: creasePx },
        bottom: { left: 0, top: creasePx, width, height: height - creasePx },
      }[folding.side]
    : undefined;

  // Side hints shown once a crease is selected.
  const halves: { side: Side; box: CSSProperties }[] = crease
    ? crease.vertical
      ? [
          { side: 'left', box: { left: 0, top: 0, width: creasePx, height } },
          { side: 'right', box: { left: creasePx, top: 0, width: width - creasePx, height } },
        ]
      : [
          { side: 'top', box: { left: 0, top: 0, width, height: creasePx } },
          { side: 'bottom', box: { left: 0, top: creasePx, width, height: height - creasePx } },
        ]
    : [];

  const sheetStyle: CSSProperties & Record<'--dx' | '--dy', string> = {
    width,
    height,
    perspective: 1200,
    animation: enterFrom ? 'slide-in 260ms ease-out' : undefined,
    '--dx': `${enterFrom?.dx ?? 0}px`,
    '--dy': `${enterFrom?.dy ?? 0}px`,
  };

  const hint = peek
    ? 'Viewing the back of the sheet'
    : folding
      ? 'Folding…'
      : crease
        ? 'Tap a side to fold it over the line'
        : 'Tap a crease line to start';

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        className="relative select-none touch-manipulation cursor-pointer paper-shadow"
        onClick={handleClick}
        role="application"
        aria-label="Paper sheet. Tap a crease, then a side to fold."
        style={sheetStyle}
      >
        {stays}

        {/* Faint crease guides; the selected or folding crease is bold. */}
        <svg className="absolute inset-0 pointer-events-none" width={width} height={height}>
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
          {crease0 &&
            (crease0.vertical ? (
              <line x1={creasePx} x2={creasePx} y1={-8} y2={height + 8} stroke="#ffd166" strokeWidth={4} strokeLinecap="round" />
            ) : (
              <line y1={creasePx} y2={creasePx} x1={-8} x2={width + 8} stroke="#ffd166" strokeWidth={4} strokeLinecap="round" />
            ))}
        </svg>

        {halves.map(({ side, box }) => (
          <div
            key={side}
            className="absolute pointer-events-none flex items-center justify-center bg-white/15"
            style={box}
          >
            <span
              className="flex items-center justify-center rounded-full bg-black/55 text-white text-2xl w-11 h-11"
              style={{ animation: 'pulse-arrow 1.2s ease-in-out infinite' }}
            >
              {ARROWS[side]}
            </span>
          </div>
        ))}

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
      <p className="text-sm text-white/85 h-5" aria-live="polite">
        {hint}
      </p>
    </div>
  );
};
