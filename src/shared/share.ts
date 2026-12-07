/**
 * The text a player posts with "Share result": score, the day's goal as
 * emoji squares (it is on screen for everyone, so no spoiler) and the streak.
 * Keep this file free of runtime imports (Node's test runner loads it).
 */
import type { Pattern } from './fold';

/** Emoji squares and the color each one renders as (roughly). */
const SQUARES: readonly { emoji: string; rgb: readonly [number, number, number] }[] = [
  { emoji: '⬜', rgb: [240, 236, 228] },
  { emoji: '🟫', rgb: [160, 110, 70] },
  { emoji: '🟥', rgb: [220, 50, 50] },
  { emoji: '🟧', rgb: [240, 140, 40] },
  { emoji: '🟨', rgb: [245, 200, 50] },
  { emoji: '🟩', rgb: [60, 160, 70] },
  { emoji: '🟦', rgb: [40, 120, 210] },
  { emoji: '🟪', rgb: [140, 80, 190] },
  { emoji: '⬛', rgb: [30, 30, 30] },
];

const parseHex = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The generator's palette colors, matched by eye (see PALETTES in fold.ts). */
const KNOWN: Record<string, string> = {
  '#f4ead9': '⬜', // cream back
  '#d2b48c': '🟫', // kraft back
  '#b9c4cc': '⬛', // grey back: no grey square; dark keeps it apart from cream
  '#e4572e': '🟥',
  '#2e86ab': '🟦',
  '#3a7d44': '🟩',
  '#f3a712': '🟨',
  '#6c4ab6': '🟪',
  '#ef767a': '🟥', // pink
  '#d1495b': '🟥', // crimson
  '#1d6f72': '🟦', // teal
};

/** The emoji square for a palette entry: by table, else closest in color. */
export const emojiSquare = (hex: string): string => {
  const known = KNOWN[hex.toLowerCase()];
  if (known) return known;
  const [r, g, b] = parseHex(hex);
  let best = SQUARES[0];
  let bestDist = Infinity;
  for (const square of SQUARES) {
    const [sr, sg, sb] = square.rgb;
    // Weighted RGB distance; good enough to tell paper from ink.
    const dist = 2 * (r - sr) ** 2 + 4 * (g - sg) ** 2 + 3 * (b - sb) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = square;
    }
  }
  return best?.emoji ?? '⬜';
};

/**
 * A pattern as rows of emoji squares. If two palette colors map to the same
 * square (e.g. two blues), the later ones take the next free square so the
 * picture keeps its shapes.
 */
export const patternEmoji = (pattern: Pattern, palette: readonly string[]): string[] => {
  const used = new Set<string>();
  const byColor = new Map<number, string>();
  for (const color of [...new Set(pattern.colors)].sort((a, b) => a - b)) {
    let emoji = emojiSquare(palette[color] ?? '#ffffff');
    if (used.has(emoji)) emoji = SQUARES.find((s) => !used.has(s.emoji))?.emoji ?? emoji;
    used.add(emoji);
    byColor.set(color, emoji);
  }
  const rows: string[] = [];
  for (let y = 0; y < pattern.h; y++) {
    const row = pattern.colors.slice(y * pattern.w, (y + 1) * pattern.w);
    rows.push(row.map((c) => byColor.get(c) ?? '⬜').join(''));
  }
  return rows;
};

export type ShareInput = {
  number: number;
  /** Replaces "Crease #N" (e.g. for a player-made challenge). */
  title?: string;
  folds: number;
  par: number;
  streak: number;
  /** Hints used; null when unknown (older results), then nothing is said. */
  hints: number | null;
  target: Pattern;
  palette: readonly string[];
};

/** "🧠 no hints", "💡 1 hint", "💡 3 hints". */
export const hintsLabel = (hints: number): string =>
  hints === 0 ? '🧠 no hints' : `💡 ${hints} ${hints === 1 ? 'hint' : 'hints'}`;

/** Reddit markdown. Grid rows end in two spaces, a hard line break. */
export const shareText = ({ number, title, folds, par, streak, hints, target, palette }: ShareInput): string => {
  const overPar = folds - par;
  const score = overPar <= 0 ? '⛳ par!' : `+${overPar} over par`;
  const help = hints === null ? '' : ` · ${hintsLabel(hints)}`;
  const parts = [
    `**${title ?? `Crease #${number}`}** 📄 ${folds} folds (${score})${help}`,
    patternEmoji(target, palette).join('  \n'),
  ];
  if (streak > 1) parts.push(`🔥 ${streak}-day streak`);
  return parts.join('\n\n');
};

/** Share text as plain lines, for the "you are about to post this" preview. */
export const sharePreview = (text: string): string =>
  text.replaceAll('**', '').replaceAll('  \n', '\n').replace(/\n{2,}/g, '\n');

/** A challenge post's title (the maker sees it before posting). */
export const challengeTitle = (par: number): string => `Crease challenge · par ${par}: can you fold this?`;

export type ThreadBonus = { author: string; par: number; url: string };

/**
 * The app's pinned comment on every puzzle post. Shared results are replies
 * to it (Devvit rules: generic score comments reply to a sticky comment).
 * On a daily post it also announces the bonus puzzle, once one is picked.
 */
export const resultsThreadText = (bonus: ThreadBonus | null): string => {
  const results =
    '📋 **Results:** solved it? Tap **Share result** in the game to reply here with your score. ' +
    'Replies are posted from your own account.';
  if (!bonus) return results;
  return [
    `⭐ **Bonus puzzle:** u/${bonus.author}’s challenge, par ${bonus.par}. [Fold it here](${bonus.url}).`,
    'Make your own from the result screen: the top-voted challenge becomes a bonus puzzle.',
    results,
  ].join('\n\n');
};
