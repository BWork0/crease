import './index.css';

import { StrictMode, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import { foldShift, isVertical, replay, undersidePattern, type Fold } from '../shared/fold';
import { Board, type Offset } from './components/Board';
import { PatternView } from './components/PatternView';
import { Confetti } from './components/Confetti';
import { ResultCard } from './components/ResultCard';
import { buzz } from './haptics';
import { useCrease } from './hooks/useCrease';

/** The goal picture's cells: big enough to read, at most ~100px on its long side. */
const goalCellSize = (w: number, h: number) =>
  Math.max(12, Math.min(22, Math.floor(100 / Math.max(w, h))));

/** How long the matched sheet stays on screen before the result card. */
const CELEBRATE_MS = 1400;

const COACH_KEY = 'crease:coached';
/** Best effort: storage can be blocked inside the post's iframe. */
const wasCoached = (): boolean => {
  try {
    return window.localStorage.getItem(COACH_KEY) === '1';
  } catch {
    return false;
  }
};
const markCoached = () => {
  try {
    window.localStorage.setItem(COACH_KEY, '1');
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
  // Remembered once the player has folded, so later visits start clean.
  const [firstVisit] = useState(() => !wasCoached());
  const foldCount = game.folds.length;
  useEffect(() => {
    if (firstVisit && foldCount > 0) markCoached();
  }, [firstVisit, foldCount]);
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
    const shift = foldShift(before, last);
    if (isVertical(last.side)) {
      return { dx: (shift + (game.sheet.w - before.w) / 2) * cellSize, dy: 0 };
    }
    return { dx: 0, dy: (shift + (game.sheet.h - before.h) / 2) * cellSize };
  }, [game.folds, game.lastAction, game.init, game.sheet, cellSize]);

  // The back as "Flip over" shows it, for the header swatch.
  const back = useMemo(() => (game.init ? undersidePattern(game.init.puzzle.start) : null), [game.init]);

  if (game.phase === 'loading') {
    return <Screen><p className="text-white/80 m-auto">Unfolding today's sheet…</p></Screen>;
  }
  if (game.phase === 'error' || !game.init || !game.sheet) {
    return <Screen><p className="text-red-200 m-auto">{game.error ?? 'Something went wrong'}</p></Screen>;
  }

  const { puzzle, username } = game.init;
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
          <h1 className="text-xl font-bold text-white">Crease #{puzzle.number}</h1>
          <p className="text-sm text-white/75">
            {game.phase === 'solved' ? `Par ${puzzle.par}` : `${game.folds.length} / par ${puzzle.par} folds`}
            {!game.init.isToday && ' · archive'}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-white/75">
            Paper back
            {back && (
              <span className="rounded-sm" style={tip === 'back' ? glow : undefined}>
                <PatternView pattern={back} palette={puzzle.palette} cellSize={3} gridLines={false} />
              </span>
            )}
          </p>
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
          number={puzzle.number}
          outcome={game.outcome}
          shared={game.shared}
          canShare={username !== null}
          onShare={() => void share()}
          onPractice={game.practice}
        />
      ) : (
        <>
          <div className="relative flex-1 flex items-center justify-center min-h-[340px]">
            {celebrating && <Confetti colors={[...puzzle.palette, '#ffd166']} />}
            <Board
              key={game.folds.length}
              sheet={game.sheet}
              palette={puzzle.palette}
              cellSize={cellSize}
              peek={game.peek}
              enterFrom={enterFrom}
              coach={coach && foldCount === 0}
              idleHint={
                tip === 'goal'
                  ? `Now match “Make this” ↗\uFE0E · par ${puzzle.par}`
                  : tip === 'back'
                    ? 'Folded parts show the paper’s back ↖\uFE0E'
                    : undefined
              }
              disabled={game.phase !== 'playing' || game.solved}
              celebrate={game.solved}
              autoFocus={keyboardFolding}
              onFold={(fold, via) => {
                setKeyboardFolding(via === 'keyboard');
                game.fold(fold);
              }}
            />
          </div>
          {game.solved && (
            <p className="text-lg font-bold text-[#ffd166]" role="status">
              Matched in {game.folds.length} {game.folds.length === 1 ? 'fold' : 'folds'}{' '}
              {game.folds.length <= puzzle.par ? '⛳ par!' : `· +${game.folds.length - puzzle.par} over par`}
            </p>
          )}
          {game.phase === 'solved' && game.error && <p className="text-sm text-amber-200">{game.error}</p>}
          <div className="flex gap-3 pb-2">
            <ControlButton onClick={game.undo} disabled={locked || game.folds.length === 0}>Undo</ControlButton>
            <ControlButton onClick={() => game.setPeek(!game.peek)} disabled={locked} active={game.peek}>
              {game.peek ? 'Flip back' : 'Flip over'}
            </ControlButton>
            <ControlButton onClick={game.reset} disabled={locked || game.folds.length === 0}>Reset</ControlButton>
          </div>
        </>
      )}
    </Screen>
  );
};

const Screen = ({ children }: { children: ReactNode }) => (
  <div className="mat flex flex-col items-center gap-4 min-h-screen p-4">{children}</div>
);

const ControlButton = ({
  onClick,
  disabled,
  active = false,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  active?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`rounded-full border px-5 py-2 text-white disabled:opacity-35 cursor-pointer transition-colors ${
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
