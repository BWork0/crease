import { useEffect, useState } from 'react';
import { navigateTo } from '@devvit/web/client';
import type { BonusInfo } from '../../shared/api';
import { FLAIR_TIERS, nextTier } from '../../shared/flair';
import { msUntilNextDay } from '../../shared/fold';
import { hintsLabel, sharePreview } from '../../shared/share';
import type { Outcome } from '../hooks/useCrease';
import { PatternView } from './PatternView';
import { tilt } from '../tilt';

type ResultCardProps = {
  /** "Crease #6", or "u/name’s challenge". */
  title: string;
  /** A player-made puzzle: it does not count toward the streak. */
  isChallenge: boolean;
  outcome: Outcome;
  shared: boolean;
  /** The logged-in player (null: logged out, no sharing). */
  username: string | null;
  /** The comment "Share result" posts, shown to the player before posting. */
  shareText: string;
  onShare: () => void;
  onPractice: () => void;
  /** The day's bonus puzzle (daily posts only). */
  bonus: BonusInfo | null;
  /** Open "Make your own"; null hides it (logged out, or none left today). */
  onMake: (() => void) | null;
};

export const ResultCard = ({
  title,
  isChallenge,
  outcome,
  shared,
  username,
  shareText,
  onShare,
  onPractice,
  bonus,
  onMake,
}: ResultCardProps) => {
  const { result, streak, stats, newFlair } = outcome;
  // "Share result" first shows what will be posted and from which account.
  const [confirming, setConfirming] = useState(false);
  const next = nextTier(streak.current);
  const overPar = result.folds - result.par;
  const counts = Object.entries(stats.histogram)
    .map(([folds, count]) => ({ folds: Number(folds), count }))
    .sort((a, b) => a.folds - b.folds);
  const max = Math.max(1, ...counts.map((c) => c.count));

  return (
    <div className="notebook relative w-full max-w-sm wide:max-w-2xl pl-10 pr-5 py-4 -rotate-1 grid gap-x-8 gap-y-3 wide:grid-cols-2">
      <span
        className="tape -top-2.5 left-1/2 -ml-10 -rotate-3"
        aria-hidden="true"
      />
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-base leading-6 truncate">{title}</p>
            <p className="font-marker text-4xl leading-10">
              {result.folds} {result.folds === 1 ? 'fold' : 'folds'}
            </p>
            <Stars count={overPar <= 0 ? 3 : overPar === 1 ? 2 : 1} />
          </div>
          <Stamp overPar={overPar} folds={result.folds} />
        </div>
        <p className="text-base leading-6">
          par {result.par} · better than {stats.betterThan}% of {stats.players}{' '}
          folders
          {result.hints !== null &&
            ` · ${result.hints === 0 ? '🧠 no hints' : hintsLabel(result.hints)}`}
        </p>
        <div>
          <p className="font-marker text-xl leading-6">how everyone folded</p>
          <ul
            className="mt-1 flex items-end gap-2"
            aria-label="How many folds everyone needed"
          >
            {counts.map(({ folds, count }) => {
              const you = folds === result.folds;
              return (
                <li
                  key={folds}
                  className="flex flex-1 max-w-11 flex-col items-center"
                  aria-label={`${folds} folds: ${count} ${count === 1 ? 'player' : 'players'}${you ? ', you' : ''}`}
                >
                  <span
                    className={`text-xs leading-4 ${you ? 'text-pen' : 'text-paper-ink/70'}`}
                    aria-hidden="true"
                  >
                    {you ? 'you' : count}
                  </span>
                  <span
                    className="w-full opacity-85"
                    style={{
                      height: Math.max(4, Math.round((count / max) * 44)),
                      background: you ? '#e8684a' : '#7fa6d6',
                      borderRadius: '4px 7px 2px 3px',
                    }}
                    aria-hidden="true"
                  />
                  <span className="text-sm leading-5" aria-hidden="true">
                    {folds}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 wide:justify-center">
        {isChallenge ? (
          <p className="text-center text-[15px] leading-6 text-paper-ink/80">
            Challenges are bonus fun: your 🔥 {streak.current}-day streak counts
            daily puzzles only.
          </p>
        ) : (
          <div className="flex flex-col items-center text-center text-[17px] leading-7">
            <p>
              🔥 streak:{' '}
              <span className="font-marker text-2xl text-pen">
                {streak.current}
              </span>{' '}
              {streak.current === 1 ? 'day' : 'days'} · best {streak.best}
            </p>
            {newFlair ? (
              <p className="flex items-center gap-1.5">
                New flair unlocked <FlairPill text={newFlair} />
              </p>
            ) : (
              next && (
                <p className="flex items-center gap-1.5 text-[15px] text-paper-ink/80">
                  {next.daysLeft} more {next.daysLeft === 1 ? 'day' : 'days'} to{' '}
                  <FlairPill text={next.tier.text} />
                </p>
              )
            )}
          </div>
        )}

        {confirming && username !== null ? (
          <ShareConfirm
            username={username}
            text={shareText}
            onPost={() => {
              setConfirming(false);
              onShare();
            }}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <>
            {bonus && (
              <button
                type="button"
                onClick={() => navigateTo(bonus.url)}
                className="sticky-note relative flex items-center gap-3 px-3 py-2 text-left rotate-1 cursor-pointer hover:brightness-105"
              >
                <span className="pin" aria-hidden="true" />
                <PatternView
                  pattern={bonus.target}
                  palette={bonus.palette}
                  cellSize={Math.floor(
                    40 / Math.max(bonus.target.w, bonus.target.h)
                  )}
                  gridLines={false}
                />
                <span className="flex-1 text-base leading-5">
                  <b className="font-marker text-xl font-normal">
                    ⭐ Bonus puzzle
                  </b>
                  <br />
                  u/{bonus.author}’s challenge · par {bonus.par}
                </span>
                <span className="font-marker text-xl text-pen">Play →</span>
              </button>
            )}

            <div className="flex gap-3">
              {username !== null && (
                <button
                  type="button"
                  disabled={shared}
                  onClick={() => setConfirming(true)}
                  className="paper-btn paper-orange flex-[1.4] h-12 text-[22px]"
                  style={tilt(-1.5)}
                >
                  {shared ? 'Shared ✓' : 'Share result'}
                </button>
              )}
              <button
                type="button"
                onClick={onPractice}
                className="paper-btn flex-1 h-12 text-xl"
                style={tilt(1.5)}
              >
                Fold again
              </button>
            </div>
            {onMake && (
              <button
                type="button"
                onClick={onMake}
                className="paper-btn paper-blue h-11 text-xl"
                style={tilt(-0.5)}
              >
                ✏️ Make your own challenge
              </button>
            )}
          </>
        )}
        <Countdown />
      </div>
    </div>
  );
};

/**
 * Before a share is posted: the exact comment, where it goes and that it is
 * posted from the player's own account (Devvit rules on user actions).
 */
const ShareConfirm = ({
  username,
  text,
  onPost,
  onCancel,
}: {
  username: string;
  text: string;
  onPost: () => void;
  onCancel: () => void;
}) => (
  <div
    className="flex flex-col gap-2.5"
    role="group"
    aria-label="Share your result"
  >
    <div className="sticky-note relative px-3 py-2 text-left -rotate-[0.5deg]">
      <p className="text-[15px] leading-5">
        Posts this reply to the pinned <b>Results</b> comment on this post, from
        your account <b>u/{username}</b>. Anyone can see it, with your username.
      </p>
      <p className="mt-1.5 rounded-sm bg-white/70 px-2 py-1 text-sm leading-5 whitespace-pre-line">
        {sharePreview(text)}
      </p>
      <p className="mt-1 text-xs leading-4 text-paper-ink/70">
        You can delete it on Reddit at any time.
      </p>
    </div>
    <div className="flex gap-3">
      <button
        type="button"
        onClick={onPost}
        // The player chose to share: put them on the button that posts.
        autoFocus
        className="paper-btn paper-orange flex-[1.4] h-12 text-[22px]"
        style={tilt(-1.5)}
      >
        Post as you
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="paper-btn flex-1 h-12 text-xl"
        style={tilt(1.5)}
      >
        Cancel
      </button>
    </div>
  </div>
);

/** A red rubber stamp: "PAR!" on par, else how far over. */
const Stamp = ({ overPar, folds }: { overPar: number; folds: number }) => (
  <div
    className="flex size-20 shrink-0 flex-col items-center justify-center rounded-full border-4 border-pen text-pen"
    style={{
      boxShadow: 'inset 0 0 0 3px #fffdf6, inset 0 0 0 5px #c8372b',
      animation: 'stamp-in 380ms cubic-bezier(.3,1.6,.5,1) 250ms both',
    }}
    aria-hidden="true"
  >
    <span className="font-marker text-[28px] leading-8">
      {overPar <= 0 ? 'PAR!' : `+${overPar}`}
    </span>
    <span className="text-xs tracking-wider">
      {folds} {folds === 1 ? 'FOLD' : 'FOLDS'}
    </span>
  </div>
);

const STAR =
  'M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8Z';

/** Gold star stickers: 3 on par, 2 one over, 1 otherwise. */
const Stars = ({ count }: { count: number }) => (
  <div className="flex gap-1" role="img" aria-label={`${count} of 3 stars`}>
    {[-10, 6, -4].map((turn, i) => (
      <svg
        key={i}
        width={34}
        height={34}
        viewBox="0 0 24 24"
        style={{ transform: `rotate(${turn}deg)` }}
        aria-hidden="true"
      >
        <path
          d={STAR}
          fill={i < count ? '#f2b632' : '#ece3d2'}
          stroke={i < count ? '#ffffff' : '#b9a78a'}
          strokeWidth={1.6}
          strokeLinejoin="round"
          strokeDasharray={i < count ? undefined : '2 2'}
        />
      </svg>
    ))}
  </div>
);

/** Looks like the flair Reddit shows next to the player's name. */
const FlairPill = ({ text }: { text: string }) => {
  const tier = FLAIR_TIERS.find((t) => t.text === text);
  return (
    <span
      className="rounded-full px-2 py-0.5 text-xs font-semibold border border-black/10"
      style={{
        background: tier?.backgroundColor ?? '#f4ead9',
        color: tier?.textColor === 'light' ? '#fff' : '#1c1c1c',
      }}
    >
      {text}
    </span>
  );
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Time to the next daily puzzle (UTC midnight), ticking every second. */
const Countdown = () => {
  const [left, setLeft] = useState(() => msUntilNextDay(new Date()));
  useEffect(() => {
    const id = window.setInterval(
      () => setLeft(msUntilNextDay(new Date())),
      1000
    );
    return () => window.clearInterval(id);
  }, []);
  const s = Math.floor(left / 1000);
  return (
    <div className="mx-auto rotate-1 border-2 border-dashed border-[#a8875c] bg-paper px-4 py-1 text-center">
      <span className="text-[17px]">Next Crease in </span>
      <span className="font-marker text-2xl tabular-nums" aria-live="off">
        {pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:
        {pad(s % 60)}
      </span>
    </div>
  );
};
