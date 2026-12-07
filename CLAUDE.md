# Crease: project guide for Claude

Crease is a daily paper-folding puzzle for Reddit, built on Devvit Web for
**Reddit's Game of the Day Hackathon 2026**. Each day a 6×6 two-sided sheet is
posted; players fold it along grid lines until the top view matches a target
pattern, in as few folds as possible (par). See `ROADMAP.md` for hackathon
rules, deadlines and what is left to do. `AGENTS.md` (from Reddit's template)
has the Devvit Web rules; follow it too.

- Registered Reddit app name: **`crease-a-day`** (`devvit.json`, `package.json`).
  Players never see it; titles say "Crease #N".
- Test subreddit: **r/crease_a_day_dev** (`dev.subreddit` in `devvit.json`),
  for `npm run dev` playtests.
- **Demo subreddit for the judges: r/CreaseADay** (README links it). It must
  stay public with fewer than 200 members. It runs the last *uploaded*
  version, not playtest builds: after a change, `npm run deploy` (makes a new
  version, e.g. 0.0.2) then `npx devvit install CreaseADay` to move it to the
  latest. (On Dec 7 it showed the Dec 3 design because nothing had been
  uploaded since; playtest builds `0.0.1.N` only run on the test subreddit.)
- Based on `reddit/devvit-template-react`: React 19, Tailwind 4, Vite 8,
  Hono server, `@devvit/web` 0.15.4. Node 24+ (dev machine has Node 26).

## Commands

```sh
npm test               # node --test on tests/**/*.test.ts (fold engine)
npm run test:types     # tsc --build + tools/tsconfig.test.json
npm run lint
npm run build          # vite build -> dist/client, dist/server
npm run dev            # devvit playtest (uploads, live on the test subreddit)
npm run preview:local  # plain-browser preview with mocked Devvit + API, :5173
npm run deploy         # types + lint + devvit upload
```

Never run `npm run launch` / `devvit publish` during the hackathon (keep the
app uploaded and playtestable, not published).

## Layout

- `src/shared/fold.ts`: **the core.** Fold engine, daily generator, date helpers.
  Used by client (play), server (generate + verify) and tests.
  Must have **no relative imports** (Node's test runner loads it directly).
- `src/shared/api.ts`: request/response types.
- `src/shared/share.ts`: share comment text (`shareText`, emoji squares per
  palette color: explicit table `KNOWN`, add new palette colors there). Only
  `import type` from `./fold` (Node's test runner loads it directly).
- `src/server/index.ts`: Hono app; `/api/*` and `/internal/{menu,triggers,scheduler}`.
- `src/server/routes/api.ts`: `GET /api/init`, `POST /api/submit`, `POST /api/share`.
- `src/server/core/puzzle.ts`: puzzle cache. `post.ts`: daily post creation.
  `results.ts`: results, histogram, streaks, share claims, 30-day expiry.
  `challenge.ts`: player-made challenges, the daily bonus pick, deletion
  (`onPostDeleted`, nightly `sweepChallenges`). `thread.ts`: the pinned
  Results comment per puzzle post.
- `src/client/splash.tsx`: inline feed view (keep light): start sheet → goal,
  par, streak nudge, players today (`InitResponse.players`). `game.tsx`: expanded view.
- `src/client/components/Board.tsx`: interaction + fold animation.
  `PatternView.tsx`: static grid. `ResultCard.tsx`: post-solve card.
- `src/client/components/Tutorial.tsx`: first-visit practice round.
  `Maker.tsx`: "Make your own challenge" (step 1 paper, step 2 fold).
  `PaperEditor.tsx`: paintable 6×6 side (tap/drag swaps colors, arrows+Enter).
  `src/client/landing.ts`: `landingOffset` (where a folded sheet glides in from).
  `src/client/components/Sheet3D.tsx`: the 3D view.
- `src/client/hooks/useCrease.ts`: game state, submit, share, peek, lastAction.
- `src/client/index.css`: craft-desk theme (desk, paper pieces, paper buttons), fold/slide keyframes.
- `src/client/fit.ts`: `useSize`, `fitCell` (board cell size from the free space).
  `components/FitBox.tsx`: scales a box without a board down to fit.
- `tests/fold.test.ts`: engine and generator tests (imports `../src/shared/fold.ts`).
  `tests/challenge.test.ts`: `checkChallenge` / `targetProblem`.
  `tests/paper.test.ts`: maker paper (palettes, round trip, back mirroring).
  `tests/share.test.ts`: share text, emoji mapping, countdown helper.
- `tools/preview/`: local preview harness (Vite config + `@devvit/web/client` mock).
- `screenshots/`: latest UI screenshots (phone 390×844 @2x).

## Fold model (src/shared/fold.ts)

- `Sheet = { w, h, cells: Layer[][] }`, row-major, each cell a stack bottom→top.
  `Layer = { up, down }` (palette indices facing viewer / table).
- `Fold = { side: 'left'|'right'|'top'|'bottom', line }`. `side` is the part
  that is **lifted and folded over the top**; `line` is the crease index
  (1..w-1 for left/right, 1..h-1 for top/bottom).
- Folding mirrors flap cells across the crease (`2*line-1-c`), reverses each
  flap stack and flips every layer, then places it on top. The result is always
  a full rectangle; coordinates are re-normalized to start at 0.
  `foldShift(sheet, fold)` = where the new origin sits in old coordinates (the UI
  uses it to glide the sheet from where the paper landed back to center).
- `visiblePattern` = top `up` colors; `undersidePattern` = bottom `down` colors,
  mirrored left↔right (what "Flip over" shows).
- `solvePath` = BFS for a shortest fold list; `minFolds` = its length (par).
  It searches over `Faces` (each cell's top `up` and bottom `down` only): a
  fold only brings a stack's bottom face to the top, so middle layers never
  show again and look-alike sheets merge (~5× faster than full stacks, same
  answers; `tests/hint.test.ts` checks against a full-stack search). Prunes
  with `foldsToShrink` (a fold at most halves a side).
- `nextHint(start, folds, target, maxTotal, memo?)`: next fold of a shortest
  way from the player's current folds, if it finishes within `maxTotal`
  (the client uses par + 2), else `{ kind: 'undo', count }`.
- Generator: `generatePuzzle(dayKey)` is deterministic (seed `crease:${dayKey}`).
  6×6 sheet. Palette = `[back, back accent, front A, front B]`. Front = a
  structured motif (stripes, checks, rings, diagonals, cross, diamond,
  mirrored/repeated tiles) in palette[2]/[3]; back = plain cream or a simple
  two-tone pattern in palette[0]/[1].
  Folds by UTC weekday: Sun 5, Mon 2, Tue 2, Wed 3, Thu 3, Fri 4, Sat 4.
  Tries random fold sequences until the target passes `isReadableTarget`
  (≥2×2, no color ≥75%, shows a back and a front color) and BFS par equals
  the wanted count; draws a new front after 60 misses. Up to ~0.8 s on Sundays.
  **Changing the generator changes every past/future puzzle**: bump the Redis
  cache prefix in `server/core/puzzle.ts` (now `crease:puzzle:v2:`).
- `EPOCH_DAY = '2026-12-01'` is puzzle #1. Days are UTC `YYYY-MM-DD`.
- `isReadableTarget` = `targetProblem(t) === null` (the reason in words, for
  the maker). Keep the rules identical: the generator depends on them.
- `checkChallenge(start, folds, taken)`: 2..`CHALLENGE_MAX_FOLDS` (5) legal
  folds, readable goal, not one of `taken`, BFS par ≥ `CHALLENGE_MIN_PAR` (2).
  Par is the shortest way, not the maker's fold count.

## Server behaviour

- A post's day comes from `context.postData.dayKey` (set at creation); posts
  without it show today's puzzle. Future days return 404.
- `/api/submit` validates folds (`parseFold`, max 20), **replays them
  server-side** and checks the target. Only the first solve per user/day counts
  (`hSetNX`). Only solving on the puzzle's own day extends the streak.
- Hints are counted on the server: `POST /api/hint` → `addHint` (+1 unless the
  day is already solved); `/api/submit` stores `getHints` in the result (the
  client sends no count). `PlayerResult.hints` is null for results saved
  before hints existed (`getResult` fills it in). `shareText` adds "· 💡 N
  hints" / "· 🧠 no hints" to its first line (`hintsLabel`), nothing when null.
- **Device storage (localStorage) is not kept reliably inside Reddit** (the
  welcome box and hand came back on every visit, Dec 5). Anything that must
  persist for a logged-in player goes in Redis: `POST /api/onboarding
  {step: 'tutorial'|'coached'}` → `crease:seen:{user}`; `InitResponse.onboarding`
  is true for both steps once `streak.best > 0` (solved before = not new).
- **Devvit rules on user actions** (checked Dec 7, devvit MCP): generic
  score comments must be posted **as the user** and **reply to a sticky
  comment**; the button/flow must say it posts from the user's account and
  what will appear. So: every puzzle post gets an app comment, pinned
  (`ensureResultsThread`, `thread.ts`, made with the daily post / challenge
  post or lazily at the first share; `threads` / `thread-of` hashes).
  `/api/share` replies to it with `runAs: 'USER'` and **never falls back to
  the app** (if the thread was removed it posts a new one once). In 0.15.4
  this needs **`permissions.reddit.asUser: ["SUBMIT_COMMENT"]`** in devvit.json
  (`scope: "user"` alone fails with "UserActions plugin is not enabled",
  despite the schema text). One share per user/day. Client: "Share result"
  opens `ShareConfirm` in the result card (the exact text via `sharePreview`,
  "from your account u/name", then "Post as you" / Cancel). Restart `npm run
  dev` after editing devvit.json. Before approval, `runAs: 'USER'` posts from
  the app account for everyone but the app owner.
- **Deletion (Devvit rules).** Keys holding a username expire 30 days after
  their last write (`USER_DATA_TTL_S`, renewed on each write; there is no
  account-deleted trigger). `onPostDelete` trigger → `onPostDeleted` deletes
  a challenge and its results/hints/shares/thread; `onCommentDelete` →
  `forgetThread`. The cron's `sweepChallenges` deletes challenges whose post
  is deleted and sets `author` to `[deleted]` when the maker's account is
  gone. New per-user data must get an expiry too.
- Player-made challenges (`core/challenge.ts`): after solving, "✏️ Make your
  own challenge" (result card, logged in) opens `Maker`. Step 1 designs the
  paper (`shared/paper.ts`): starts as the post's sheet; color set from
  `MAKER_PALETTES` (first 4 = daily `PALETTES`, only append, only colors in
  share.ts `KNOWN`), one-tap `PATTERNS` per side, painting, 🎲 `randomPaper`.
  `Paper = { palette, front: 0/1[36], back: 0/1[36] }`; the back is edited
  as "Flip over" shows it (`squareAt` mirrors x). Step 2 folds it freely; the
  top view is the goal, par is worked out live. `POST /api/challenge {paper,
  folds}`: `parsePaper` → `paperSheet` → `checkChallenge` (taken = the day's
  goal / the post's goal, only when the paper is that sheet), refuses a
  paper+goal already posted (`goals:{subreddit}`), max `MAX_CHALLENGES_PER_DAY` (3) per player per UTC day, and
  posts a custom post with `postData: { challengeId }`, **as the user**
  (`asUser: SUBMIT_POST` + `userGeneratedContent`, generated text only, no
  free text), else as the app with "u/name’s" in the title. The Maker's note
  names the account and the title (`challengeTitle`, share.ts).
- Every route resolves the post with `loadPostPuzzle()`: `key` is the day for
  daily posts and `challenge:{id}` for challenges. Results, histogram, hints
  and shares are stored under `key`; `InitResponse.key` / `SubmitRequest.key`.
  Challenge solves never extend streaks or award flair (`key !== today`).
  A challenge's `puzzle.dayKey`/`number` are its sheet's day.
- Bonus puzzle: the cron (after the daily post) calls `featureBonus(day)`:
  the top-scoring (Reddit upvotes) challenge posted in the last 7 days that
  was never a bonus (removed/deleted posts skipped, score ≥ 1). It is stored
  once per day, announced by editing the daily post's pinned Results comment
  (`announceInThread`; only one comment per post can be pinned) and a
  comment on the challenge. `InitResponse.bonus` → result card "⭐ Bonus
  puzzle" (navigateTo) and a splash line. Mod menu "Crease: feature the top
  challenge" re-picks now (`force`).
- Daily post: cron `1 0 * * *` (00:01 UTC) → `/internal/scheduler/daily-post`,
  plus `onAppInstall` trigger and the mod menu item "Crease: post today's
  puzzle". All go through `ensureDailyPost`, deduped with `hSetNX`.
- Redis keys (all prefixed `crease:`): `puzzle:v2:{day}` (JSON cache),
  `posts:{subreddit}` (hash day→postId), `results:{day}` (hash user→result),
  `hist:{day}` (hash folds→count), `streak:{user}` (hash current/best/lastDay),
  `shared:{day}` (hash user→commentId), `flair:{subreddit}:{user}` (highest
  streak-flair tier handled; the old `flair:{subreddit}` hash is moved on
  read), `hints:{day}` (hash user→hints
  revealed before solving), `seen:{user}` (hash tutorial/coached → '1'),
  `challenge:{id}` (JSON record incl. the maker's folds, never sent),
  `challenges:{subreddit}` (zset id → createdAt), `made:{day}` (hash
  user→challenges posted), `goals:{subreddit}` (hash paperKey|goal → id),
  `bonus:{subreddit}` (hash day → id|'none'), `featured:{subreddit}` (hash
  id → day), `challenge-posts:{subreddit}` (hash postId → id), `threads`
  (hash key → pinned Results comment id), `thread-of` (hash comment id →
  key). Challenge results use `results:challenge:{id}` etc. Expiring (30
  days): `results`, `hist`, `shared`, `hints`, `streak`, `seen`, `flair:…:{user}`;
  `made:{day}` 2 days.
- Streak flair (`server/core/flair.ts`, tiers in `shared/flair.ts`): after a
  solve that extends today's streak, `awardStreakFlair` sets "Crease 🔥3/7/30"
  via `reddit.setUserFlair`, unless the player has other flair. Never throws;
  `SubmitResponse.newFlair` tells the result card.

## Client behaviour

- Board drag: press and drag ≥ `DRAG_MIN_CELLS` (0.4); `foldFromDrag` (fold.ts)
  maps it to a fold: crease = grid line nearest the drag's midpoint (along
  its dominant axis), the grabbed side lifts. Preview while dragging (yellow
  line, lifted half only); the click after a drag is swallowed. The sheet is
  `touch-none`, so drags on it don't scroll.
- Board keyboard: focusable (`tabIndex`, outline via `focus-visible:outline-*`;
  not `ring`, which `.paper-shadow`'s box-shadow overrides, and not
  `outline-none`, whose Tailwind 4 variable kills later outlines). Arrows pick
  and move a line (first press = middle), Shift+arrow folds that way (→ lifts
  the left side), Esc unselects. `onFold(fold, via)`; after a keyboard fold the
  remounted Board gets `autoFocus`.
- Board taps: any tap selects the **nearest** crease (fixes taps at crossings).
  With a crease selected: a tap on a side's arrow (≤28 px from its center)
  **always folds** (arrows sit mid-side, often on another line); within 0.22
  cell of the selected line unselects; within 0.12 cell of a different line
  switches to it; anything else folds the tapped side. Selected crease = yellow line plus arrows on
  both halves. Fold = 420 ms 3D flip (`FOLD_MS`), then the Board remounts
  (`key={folds.length}`) and glides from `enterFrom` to center.
- "Flip over" toggles the underside view (folding disabled while on).
- Hints (`game.tsx`): 💡 Hint in the controls row. The search runs in a
  `setTimeout` after "…" paints; results memoized per fold prefix. A hint is
  tied to the exact `game.folds` array, so any fold/undo clears it. Level 1:
  `Board hintLine` (pulsing white dashed crease); level 2: `Board coach` =
  the fold (hand on line, then side); undo kind: idle text + Undo/Reset glow.
  Each reveal calls `countHint` (useCrease): counted only before the first
  solve; logged in it POSTs `/api/hint` (the server total wins), logged out
  it uses localStorage `crease:hints:{day}`.
  Hint text (`idleHint`) beats the keyboard "Arrow keys pick a line" text.
  The hint line and coach anchor are zero-size/SVG: in Playwright wait with
  `state: 'attached'`, not visible.
- 3D view (`components/Sheet3D.tsx`, angles in `view3d.ts`): the Flat | 3D
  switch (game header) swaps the Board for CSS 3D. `shared/layers.ts`
  `layout3d(start, folds)` follows every starting square through the folds
  (position, turned over, global level: a fold puts the flap above all, in
  reverse). Flat neighbors (same level) form a panel at one height (longest
  chain of panels below it); folded neighbors get a `Bend` (half tube of
  strips) at their shared edge. `tests/layers.test.ts` checks it against the
  engine on 3000 random folds. Squares have `up`/`down` faces
  (`backface-visibility: hidden`); layer gap shrinks for tall stacks. The
  group pivots with `transformOrigin: 0 0` after a centering translate. Drag
  or arrows turn it; `peek` adds 180° to rotateY. Viewing only; solved → flat.
- Solve celebration (`game.tsx`): when the sheet matches, the board stays for
  `CELEBRATE_MS` (1.4 s) with `Board celebrate` (pop + yellow outline) and
  `<Confetti>` before the result card; controls are disabled while saving.
  `haptics.ts` `buzz()` vibrates on fold and match where supported.
- Sound (`src/client/sfx.ts`): generated with Web Audio (filtered noise and
  short tones, no audio files). `sfx.select` (Board, on crease change),
  `fold` (Board `startFold`, timed to `FOLD_MS`), `undo`/`reset`/`flip`
  (control buttons, also in Maker), `match` (game + Tutorial). Devvit rules:
  sound only after a user action (the AudioContext is made on the first
  sound, inside a tap), a mute button (🔊 next to "?" in the game header,
  `aria-pressed`), and silence on `visibilitychange`. Never in the splash.
  Mute: `POST /api/sound {muted}` → `seen:{user}` field `muted`;
  `InitResponse.muted`; logged out: localStorage `crease:muted`. Playwright
  check: wrap `AudioBufferSourceNode/OscillatorNode.prototype.start` in an
  init script to count sounds.
- Tutorial (`components/Tutorial.tsx`, sheet in `shared/tutorial.ts`): a
  welcome box (`Welcome` in game.tsx) offers it when neither `crease:coached`
  nor `crease:tutorial` is set; the "?" next to the title replays it. Steps:
  front → Flip over → back → guided fold → "flap shows its back" → match the
  goal → par. Off-track folds disable the board until Undo. Finishing marks
  both steps, skipping only `tutorial` (`markSeen` → server, plus the
  localStorage copies for logged-out players); "seen" = device OR server. `Board coach` takes `true`
  (middle line) or a `Fold` (point at that line, then its lifted side).
  Browser tests must set `crease:tutorial` (or `crease:coached`) or the
  welcome box covers the board. The preview mock remembers steps per
  account: add `&as=<name>` to the URL to be a brand-new player.
- First visit (no `crease:coached` in localStorage): `Board coach` shows a
  pulsing hand on the middle crease, then on a cell center beside it (never
  near another line, or tapping the hand would switch lines); after folds 1 and
  2 `idleHint` points at the goal / paper-back swatch, which glow. The flag is
  set at the first fold. Hints never reveal the day's solution.
- The goal ("Make this") uses `goalCellSize` (≤ ~88 px on its long side).
- **No screen scrolls** (like other games): `.screen` is the view's height
  (`100dvh`, overflow hidden). Screens with a board use the `.play` grid
  (`head` / `board` / `ctrl` areas): the board slot takes the space left and
  `fitCell` picks the cell size from it (even px, 20..72), so the board is not
  a fixed 56 px any more. The slot's content is absolutely positioned, so the
  board never changes the slot's size. `wide:` (landscape, ≥600 px: desktop,
  phone sideways) puts head and ctrl left of the board. Screens without a
  board (result card, splash, "posted") sit in a `FitBox`, which scales them
  down when they don't fit; never put the Board in one (its taps are px
  maths). The result card is two columns in `wide:`. While solved, the
  "Matched in N folds" line is the Board's hint line (`celebrate` shows
  `idleHint` big), so nothing moves.
- Theme follows Reddit's light/dark switch. It reaches the web view only as
  `prefers-color-scheme`, and only because the pages opt in (`<meta
  name="color-scheme" content="light dark">` + `color-scheme` in CSS; Android
  web views need the meta tag). Devvit 0.15.4 has no theme API.
- Look: "craft desk". Light = cork desk with dark ink, dark = walnut desk
  with cream ink (`.desk`). Text straight on the desk uses the tokens in
  `index.css` (`text-ink/75`, `text-accent`, `border-glow`, `bg-ink
  text-on-ink`). Paper pieces stay paper in both themes, with fixed
  `text-paper-ink`: `.index-card` (game header, splash title; red line at
  `cardLine()`), `.notebook` (result card, welcome, "posted" box),
  `.sticky-note` (tutorial text, bonus; not `sticky`, a Tailwind utility),
  `.polaroid` + `.polaroid-photo` (the goal, with `.pin`), `.tape`.
  Buttons are `.paper-btn` scraps (`paper-orange` main action, `paper-blue`,
  `paper-yellow`, `paper-white`, default kraft); `.tag` adds the price-tag
  point (Undo/Flip/Reset/Hint). Tilt them with `style={tilt(deg)}`
  (`src/client/tilt.ts`) so hover/press keep the tilt; a hint or tutorial
  step nudges a button with the `tag-nudge` animation. Fonts are bundled
  (`src/client/fonts.ts`, @fontsource): `font-hand` Patrick Hand (body),
  `font-marker` Caveat Brush (titles, buttons). No `dark:` card variants.
  The board sits straight on the desk (no mat behind it). Switches live, no
  reload. Playwright: `colorScheme` in
  `newContext`, `page.emulateMedia` to switch.

## Conventions and gotchas

- AGENTS.md rules: type aliases not interfaces, named exports, **no type
  casts**, use `navigateTo`/`showToast` from `@devvit/web/client` (no
  `window.location`/`alert`). Keep `splash.html` light.
- Tests live in `tests/` (not `src/`) and import with the `.ts` extension; they
  are type-checked by `tools/tsconfig.test.json` and are not linted.
- `redis.set(..., { nx: true })` returns an ambiguous string; use `hSetNX`
  (returns 1/0) for claims.
- The devvit.json schema is local:
  `node_modules/@devvit/shared-types/schemas/config-file.v1.json`. API types:
  `node_modules/@devvit/reddit`, `@devvit/redis`, `@devvit/scheduler`.
  **WebFetch is blocked for devpost.com and developers.reddit.com**; read the
  installed packages instead.
- `devvit init` only checks the local name; `playtest` checks Reddit's servers.
  It also fails if `dist/client/*.html` is missing; run `npm run build`.
- npm warns that esbuild/protobufjs install scripts aren't approved; builds work
  anyway.
- Screenshots: start `npm run preview:local`, then drive it with
  `playwright-core` installed **outside the repo** (for example in the session
  scratchpad) using `executablePath: '/usr/bin/google-chrome'`. Board taps are
  positions on `getByRole('application')` with `cell = box.width / sheet.w`
  (it depends on the view size): crease at `line*cell`, sides at
  cell centers (tap the middle cell's center on the other axis, not near a
  crease). Get the solution from `generatePuzzle(day).solution`. Add
  `?day=YYYY-MM-DD` to the preview URL to load any day, `&challenge=sample`
  for the day's sample challenge (also the mock bonus), `&challenge=mine-1`
  for the first one posted in the preview. The mock keeps state in memory:
  restart it for a fresh run.
- Git: branch `master`. End commit messages with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit only when asked.
