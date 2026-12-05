import { useEffect, useState } from 'react';
import { navigateTo } from '@devvit/web/client';
import type { BonusInfo } from '../../shared/api';
import { FLAIR_TIERS, nextTier } from '../../shared/flair';
import { msUntilNextDay } from '../../shared/fold';
import { hintsLabel } from '../../shared/share';
import type { Outcome } from '../hooks/useCrease';
import { PatternView } from './PatternView';

type ResultCardProps = {
  /** "Crease #6", or "u/name’s challenge". */
  title: string;
  /** A player-made puzzle: it does not count toward the streak. */
  isChallenge: boolean;
  outcome: Outcome;
  shared: boolean;
  canShare: boolean;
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
  canShare,
  onShare,
  onPractice,
  bonus,
  onMake,
}: ResultCardProps) => {
  const { result, streak, stats, newFlair } = outcome;
  const next = nextTier(streak.current);
  const overPar = result.folds - result.par;
  const counts = Object.entries(stats.histogram)
    .map(([folds, count]) => ({ folds: Number(folds), count }))
    .sort((a, b) => a.folds - b.folds);
  const max = Math.max(1, ...counts.map((c) => c.count));

  return (
    <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 p-5 shadow-lg flex flex-col gap-4">
      <div className="text-center">
        <p className="text-sm text-gray-500 dark:text-gray-400">{title}</p>
        <p className="text-3xl font-bold text-gray-900 dark:text-white">
          {result.folds} folds {overPar === 0 ? '⛳' : `(+${overPar})`}
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          par {result.par} · better than {stats.betterThan}% of {stats.players} folders
        </p>
        {result.hints !== null && (
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {result.hints === 0 ? '🧠 No hints' : hintsLabel(result.hints).replace('💡 ', '💡 Solved with ')}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        {counts.map(({ folds, count }) => (
          <div key={folds} className="flex items-center gap-2 text-xs">
            <span className="w-4 text-right text-gray-500">{folds}</span>
            <div
              className={`h-4 rounded ${folds === result.folds ? 'bg-[#e4572e]' : 'bg-gray-300 dark:bg-gray-600'}`}
              style={{ width: `${(count / max) * 100}%`, minWidth: 4 }}
            />
            <span className="text-gray-500">{count}</span>
          </div>
        ))}
      </div>

      {isChallenge ? (
        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          Challenges are bonus fun: your 🔥 {streak.current}-day streak counts daily puzzles only.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-1.5 text-center text-sm text-gray-700 dark:text-gray-200">
          <p>
            🔥 {streak.current}-day streak · best {streak.best}
          </p>
          {newFlair ? (
            <p className="flex items-center gap-1.5 font-medium">
              New flair unlocked <FlairPill text={newFlair} />
            </p>
          ) : (
            next && (
              <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                {next.daysLeft} more {next.daysLeft === 1 ? 'day' : 'days'} to <FlairPill text={next.tier.text} />
              </p>
            )
          )}
        </div>
      )}

      {bonus && (
        <button
          type="button"
          onClick={() => navigateTo(bonus.url)}
          className="flex items-center gap-3 rounded-xl border border-[#ffd166] bg-[#fff8e1] dark:bg-[#3a3320] p-3 text-left cursor-pointer hover:brightness-95"
        >
          <PatternView
            pattern={bonus.target}
            palette={bonus.palette}
            cellSize={Math.floor(44 / Math.max(bonus.target.w, bonus.target.h))}
            gridLines={false}
          />
          <span className="flex-1 text-sm text-gray-800 dark:text-gray-100">
            <b>⭐ Bonus puzzle</b>
            <br />
            u/{bonus.author}’s challenge · par {bonus.par}
          </span>
          <span className="text-sm font-semibold text-[#d93900] dark:text-[#ffd166]">Play →</span>
        </button>
      )}

      <div className="flex gap-2">
        {canShare && (
          <button
            type="button"
            disabled={shared}
            onClick={onShare}
            className="flex-1 rounded-full bg-[#d93900] text-white py-2 font-medium disabled:opacity-50 cursor-pointer"
          >
            {shared ? 'Shared' : 'Share in comments'}
          </button>
        )}
        <button
          type="button"
          onClick={onPractice}
          className="flex-1 rounded-full border border-gray-300 dark:border-gray-600 py-2 text-gray-800 dark:text-gray-100 cursor-pointer"
        >
          Fold again
        </button>
      </div>
      {onMake && (
        <button
          type="button"
          onClick={onMake}
          className="-mt-1 rounded-full border border-dashed border-gray-400 dark:border-gray-500 py-2 text-sm text-gray-800 dark:text-gray-100 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          ✏️ Make your own challenge from this sheet
        </button>
      )}
      <Countdown />
    </div>
  );
};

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
    const id = window.setInterval(() => setLeft(msUntilNextDay(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.floor(left / 1000);
  return (
    <div className="border-t border-gray-200 dark:border-gray-700 pt-3 text-center">
      <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">Next Crease in</p>
      <p className="text-2xl font-semibold tabular-nums text-gray-900 dark:text-white" aria-live="off">
        {pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}
      </p>
    </div>
  );
};
