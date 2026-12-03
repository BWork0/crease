/**
 * Local preview without Reddit: `npm run preview:local`, then open
 * http://localhost:5173/splash.html or /game.html.
 * Mocks @devvit/web/client and the /api routes (in memory, fake crowd stats).
 * PREVIEW_DAY=2026-12-06 picks the puzzle day; PREVIEW_LOGGED_OUT=1 hides username.
 */
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import {
  dayKeyOf,
  generatePuzzle,
  matchesPattern,
  parseFold,
  replay,
} from '../../src/shared/fold.ts';
import type { InitResponse, PlayerResult, SubmitResponse } from '../../src/shared/api.ts';

const day = process.env.PREVIEW_DAY ?? dayKeyOf(new Date());
const username = process.env.PREVIEW_LOGGED_OUT ? null : 'preview_user';
const { puzzle } = generatePuzzle(day);
const histogram: Record<string, number> = {
  [puzzle.par]: 14,
  [puzzle.par + 1]: 23,
  [puzzle.par + 2]: 11,
  [puzzle.par + 4]: 4,
};
let result: PlayerResult | null = null;
const streak = { current: 4, best: 9, lastDay: day };

const stats = (folds: number) => {
  const entries = Object.entries(histogram);
  const players = entries.reduce((n, [, c]) => n + c, 0);
  const worse = entries.filter(([f]) => Number(f) > folds).reduce((n, [, c]) => n + c, 0);
  return { players, histogram: { ...histogram }, betterThan: Math.round((worse / Math.max(1, players - 1)) * 100) };
};

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

const readJson = (req: IncomingMessage) =>
  new Promise<unknown>((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => resolve(raw ? JSON.parse(raw) : null));
  });

const mockApi = (): Plugin => ({
  name: 'crease-mock-api',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (req.url === '/api/init') {
        const body: InitResponse = {
          type: 'init',
          puzzle,
          username,
          isToday: true,
          result,
          streak: result ? streak : { ...streak, current: 3 },
          stats: result ? stats(result.folds) : null,
        };
        return send(res, 200, body);
      }
      if (req.url === '/api/submit' && req.method === 'POST') {
        if (!username) return send(res, 401, { status: 'error', message: 'Log in to save your result' });
        const body = await readJson(req);
        const raw = typeof body === 'object' && body ? Reflect.get(body, 'folds') : null;
        const folds = Array.isArray(raw) ? raw.map(parseFold) : [];
        if (folds.some((f) => f === null)) return send(res, 400, { status: 'error', message: 'Invalid fold' });
        const valid = folds.flatMap((f) => (f ? [f] : []));
        if (!matchesPattern(replay(puzzle.start, valid), puzzle.target)) {
          return send(res, 400, { status: 'error', message: 'That does not match the target' });
        }
        if (!result) {
          result = { folds: valid.length, par: puzzle.par, solvedAt: Date.now() };
          histogram[result.folds] = (histogram[result.folds] ?? 0) + 1;
        }
        const out: SubmitResponse = { type: 'submit', result, streak, stats: stats(result.folds) };
        return send(res, 200, out);
      }
      if (req.url === '/api/share' && req.method === 'POST') {
        return send(res, 200, { type: 'share', commentId: 't1_preview' });
      }
      next();
    });
  },
});

export default defineConfig({
  root: fileURLToPath(new URL('../../src/client', import.meta.url)),
  plugins: [react(), tailwind(), mockApi()],
  resolve: {
    alias: {
      '@devvit/web/client': fileURLToPath(new URL('./devvit-client-mock.ts', import.meta.url)),
    },
  },
  server: { port: 5173, strictPort: true },
});
