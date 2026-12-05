import type { Fold, Puzzle } from './fold';

export type PlayerResult = {
  folds: number;
  par: number;
  solvedAt: number;
  /** Hints used before the solve; null for results saved before hints existed. */
  hints: number | null;
};

/** Most hints a submit may report (anything else is stored as unknown). */
export const MAX_HINTS = 99;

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
