import './index.css';

import { StrictMode, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import { foldShift, isVertical, replay, undersidePattern } from '../shared/fold';
import { Board, type Offset } from './components/Board';
import { PatternView } from './components/PatternView';
import { ResultCard } from './components/ResultCard';
import { useCrease } from './hooks/useCrease';

const boardCellSize = (columns: number) =>
  Math.max(28, Math.min(56, Math.floor((Math.min(window.innerWidth, 440) - 48) / columns)));

export const App = () => {
  const game = useCrease();
  const [cellSize] = useState(() => boardCellSize(6));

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
            {back && <PatternView pattern={back} palette={puzzle.palette} cellSize={3} gridLines={false} />}
          </p>
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] uppercase tracking-wider text-white/75">Make this</span>
          <PatternView pattern={puzzle.target} palette={puzzle.palette} cellSize={14} />
        </div>
      </header>

      {game.phase === 'solved' && game.outcome ? (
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
          <div className="flex-1 flex items-center justify-center min-h-[340px]">
            <Board
              key={game.folds.length}
              sheet={game.sheet}
              palette={puzzle.palette}
              cellSize={cellSize}
              peek={game.peek}
              enterFrom={enterFrom}
              disabled={game.phase !== 'playing' || game.solved}
              onFold={game.fold}
            />
          </div>
          {game.solved && (
            <p className="text-sm font-medium text-[#ffd166]">
              {game.phase === 'submitting' ? 'Matched! Saving…' : `Matched in ${game.folds.length} folds`}
            </p>
          )}
          {game.phase === 'solved' && game.error && <p className="text-sm text-amber-200">{game.error}</p>}
          <div className="flex gap-3 pb-2">
            <ControlButton onClick={game.undo} disabled={game.folds.length === 0}>Undo</ControlButton>
            <ControlButton onClick={() => game.setPeek(!game.peek)} disabled={false} active={game.peek}>
              {game.peek ? 'Flip back' : 'Flip over'}
            </ControlButton>
            <ControlButton onClick={game.reset} disabled={game.folds.length === 0}>Reset</ControlButton>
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
