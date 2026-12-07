import { redis } from '@devvit/web/server';
import type { Onboarding, OnboardingStep, PlayerResult, Stats, Streak } from '../../shared/api';
import { addDays } from '../../shared/fold';

/** Hash per day: username -> PlayerResult JSON. First solve counts. */
const resultsKey = (dayKey: string) => `crease:results:${dayKey}`;
/** Hash per day: fold count -> number of players. */
const histogramKey = (dayKey: string) => `crease:hist:${dayKey}`;
/** Hash per user: current, best, lastDay. */
const streakKey = (username: string) => `crease:streak:${username}`;
/** Hash per day: username -> commentId, so each player shares once. */
const sharesKey = (dayKey: string) => `crease:shared:${dayKey}`;
/** Hash per day: username -> hints revealed before solving. */
const hintsKey = (dayKey: string) => `crease:hints:${dayKey}`;
/** Hash per user: tutorial / coached -> '1' once done. */
const seenKey = (username: string) => `crease:seen:${username}`;

/**
 * Player data is deleted 30 days after it was last written (Devvit rules
 * recommend deleting stored user data within 30 days; there is no
 * account-deleted trigger). A key is renewed on every write, so an active
 * player's streak lives on; per-puzzle hashes go 30 days after the puzzle's
 * last solve, hint or share.
 */
export const USER_DATA_TTL_S = 30 * 86_400;
const renew = (key: string) => redis.expire(key, USER_DATA_TTL_S);

/** Delete everything stored for a puzzle (its post is gone). */
export const deletePuzzleData = async (key: string): Promise<void> => {
  await redis.del(resultsKey(key), histogramKey(key), sharesKey(key), hintsKey(key));
};

/** Hints this player revealed on this day's puzzle. */
export const getHints = async (dayKey: string, username: string): Promise<number> =>
  Number((await redis.hGet(hintsKey(dayKey), username)) ?? 0) || 0;

/** One more hint, unless the day is already solved (practice hints don't count). */
export const addHint = async (dayKey: string, username: string): Promise<number> => {
  if (await getResult(dayKey, username)) return getHints(dayKey, username);
  const hints = await redis.hIncrBy(hintsKey(dayKey), username, 1);
  await renew(hintsKey(dayKey));
  return hints;
};

/** Which first-visit steps to skip. Anyone who has solved before is not new. */
export const getOnboarding = async (username: string, streak: Streak): Promise<Onboarding> => {
  const seen = await redis.hGetAll(seenKey(username));
  const returning = streak.best > 0;
  return { tutorial: returning || seen.tutorial === '1', coached: returning || seen.coached === '1' };
};

/** Sound effects turned off (the mute button). Kept with the onboarding flags. */
export const getMuted = async (username: string): Promise<boolean> =>
  (await redis.hGet(seenKey(username), 'muted')) === '1';

export const setMuted = async (username: string, muted: boolean): Promise<void> => {
  if (muted) await redis.hSet(seenKey(username), { muted: '1' });
  else await redis.hDel(seenKey(username), ['muted']);
  await renew(seenKey(username));
};

export const markOnboarding = async (username: string, step: OnboardingStep): Promise<void> => {
  await redis.hSet(seenKey(username), { [step]: '1' });
  await renew(seenKey(username));
};

export const getResult = async (
  dayKey: string,
  username: string
): Promise<PlayerResult | null> => {
  const raw = await redis.hGet(resultsKey(dayKey), username);
  if (!raw) return null;
  const parsed: PlayerResult = JSON.parse(raw);
  // Results saved before hints existed have no count.
  return { ...parsed, hints: typeof parsed.hints === 'number' ? parsed.hints : null };
};

/** Number of players who solved the day's puzzle. */
export const countPlayers = async (dayKey: string): Promise<number> => {
  const histogram = await redis.hGetAll(histogramKey(dayKey));
  return Object.values(histogram).reduce((sum, count) => sum + Number(count), 0);
};

export const getStats = async (
  dayKey: string,
  myFolds: number
): Promise<Stats> => {
  const histogram = await redis.hGetAll(histogramKey(dayKey));
  let players = 0;
  let worse = 0;
  for (const [folds, count] of Object.entries(histogram)) {
    const n = Number(count);
    players += n;
    if (Number(folds) > myFolds) worse += n;
  }
  const others = players - 1;
  return {
    players,
    histogram: Object.fromEntries(
      Object.entries(histogram).map(([k, v]) => [k, Number(v)])
    ),
    betterThan: others > 0 ? Math.round((worse / others) * 100) : 100,
  };
};

const EMPTY_STREAK: Streak = { current: 0, best: 0, lastDay: null };

const readStreak = async (username: string): Promise<Streak> => {
  const raw = await redis.hGetAll(streakKey(username));
  if (!raw.lastDay) return EMPTY_STREAK;
  return {
    current: Number(raw.current ?? 0),
    best: Number(raw.best ?? 0),
    lastDay: raw.lastDay,
  };
};

/** The streak as of `today`: it is broken once a whole day is missed. */
export const getStreak = async (
  username: string,
  today: string
): Promise<Streak> => {
  const streak = await readStreak(username);
  const alive =
    streak.lastDay === today || streak.lastDay === addDays(today, -1);
  return alive ? streak : { ...streak, current: 0 };
};

const extendStreak = async (
  username: string,
  dayKey: string
): Promise<Streak> => {
  const streak = await readStreak(username);
  if (streak.lastDay === dayKey) return streak;
  const current =
    streak.lastDay === addDays(dayKey, -1) ? streak.current + 1 : 1;
  const next: Streak = {
    current,
    best: Math.max(streak.best, current),
    lastDay: dayKey,
  };
  await redis.hSet(streakKey(username), {
    current: String(next.current),
    best: String(next.best),
    lastDay: dayKey,
  });
  await renew(streakKey(username));
  return next;
};

export type RecordOutcome = {
  result: PlayerResult;
  streak: Streak;
  stats: Stats;
};

/**
 * Store a verified solve. Only a player's first solve of a puzzle counts;
 * only solving a daily puzzle on its own day extends the streak.
 */
export const recordSolve = async (opts: {
  /** The puzzle's results key: its day, or "challenge:{id}" (never extends a streak). */
  key: string;
  today: string;
  username: string;
  folds: number;
  par: number;
  hints: number | null;
}): Promise<RecordOutcome> => {
  const { key: dayKey, today, username, folds, par, hints } = opts;
  const fresh: PlayerResult = { folds, par, solvedAt: Date.now(), hints };
  const isFirst = await redis.hSetNX(
    resultsKey(dayKey),
    username,
    JSON.stringify(fresh)
  );

  let result = fresh;
  if (isFirst) {
    await redis.hIncrBy(histogramKey(dayKey), String(folds), 1);
    // The fold counts go with the results, so a replay after they expire
    // is not counted twice.
    await renew(resultsKey(dayKey));
    await renew(histogramKey(dayKey));
  } else {
    result = (await getResult(dayKey, username)) ?? fresh;
  }

  const streak =
    isFirst && dayKey === today
      ? await extendStreak(username, dayKey)
      : await getStreak(username, today);

  return { result, streak, stats: await getStats(dayKey, result.folds) };
};

export const hasShared = async (
  dayKey: string,
  username: string
): Promise<boolean> => Boolean(await redis.hGet(sharesKey(dayKey), username));

/** Reserve the player's one share for the day. False if already shared. */
export const claimShare = async (dayKey: string, username: string): Promise<boolean> => {
  if ((await redis.hSetNX(sharesKey(dayKey), username, 'pending')) !== 1) return false;
  await renew(sharesKey(dayKey));
  return true;
};

export const confirmShare = async (
  dayKey: string,
  username: string,
  commentId: string | null
): Promise<void> => {
  if (commentId) {
    await redis.hSet(sharesKey(dayKey), { [username]: commentId });
  } else {
    await redis.hDel(sharesKey(dayKey), [username]);
  }
};
