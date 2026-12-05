/**
 * Local preview without Reddit: `npm run preview:local`, then open
 * http://localhost:5173/splash.html or /game.html.
 * Mocks @devvit/web/client and the /api routes (in memory, fake crowd stats).
 * Add ?day=2026-12-06 to the page URL (or set PREVIEW_DAY) to pick the puzzle
 * day; PREVIEW_LOGGED_OUT=1 hides the username; PREVIEW_EMPTY=1 starts every
 * day with no other players (the "be the first" feed card).
 */
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import {
  dayKeyOf,
  generatePuzzle,
  isDayKey,
  matchesPattern,
  parseFold,
  replay,
  type Puzzle,
} from '../../src/shared/fold.ts';
import type { HintResponse, InitResponse, Onboarding, PlayerResult, SubmitResponse } from '../../src/shared/api.ts';
import { tierFor } from '../../src/shared/flair.ts';

const defaultDay = process.env.PREVIEW_DAY ?? dayKeyOf(new Date());
const username = process.env.PREVIEW_LOGGED_OUT ? null : 'preview_user';
const streak = { current: 4, best: 9, lastDay: defaultDay };
let flairAwarded = false;

/** In-memory state for one puzzle day: fake crowd plus this player's result. */
type DayState = {
  puzzle: Puzzle;
  histogram: Record<string, number>;
  result: PlayerResult | null;
  shared: boolean;
  /** Hints revealed before solving (like the server's crease:hints:{day}). */
  hints: number;
};
const days = new Map<string, DayState>();

const dayState = (day: string): DayState => {
  const existing = days.get(day);
  if (existing) return existing;
  const { puzzle } = generatePuzzle(day);
  const state: DayState = {
    puzzle,
    histogram: process.env.PREVIEW_EMPTY
      ? {}
      : {
          [puzzle.par]: 14,
          [puzzle.par + 1]: 23,
          [puzzle.par + 2]: 11,
          [puzzle.par + 4]: 4,
        },
    result: null,
    shared: false,
    hints: 0,
  };
  days.set(day, state);
  return state;
};

/** The page's `?day=YYYY-MM-DD` (sent as the Referer), else PREVIEW_DAY or today. */
const requestDay = (req: IncomingMessage): string => {
  const referer = req.headers.referer;
  const day = referer ? new URL(referer).searchParams.get('day') : null;
  return isDayKey(day) ? day : defaultDay;
};

/**
 * First-visit steps remembered per "account", like the server's
 * crease:seen:{user}. `?as=name` in the page address picks the account, so
 * a test can be a brand-new player (default: preview_user).
 */
const seen = new Map<string, Onboarding>();
const requestAccount = (req: IncomingMessage): string => {
  const referer = req.headers.referer;
  return (referer ? new URL(referer).searchParams.get('as') : null) ?? 'preview_user';
};
const seenBy = (account: string): Onboarding => {
  const known = seen.get(account) ?? { tutorial: false, coached: false };
  seen.set(account, known);
  return known;
};

const stats = ({ histogram }: DayState, folds: number) => {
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
      if (!req.url?.startsWith('/api/')) return next();
      const day = dayState(requestDay(req));
      const { puzzle } = day;
      if (req.url === '/api/init') {
        const body: InitResponse = {
          type: 'init',
          puzzle,
          username,
          isToday: true,
          result: day.result,
          streak: day.result ? streak : { ...streak, current: 3 },
          stats: day.result ? stats(day, day.result.folds) : null,
          shared: day.shared,
          players: Object.values(day.histogram).reduce((n, c) => n + c, 0),
          onboarding: username ? { ...seenBy(requestAccount(req)) } : { tutorial: false, coached: false },
          hints: username ? day.hints : 0,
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
        if (!day.result) {
          day.result = { folds: valid.length, par: puzzle.par, solvedAt: Date.now(), hints: day.hints };
          day.histogram[day.result.folds] = (day.histogram[day.result.folds] ?? 0) + 1;
        }
        // Like the server: the mock streak (4 days) earns the 3-day flair once.
        const tier = tierFor(streak.current);
        const newFlair = tier && !flairAwarded ? tier.text : null;
        flairAwarded = true;
        const out: SubmitResponse = {
          type: 'submit',
          result: day.result,
          streak,
          stats: stats(day, day.result.folds),
          newFlair,
        };
        return send(res, 200, out);
      }
      if (req.url === '/api/hint' && req.method === 'POST') {
        if (!username) return send(res, 401, { status: 'error', message: 'Log in to count hints' });
        if (!day.result) day.hints += 1;
        const out: HintResponse = { type: 'hint', hints: day.hints };
        return send(res, 200, out);
      }
      if (req.url === '/api/onboarding' && req.method === 'POST') {
        if (!username) return send(res, 401, { status: 'error', message: 'Log in to remember this' });
        const body = await readJson(req);
        const step = typeof body === 'object' && body ? Reflect.get(body, 'step') : null;
        if (step !== 'tutorial' && step !== 'coached') return send(res, 400, { status: 'error', message: 'Unknown step' });
        seenBy(requestAccount(req))[step] = true;
        return send(res, 200, { type: 'onboarding', step });
      }
      if (req.url === '/api/share' && req.method === 'POST') {
        if (day.shared) return send(res, 409, { status: 'error', message: 'Already shared today' });
        day.shared = true;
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
