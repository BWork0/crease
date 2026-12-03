import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { PatternView } from './components/PatternView';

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

  return (
    <div className="mat flex flex-col justify-center items-center min-h-screen gap-3 p-4">
      <h1 className="text-2xl font-bold text-white">
        Crease{init ? ` #${init.puzzle.number}` : ''}
      </h1>
      {init && (
        <>
          <PatternView pattern={init.puzzle.target} palette={init.puzzle.palette} cellSize={22} />
          <p className="text-sm text-white/80">
            {result
              ? `Solved in ${result.folds} folds (par ${result.par}) · 🔥 ${init.streak.current}`
              : `Fold the sheet into this pattern · par ${init.puzzle.par}`}
          </p>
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
