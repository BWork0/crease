import { Hono } from 'hono';
import type {
  OnAppInstallRequest,
  OnCommentDeleteRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/fold';
import { onPostDeleted } from '../core/challenge';
import { ensureDailyPost } from '../core/post';
import { forgetThread } from '../core/thread';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const { postId } = await ensureDailyPost(dayKeyOf(new Date()));
    return c.json<TriggerResponse>({
      status: 'success',
      message: `Daily post ${postId} in r/${context.subredditName} (trigger: ${input.type})`,
    });
  } catch (error) {
    console.error(`Error creating daily post on install: ${error}`);
    return c.json<TriggerResponse>(
      { status: 'error', message: 'Failed to create post' },
      400
    );
  }
});

/** A deleted challenge post takes its stored data with it (Devvit rules). */
triggers.post('/on-post-delete', async (c) => {
  try {
    const input = await c.req.json<OnPostDeleteRequest>();
    await onPostDeleted(input.postId);
    return c.json<TriggerResponse>({ status: 'success', message: `Post ${input.postId} deleted` });
  } catch (error) {
    console.error(`Error handling post delete: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to handle post delete' }, 400);
  }
});

/** A deleted results comment is posted again at the next share. */
triggers.post('/on-comment-delete', async (c) => {
  try {
    const input = await c.req.json<OnCommentDeleteRequest>();
    await forgetThread(input.commentId);
    return c.json<TriggerResponse>({ status: 'success', message: `Comment ${input.commentId} deleted` });
  } catch (error) {
    console.error(`Error handling comment delete: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to handle comment delete' }, 400);
  }
});
