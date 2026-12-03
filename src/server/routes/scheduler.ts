import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/fold';
import { ensureDailyPost } from '../core/post';

export const scheduler = new Hono();

/** Cron (devvit.json): posts the new puzzle just after midnight UTC. */
scheduler.post('/daily-post', async (c) => {
  try {
    const dayKey = dayKeyOf(new Date());
    const { postId, created } = await ensureDailyPost(dayKey);
    console.log(`daily-post ${dayKey}: ${postId} (created: ${created})`);
  } catch (error) {
    console.error(`daily-post failed: ${error}`);
  }
  return c.json<TaskResponse>({});
});
