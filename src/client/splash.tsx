import './fonts';
import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { PatternView } from './components/PatternView';
import { visiblePattern } from '../shared/fold';
import { FitBox } from './components/FitBox';
import { cardLine, tilt } from './tilt';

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
    ? Math.min(
        28,
        Math.floor(96 / Math.max(init.puzzle.target.w, init.puzzle.target.h))
      )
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
  const nudge =
    init?.isToday && !result && streak > 0
      ? `🔥 Keep your ${streak}-day streak going`
      : null;
  const bonus = init?.bonus ?? null;

  return (
    <div className="desk screen relative text-ink">
      <FitBox>
        <div className="flex flex-col items-center gap-3 p-4">
          <div
            className="index-card relative px-6 pt-2.5 pb-2 -rotate-2 text-center"
            style={cardLine('2.95rem')}
          >
            <span
              className="tape -top-2.5 left-1/2 -ml-10 rotate-3"
              aria-hidden="true"
            />
            {challenge ? (
              <>
                <h1 className="font-marker text-[30px] leading-9">
                  Crease challenge
                </h1>
                <p className="text-base leading-6">
                  made by u/{challenge.author}
                  {challenge.featuredOn && (
                    <span className="text-pen"> · ⭐ bonus puzzle</span>
                  )}
                </p>
              </>
            ) : (
              <h1 className="font-marker text-[30px] leading-9">
                Crease{init ? ` #${init.puzzle.number}` : ''}
              </h1>
            )}
          </div>
          {init && (
            <>
              {/* The whole game in one glance: this sheet, folded, becomes that. */}
              <div className="flex items-center gap-4">
                <figure className="flex flex-col items-center gap-1.5 -rotate-2">
                  <PatternView
                    pattern={visiblePattern(init.puzzle.start)}
                    palette={init.puzzle.palette}
                    cellSize={16}
                  />
                  <figcaption className="font-marker text-lg leading-6">
                    fold this
                  </figcaption>
                </figure>
                <svg
                  width="48"
                  height="20"
                  viewBox="0 0 48 20"
                  className="mb-6 text-ink"
                  aria-hidden="true"
                >
                  <path
                    d="M3 11c12-5 26-5 39-1M35 4l7 6-8 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <figure className="flex flex-col items-center gap-1.5 rotate-2">
                  <PatternView
                    pattern={init.puzzle.target}
                    palette={init.puzzle.palette}
                    cellSize={targetCell}
                  />
                  <figcaption className="font-marker text-lg leading-6">
                    into this
                  </figcaption>
                </figure>
              </div>
              <p className="text-lg leading-6">
                {result
                  ? `Solved in ${result.folds} folds (par ${result.par}) · 🔥 ${init.streak.current}`
                  : `Par ${init.puzzle.par} · can you match it?`}
              </p>
              {nudge && (
                <p className="text-lg leading-6 text-accent">{nudge}</p>
              )}
              {crowd && (
                <p className="text-base leading-5 text-ink/80">{crowd}</p>
              )}
              {bonus && (
                <p className="text-base leading-5 text-accent">
                  ⭐ Bonus today: u/{bonus.author}’s challenge (par {bonus.par})
                </p>
              )}
            </>
          )}
          <button
            type="button"
            className="paper-btn paper-orange mt-1 h-12 px-8 text-2xl"
            style={tilt(-2)}
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          >
            {result ? 'See results' : 'Start folding'}
          </button>
        </div>
      </FitBox>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
