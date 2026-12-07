# Crease

**A daily paper-folding puzzle for Reddit.** Every day a new square of
two-sided paper is posted. Fold it along the grid lines until the view from
above matches the picture you are given, in as few folds as you can.

## Overview

**What it is.** Crease is a short daily puzzle that lives in a Reddit post.
Each puzzle is a 6×6 sheet with a pattern on the front and a different one on
the back. A fold lifts one side of the sheet over a crease, so the folded
part turns over and shows its back. The challenge is to plan which squares
end up on top. Every puzzle has a **par**, the fewest folds that solve it,
worked out by the game. Monday and Tuesday take 2 folds; Sunday takes 5.

**Who it is for.** Anyone who likes a quick daily brain teaser (a minute or
two). It suits any subreddit that wants a daily game for its members, and it
needs no setup from moderators beyond installing it.

**What players do.**

- **Play in the post.** The feed card shows the paper, the goal and par.
  Tap to open the board. First-time players get a short practice round
  (skippable), and the **?** next to the title replays it.
- **Fold.** Drag across the paper, or tap a crease and then the side to
  lift. Undo and Reset are always there. **Flip over** shows the back of the
  paper. A **3D** switch shows the folded stack from any angle.
- **Hear the paper.** Soft paper sounds on selecting a crease, folding,
  undo and flipping, and a small chime on a match: only in the full game
  view, never in the feed, and only after a tap. The 🔊 button next to the
  title mutes them (remembered for your account).
- **Ask for a hint.** The first hint lights up the next crease, the second
  shows which side to lift. Hints are counted and shown with the result.
- **See the result.** Folds vs par, how you did compared with everyone else
  today (a chart of fold counts), your daily streak, and a countdown to the
  next puzzle.
- **Share your result.** **Share result** first shows the exact comment
  and the account it will come from; **Post as you** then posts it from
  your own account as a reply to the post's pinned **Results** comment: the
  puzzle number, your folds vs par, your streak, and the goal drawn in emoji
  squares (the goal is public, so this gives nothing away).
- **Earn streak flair.** Solving on 3, 7 and 30 days in a row sets the user
  flair "Crease 🔥3", "🔥7" and "🔥30". Flair a player chose themselves is
  never replaced.
- **Make a challenge.** After solving, players can design their own paper
  (color sets, patterns, painting squares) and fold it into a new goal of
  2 to 5 folds. The game checks that the goal is readable and works out its
  par, then publishes it as a new post in the subreddit, as the player. Up
  to 3 a day per player.
- **Bonus puzzle.** Each night the most-upvoted player challenge of the past
  week becomes the bonus puzzle: linked from the daily post's result card
  and announced in the daily post's pinned comment.

**Critical operational notes.**

- **Puzzles post themselves.** A new daily post appears at 00:01 UTC each
  day. Installing the app posts today's puzzle immediately. Each puzzle is
  numbered ("Crease #7"); #1 is December 1, 2026. Old posts stay playable.
- **Every puzzle is made by code, not by people or AI.** A fixed rule turns
  the date into a puzzle, so everyone gets the same one, and the game proves
  par by searching every shortest fold sequence.
- **Logged-out visitors can play.** Saving results, streaks, flair,
  sharing and making challenges need a Reddit account.
- **Nothing is posted without a tap.** The app comments or posts as a player
  only when that player taps **Post as you** (after seeing the comment) or
  **Post challenge**. Neither is needed to play.
- **Player data is deleted after 30 days.** See "What the app stores".
- **No outside services.** The app sends nothing outside Reddit, has no ads
  and no payments, and uses no AI at run time.

## For moderators: install and run

1. Install **crease-a-day** on your subreddit from the
   [app page](https://developers.reddit.com/apps/crease-a-day). Today's
   puzzle is posted right away.
2. That's all. A new puzzle posts every day at 00:01 UTC.

Two items in the subreddit's mod menu (**⋯** on the subreddit):

- **Crease: post today's puzzle.** Posts today's puzzle if it is missing
  (it never posts the same day twice).
- **Crease: feature the top challenge.** Picks the bonus puzzle again now:
  the most-upvoted player challenge of the last 7 days that was not a bonus
  before. Removed or deleted posts are skipped.

Moderators can remove any challenge post like any other post. There are no
settings to configure.

### What the app does on Reddit

| Action | Account used | When |
| --- | --- | --- |
| Daily puzzle post | the app | 00:01 UTC, on install, or from the mod menu |
| Pinned **Results** comment on each puzzle post | the app | when the post is made (or at its first share) |
| Result comment, a reply to the pinned comment | the player | only when they tap **Share result**, then **Post as you**; once per puzzle |
| Challenge post | the player | only when they tap **Post challenge**, at most 3 a day |
| Bonus announcement, added to the daily post's pinned comment, and a note on the picked challenge | the app | once a day, when a bonus is picked |
| User flair "Crease 🔥3 / 🔥7 / 🔥30" | the app | after a solve that reaches 3, 7 or 30 days in a row, only if the player has no other flair |

Result comments are only ever posted from the player's own account: if
Reddit refuses, nothing is posted and the player sees an error. If Reddit
does not let the app post a challenge as the player, the app account posts
it with the player's name in the title.

Note: while the app is in playtest (not yet approved), Reddit posts "as the
player" from the app account for everyone except the app's developer.

### What the app stores

Stored in the app's own Reddit-hosted storage (Redis), keyed by Reddit
username:

- each solve: number of folds, par, hints used, and when it was solved;
- the daily streak (current, best, last day solved);
- hints revealed on a puzzle before solving it;
- whether the player has seen or skipped the practice round;
- which result comments and challenge posts they made (Reddit IDs), and how
  many challenges they posted that day;
- for each challenge: its paper, goal and par, the maker's folds and the
  maker's username.

Per puzzle it also stores the count of players for each fold count (no
names). Nothing is sold or shared, and nothing leaves Reddit.

How it is deleted:

- **After 30 days.** Player data expires 30 days after it was last
  written: a streak (with its "seen the tutorial" and flair records) 30 days
  after the player's last solve, a puzzle's results, hints and shares 30
  days after the last activity on that puzzle.
- **Deleted challenge post.** Deleting a challenge post deletes the
  challenge and everything stored for it (results, hints, shares).
- **Deleted account.** A nightly check replaces a challenge maker's name
  with `[deleted]` once their account is gone, and removes challenges whose
  post was deleted.
- **Deleted comments.** If the pinned Results comment is deleted or removed,
  the next share posts a new one.

## Hackathon notes

Built for Reddit's Game of the Day Hackathon 2026.

- **New project.** Started December 3, 2026, from Reddit's
  [`devvit-template-react`](https://github.com/reddit/devvit-template-react).
  Not a port of an earlier game.
- **Original game.** The fold puzzle, its rules, the puzzle generator and
  all visuals were made for this project.
- **Built with AI.** The app was built with the help of Anthropic's AI
  model Claude Opus 5.5, used through Claude Code. The game itself uses no
  AI: puzzles come from fixed code.
- **Demo:** the [r/crease_a_day_dev](https://www.reddit.com/r/crease_a_day_dev)
  test subreddit.

## Credits and licenses

- Code: BSD-3-Clause (see `LICENSE`), from Reddit's Devvit React template.
- Fonts, bundled through [Fontsource](https://fontsource.org) under the
  [SIL Open Font License 1.1](https://openfontlicense.org):
  **Patrick Hand** by Patrick Wagesreiter and **Caveat Brush** by Impallari
  Type (Google Fonts).
- Sound effects are generated in code (Web Audio): there are no audio
  files.
- Icons are the device's own emoji. There are no other images, sounds or
  third-party art.

## For developers

Devvit Web app: React 19, Tailwind 4 and Vite on the client, a Hono server,
Redis for storage. Requires Node 24+.

```sh
npm install
npm run login          # once: connect the Devvit CLI to your Reddit account
npm run dev            # build and playtest on the test subreddit (devvit.json dev.subreddit)
npm run preview:local  # play in a plain browser with a mocked Reddit, http://localhost:5173
npm test               # fold engine, generator, hints, 3D layout, challenges, share text
npm run test:types     # type-check client, server, shared code and tests
npm run lint
npm run deploy         # type-check, lint, upload
```

Where things are:

- `src/shared/fold.ts`: the fold engine, the daily generator (seeded by the
  date) and the par search. Used by the client, the server and the tests.
- `src/server`: `/api/init`, `/api/submit` (replays the folds and checks
  the solve, so results can't be faked), `/api/hint`, `/api/share`,
  `/api/challenge`, plus the daily-post scheduler, the install trigger and
  the mod menu items.
- `src/client`: `splash.html` is the light feed card; `game.html` is the
  full game.
- `tests/`: unit tests, run with Node's test runner.

`devvit.json` asks for Redis and Reddit API access, with permission to submit
posts and comments as the user (`SUBMIT_POST`, `SUBMIT_COMMENT`). The
scheduler task `daily-post` runs `1 0 * * *` (UTC).
