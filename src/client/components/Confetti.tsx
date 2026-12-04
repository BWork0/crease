import type { CSSProperties } from 'react';

type ConfettiProps = {
  /** Colors for the paper bits (the puzzle's palette). */
  colors: readonly string[];
  pieces?: number;
};

const GOLDEN_ANGLE = 137.508;

/**
 * A one-shot burst of little paper bits from the center of its parent, which
 * must be positioned. Deterministic spread (golden angle), so rendering stays
 * pure. Under prefers-reduced-motion the animation is 1ms, so it just vanishes.
 */
export const Confetti = ({ colors, pieces = 30 }: ConfettiProps) => (
  <div
    className="absolute inset-0 pointer-events-none overflow-visible z-30"
    aria-hidden="true"
  >
    {Array.from({ length: pieces }, (_, i) => {
      const angle = ((i * GOLDEN_ANGLE) % 360) * (Math.PI / 180);
      const distance = 110 + ((i * 47) % 90);
      const style: CSSProperties & Record<'--x' | '--y' | '--r', string> = {
        width: i % 3 === 0 ? 8 : 6,
        height: i % 3 === 0 ? 12 : 9,
        background: colors[i % colors.length] ?? '#ffd166',
        animation: `confetti-burst ${900 + ((i * 53) % 400)}ms cubic-bezier(.15,.7,.3,1) forwards`,
        '--x': `${Math.round(Math.cos(angle) * distance)}px`,
        '--y': `${Math.round(Math.sin(angle) * distance)}px`,
        '--r': `${((i * 97) % 540) - 270}deg`,
      };
      return (
        <span
          key={i}
          className="absolute left-1/2 top-1/2 rounded-[1px] shadow-sm"
          style={style}
        />
      );
    })}
  </div>
);
