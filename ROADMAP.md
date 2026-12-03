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

- [ ] Play a full solve on **mobile app and desktop**: animation, tap accuracy, sizing in the inline and expanded views.
- [ ] Confirm `/api/submit` saves (result card shows real stats) and **share
      posts a comment as the user** (`runAs: 'USER'` has only been tested in the mock).
- [ ] Confirm the scheduler creates the next day's post at 00:01 UTC, with no duplicate posts.
- [ ] Logged-out view: playable, and "Log in to save" shows.
- [ ] Check server logs (`devvit logs`) for errors.

### P1: raise judging scores (Dec 4–6)

- [ ] **Puzzle tuning (Daily Content).** The front is random noise and the back
      is flat cream, so targets often read as "hide everything but X". Try
      structured front patterns (stripes, blocks, motifs), a patterned or
      two-tone back, and readable targets (for example, reject ones that are
      ≥80% one color). Re-check that Monday is easy and Sunday hard. Bump the
      puzzle cache prefix if puzzles change after real players start.
- [ ] **Onboarding (UX).** A first-visit 1-fold tutorial or ghost-hand hint;
      explain par and the paper back without text walls.
- [ ] **Result card.** Countdown to the next puzzle (fills the empty space);
      an emoji/visual summary in the share comment.
- [ ] **Streak flair (Reddit-y).** TODO in `server/core/results.ts`: set user
      flair at 3/7/30-day streaks (`reddit.setUserFlair`). Don't clobber
      existing user flair without care.
- [ ] **Devvit Journeys (bonus).** Enable `permissions.journeys`, instrument
      start/fold/solve/share. Needs Reddit approval of the journey map, so
      request early.
- [ ] Splash: show "N folders today" or the streak to pull people in from the feed.

### P2: if time allows (Dec 6–7)

- [ ] Swipe-to-fold gesture (drag a side across the crease).
- [ ] Haptics/sound on fold; a small celebration on match.
- [ ] Keyboard accessibility (the Board is a single tap surface now).
- [ ] Community puzzles (UGC): "fold your own", post as a challenge, top-voted becomes a bonus puzzle. Stretch only.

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
