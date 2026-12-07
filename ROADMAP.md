# Crease roadmap

Target: **Best Daily Game** ($15,000), with an Honorable Mention ($1,000 ×10)
as the floor. Written 2026-12-03.

## Hackathon facts

Devpost: https://redditgameofday2026.devpost.com/ (rules, resources). Devpost
blocks automated fetches, so these facts come from secondary summaries; check
the official rules page before submitting.

- **Submissions close: Tue Dec 8 2026, 6:00 PM PT.** Judging Dec 9–16; winners about Dec 17.
- Prizes ($35k): Best Daily Game $15k; Best Ported Daily Game $6k (not us);
  10 × Honorable Mention $1k; 6 × Devvit Helper $500; 5 × Feedback Award $200.
  One prize per project.
- **Judging: four equally weighted criteria.**
  1. **Delightful UX**: frictionless onboarding, no walls of text, crisp controls, responsive feedback.
  2. **Polish**: near-publishable, follows Devvit Rules, the demo post is understandable on its own.
  3. **Reddit-y**: comments, flair, streaks, subreddit engagement. Being *about*
     Reddit (karma, Snoo jokes) doesn't count.
  4. **Daily Content**: calibrated difficulty, fresh recurring challenges, a short end-of-session result card.
- Bonus: flair, comments, snoovatars, streaks, **Devvit Journeys** instrumentation.
- Avoid: AI slop, Reddit-themed gimmicks, space shooters, clones, simple
  platformers, collaborative storytelling, trivia.
- Examples Reddit cites: r/HotAndCold, r/syllo, r/pocketgrids, r/ColorPuzzleGame.

### Submission checklist (Devpost)

- [ ] App listing link: https://developers.reddit.com/apps/crease-a-day
- [ ] Demo post link in a **public** test subreddit with **fewer than 200 members**
- [ ] Text description of features
- [ ] README in the app root (exists; refresh before submitting)
- [ ] Optional: demo video under 1 minute (YouTube/Vimeo, public)
- [ ] Optional: public repo URL
- [ ] Optional: developer-platform feedback survey (qualifies for the Feedback Award)
- [ ] Keep the app uploaded, free and available until judging ends Dec 16. Do **not** publish.

## Done (as of Dec 3)

- Fold engine, deterministic daily generator with BFS par, 15 unit tests.
- Server: init/submit/share, server-side verification, streaks, histogram,
  daily post via cron + install trigger + mod menu, archive posts.
- Client: splash, board with nearest-crease selection, side arrows, 3D fold
  animation + glide, Flip over (underside) view, paper-back swatch, result card
  (folds vs par, better-than %, histogram, streak, share, fold again).
- Local preview harness and screenshots (`screenshots/`).
- App registered as `crease-a-day`, installed on the test subreddit, post visible.

## Remaining work, in priority order

### P0: verify on real Reddit (Dec 4)

- [x] Play a full solve on **mobile app and desktop**: animation, tap accuracy, sizing in the inline and expanded views.
      Verified Dec 4 on desktop (solved at par) and in the phone app.
- [x] Confirm `/api/submit` saves (result card shows real stats) and **share
      posts a comment as the user**. Verified Dec 4. Needed
      `permissions.reddit.asUser: ["SUBMIT_COMMENT"]` in devvit.json; share
      falls back to an app comment naming the player if posting as the user fails.
- [x] Confirm the scheduler creates the next day's post at 00:01 UTC (01:01
      Vienna), with no duplicate posts. Confirmed Dec 5: Crease #5 posted by
      itself, only one.
- [ ] Logged-out view: playable, and "Log in to save" shows.
- [x] Check server logs (`devvit logs`) for errors. Only error was the share
      one above (fixed). Note: `devvit logs --since` showed no past lines, so
      keep it streaming while testing.

### P1: raise judging scores (Dec 4–6)

- [x] **Puzzle tuning (Daily Content).** Structured front motifs, plain or
      two-tone backs, readable targets (≥2×2, no color ≥75%, both sides of
      the paper visible). Over 12 weeks: 0 targets ≥80% one color (was 39/84);
      random play hits the target ~30/10k on Mon/Tue, ~4 Wed/Thu, ~5 Fri/Sat,
      ~1 Sun. Cache prefix bumped to `puzzle:v2:`.
- [x] **Onboarding (UX).** First visit: a pulsing 👆 on a crease, then on a
      side; after fold 1 the hint says "Now match Make this ↗ · par N" and the
      goal glows; after fold 2 "Folded parts show the paper's back ↖" and the
      back swatch glows. Goal picture is ~2× bigger. Remembered in
      localStorage; confirmed it persists inside Reddit (Dec 4). Arrow taps
      always fold (they used to land on a line and reselect).
- [x] **Tutorial (UX, Dec 4).** First visit: "First time folding?" box →
      6-step practice round on a 4×4 sheet (front, Flip over to see the back,
      a guided fold, "the folded part shows its back", match a goal, par).
      Wrong folds say "Tap Undo". "?" next to the title replays it. Skipping
      keeps the hand hints above. Sheet checked by tests (`shared/tutorial.ts`).
- [x] **Result card.** Live "Next Crease in hh:mm:ss" countdown (to UTC
      midnight). The share comment shows the goal as emoji squares (no
      spoiler: the goal is public), the score vs par and the streak.
- [x] **Streak flair (Reddit-y).** "Crease 🔥3 / 🔥7 / 🔥30" user flair at
      3/7/30-day streaks; a player's own (non-Crease) flair is never replaced.
      The result card shows "New flair unlocked" or "N more days to 🔥7".
      **Verify on Reddit on Dec 6** (first possible 3-day streak): flair shows
      next to your name; logs say `flair: u/... -> Crease 🔥3`.
- [ ] **Devvit Journeys (bonus). Deferred (Dec 4).** Events are dropped
      until Reddit allowlists the app and are always dropped for playtest
      versions; @devvit 0.15.4 has only the protos (telemetry plugin:
      start/progress/interaction/end), no client/server helper, so it likely
      needs an SDK upgrade. Revisit Dec 7 if time allows.
- [x] Splash: "Fold this → Into this" (start sheet and goal side by side),
      "Par N · can you match it?", "🔥 Keep your N-day streak going" for a live
      streak, and "N people have folded today" / "Be the first to fold today".

### P2: if time allows (Dec 6–7)

- [x] Swipe-to-fold gesture: grab the paper and drag; the grabbed side
      folds over the line halfway along the drag (like real paper), with a
      live preview ("Let go to fold"). Tapping works as before. Checked with
      mouse and real touch events in the preview; **try it on the phone app.**
- [x] Haptics on fold; a small celebration on match: the matched sheet pops
      with a yellow outline, paper bits burst in the day's colors, "Matched in
      N folds ⛳ par!", then the result card after 1.4 s. Vibration on fold and
      match (Android). Sound (Dec 7): generated paper sounds (select, fold,
      undo, flip, match chime) in the expanded view only, 🔊 mute button
      remembered per account; never in the feed card.
- [x] Keyboard accessibility: Tab focuses the paper (yellow outline); arrows
      pick and move a line; Shift+arrow folds that way; Esc unselects; focus
      stays on the paper across folds; hints switch to keys. Selected crease
      now has a dark edge (it vanished on yellow paper).
- [x] 3D view (Dec 4): a Flat | 3D switch under "Paper back". In 3D the
      stack is shown with plain CSS 3D (no three.js: the sheet is always 36
      squares, and it costs no bundle size or WebGL): drag or arrow keys to
      turn it, Flip over spins it, faces shade with the angle, "Reset view".
      Viewing only; folding stays flat. Possible next step: 3D fold animation.
      Fixed after phone feedback: layers floated apart and the inside of a
      fold showed through the gap; now flat parts stay in one plane and every
      folded edge is a closed, rounded bend (`shared/layers.ts`, tested
      against the engine).
- [x] Hints (Dec 5): 💡 Hint button until solved. 1st press: the next
      crease glows; 2nd: the hand shows the side; after dead-end folds: "tap
      Undo N times" / "tap Reset". Worked out from the player's own folds
      (`nextHint`, shortest way within par + 2). Count kept per day on the
      device, sent with the solve, stored in the result; result card says
      "💡 Solved with N hints" / "🧠 No hints", the share comment's first line
      ends "· 💡 N hints" / "· 🧠 no hints". The search now runs over each
      cell's top/bottom colors only: ~5× faster, same answers, same puzzles
      (checked 120 days against the old engine).
- [x] Fix (Dec 5): welcome box and first-fold hand came back on every visit
      inside Reddit (device storage not kept). Now remembered per account on
      the server; anyone who has solved before skips both. Hints are counted
      on the server too (the client no longer reports a count).
- [x] Player-made puzzles (Dec 5): after solving, "✏️ Make your own
      challenge". Step 1 designs the paper: 6 color sets, 12 one-tap
      patterns for front and back, paint squares by tap/drag, 🎲 Surprise
      me (starts as the day's sheet). Step 2 folds it into a new goal (2–5 folds, same
      readability rules, par worked out live by the BFS). Posting creates a
      challenge post as the player (3 per day, each goal once per sheet).
      Solving one has its own histogram and share comment but no streak.
      Each night the top-upvoted challenge of the last 7 days becomes the
      ⭐ bonus puzzle: linked from the daily result card and feed card, with
      a stickied comment on the daily post. Mods can re-pick it from the
      subreddit menu. **Verify on Reddit**: posting as the user (needs
      `asUser: SUBMIT_POST`; falls back to an app post), the bonus comment
      sticky, and the cron pick at 00:01 UTC (01:01 Vienna).

### Submission day (Dec 7–8)

- [ ] Fresh screenshots, a <1-min video (show feed → fold animation → result → shared comment).
- [ ] Devpost description: the hook, how the four criteria are met, tech notes.
- [ ] Final `npm run deploy`; make sure the demo post works for a fresh account.
- [ ] Submit before **Dec 8, 6:00 PM PT**; leave a buffer.

## Known issues / risks

- Generation takes about 0.2 s on a cache miss; cached in Redis after that.
- The splash calls `/api/init` (it includes the full puzzle); fine for now,
  but keep the inline view light.
- Fold animation and the glide-in are untested on low-end phones.
- Puzzle numbering starts at `EPOCH_DAY = 2026-12-01`; changing it renumbers every post.
- A tap exactly on a crossing picks the vertical crease (tie-break).
