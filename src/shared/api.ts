import type { Fold, Puzzle } from './fold';

export type PlayerResult = {
  folds: number;
  par: number;
  solvedAt: number;
  /** Hints used before the solve; null for results saved before hints existed. */
  hints: number | null;
};

/** First-visit steps remembered per Reddit account (device storage is not kept reliably inside Reddit). */
export type OnboardingStep = 'tutorial' | 'coached';
export type Onboarding = { tutorial: boolean; coached: boolean };

export type HintResponse = { type: 'hint'; hints: number };

export type Streak = {
  current: number;
  best: number;
  lastDay: string | null;
};

/** How many players solved today's puzzle in N folds. Only sent after solving. */
export type Stats = {
  players: number;
  histogram: Record<string, number>;
  /** Percent of other solvers who used more folds than you (0-100). */
  betterThan: number;
};

export type InitResponse = {
  type: 'init';
  puzzle: Puzzle;
  username: string | null;
  isToday: boolean;
  result: PlayerResult | null;
  streak: Streak;
  stats: Stats | null;
  /** Whether the player already posted their result comment for this day. */
  shared: boolean;
  /** How many players have solved this day's puzzle (for the feed card). */
  players: number;
  /** Tutorial offered / first-fold hand shown already (always true for returning players). */
  onboarding: Onboarding;
  /** Hints this player used on this day so far (counted on the server). */
  hints: number;
};

export type SubmitRequest = {
  dayKey: string;
  folds: Fold[];
};

export type SubmitResponse = {
  type: 'submit';
  result: PlayerResult;
  streak: Streak;
  stats: Stats;
  /** Streak flair text set by this solve (a new tier), else null. */
  newFlair: string | null;
};

export type ShareResponse = {
  type: 'share';
  commentId: string;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
