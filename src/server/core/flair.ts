import { context, reddit, redis } from '@devvit/web/server';
import { isStreakFlair, tierFor } from '../../shared/flair';
import { USER_DATA_TTL_S } from './results';

/** Per player: highest tier (days) already handled. Expires like other player data. */
const flairKey = (subreddit: string, username: string) => `crease:flair:${subreddit}:${username}`;
/** Before Dec 7: one hash per subreddit, username -> tier. Moved per player on read. */
const oldFlairKey = (subreddit: string) => `crease:flair:${subreddit}`;

const getHandled = async (subreddit: string, username: string): Promise<number> => {
  const value = await redis.get(flairKey(subreddit, username));
  if (value) return Number(value) || 0;
  const old = await redis.hGet(oldFlairKey(subreddit), username);
  if (!old) return 0;
  await redis.hDel(oldFlairKey(subreddit), [username]);
  await setHandled(subreddit, username, Number(old) || 0);
  return Number(old) || 0;
};

const setHandled = async (subreddit: string, username: string, days: number): Promise<void> => {
  await redis.set(flairKey(subreddit, username), String(days));
  await redis.expire(flairKey(subreddit, username), USER_DATA_TTL_S);
};

/**
 * Give the player the flair for their streak if they just reached a new
 * tier. Leaves flair the player (or a mod) set alone. Returns the flair text
 * when one was set now, else null. Never throws: flair is a bonus.
 */
export const awardStreakFlair = async (username: string, streak: number): Promise<string | null> => {
  const tier = tierFor(streak);
  if (!tier) return null;
  const subredditName = context.subredditName;
  try {
    const handled = await getHandled(subredditName, username);
    if (tier.days <= handled) return null;
    // Marked only once decided, so a failed API call is retried next solve.
    const markHandled = () => setHandled(subredditName, username, tier.days);

    const user = await reddit.getUserByUsername(username);
    const current = (await user?.getUserFlairBySubreddit(subredditName))?.flairText ?? '';
    if (current && !isStreakFlair(current)) {
      console.log(`flair: u/${username} keeps their own flair "${current}" (reached ${tier.days} days)`);
      await markHandled();
      return null;
    }
    await reddit.setUserFlair({
      subredditName,
      username,
      text: tier.text,
      backgroundColor: tier.backgroundColor,
      textColor: tier.textColor,
    });
    await markHandled();
    console.log(`flair: u/${username} -> ${tier.text}`);
    return tier.text;
  } catch (error) {
    console.error(`flair: could not set for u/${username}`, error);
    return null;
  }
};
