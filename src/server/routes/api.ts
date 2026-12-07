import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { isT3 } from '@devvit/web/shared';
import type {
  ChallengeResponse,
  ErrorResponse,
  HintResponse,
  InitResponse,
  OnboardingStep,
  ShareResponse,
  SoundResponse,
  SubmitResponse,
} from '../../shared/api';
import {
  CHALLENGE_MAX_FOLDS,
  checkChallenge,
  dayKeyOf,
  isDayKey,
  matchesPattern,
  parseFold,
  replay,
  type Fold,
  type Puzzle,
} from '../../shared/fold';
import { paperOf, paperSheet, parsePaper, samePaper } from '../../shared/paper';
import { shareText } from '../../shared/share';
import {
  challengeInfo,
  challengeResultsKey,
  challengesLeft,
  createChallenge,
  getBonus,
  getChallenge,
  type ChallengeRecord,
} from '../core/challenge';
import { awardStreakFlair } from '../core/flair';
import { getPuzzle } from '../core/puzzle';
import { ensureResultsThread, forgetThread, threadIsGone } from '../core/thread';
import {
  addHint,
  claimShare,
  confirmShare,
  countPlayers,
  getResult,
  getHints,
  getMuted,
  getOnboarding,
  getStats,
  getStreak,
  hasShared,
  markOnboarding,
  setMuted,
  recordSolve,
} from '../core/results';

export const api = new Hono();

const MAX_FOLDS = 20;

const fail = (c: Context, status: 400 | 401 | 404 | 409 | 429, message: string) =>
  c.json<ErrorResponse>({ status: 'error', message }, status);

/** The puzzle day belongs to the post; posts without one show today's. */
const postDayKey = (): string => {
  const dayKey: unknown = context.postData?.dayKey;
  return isDayKey(dayKey) ? dayKey : dayKeyOf(new Date());
};

/**
 * The current post's puzzle: a daily one (`key` = its day) or a player-made
 * challenge (`key` = "challenge:{id}"). Results, hints and shares are
 * stored under `key`; only a daily key can equal today, so only daily
 * solves extend streaks.
 */
type PostPuzzle = { key: string; puzzle: Puzzle; challenge: ChallengeRecord | null };

const loadPostPuzzle = async (): Promise<PostPuzzle | { missing: string }> => {
  const challengeId: unknown = context.postData?.challengeId;
  if (typeof challengeId === 'string') {
    const challenge = await getChallenge(challengeId);
    if (!challenge) return { missing: 'This challenge is gone' };
    return { key: challengeResultsKey(challenge.id), puzzle: challenge.puzzle, challenge };
  }
  const dayKey = postDayKey();
  if (dayKey > dayKeyOf(new Date())) return { missing: 'This puzzle is not out yet' };
  return { key: dayKey, puzzle: await getPuzzle(dayKey), challenge: null };
};

const readFolds = (raw: unknown, max: number): Fold[] | null => {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const folds: Fold[] = [];
  for (const item of raw) {
    const fold = parseFold(item);
    if (!fold) return null;
    folds.push(fold);
  }
  return folds;
};

const bodyField = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body ? Reflect.get(body, name) : null;

api.get('/init', async (c) => {
  const today = dayKeyOf(new Date());
  const [post, username] = await Promise.all([loadPostPuzzle(), reddit.getCurrentUsername()]);
  if ('missing' in post) return fail(c, 404, post.missing);
  const { key, puzzle, challenge } = post;

  const result = username ? await getResult(key, username) : null;
  const [streak, stats, shared, players, bonus, left, info] = await Promise.all([
    username
      ? getStreak(username, today)
      : { current: 0, best: 0, lastDay: null },
    result ? getStats(key, result.folds) : null,
    username && result ? hasShared(key, username) : false,
    countPlayers(key),
    challenge ? null : getBonus(key),
    username ? challengesLeft(today, username) : 0,
    challenge ? challengeInfo(challenge) : null,
  ]);
  const [onboarding, hints, muted] = username
    ? await Promise.all([getOnboarding(username, streak), getHints(key, username), getMuted(username)])
    : [{ tutorial: false, coached: false }, 0, false];

  return c.json<InitResponse>({
    type: 'init',
    key,
    puzzle,
    challenge: info,
    bonus,
    challengesLeft: left,
    username: username ?? null,
    isToday: key === today,
    result,
    streak,
    stats,
    shared,
    players,
    onboarding,
    hints,
    muted,
  });
});

api.post('/submit', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to save your result');

  const body: unknown = await c.req.json().catch(() => null);
  const post = await loadPostPuzzle();
  if ('missing' in post) return fail(c, 404, post.missing);
  const { key, puzzle } = post;
  if (bodyField(body, 'key') !== key) return fail(c, 409, 'Puzzle changed, reload');
  const folds = readFolds(bodyField(body, 'folds'), MAX_FOLDS);
  if (!folds) return fail(c, 400, 'Invalid folds');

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
  const hints = await getHints(key, username);
  const outcome = await recordSolve({
    key,
    today,
    username,
    folds: folds.length,
    par: puzzle.par,
    hints,
  });
  // Only a solve that extends today's streak can earn a new flair tier.
  const newFlair =
    outcome.streak.lastDay === today && key === today
      ? await awardStreakFlair(username, outcome.streak.current)
      : null;
  return c.json<SubmitResponse>({ type: 'submit', ...outcome, newFlair });
});

/** A hint was revealed: count it for this post's day. */
api.post('/hint', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to count hints');
  const post = await loadPostPuzzle();
  if ('missing' in post) return fail(c, 404, post.missing);
  const hints = await addHint(post.key, username);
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

/** The mute button: sound effects off/on for this account. */
api.post('/sound', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to remember this');
  const body: unknown = await c.req.json().catch(() => null);
  const raw: unknown = typeof body === 'object' && body ? Reflect.get(body, 'muted') : null;
  if (typeof raw !== 'boolean') return fail(c, 400, 'muted must be true or false');
  await setMuted(username, raw);
  return c.json<SoundResponse>({ type: 'sound', muted: raw });
});

api.post('/share', async (c) => {
  const username = await reddit.getCurrentUsername();
  const { postId } = context;
  if (!username) return fail(c, 401, 'Log in to share');
  if (!isT3(postId)) return fail(c, 400, 'Open the puzzle post to share');

  const post = await loadPostPuzzle();
  if ('missing' in post) return fail(c, 404, post.missing);
  const { key, puzzle, challenge } = post;
  const result = await getResult(key, username);
  if (!result) return fail(c, 400, 'Solve the puzzle first');
  if (!(await claimShare(key, username))) {
    return fail(c, 409, 'Already shared');
  }

  const streak = await getStreak(username, dayKeyOf(new Date()));
  const text = shareText({
    number: puzzle.number,
    ...(challenge ? { title: `u/${challenge.author}’s Crease challenge` } : {}),
    folds: result.folds,
    par: result.par,
    streak: streak.current,
    hints: result.hints,
    target: puzzle.target,
    palette: puzzle.palette,
  });
  // A reply to the post's pinned results comment, from the player's own
  // account only: never posted by the app on their behalf (Devvit rules).
  const reply = async () => {
    const thread = await ensureResultsThread(key, postId);
    try {
      return await reddit.submitComment({ id: thread, text, runAs: 'USER' });
    } catch (error) {
      // A mod may have removed the results comment: post a new one, once.
      if (!(await threadIsGone(thread))) throw error;
      await forgetThread(thread);
      return reddit.submitComment({ id: await ensureResultsThread(key, postId), text, runAs: 'USER' });
    }
  };
  try {
    const comment = await reply();
    await confirmShare(key, username, comment.id);
    return c.json<ShareResponse>({ type: 'share', commentId: comment.id });
  } catch (error) {
    await confirmShare(key, username, null);
    console.error('Share failed', error);
    return fail(c, 400, 'Could not post your comment');
  }
});

/** Post the player's folds of this post's sheet as a new challenge. */
api.post('/challenge', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return fail(c, 401, 'Log in to post a challenge');
  const body: unknown = await c.req.json().catch(() => null);
  const folds = readFolds(bodyField(body, 'folds'), CHALLENGE_MAX_FOLDS);
  if (!folds) return fail(c, 400, `Fold 2 to ${CHALLENGE_MAX_FOLDS} times`);
  const paper = parsePaper(bodyField(body, 'paper'));
  if (!paper) return fail(c, 400, 'Invalid paper');

  const post = await loadPostPuzzle();
  if ('missing' in post) return fail(c, 404, post.missing);
  const { puzzle } = post;
  // On the same paper, the day's goal and this post's goal are taken.
  const daily = await getPuzzle(puzzle.dayKey);
  const taken = [daily, puzzle]
    .filter((p) => {
      const own = paperOf(p.start, p.palette);
      return own !== null && samePaper(own, paper);
    })
    .map((p) => p.target);
  const check = checkChallenge(paperSheet(paper).start, folds, taken);
  if (!check.ok) return fail(c, 400, check.reason);

  const outcome = await createChallenge({
    username,
    today: dayKeyOf(new Date()),
    source: puzzle,
    paper,
    folds,
    target: check.target,
    par: check.par,
  });
  if (!outcome.ok) return fail(c, outcome.status, outcome.message);
  const { record } = outcome;
  return c.json<ChallengeResponse>({
    type: 'challenge',
    id: record.id,
    url: record.url ?? '',
    par: record.puzzle.par,
    challengesLeft: outcome.challengesLeft,
  });
});
