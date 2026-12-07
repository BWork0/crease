import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { dayKeyOf } from '../../shared/fold';
import { featureBonus, sweepChallenges } from '../core/challenge';
import { ensureDailyPost } from '../core/post';

export const scheduler = new Hono();

/**
 * Cron (devvit.json): posts the new puzzle just after midnight UTC, then
 * picks the day's bonus puzzle (the top-voted recent challenge), then
 * cleans up challenges whose post or maker's account was deleted.
 */
scheduler.post('/daily-post', async (c) => {
  const dayKey = dayKeyOf(new Date());
  try {
    const { postId, created } = await ensureDailyPost(dayKey);
    console.log(`daily-post ${dayKey}: ${postId} (created: ${created})`);
  } catch (error) {
    console.error(`daily-post failed: ${error}`);
  }
  try {
    const { bonus, picked } = await featureBonus(dayKey);
    console.log(`daily-post ${dayKey}: bonus ${bonus?.id ?? 'none'} (picked: ${picked})`);
  } catch (error) {
    console.error(`daily-post bonus failed: ${error}`);
  }
  try {
    const { deleted, scrubbed } = await sweepChallenges();
    console.log(`daily-post ${dayKey}: challenges deleted ${deleted}, makers removed ${scrubbed}`);
  } catch (error) {
    console.error(`daily-post challenge sweep failed: ${error}`);
  }
  return c.json<TaskResponse>({});
});
