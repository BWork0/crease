import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  HintResponse,
  InitResponse,
  OnboardingStep,
  ShareResponse,
  SubmitResponse,
} from '../../shared/api';
import {
  dayKeyOf,
  isDayKey,
  matchesPattern,
  parseFold,
  replay,
  type Fold,
} from '../../shared/fold';
import { shareText } from '../../shared/share';
import { awardStreakFlair } from '../core/flair';
import { getPuzzle } from '../core/puzzle';
import {
  addHint,
  claimShare,
  confirmShare,
  countPlayers,
  getResult,
  getHints,
  getOnboarding,
  getStats,
  getStreak,
  hasShared,
  markOnboarding,
  recordSolve,
} from '../core/results';

export const api = new Hono();

const MAX_FOLDS = 20;

const fail = (c: Context, status: 400 | 401 | 404 | 409, message: string) =>
  c.json<ErrorResponse>({ status: 'error', message }, status);

/** The puzzle day belongs to the post; posts without one show today's. */
const postDayKey = (): string => {
  const dayKey: unknown = context.postData?.dayKey;
  return isDayKey(dayKey) ? dayKey : dayKeyOf(new Date());
};

api.get('/init', async (c) => {
  const today = dayKeyOf(new Date());
  const dayKey = postDayKey();
  if (dayKey > today) return fail(c, 404, 'This puzzle is not out yet');

  const [puzzle, username] = await Promise.all([
    getPuzzle(dayKey),
    reddit.getCurrentUsername(),
  ]);
  const result = username ? await getResult(dayKey, username) : null;
  const [streak, stats, shared, players] = await Promise.all([
    username
      ? getStreak(username, today)
      : { current: 0, best: 0, lastDay: null },
    result ? getStats(dayKey, result.folds) : null,
    username && result ? hasShared(dayKey, username) : false,
    countPlayers(dayKey),
  ]);
  const [onboarding, hints] = username
    ? await Promise.all([getOnboarding(username, streak), getHints(dayKey, username)])
    : [{ tutorial: false, coached: false }, 0];

  return c.json<InitResponse>({
    type: 'init',
    puzzle,
    username: username ?? null,
    isToday: dayKey === today,
    result,
    streak,
    stats,
    shared,
    players,
    onboarding,
    hints,
  });
});

api.post('/submit', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to save your result');

  const body: unknown = await c.req.json().catch(() => null);
  const dayKey: unknown =
    typeof body === 'object' && body ? Reflect.get(body, 'dayKey') : null;
  const rawFolds: unknown =
    typeof body === 'object' && body ? Reflect.get(body, 'folds') : null;

  const postDay = postDayKey();
  if (dayKey !== postDay) return fail(c, 409, 'Puzzle changed, reload');
  if (!Array.isArray(rawFolds) || rawFolds.length > MAX_FOLDS) {
    return fail(c, 400, 'Invalid folds');
  }
  const folds: Fold[] = [];
  for (const raw of rawFolds) {
    const fold = parseFold(raw);
    if (!fold) return fail(c, 400, 'Invalid fold');
    folds.push(fold);
  }

  const puzzle = await getPuzzle(postDay);
  const solved = (() => {
    try {
      return matchesPattern(replay(puzzle.start, folds), puzzle.target);
    } catch {
      return null;
    }
  })();
  if (solved === null) return fail(c, 400, 'Illegal fold');
  if (!solved) return fail(c, 400, 'That does not match the target');

  const today = dayKeyOf(new Date());
  // Hints are counted here as they are revealed (/api/hint), not taken from the client.
  const hints = await getHints(postDay, username);
  const outcome = await recordSolve({
    dayKey: postDay,
    today,
    username,
    folds: folds.length,
    par: puzzle.par,
    hints,
  });
  // Only a solve that extends today's streak can earn a new flair tier.
  const newFlair =
    outcome.streak.lastDay === today && postDay === today
      ? await awardStreakFlair(username, outcome.streak.current)
      : null;
  return c.json<SubmitResponse>({ type: 'submit', ...outcome, newFlair });
});

/** A hint was revealed: count it for this post's day. */
api.post('/hint', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to count hints');
  const hints = await addHint(postDayKey(), username);
  return c.json<HintResponse>({ type: 'hint', hints });
});

/** The player skipped/finished the tutorial, or made a first fold. */
api.post('/onboarding', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to remember this');
  const body: unknown = await c.req.json().catch(() => null);
  const raw: unknown = typeof body === 'object' && body ? Reflect.get(body, 'step') : null;
  const step: OnboardingStep | null = raw === 'tutorial' || raw === 'coached' ? raw : null;
  if (!step) return fail(c, 400, 'Unknown step');
  await markOnboarding(username, step);
  return c.json({ type: 'onboarding', step });
});

api.post('/share', async (c) => {
  const username = await reddit.getCurrentUsername();
  const { postId } = context;
  if (!username || !postId) return fail(c, 401, 'Log in to share');

  const dayKey = postDayKey();
  const result = await getResult(dayKey, username);
  if (!result) return fail(c, 400, 'Solve the puzzle first');
  if (!(await claimShare(dayKey, username))) {
    return fail(c, 409, 'Already shared today');
  }

  const puzzle = await getPuzzle(dayKey);
  const streak = await getStreak(username, dayKeyOf(new Date()));
  const text = shareText({
    number: puzzle.number,
    folds: result.folds,
    par: result.par,
    streak: streak.current,
    hints: result.hints,
    target: puzzle.target,
    palette: puzzle.palette,
  });
  try {
    const comment = await reddit
      .submitComment({ id: postId, text, runAs: 'USER' })
      .catch(async (error: unknown) => {
        // Posting as the player can be unavailable (e.g. before app review);
        // post as the app, naming the player, rather than failing the share.
        console.warn(`Share as user failed, posting as app: ${String(error)}`);
        return reddit.submitComment({ id: postId, text: `u/${username}: ${text}`, runAs: 'APP' });
      });
    await confirmShare(dayKey, username, comment.id);
    return c.json<ShareResponse>({ type: 'share', commentId: comment.id });
  } catch (error) {
    await confirmShare(dayKey, username, null);
    console.error('Share failed', error);
    return fail(c, 400, 'Could not post your comment');
  }
});
