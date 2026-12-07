import { reddit, redis } from '@devvit/web/server';
import { isT1, type T1, type T3 } from '@devvit/web/shared';
import { resultsThreadText, type ThreadBonus } from '../../shared/share';

/**
 * The app's pinned "Results" comment on each puzzle post. Players' shared
 * scores are replies to it, never top-level comments (Devvit rules: generic
 * score comments reply to a sticky comment).
 */

/** Hash: puzzle key (day or "challenge:{id}") -> comment id, or "pending:{ms}". */
const threadsKey = 'crease:threads';
/** Hash: comment id -> puzzle key, to forget a thread whose comment was deleted. */
const threadOfKey = 'crease:thread-of';
const PENDING = 'pending:';
const WAIT_MS = 300;
const WAIT_TRIES = 10;
/** A claim this old was left by a call that died: take it over. */
const STALE_MS = 30_000;

const isStale = (value: string) =>
  value.startsWith(PENDING) && Date.now() - Number(value.slice(PENDING.length)) > STALE_MS;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The puzzle post's results comment, posted (as the app, pinned) the first
 * time it is needed. Safe to call concurrently: one caller posts, the others
 * wait for it.
 */
export const ensureResultsThread = async (key: string, postId: T3, bonus: ThreadBonus | null = null): Promise<T1> => {
  for (let tries = 0; tries <= WAIT_TRIES; tries++) {
    const existing = await redis.hGet(threadsKey, key);
    if (isT1(existing)) return existing;
    if (existing && isStale(existing)) await redis.hDel(threadsKey, [key]);
    if ((!existing || isStale(existing)) && (await redis.hSetNX(threadsKey, key, `${PENDING}${Date.now()}`))) {
      try {
        const comment = await reddit.submitComment({ id: postId, text: resultsThreadText(bonus), runAs: 'APP' });
        await comment.distinguish(true).catch((error: unknown) => console.warn(`thread ${key}: could not pin`, error));
        await redis.hSet(threadsKey, { [key]: comment.id });
        await redis.hSet(threadOfKey, { [comment.id]: key });
        return comment.id;
      } catch (error) {
        await redis.hDel(threadsKey, [key]);
        throw error;
      }
    }
    await sleep(WAIT_MS);
  }
  throw new Error(`thread ${key}: still being posted`);
};

/** Show the bonus puzzle in the daily post's results comment (posting it if needed). */
export const announceInThread = async (key: string, postId: T3, bonus: ThreadBonus): Promise<void> => {
  // Edited even when just posted: another call may have posted it without the bonus.
  const comment = await reddit.getCommentById(await ensureResultsThread(key, postId, bonus));
  await comment.edit({ text: resultsThreadText(bonus) });
};

/** Drop a results comment that is gone, so the next share posts a new one. */
export const forgetThread = async (commentId: string): Promise<void> => {
  const key = await redis.hGet(threadOfKey, commentId);
  if (!key) return;
  if ((await redis.hGet(threadsKey, key)) === commentId) await redis.hDel(threadsKey, [key]);
  await redis.hDel(threadOfKey, [commentId]);
};

/** True when the results comment was deleted or removed on Reddit. */
export const threadIsGone = async (commentId: T1): Promise<boolean> => {
  try {
    const comment = await reddit.getCommentById(commentId);
    return comment.removed || comment.body === '[deleted]' || comment.body === '[removed]';
  } catch {
    return true;
  }
};

/** Forget a puzzle's results comment (its post is gone). */
export const dropThread = async (key: string): Promise<void> => {
  const id = await redis.hGet(threadsKey, key);
  await redis.hDel(threadsKey, [key]);
  if (id) await redis.hDel(threadOfKey, [id]);
};
