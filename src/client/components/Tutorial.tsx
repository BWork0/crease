import { useMemo, useState, type ReactNode } from 'react';
import {
  createSheet,
  matchesPattern,
  replay,
  undersidePattern,
  type Fold,
} from '../../shared/fold';
import { TUTORIAL } from '../../shared/tutorial';
import { buzz } from '../haptics';
import { landingOffset } from '../landing';
import { Board } from './Board';
import { Confetti } from './Confetti';
import { PatternView } from './PatternView';

/** The steps, in order. `oops` is not a step: it is any off-track fold. */
type Stage = 'front' | 'flip' | 'back' | 'fold' | 'flap' | 'goal' | 'done';
const STEPS: Stage[] = [
  'front',
  'flip',
  'back',
  'fold',
  'flap',
  'goal',
  'done',
];

const START = createSheet(
  TUTORIAL.w,
  TUTORIAL.h,
  TUTORIAL.front,
  TUTORIAL.back
);
const BACK = undersidePattern(START);

const sameFold = (a: Fold, b: Fold | undefined) =>
  b !== undefined && a.side === b.side && a.line === b.line;
const onTrack = (folds: Fold[]) =>
  folds.every((f, i) => sameFold(f, TUTORIAL.solution[i]));

const glowForever = { animation: 'goal-glow 1.2s ease-in-out infinite' };

/**
 * A guided practice round on a small sheet (never submitted): front and
 * back, one guided fold, then one fold to match a goal. `onClose(true)`
 * after the last step, `onClose(false)` when skipped.
 */
export const Tutorial = ({
  cellSize,
  onClose,
}: {
  cellSize: number;
  onClose: (finished: boolean) => void;
}) => {
  const [stage, setStage] = useState<Stage>('front');
  const [folds, setFolds] = useState<Fold[]>([]);
  const [peek, setPeek] = useState(false);
  const [lastWasFold, setLastWasFold] = useState(false);
  const sheet = useMemo(() => replay(START, folds), [folds]);
  const lost = !onTrack(folds);

  const enterFrom = useMemo(() => {
    const last = folds[folds.length - 1];
    if (!last || !lastWasFold) return null;
    return landingOffset(
      replay(START, folds.slice(0, -1)),
      last,
      sheet,
      cellSize
    );
  }, [folds, lastWasFold, sheet, cellSize]);

  const fold = (f: Fold) => {
    const next = [...folds, f];
    setFolds(next);
    setLastWasFold(true);
    if (!onTrack(next)) return;
    if (matchesPattern(replay(START, next), TUTORIAL.target)) {
      buzz([15, 40, 25]);
      setStage('done');
    } else if (stage === 'fold') {
      setStage('flap');
    }
  };
  const undo = () => {
    setFolds(folds.slice(0, -1));
    setLastWasFold(false);
  };
  const togglePeek = () => {
    setPeek(!peek);
    if (!peek && stage === 'flip') setStage('back');
    if (peek && stage === 'back') setStage('fold');
  };

  const folding = stage === 'fold' || stage === 'goal';
  const stepNo = Math.min(STEPS.indexOf(stage) + 1, STEPS.length - 1);

  const text: Record<Stage, ReactNode> = {
    front: (
      <>
        This is a sheet of paper. The side you see now is its <b>front</b>.
      </>
    ),
    flip: (
      <>
        Paper has two sides. Tap <b>Flip over</b> below to look at the{' '}
        <b>back</b>.
      </>
    ),
    back: (
      <>
        This is the <b>back</b>: plain cream. (On some days it has a pattern.
        The little “Paper back” square always shows it.) Tap <b>Flip back</b>.
      </>
    ),
    fold: (
      <>
        Now fold! Tap the dashed line under the <b>hand</b>. Then tap where the
        hand moves to.
      </>
    ),
    flap: (
      <>
        See the cream strip? The part you folded <b>flipped over</b>, so now it
        shows its back. Every fold mixes front and back.
      </>
    ),
    goal: (
      <>
        This is the game: make your sheet look like <b>Make this</b> ↗{'︎'}. One
        more fold does it. Try it, or follow the hand.
      </>
    ),
    done: (
      <>
        <b>You did it!</b> 2 folds is <b>par</b>, the fewest possible. Every day
        there is a new sheet: match it in as few folds as you can. Tip: you can
        also drag a side across a line.
      </>
    ),
  };

  return (
    <div className="mat flex flex-col items-center gap-4 min-h-screen p-4">
      <header className="w-full max-w-sm flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">How to play</h1>
          <p className="text-sm text-white/75">Practice sheet · not scored</p>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-white/75">
            Paper back
            <span
              className="rounded-sm"
              style={stage === 'back' ? glowForever : undefined}
            >
              <PatternView
                pattern={BACK}
                palette={TUTORIAL.palette}
                cellSize={3}
                gridLines={false}
              />
            </span>
          </div>
        </div>
        <div
          className={`flex flex-col items-center gap-1 ${stage === 'goal' || stage === 'done' ? '' : 'invisible'}`}
        >
          <span className="text-[11px] uppercase tracking-wider text-white/75">
            Make this
          </span>
          <div
            className="rounded-sm"
            style={stage === 'goal' ? glowForever : undefined}
          >
            <PatternView
              pattern={TUTORIAL.target}
              palette={TUTORIAL.palette}
              cellSize={22}
            />
          </div>
        </div>
      </header>

      <section className="w-full max-w-sm min-h-[11.25rem] rounded-2xl bg-black/30 p-4 text-white flex flex-col gap-3">
        <p className="text-[11px] uppercase tracking-wider text-white/60">
          Step {stepNo} of {STEPS.length - 1}
        </p>
        <p className="leading-snug" role="status" aria-live="polite">
          {lost ? (
            <>
              Oops, that fold went a different way. Tap <b>Undo</b> to take it
              back.
            </>
          ) : (
            text[stage]
          )}
        </p>
        <div className="mt-auto flex items-center justify-between gap-3">
          {stage === 'front' || (stage === 'flap' && !lost) ? (
            <button
              type="button"
              autoFocus
              className="rounded-full bg-[#d93900] px-6 py-2 font-medium cursor-pointer"
              onClick={() => setStage(stage === 'front' ? 'flip' : 'goal')}
            >
              Next
            </button>
          ) : stage === 'done' ? (
            <button
              type="button"
              autoFocus
              className="rounded-full bg-[#d93900] px-6 py-2 font-medium cursor-pointer"
              onClick={() => onClose(true)}
            >
              Play today’s Crease
            </button>
          ) : (
            <span />
          )}
          {stage !== 'done' && (
            <button
              type="button"
              className="text-sm text-white/70 underline underline-offset-2 cursor-pointer"
              onClick={() => onClose(false)}
            >
              Skip tutorial
            </button>
          )}
        </div>
      </section>

      <div className="relative flex-1 flex items-center justify-center min-h-[280px]">
        {stage === 'done' && (
          <Confetti colors={[...TUTORIAL.palette, '#ffd166']} />
        )}
        <Board
          key={folds.length}
          sheet={sheet}
          palette={TUTORIAL.palette}
          cellSize={cellSize}
          peek={peek}
          enterFrom={enterFrom}
          coach={
            folding && !lost
              ? (TUTORIAL.solution[folds.length] ?? false)
              : false
          }
          idleHint=""
          disabled={!folding || lost}
          celebrate={stage === 'done'}
          onFold={fold}
        />
      </div>

      <div className={`flex gap-3 pb-2 ${stage === 'done' ? 'hidden' : ''}`}>
        <TutorialButton onClick={undo} disabled={!lost} glow={lost}>
          Undo
        </TutorialButton>
        <TutorialButton
          onClick={togglePeek}
          disabled={stage !== 'flip' && stage !== 'back' && stage !== 'goal'}
          active={peek}
          glow={stage === 'flip' || stage === 'back'}
        >
          {peek ? 'Flip back' : 'Flip over'}
        </TutorialButton>
      </div>
    </div>
  );
};

const TutorialButton = ({
  onClick,
  disabled,
  active = false,
  glow,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  active?: boolean;
  glow: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    style={glow ? glowForever : undefined}
    className={`rounded-full border px-5 py-2 text-white disabled:opacity-35 cursor-pointer transition-colors ${
      active ? 'bg-white/20 border-white' : 'border-white/45 hover:bg-white/10'
    }`}
  >
    {children}
  </button>
);
