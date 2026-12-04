import { context, reddit, redis } from '@devvit/web/server';
import { isStreakFlair, tierFor } from '../../shared/flair';

/** Per subreddit: username -> highest tier (days) already handled. */
const flairKey = (subreddit: string) => `crease:flair:${subreddit}`;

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
    const key = flairKey(subredditName);
    const handled = Number((await redis.hGet(key, username)) ?? 0);
    if (tier.days <= handled) return null;
    // Marked only once decided, so a failed API call is retried next solve.
    const markHandled = () => redis.hSet(key, { [username]: String(tier.days) });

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
