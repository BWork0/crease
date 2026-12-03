import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/fold';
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
