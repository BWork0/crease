import './index.css';

import { StrictMode, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import { nextHint, replay, undersidePattern, type Fold, type Hint } from '../shared/fold';
import { Board, type Offset } from './components/Board';
import { PatternView } from './components/PatternView';
import { Confetti } from './components/Confetti';
import { Maker } from './components/Maker';
import { ResultCard } from './components/ResultCard';
import { Sheet3D } from './components/Sheet3D';
import { Tutorial } from './components/Tutorial';
import { buzz } from './haptics';
import { landingOffset } from './landing';
import { DEFAULT_VIEW, type View3D } from './view3d';
import { useCrease } from './hooks/useCrease';

/** The goal picture's cells: big enough to read, at most ~100px on its long side. */
const goalCellSize = (w: number, h: number) =>
  Math.max(12, Math.min(22, Math.floor(100 / Math.max(w, h))));

/** How long the matched sheet stays on screen before the result card. */
const CELEBRATE_MS = 1400;

/**
 * Device copies of the first-visit steps. Inside Reddit the device storage
 * is not kept reliably, so for logged-in players the server remembers them
 * (`InitResponse.onboarding`); these cover logged-out players and the
 * preview.
 */
/** Set once the player has folded (no more first-visit hand hints). */
const COACH_KEY = 'crease:coached';
/** Set once the tutorial was finished or skipped (no more welcome box). */
const TUTORIAL_KEY = 'crease:tutorial';
/** Best effort: storage can be blocked inside the post's iframe. */
const readFlag = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
const setFlag = (key: string) => {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Not saved; the hints show again next visit.
  }
};

const boardCellSize = (columns: number) =>
  Math.max(28, Math.min(56, Math.floor((Math.min(window.innerWidth, 440) - 48) / columns)));

export const App = () => {
  const game = useCrease();
  const [cellSize] = useState(() => boardCellSize(6));
  // Keyboard folds keep focus on the (remounted) board.
  const [keyboardFolding, setKeyboardFolding] = useState(false);
  // First visit: hand hints until the first fold, then one tip about the goal.
  // "Seen" = this device remembers it, or the server does for this account
  // (players who solved before always count as seen).
  const [onDevice] = useState(() => ({ tutorial: readFlag(TUTORIAL_KEY), coached: readFlag(COACH_KEY) }));
  const seen = {
    tutorial: onDevice.tutorial || (game.init?.onboarding.tutorial ?? false),
    coached: onDevice.coached || (game.init?.onboarding.coached ?? false),
  };
  const [tutorialDone, setTutorialDone] = useState(false);
  const [welcomeClosed, setWelcomeClosed] = useState(false);
  // Fixed for the visit: marking "coached" at the first fold must not cut off the tips after it.
  const firstVisit = !seen.coached && !tutorialDone;
  const foldCount = game.folds.length;
  const { markSeen } = game;
  useEffect(() => {
    if (!firstVisit || foldCount !== 1) return;
    setFlag(COACH_KEY);
    markSeen('coached');
  }, [firstVisit, foldCount, markSeen]);
  // Brand-new players get a welcome box offering the tutorial.
  const welcome = !welcomeClosed && !seen.tutorial && !seen.coached;
  const [tutorial, setTutorial] = useState(false);
  // "Make your own": fold this post's sheet into a new challenge.
  const [making, setMaking] = useState(false);
  const closeTutorial = (finished: boolean) => {
    setTutorial(false);
    setWelcomeClosed(true);
    setFlag(TUTORIAL_KEY);
    markSeen('tutorial');
    if (finished) {
      // They have folded now: no hand hints on the real sheet.
      setFlag(COACH_KEY);
      markSeen('coached');
      setTutorialDone(true);
    }
  };
  const coach = firstVisit && !game.solved && game.phase === 'playing';
  // One-line tips after the first two folds, each pointing at the header.
  const tip = coach && foldCount === 1 ? 'goal' : coach && foldCount === 2 ? 'back' : null;
  const glow = { animation: 'goal-glow 1.2s ease-in-out 3' };

  // Solve celebration: hold the matched sheet (pop, paper bits) before the
  // result card. Tied to this exact fold sequence, so a practice re-solve
  // celebrates again.
  const [celebratedFolds, setCelebratedFolds] = useState<Fold[] | null>(null);
  const celebrating = game.solved && celebratedFolds !== game.folds;
  // Saving or saved: the controls would do nothing, so show them disabled.
  const locked = game.phase !== 'playing';
  // Hints: worked out from the current folds; 1st press shows the line,
  // 2nd the side. Tied to this exact fold list, so any change clears it.
  const [hint, setHint] = useState<{ folds: Fold[]; level: 1 | 2; result: Hint | null } | null>(null);
  const [thinking, setThinking] = useState(false);
  const hintMemo = useRef(new Map<string, Fold[] | null>());
  const activeHint = hint && hint.folds === game.folds && !game.solved ? hint : null;
  const hintFold = activeHint?.result?.kind === 'fold' ? activeHint.result.fold : null;
  const hintUndo = activeHint?.result?.kind === 'undo' ? activeHint.result.count : 0;
  const canHint =
    game.phase === 'playing' && !game.solved && !thinking && !(activeHint && (activeHint.level === 2 || !hintFold));
  const askHint = () => {
    if (!game.init || !canHint) return;
    setThreeD(false);
    game.setPeek(false);
    if (activeHint) {
      setHint({ ...activeHint, level: 2 });
      game.countHint();
      return;
    }
    const { start, target, par } = game.init.puzzle;
    const folds = game.folds;
    setThinking(true);
    // Let "Thinking…" paint before the search (up to a few hundred ms).
    window.setTimeout(() => {
      const result = nextHint(start, folds, target, par + 2, hintMemo.current);
      setHint({ folds, level: 1, result });
      setThinking(false);
      if (result) game.countHint();
    }, 30);
  };
  const hintText =
    hintUndo > 0
      ? hintUndo === game.folds.length
        ? '💡 Not this way: tap Reset to start over'
        : `💡 Not this way: tap Undo ${hintUndo === 1 ? 'once' : `${hintUndo} times`}`
      : hintFold && activeHint?.level === 1
        ? '💡 Fold along the glowing line'
        : undefined;

  // 3D view: look at the folded stack from any side. Folding stays flat.
  const [threeD, setThreeD] = useState(false);
  const [view3d, setView3d] = useState<View3D>(DEFAULT_VIEW);
  useEffect(() => {
    if (!game.solved) return;
    buzz([15, 40, 25]);
    const folds = game.folds;
    const id = window.setTimeout(() => setCelebratedFolds(folds), CELEBRATE_MS);
    return () => window.clearTimeout(id);
  }, [game.solved, game.folds]);

  // After a fold, start the new sheet where the paper physically landed.
  const enterFrom = useMemo((): Offset | null => {
    const last = game.folds[game.folds.length - 1];
    if (game.lastAction !== 'fold' || !last || !game.init || !game.sheet) return null;
    const before = replay(game.init.puzzle.start, game.folds.slice(0, -1));
    return landingOffset(before, last, game.sheet, cellSize);
  }, [game.folds, game.lastAction, game.init, game.sheet, cellSize]);

  // The back as "Flip over" shows it, for the header swatch.
  const back = useMemo(() => (game.init ? undersidePattern(game.init.puzzle.start) : null), [game.init]);

  if (game.phase === 'loading') {
    return <Screen><p className="text-white/80 m-auto">Unfolding today's sheet…</p></Screen>;
  }
  if (game.phase === 'error' || !game.init || !game.sheet) {
    return <Screen><p className="text-red-200 m-auto">{game.error ?? 'Something went wrong'}</p></Screen>;
  }

  if (tutorial) return <Tutorial cellSize={cellSize} onClose={closeTutorial} />;

  const { puzzle, username, challenge } = game.init;
  if (making) {
    return (
      <Maker
        puzzle={puzzle}
        cellSize={cellSize}
        challengesLeft={game.init.challengesLeft}
        onPost={game.postChallenge}
        onClose={() => setMaking(false)}
      />
    );
  }
  const title = challenge ? 'Challenge' : `Crease #${puzzle.number}`;
  const share = async () => {
    try {
      await game.share();
      showToast('Posted to the comments');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share');
    }
  };

  return (
    <Screen>
      <header className="w-full max-w-sm flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            {title}
            <button
              type="button"
              onClick={() => setTutorial(true)}
              className="size-6 rounded-full border border-white/45 text-sm font-medium text-white/80 hover:bg-white/10 cursor-pointer"
              aria-label="How to play"
              title="How to play"
            >
              ?
            </button>
          </h1>
          {challenge && (
            <p className="text-sm text-white/75">
              by u/{challenge.author}
              {challenge.featuredOn && <span className="text-[#ffd166]"> · ⭐ bonus</span>}
            </p>
          )}
          <p className="text-sm text-white/75">
            {game.phase === 'solved' ? `Par ${puzzle.par}` : `${game.folds.length} / par ${puzzle.par} folds`}
            {game.hints > 0 && game.phase !== 'solved' && ` · 💡 ${game.hints}`}
            {!game.init.isToday && !challenge && ' · archive'}
          </p>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-white/75">
            Paper back
            {back && (
              <span className="rounded-sm" style={tip === 'back' ? glow : undefined}>
                <PatternView pattern={back} palette={puzzle.palette} cellSize={3} gridLines={false} />
              </span>
            )}
          </div>
          <div className={`mt-2 flex items-center gap-2 ${game.solved ? 'invisible' : ''}`}>
            <div className="flex rounded-full border border-white/45 p-0.5 text-xs" role="group" aria-label="View">
              {[false, true].map((is3d) => {
                const on = is3d === threeD;
                return (
                  <button
                    key={is3d ? '3d' : 'flat'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setThreeD(is3d)}
                    className={`rounded-full px-2.5 py-0.5 cursor-pointer ${
                      on ? 'bg-white text-[#23423a] font-semibold' : 'text-white/85'
                    }`}
                  >
                    {is3d ? '3D' : 'Flat'}
                  </button>
                );
              })}
            </div>
            {threeD && (
              <button
                type="button"
                onClick={() => setView3d(DEFAULT_VIEW)}
                className="text-xs text-white/70 underline underline-offset-2 cursor-pointer"
              >
                Reset view
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] uppercase tracking-wider text-white/75">Make this</span>
          <div className="rounded-sm" style={tip === 'goal' ? glow : undefined}>
            <PatternView
              pattern={puzzle.target}
              palette={puzzle.palette}
              cellSize={goalCellSize(puzzle.target.w, puzzle.target.h)}
            />
          </div>
        </div>
      </header>

      {game.phase === 'solved' && game.outcome && !celebrating ? (
        <ResultCard
          title={challenge ? `u/${challenge.author}’s Crease challenge` : `Crease #${puzzle.number}`}
          isChallenge={challenge !== null}
          outcome={game.outcome}
          shared={game.shared}
          canShare={username !== null}
          onShare={() => void share()}
          onPractice={game.practice}
          bonus={game.init.bonus}
          onMake={username && game.init.challengesLeft > 0 ? () => setMaking(true) : null}
        />
      ) : (
        <>
          <div className="relative flex-1 flex items-center justify-center min-h-[340px]">
            {celebrating && <Confetti colors={[...puzzle.palette, '#ffd166']} />}
            {threeD && !game.solved ? (
              <div className="flex flex-col items-center gap-5">
                <Sheet3D
                  start={puzzle.start}
                  folds={game.folds}
                  palette={puzzle.palette}
                  cellSize={cellSize}
                  peek={game.peek}
                  view={view3d}
                  onViewChange={setView3d}
                />
                <p className="text-sm text-white/85 h-5" aria-live="polite">
                  Drag to turn it · switch to Flat to fold
                </p>
              </div>
            ) : (
            <Board
              key={game.folds.length}
              sheet={game.sheet}
              palette={puzzle.palette}
              cellSize={cellSize}
              peek={game.peek}
              enterFrom={enterFrom}
              coach={activeHint?.level === 2 && hintFold ? hintFold : coach && foldCount === 0}
              hintLine={activeHint?.level === 1 ? hintFold : null}
              idleHint={
                hintText ??
                (tip === 'goal'
                  ? `Now match “Make this” ↗\uFE0E · par ${puzzle.par}`
                  : tip === 'back'
                    ? 'Folded parts show the paper’s back ↖\uFE0E'
                    : undefined)
              }
              disabled={game.phase !== 'playing' || game.solved}
              celebrate={game.solved}
              autoFocus={keyboardFolding}
              onFold={(fold, via) => {
                setKeyboardFolding(via === 'keyboard');
                game.fold(fold);
              }}
            />
            )}
          </div>
          {game.solved && (
            <p className="text-lg font-bold text-[#ffd166]" role="status">
              Matched in {game.folds.length} {game.folds.length === 1 ? 'fold' : 'folds'}{' '}
              {game.folds.length <= puzzle.par ? '⛳ par!' : `· +${game.folds.length - puzzle.par} over par`}
            </p>
          )}
          {game.phase === 'solved' && game.error && <p className="text-sm text-amber-200">{game.error}</p>}
          <div className="flex gap-2 pb-2">
            <ControlButton onClick={game.undo} disabled={locked || game.folds.length === 0} glow={hintUndo > 0 && hintUndo < game.folds.length}>
              Undo
            </ControlButton>
            <ControlButton onClick={() => game.setPeek(!game.peek)} disabled={locked} active={game.peek}>
              {game.peek ? 'Flip back' : 'Flip over'}
            </ControlButton>
            <ControlButton onClick={game.reset} disabled={locked || game.folds.length === 0} glow={hintUndo > 0 && hintUndo === game.folds.length}>
              Reset
            </ControlButton>
            <ControlButton
              onClick={askHint}
              disabled={locked || !canHint}
              label={activeHint?.level === 1 && hintFold ? 'Hint: show the side' : 'Hint'}
            >
              {thinking ? '…' : activeHint?.level === 1 && hintFold ? '💡 Side' : '💡 Hint'}
            </ControlButton>
          </div>
        </>
      )}
      {welcome && game.phase === 'playing' && !game.solved && foldCount === 0 && (
        <Welcome
          onStart={() => {
            setWelcomeClosed(true);
            setTutorial(true);
          }}
          onSkip={() => {
            setWelcomeClosed(true);
            setFlag(TUTORIAL_KEY);
            markSeen('tutorial');
          }}
        />
      )}
    </Screen>
  );
};

/** First visit: offer the tutorial before the real sheet. */
const Welcome = ({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-6">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      className="w-full max-w-xs rounded-2xl bg-white dark:bg-gray-800 p-5 shadow-lg flex flex-col gap-3 text-center"
    >
      <p className="text-4xl" aria-hidden="true">
        👋
      </p>
      <h2 id="welcome-title" className="text-xl font-bold text-gray-900 dark:text-white">
        First time folding?
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Crease is a daily paper-folding puzzle: fold the sheet until it looks like the small picture. A one-minute
        practice round shows you how.
      </p>
      <button
        type="button"
        autoFocus
        onClick={onStart}
        className="rounded-full bg-[#d93900] text-white py-2 font-medium cursor-pointer"
      >
        Show me how
      </button>
      <button
        type="button"
        onClick={onSkip}
        className="rounded-full border border-gray-300 dark:border-gray-600 py-2 text-gray-700 dark:text-gray-200 cursor-pointer"
      >
        Skip, I’ll figure it out
      </button>
    </div>
  </div>
);

const Screen = ({ children }: { children: ReactNode }) => (
  <div className="mat flex flex-col items-center gap-4 min-h-screen p-4">{children}</div>
);

const ControlButton = ({
  onClick,
  disabled,
  active = false,
  glow = false,
  label,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  active?: boolean;
  /** Pulse to draw the eye (a hint points at this button). */
  glow?: boolean;
  /** Accessible name, when the visible text is an emoji or "…". */
  label?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    style={glow ? { animation: 'goal-glow 1.2s ease-in-out infinite' } : undefined}
    className={`rounded-full border px-3 py-2 text-white disabled:opacity-35 cursor-pointer transition-colors whitespace-nowrap ${
      active ? 'bg-white/20 border-white' : 'border-white/45 hover:bg-white/10'
    }`}
  >
    {children}
  </button>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
