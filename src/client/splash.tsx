import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { PatternView } from './components/PatternView';
import { visiblePattern } from '../shared/fold';

/** Inline feed view: keep it light, the board lives in game.html. */
export const Splash = () => {
  const [init, setInit] = useState<InitResponse | null>(null);

  useEffect(() => {
    const load = async () => {
      const res = await fetch('/api/init');
      if (res.ok) setInit(await res.json());
    };
    void load();
  }, []);

  const result = init?.result;
  // The goal drawn at about the start sheet's size (96px), capped for tiny goals.
  const targetCell = init
    ? Math.min(28, Math.floor(96 / Math.max(init.puzzle.target.w, init.puzzle.target.h)))
    : 16;
  const players = init?.players ?? 0;
  const challenge = init?.challenge ?? null;
  const crowd = !init
    ? null
    : challenge
      ? players === 0
        ? 'Be the first to solve it'
        : `${players} ${players === 1 ? 'player' : 'players'} solved it`
      : !init.isToday
      ? `${players} ${players === 1 ? 'player' : 'players'} folded this one`
      : players === 0
        ? 'Be the first to fold today'
        : `${players} ${players === 1 ? 'person has' : 'people have'} folded today`;
  // Streak nudge: only for a live streak that today's puzzle can extend.
  const streak = init?.streak.current ?? 0;
  const nudge = init?.isToday && !result && streak > 0 ? `🔥 Keep your ${streak}-day streak going` : null;
  const bonus = init?.bonus ?? null;

  return (
    <div className="mat flex flex-col justify-center items-center min-h-screen gap-3 p-4">
      {challenge ? (
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">Crease challenge</h1>
          <p className="text-sm text-white/80">
            made by u/{challenge.author}
            {challenge.featuredOn && <span className="text-[#ffd166]"> · ⭐ bonus puzzle</span>}
          </p>
        </div>
      ) : (
        <h1 className="text-2xl font-bold text-white">
          Crease{init ? ` #${init.puzzle.number}` : ''}
        </h1>
      )}
      {init && (
        <>
          {/* The whole game in one glance: this sheet, folded, becomes that. */}
          <div className="flex items-center gap-4">
            <figure className="flex flex-col items-center gap-1.5">
              <PatternView pattern={visiblePattern(init.puzzle.start)} palette={init.puzzle.palette} cellSize={16} />
              <figcaption className="text-[11px] uppercase tracking-wider text-white/65">Fold this</figcaption>
            </figure>
            <span className="text-2xl text-[#ffd166] pb-5" aria-hidden="true">
              →
            </span>
            <figure className="flex flex-col items-center gap-1.5">
              <PatternView pattern={init.puzzle.target} palette={init.puzzle.palette} cellSize={targetCell} />
              <figcaption className="text-[11px] uppercase tracking-wider text-white/65">Into this</figcaption>
            </figure>
          </div>
          <p className="text-sm text-white/80">
            {result
              ? `Solved in ${result.folds} folds (par ${result.par}) · 🔥 ${init.streak.current}`
              : `Par ${init.puzzle.par} · can you match it?`}
          </p>
          {nudge && <p className="text-sm font-medium text-[#ffd166]">{nudge}</p>}
          {crowd && <p className="text-xs text-white/65">{crowd}</p>}
          {bonus && (
            <p className="text-xs text-[#ffd166]">
              ⭐ Bonus today: u/{bonus.author}’s challenge (par {bonus.par})
            </p>
          )}
        </>
      )}
      <button
        type="button"
        className="rounded-full bg-[#d93900] text-white h-10 px-6 font-medium cursor-pointer hover:bg-[#c23300]"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        {result ? 'See results' : 'Start folding'}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
