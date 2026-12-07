import type { Fold, Pattern, Puzzle } from './fold';
import type { Paper } from './paper';

export type PlayerResult = {
  folds: number;
  par: number;
  solvedAt: number;
  /** Hints used before the solve; null for results saved before hints existed. */
  hints: number | null;
};

/** First-visit steps remembered per Reddit account (device storage is not kept reliably inside Reddit). */
export type OnboardingStep = 'tutorial' | 'coached';

/** POST /api/sound: the mute button. */
export type SoundRequest = { muted: boolean };
export type SoundResponse = { type: 'sound'; muted: boolean };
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

/** A player-made puzzle's post: who made it and whether it was a daily bonus. */
export type ChallengeInfo = {
  id: string;
  author: string;
  /** Day it was the bonus puzzle (YYYY-MM-DD), else null. */
  featuredOn: string | null;
};

/** The day's bonus: the top-voted recent challenge, linked from the daily post. */
export type BonusInfo = {
  id: string;
  author: string;
  par: number;
  target: Pattern;
  palette: string[];
  /** The challenge post. */
  url: string;
};

/** Challenges one player may post per UTC day. */
export const MAX_CHALLENGES_PER_DAY = 3;

export type InitResponse = {
  type: 'init';
  /**
   * What results, hints and shares are stored under: the day ("2026-12-06")
   * for a daily post, "challenge:{id}" for a player-made one.
   */
  key: string;
  puzzle: Puzzle;
  /** Set on a player-made puzzle's post. */
  challenge: ChallengeInfo | null;
  /** On a daily post: that day's bonus challenge, if one was picked. */
  bonus: BonusInfo | null;
  /** Challenges this player can still post today (0 when logged out). */
  challengesLeft: number;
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
  /** The player turned sound effects off (remembered per account). */
  muted: boolean;
};

export type SubmitRequest = {
  /** `InitResponse.key`. */
  key: string;
  folds: Fold[];
};

/** Post a new challenge: the player's paper (see shared/paper.ts) and folds of it. */
export type ChallengeRequest = {
  paper: Paper;
  folds: Fold[];
};

export type ChallengeResponse = {
  type: 'challenge';
  id: string;
  /** The new post. */
  url: string;
  par: number;
  /** Challenges the player can still post today. */
  challengesLeft: number;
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
