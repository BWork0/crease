import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Sheet } from '../../shared/fold';
import type { View3D } from '../view3d';

/** Space between stacked layers, in px: enough to see the stack when tilted. */
const LAYER_GAP = 6;
/** Degrees per px of drag, and per arrow key press. */
const DRAG_DEG = 0.45;
const KEY_DEG = 15;
const MAX_TILT = 85;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clampTilt = (rx: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, rx));

/** A face turned away from the light (straight on) gets darker. */
const shade = (facing: number): string => {
  const a = 0.32 * (1 - Math.min(1, Math.abs(facing)));
  return `linear-gradient(rgba(0,0,0,${a.toFixed(3)}), rgba(0,0,0,${a.toFixed(3)}))`;
};

type Sheet3DProps = {
  sheet: Sheet;
  palette: string[];
  cellSize: number;
  /** Turned over: spins the paper half a turn to show its back. */
  peek: boolean;
  view: View3D;
  onViewChange: (view: View3D) => void;
};

/**
 * The folded sheet in 3D with plain CSS transforms: every layer of every
 * cell is a square with a front (`up`) and back (`down`) face, stacked
 * LAYER_GAP apart. A sheet always has w*h of paper, so at most 36 squares.
 * Drag (or arrow keys) to turn it. Viewing only: folding stays flat.
 */
export const Sheet3D = ({
  sheet,
  palette,
  cellSize,
  peek,
  view,
  onViewChange,
}: Sheet3DProps) => {
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    from: View3D;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const width = sheet.w * cellSize;
  const height = sheet.h * cellSize;
  const ry = view.ry + (peek ? 180 : 0);
  const rx = view.rx;
  // How squarely the front faces the viewer (1 = straight on, -1 = away).
  const facing = Math.cos(rad(rx)) * Math.cos(rad(ry));
  const frontShade = shade(facing);
  const backShade = shade(-facing);
  const tallest = Math.max(...sheet.cells.map((stack) => stack.length));

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    drag.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: view,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || e.pointerId !== start.pointer) return;
    onViewChange({
      rx: clampTilt(start.from.rx - (e.clientY - start.y) * DRAG_DEG),
      ry: start.from.ry + (e.clientX - start.x) * DRAG_DEG,
    });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, View3D | undefined> = {
      ArrowLeft: { rx: 0, ry: -KEY_DEG },
      ArrowRight: { rx: 0, ry: KEY_DEG },
      ArrowUp: { rx: KEY_DEG, ry: 0 },
      ArrowDown: { rx: -KEY_DEG, ry: 0 },
    };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    onViewChange({ rx: clampTilt(view.rx + d.rx), ry: view.ry + d.ry });
  };

  const face: CSSProperties = {
    position: 'absolute',
    inset: 0,
    backfaceVisibility: 'hidden',
    WebkitBackfaceVisibility: 'hidden',
  };

  return (
    <div
      role="img"
      tabIndex={0}
      aria-label={`3D view of the sheet, ${sheet.w} by ${sheet.h}, up to ${tallest} ${
        tallest === 1 ? 'layer' : 'layers'
      } thick. Drag or use the arrow keys to turn it.`}
      className="relative select-none touch-none cursor-grab active:cursor-grabbing rounded-xl focus-visible:outline-solid focus-visible:outline-4 focus-visible:outline-[#ffd166]"
      style={{ width, height, perspective: 1100 }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      data-sheet3d
    >
      <div
        className={
          dragging
            ? undefined
            : 'motion-safe:transition-transform motion-safe:duration-500'
        }
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width,
          height,
          transformStyle: 'preserve-3d',
          // Turn around the pivot (the stage center), not the sheet's own box.
          transformOrigin: '0 0 0',
          transform: `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${-width / 2}px, ${-height / 2}px, ${
            (-(tallest - 1) * LAYER_GAP) / 2
          }px)`,
        }}
      >
        {/* Soft shadow on the "table" under the bottom layer. */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translateZ(${-LAYER_GAP * 2}px)`,
            background: 'rgba(0,0,0,0.28)',
            boxShadow: '0 0 28px 10px rgba(0,0,0,0.28)',
          }}
        />
        {sheet.cells.flatMap((stack, i) => {
          const x = i % sheet.w;
          const y = Math.floor(i / sheet.w);
          return stack.map((layer, k) => (
            <div
              key={`${i}-${k}`}
              style={{
                position: 'absolute',
                left: x * cellSize,
                top: y * cellSize,
                width: cellSize,
                height: cellSize,
                transformStyle: 'preserve-3d',
                transform: `translateZ(${k * LAYER_GAP}px)`,
              }}
            >
              <div
                data-face="front"
                className="border border-black/15"
                style={{
                  ...face,
                  backgroundColor: palette[layer.up],
                  backgroundImage: frontShade,
                }}
              />
              <div
                data-face="back"
                className="border border-black/15"
                style={{
                  ...face,
                  transform: 'rotateY(180deg)',
                  backgroundColor: palette[layer.down],
                  backgroundImage: backShade,
                }}
              />
            </div>
          ));
        })}
      </div>
    </div>
  );
};
