import {
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Fold, Sheet } from '../../shared/fold';
import { layout3d, type Bend } from '../../shared/layers';
import type { View3D } from '../view3d';

/** Layer spacing in px: roomy for a few layers, tighter for tall stacks. */
const MAX_GAP = 5;
const MIN_GAP = 1.5;
const MAX_STACK_PX = 40;
/** Flat strips per bend (a half tube). */
const BEND_STRIPS = 4;
/** Degrees per px of drag, and per arrow key press. */
const DRAG_DEG = 0.45;
const KEY_DEG = 15;
const MAX_TILT = 85;

const rad = (deg: number) => (deg * Math.PI) / 180;
const clampTilt = (rx: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, rx));

type Vec = { x: number; y: number; z: number };

/**
 * How squarely a surface with normal n faces the viewer after the camera
 * turn (`rotateX(rx) rotateY(ry)`): 1 straight on, -1 straight away.
 */
const facingOf = (n: Vec, rx: number, ry: number) =>
  n.y * Math.sin(rad(rx)) +
  (-n.x * Math.sin(rad(ry)) + n.z * Math.cos(rad(ry))) * Math.cos(rad(rx));

/** A surface turned away from the viewer gets darker. */
const shade = (facing: number): string => {
  const a = (0.32 * (1 - Math.min(1, Math.abs(facing)))).toFixed(3);
  return `linear-gradient(rgba(0,0,0,${a}), rgba(0,0,0,${a}))`;
};

type Strip = { key: string; style: CSSProperties; color: number; normal: Vec };

/**
 * A bend as BEND_STRIPS flat strips around a half tube between its two
 * layers, bulging out past the crease. Strips show the outside color on both
 * sides (the inside of a fold is hidden by the layers it joins).
 */
const bendStrips = (
  bend: Bend,
  b: number,
  cellSize: number,
  gap: number
): Strip[] => {
  const r = ((bend.upper - bend.lower) * gap) / 2;
  const zc = ((bend.lower + bend.upper) * gap) / 2;
  const step = 180 / BEND_STRIPS;
  // A hair longer than the chord, so neighboring strips leave no seam.
  const chord = 2 * r * Math.sin(rad(step / 2)) + 0.6;
  const along = bend.from * cellSize;
  const span = (bend.to - bend.from) * cellSize;
  const at = bend.at * cellSize;
  return Array.from({ length: BEND_STRIPS }, (_, i) => {
    const theta = -90 + step * (i + 0.5); // -90 = lower layer, 90 = upper
    const across = at + bend.out * r * Math.cos(rad(theta));
    const z = zc + r * Math.sin(rad(theta));
    const color = bend.outside[theta < 0 ? 0 : 1];
    const outward = bend.out * Math.cos(rad(theta));
    if (bend.vertical) {
      const phi = bend.out === 1 ? -90 - theta : theta - 90;
      return {
        key: `b${b}-${i}`,
        color,
        normal: { x: outward, y: 0, z: Math.sin(rad(theta)) },
        style: {
          width: chord,
          height: span,
          transform: `translate3d(${across - chord / 2}px, ${along}px, ${z}px) rotateY(${phi}deg)`,
        },
      };
    }
    const psi = bend.out === 1 ? 90 + theta : 90 - theta;
    return {
      key: `b${b}-${i}`,
      color,
      normal: { x: 0, y: outward, z: Math.sin(rad(theta)) },
      style: {
        width: span,
        height: chord,
        transform: `translate3d(${along}px, ${across - chord / 2}px, ${z}px) rotateX(${psi}deg)`,
      },
    };
  });
};

type Sheet3DProps = {
  /** The starting sheet and the folds so far: the layout follows every square. */
  start: Sheet;
  folds: Fold[];
  palette: string[];
  cellSize: number;
  /** Turned over: spins the paper half a turn to show its back. */
  peek: boolean;
  view: View3D;
  onViewChange: (view: View3D) => void;
};

/**
 * The folded sheet in 3D with plain CSS transforms (`layout3d` places every
 * square of paper): flat panels at their layer height, and a rounded bend
 * wherever two squares were folded onto each other. Drag (or arrow keys) to
 * turn it. Viewing only: folding stays flat.
 */
export const Sheet3D = ({
  start,
  folds,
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
  const layout = useMemo(() => layout3d(start, folds), [start, folds]);
  const gap =
    layout.layers > 1
      ? Math.max(MIN_GAP, Math.min(MAX_GAP, MAX_STACK_PX / (layout.layers - 1)))
      : MAX_GAP;
  const strips = useMemo(
    () => layout.bends.flatMap((bend, b) => bendStrips(bend, b, cellSize, gap)),
    [layout, cellSize, gap]
  );
  const width = layout.w * cellSize;
  const height = layout.h * cellSize;
  const ry = view.ry + (peek ? 180 : 0);
  const rx = view.rx;
  const frontShade = shade(facingOf({ x: 0, y: 0, z: 1 }, rx, ry));
  const backShade = shade(facingOf({ x: 0, y: 0, z: -1 }, rx, ry));
  const lift = ((layout.layers - 1) * gap) / 2;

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
    const begin = drag.current;
    if (!begin || e.pointerId !== begin.pointer) return;
    onViewChange({
      rx: clampTilt(begin.from.rx - (e.clientY - begin.y) * DRAG_DEG),
      ry: begin.from.ry + (e.clientX - begin.x) * DRAG_DEG,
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
      aria-label={`3D view of the sheet, ${layout.w} by ${layout.h}, ${layout.layers} ${
        layout.layers === 1 ? 'layer' : 'layers'
      } high. Drag or use the arrow keys to turn it.`}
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
          transform: `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${-width / 2}px, ${-height / 2}px, ${-lift}px)`,
        }}
      >
        {/* Soft shadow on the "table" under the bottom layer. */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translateZ(${-MAX_GAP}px)`,
            background: 'rgba(0,0,0,0.28)',
            boxShadow: '0 0 28px 10px rgba(0,0,0,0.28)',
          }}
        />
        {layout.pieces.map((piece, i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: piece.x * cellSize,
              top: piece.y * cellSize,
              width: cellSize,
              height: cellSize,
              transformStyle: 'preserve-3d',
              transform: `translateZ(${piece.height * gap}px)`,
            }}
          >
            <div
              data-face="front"
              className="border border-black/15"
              style={{
                ...face,
                backgroundColor: palette[piece.up],
                backgroundImage: frontShade,
              }}
            />
            <div
              data-face="back"
              className="border border-black/15"
              style={{
                ...face,
                transform: 'rotateY(180deg)',
                backgroundColor: palette[piece.down],
                backgroundImage: backShade,
              }}
            />
          </div>
        ))}
        {strips.map((strip) => (
          <div
            key={strip.key}
            data-bend
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              ...strip.style,
              backgroundColor: palette[strip.color],
              backgroundImage: shade(facingOf(strip.normal, rx, ry)),
            }}
          />
        ))}
      </div>
    </div>
  );
};
