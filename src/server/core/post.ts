import { context, reddit, redis } from '@devvit/web/server';
import { puzzleNumber } from '../../shared/fold';
import { getPuzzle } from './puzzle';
import { ensureResultsThread } from './thread';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Hash of dayKey -> postId ("pending" while a post is being created). */
const dailyPostsKey = (subreddit: string) => `crease:posts:${subreddit}`;
const PENDING = 'pending';

/** The day's puzzle post in this subreddit, if it was created. */
export const getDailyPostId = async (dayKey: string): Promise<string | null> => {
  const postId = await redis.hGet(dailyPostsKey(context.subredditName), dayKey);
  return postId && postId !== PENDING ? postId : null;
};

export type DailyPost = { postId: string | null; created: boolean };

/**
 * Create the day's puzzle post once per subreddit. Safe to call from the
 * scheduler, the install trigger and the mod menu at the same time.
 */
export const ensureDailyPost = async (dayKey: string): Promise<DailyPost> => {
  const key = dailyPostsKey(context.subredditName);
  const claimed = await redis.hSetNX(key, dayKey, PENDING);
  if (!claimed) {
    const postId = await redis.hGet(key, dayKey);
    return { postId: postId && postId !== PENDING ? postId : null, created: false };
  }

  try {
    const number = puzzleNumber(dayKey);
    const { par } = await getPuzzle(dayKey);
    const weekday = WEEKDAYS[new Date(`${dayKey}T00:00:00Z`).getUTCDay()];
    const post = await reddit.submitCustomPost({
      title: `Crease #${number} · ${weekday} fold (par ${par})`,
      postData: { dayKey },
      textFallback: {
        text: `Crease #${number}: fold the paper to match the pattern. Open on new Reddit or in the app to play.`,
      },
    });
    await redis.hSet(key, { [dayKey]: post.id });
    // The pinned comment that shared results reply to (else made at the first share).
    await ensureResultsThread(dayKey, post.id).catch((error: unknown) =>
      console.error(`daily post ${dayKey}: could not post the results comment`, error)
    );
    return { postId: post.id, created: true };
  } catch (error) {
    await redis.hDel(key, [dayKey]);
    throw error;
  }
};
