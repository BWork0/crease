import { redis } from '@devvit/web/server';
import { generatePuzzle, type Puzzle } from '../../shared/fold';

const puzzleKey = (dayKey: string) => `crease:puzzle:${dayKey}`;

/**
 * Generation is deterministic, so the cache only saves the par search
 * (~0.2s). Bump the key prefix if the generator changes after launch.
 */
export const getPuzzle = async (dayKey: string): Promise<Puzzle> => {
  const cached = await redis.get(puzzleKey(dayKey));
  if (cached) {
    const parsed: Puzzle = JSON.parse(cached);
    return parsed;
  }
  const { puzzle } = generatePuzzle(dayKey);
  await redis.set(puzzleKey(dayKey), JSON.stringify(puzzle));
  return puzzle;
};
