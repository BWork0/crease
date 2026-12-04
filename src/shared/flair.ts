/**
 * Streak flair: a badge next to the player's name in the subreddit at 3, 7
 * and 30-day streaks. Pure helpers, shared by server and client.
 * No runtime imports (Node's test runner loads this file directly).
 */

export type FlairTier = {
  days: number;
  text: string;
  backgroundColor: `#${string}`;
  textColor: 'light' | 'dark';
};

/** Lowest first. */
export const FLAIR_TIERS: readonly FlairTier[] = [
  { days: 3, text: 'Crease 🔥3', backgroundColor: '#f4ead9', textColor: 'dark' },
  { days: 7, text: 'Crease 🔥7', backgroundColor: '#d93900', textColor: 'light' },
  { days: 30, text: 'Crease 🔥30', backgroundColor: '#23423a', textColor: 'light' },
];

/** The highest tier a streak of `days` has reached, if any. */
export const tierFor = (days: number): FlairTier | null =>
  [...FLAIR_TIERS].reverse().find((tier) => days >= tier.days) ?? null;

/** The next tier to aim for, and how many more days it takes. */
export const nextTier = (days: number): { tier: FlairTier; daysLeft: number } | null => {
  const tier = FLAIR_TIERS.find((t) => t.days > days);
  return tier ? { tier, daysLeft: tier.days - days } : null;
};

/** True for flair this app set, so it may be upgraded; anything else is the player's own. */
export const isStreakFlair = (text: string): boolean =>
  FLAIR_TIERS.some((tier) => tier.text === text);
