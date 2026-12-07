import type { CSSProperties } from 'react';

/** A paper button's tilt in degrees (`--tilt`, see `.paper-btn` in index.css). */
export const tilt = (deg: number, extra: CSSProperties = {}): CSSProperties & Record<'--tilt', string> => ({
  ...extra,
  '--tilt': `${deg}deg`,
});

/** Where an `.index-card` draws its red line (just under its title). */
export const cardLine = (at: string): CSSProperties & Record<'--card-line', string> => ({ '--card-line': at });
