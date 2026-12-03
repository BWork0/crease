# Crease

A daily paper-folding puzzle for Reddit, built on Devvit Web.

Every day a new sheet is posted. Fold it along the grid lines until what you
see from above matches the target pattern, in as few folds as possible. Each
fold lifts one side of the sheet over the crease, so the paper's back shows
through: plan which face ends up on top.

## How to play

1. Tap a crease line (dashed) to select it.
2. Tap the side of the sheet you want to lift over it.
3. Match the **Make this** pattern. Par is the fewest folds possible.

Puzzles get harder through the week: 2 folds on Monday, 5 on Sunday.

When you solve it you see how your fold count compares to everyone else
today, your daily streak, and a button to share your result as a comment.

## How it works

- `src/shared/fold.ts`: the fold engine, daily puzzle generator (seeded by
  date, par found by breadth-first search) and date helpers. Shared by client
  and server.
- `src/server`: Hono app. `/api/init`, `/api/submit` (replays the folds to
  verify the solve), `/api/share` (comments as the player). Results, streaks
  and the fold histogram live in Redis.
- Daily posts are created by a cron task at 00:01 UTC, by the install
  trigger, and by the mod menu item **Crease: post today's puzzle**. A post
  stores its day in `postData`, so old posts stay playable as an archive.
- `src/client`: React. `splash.html` is the light inline feed view;
  `game.html` is the expanded board.

## Development

Requires Node 24+.

```sh
npm install
npm run login      # once: connect the CLI to your Reddit account
npm run dev        # playtest on your test subreddit
npm test           # fold engine unit tests
npm run test:types # type-check client, server, shared and tests
npm run lint
npm run deploy     # type-check, lint, upload
```

Do not run `npm run launch` during the hackathon: keep the app uploaded and
playtestable rather than published.
