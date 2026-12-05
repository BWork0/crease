import { context, reddit, redis } from '@devvit/web/server';
import { isT3 } from '@devvit/web/shared';
import { MAX_CHALLENGES_PER_DAY, type BonusInfo, type ChallengeInfo } from '../../shared/api';
import { puzzleNumber, type Fold, type Pattern, type Puzzle } from '../../shared/fold';
import { paperKey, paperSheet, type Paper } from '../../shared/paper';
import { getDailyPostId } from './post';

/**
 * Player-made puzzles ("challenges"). A player designs a sheet (colors,
 * patterns, painted squares) and folds it into a new goal; the server checks it, works out par and posts it. Each day the
 * top-voted recent challenge becomes the bonus puzzle, linked from the
 * daily post.
 */
export type ChallengeRecord = {
  id: string;
  author: string;
  subreddit: string;
  createdAt: number;
  /** The sheet, palette, goal and par. `dayKey`/`number` are the post it was made on. */
  puzzle: Puzzle;
  /** The maker's folds: one way to solve it. Never sent to players. */
  folds: Fold[];
  postId: string | null;
  url: string | null;
};

/** JSON ChallengeRecord. */
const challengeKey = (id: string) => `crease:challenge:${id}`;
/** Sorted set per subreddit: challenge id, scored by creation time (ms). */
const challengesKey = (subreddit: string) => `crease:challenges:${subreddit}`;
/** Hash per UTC day: username -> challenges posted. */
const madeKey = (dayKey: string) => `crease:made:${dayKey}`;
/** Hash per subreddit: paper + goal -> challenge id, so a puzzle is posted once. */
const goalsKey = (subreddit: string) => `crease:goals:${subreddit}`;
/** Hash per subreddit: day -> bonus challenge id, or NONE. */
const bonusKey = (subreddit: string) => `crease:bonus:${subreddit}`;
/** Hash per subreddit: challenge id -> day it was the bonus. */
const featuredKey = (subreddit: string) => `crease:featured:${subreddit}`;

const NONE = 'none';
const PENDING = 'pending';
/** The bonus is picked from challenges posted in the last week. */
const BONUS_WINDOW_MS = 7 * 86_400_000;
/** At most this many recent challenges have their votes looked up. */
const BONUS_CANDIDATES = 40;

/** Results, hints and shares of a challenge are stored under this key. */
export const challengeResultsKey = (id: string) => `challenge:${id}`;

const goalId = (target: Pattern) => `${target.w}x${target.h}:${target.colors.join('')}`;

const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0')}`;

export const getChallenge = async (id: string): Promise<ChallengeRecord | null> => {
  const raw = await redis.get(challengeKey(id));
  if (!raw) return null;
  const parsed: ChallengeRecord = JSON.parse(raw);
  return parsed;
};

const saveChallenge = (record: ChallengeRecord) => redis.set(challengeKey(record.id), JSON.stringify(record));

export const challengeInfo = async (record: ChallengeRecord): Promise<ChallengeInfo> => ({
  id: record.id,
  author: record.author,
  featuredOn: (await redis.hGet(featuredKey(record.subreddit), record.id)) ?? null,
});

export const challengesLeft = async (dayKey: string, username: string): Promise<number> => {
  const made = Number((await redis.hGet(madeKey(dayKey), username)) ?? 0) || 0;
  return Math.max(0, MAX_CHALLENGES_PER_DAY - made);
};

export type CreateOutcome =
  | { ok: true; record: ChallengeRecord; challengesLeft: number }
  | { ok: false; status: 400 | 409 | 429; message: string };

/**
 * Post an already checked challenge (target and par from `checkChallenge`).
 * Posted as the player when Reddit allows it, else as the app naming them.
 */
export const createChallenge = async (opts: {
  username: string;
  today: string;
  /** The post it was made on (day and number). */
  source: Puzzle;
  paper: Paper;
  folds: Fold[];
  target: Pattern;
  par: number;
}): Promise<CreateOutcome> => {
  const { username, today, source, paper, folds, target, par } = opts;
  if ((await challengesLeft(today, username)) <= 0) {
    return { ok: false, status: 429, message: `That’s ${MAX_CHALLENGES_PER_DAY} challenges today: come back tomorrow` };
  }
  const subreddit = context.subredditName;
  const goals = goalsKey(subreddit);
  const goal = `${paperKey(paper)}|${goalId(target)}`;
  if (!(await redis.hSetNX(goals, goal, PENDING))) {
    return { ok: false, status: 409, message: 'Someone already posted this one: try another goal' };
  }

  const { start, palette } = paperSheet(paper);
  const record: ChallengeRecord = {
    id: newId(),
    author: username,
    subreddit,
    createdAt: Date.now(),
    puzzle: { dayKey: source.dayKey, number: source.number, palette, start, target, par },
    folds,
    postId: null,
    url: null,
  };
  try {
    await saveChallenge(record);
    const postData = { challengeId: record.id };
    const about = `Fold the sheet until it matches the goal, in ${par} folds if you can. Made by u/${username} in Crease.`;
    const textFallback = { text: `${about} Open on new Reddit or in the app to play.` };
    const post = await reddit
      .submitCustomPost({
        title: `Crease challenge · par ${par}: can you fold this?`,
        postData,
        textFallback,
        runAs: 'USER',
        userGeneratedContent: { text: about },
      })
      .catch((error: unknown) => {
        // Posting as the player can be unavailable (e.g. before app review).
        console.warn(`Challenge as user failed, posting as app: ${String(error)}`);
        return reddit.submitCustomPost({
          title: `u/${username}’s Crease challenge · par ${par}: can you fold this?`,
          postData,
          textFallback,
        });
      });
    const done: ChallengeRecord = { ...record, postId: post.id, url: `https://www.reddit.com${post.permalink}` };
    await saveChallenge(done);
    await redis.hSet(goals, { [goal]: done.id });
    await redis.zAdd(challengesKey(subreddit), { member: done.id, score: done.createdAt });
    const made = await redis.hIncrBy(madeKey(today), username, 1);
    console.log(`challenge ${done.id} by u/${username}: ${post.id} (par ${par})`);
    return { ok: true, record: done, challengesLeft: Math.max(0, MAX_CHALLENGES_PER_DAY - made) };
  } catch (error) {
    console.error(`challenge by u/${username} failed`, error);
    await redis.del(challengeKey(record.id));
    await redis.hDel(goals, [goal]);
    return { ok: false, status: 400, message: 'Could not post your challenge' };
  }
};

/** The bonus picked for a day, as the daily post shows it. */
export const getBonus = async (dayKey: string): Promise<BonusInfo | null> => {
  const id = await redis.hGet(bonusKey(context.subredditName), dayKey);
  if (!id || id === NONE) return null;
  const record = await getChallenge(id);
  if (!record?.url) return null;
  const { par, target, palette } = record.puzzle;
  return { id, author: record.author, par, target, palette, url: record.url };
};

/** Votes on a challenge's post, or null if it is gone (deleted, removed, spam). */
const postScore = async (record: ChallengeRecord): Promise<number | null> => {
  if (!isT3(record.postId)) return null;
  try {
    const post = await reddit.getPostById(record.postId);
    if (post.removed || post.spam || post.authorName === '[deleted]') return null;
    return post.score;
  } catch {
    return null;
  }
};

/**
 * The top-voted challenge posted in the week before `now` that was never a
 * bonus before (ties: the newer one). Null if there is none.
 */
const topChallenge = async (now: number): Promise<ChallengeRecord | null> => {
  const subreddit = context.subredditName;
  const recent = await redis.zRange(challengesKey(subreddit), now - BONUS_WINDOW_MS, now, { by: 'score' });
  const featured = await redis.hGetAll(featuredKey(subreddit));
  const ids = recent
    .map((entry) => entry.member)
    .filter((id) => !featured[id])
    .slice(-BONUS_CANDIDATES);
  let best: { record: ChallengeRecord; score: number } | null = null;
  for (const id of ids) {
    const record = await getChallenge(id);
    const score = record ? await postScore(record) : null;
    if (!record || score === null || score < 1) continue;
    if (!best || score > best.score || (score === best.score && record.createdAt > best.record.createdAt)) {
      best = { record, score };
    }
  }
  return best?.record ?? null;
};

export type BonusPick = { bonus: ChallengeRecord | null; picked: boolean };

/**
 * Pick the day's bonus puzzle once (cron), or again when a mod asks
 * (`force`). A new pick is announced with a comment on the daily post and
 * on the challenge itself. Comments are a bonus: failures are only logged.
 */
export const featureBonus = async (dayKey: string, force = false): Promise<BonusPick> => {
  const subreddit = context.subredditName;
  const key = bonusKey(subreddit);
  if (!force) {
    const existing = await redis.hGet(key, dayKey);
    if (existing) return { bonus: existing === NONE ? null : await getChallenge(existing), picked: false };
  }
  const bonus = await topChallenge(Date.now());
  if (!bonus) {
    if (!force) await redis.hSetNX(key, dayKey, NONE);
    return { bonus: null, picked: false };
  }
  if (force) {
    await redis.hSet(key, { [dayKey]: bonus.id });
  } else if (!(await redis.hSetNX(key, dayKey, bonus.id))) {
    // Picked by a concurrent call.
    return { bonus: await getChallenge((await redis.hGet(key, dayKey)) ?? ''), picked: false };
  }
  await redis.hSet(featuredKey(subreddit), { [bonus.id]: dayKey });
  console.log(`bonus ${dayKey}: challenge ${bonus.id} by u/${bonus.author}`);
  await announceBonus(dayKey, bonus);
  return { bonus, picked: true };
};

const announceBonus = async (dayKey: string, bonus: ChallengeRecord) => {
  const number = puzzleNumber(dayKey);
  const dailyPostId = await getDailyPostId(dayKey);
  if (isT3(dailyPostId) && bonus.url) {
    try {
      const comment = await reddit.submitComment({
        id: dailyPostId,
        runAs: 'APP',
        text:
          `⭐ **Bonus puzzle:** u/${bonus.author}’s challenge, par ${bonus.puzzle.par}. [Fold it here](${bonus.url}).\n\n` +
          'Make your own from the result screen: the top-voted challenge becomes a bonus puzzle.',
      });
      await comment.distinguish(true).catch(() => undefined);
    } catch (error) {
      console.error(`bonus ${dayKey}: could not comment on the daily post`, error);
    }
  }
  if (isT3(bonus.postId)) {
    await reddit
      .submitComment({
        id: bonus.postId,
        runAs: 'APP',
        text: `⭐ Picked as the bonus puzzle for Crease #${number}: the top-voted challenge this week. Nice fold, u/${bonus.author}!`,
      })
      .catch((error: unknown) => console.error(`bonus ${dayKey}: could not comment on the challenge`, error));
  }
};
