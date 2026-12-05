import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/fold';
import { featureBonus } from '../core/challenge';
import { ensureDailyPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-today', async (c) => {
  try {
    const { postId, created } = await ensureDailyPost(dayKeyOf(new Date()));
    if (!postId) {
      return c.json<UiResponse>({ showToast: "Today's post is being created" });
    }
    return c.json<UiResponse>({
      ...(created ? {} : { showToast: "Today's puzzle is already up" }),
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId}`,
    });
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

/** Pick today's bonus puzzle now (again), e.g. after a great challenge was posted. */
menu.post('/feature-challenge', async (c) => {
  try {
    const { bonus } = await featureBonus(dayKeyOf(new Date()), true);
    if (!bonus) {
      return c.json<UiResponse>({ showToast: 'No upvoted challenges from the last 7 days' });
    }
    return c.json<UiResponse>({
      showToast: `Bonus puzzle: u/${bonus.author}’s challenge`,
      ...(bonus.url ? { navigateTo: bonus.url } : {}),
    });
  } catch (error) {
    console.error(`Error picking the bonus puzzle: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to pick a bonus puzzle' }, 400);
  }
});
