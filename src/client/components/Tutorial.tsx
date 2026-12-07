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
import { sfx } from '../sfx';
import { landingOffset } from '../landing';
import { fitCell, useSize } from '../fit';
import { tilt } from '../tilt';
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
  onClose,
}: {
  onClose: (finished: boolean) => void;
}) => {
  // The board fills the space the text and buttons leave.
  const [slotRef, slot] = useSize();
  const cellSize = fitCell(slot, TUTORIAL.w, TUTORIAL.h);
  const [stage, setStage] = useState<Stage>('front');
  const [folds, setFolds] = useState<Fold[]>([]);
  const [peek, setPeek] = useState(false);
  const [lastWasFold, setLastWasFold] = useState(false);
  const sheet = useMemo(() => replay(START, folds), [folds]);
  const lost = !onTrack(folds);

  const enterFrom = useMemo(() => {
    const last = folds[folds.length - 1];
    if (!last || !lastWasFold || cellSize === null) return null;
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
      sfx.match();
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
    <div className="desk screen flex flex-col p-3">
      <div className="play flex-1 min-h-0 w-full">
        <div className="[grid-area:head] w-full max-w-sm flex flex-col gap-3">
          <header className="w-full flex items-start justify-between">
            <div>
              <h1 className="font-marker text-3xl leading-9 text-ink">
                How to play
              </h1>
              <p className="text-base leading-6 text-ink/80">
                Practice sheet · not scored
              </p>
              <div className="mt-1 flex items-center gap-1.5 text-[15px] text-ink/80">
                paper back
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
              className={`polaroid mt-1 rotate-3 flex flex-col items-center ${stage === 'goal' || stage === 'done' ? '' : 'invisible'}`}
            >
              <span className="pin" aria-hidden="true" />
              <div
                className="polaroid-photo"
                style={stage === 'goal' ? glowForever : undefined}
              >
                <PatternView
                  pattern={TUTORIAL.target}
                  palette={TUTORIAL.palette}
                  cellSize={22}
                />
              </div>
              <span className="font-marker text-lg leading-7">make this!</span>
            </div>
          </header>

          <section className="sticky-note w-full min-h-[9.5rem] px-4 py-3 -rotate-1 flex flex-col gap-2">
            <p className="text-sm text-paper-ink/70">
              Step {stepNo} of {STEPS.length - 1}
            </p>
            <p className="text-lg leading-6" role="status" aria-live="polite">
              {lost ? (
                <>
                  Oops, that fold went a different way. Tap <b>Undo</b> to take
                  it back.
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
                  className="paper-btn paper-orange h-11 px-6 text-[22px]"
                  style={tilt(-1.5)}
                  onClick={() => setStage(stage === 'front' ? 'flip' : 'goal')}
                >
                  Next
                </button>
              ) : stage === 'done' ? (
                <button
                  type="button"
                  autoFocus
                  className="paper-btn paper-orange h-11 px-6 text-[22px]"
                  style={tilt(-1.5)}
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
                  className="text-base text-paper-ink/80 underline underline-offset-2 cursor-pointer"
                  onClick={() => onClose(false)}
                >
                  Skip tutorial
                </button>
              )}
            </div>
          </section>
        </div>

        <div
          ref={slotRef}
          className="[grid-area:board] relative w-full h-full min-h-0"
        >
          <div className="absolute inset-0 flex items-center justify-center">
            {stage === 'done' && (
              <Confetti colors={[...TUTORIAL.palette, '#ffd166']} />
            )}
            {cellSize !== null && (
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
            )}
          </div>
        </div>

        <div
          className={`[grid-area:ctrl] flex gap-3 pb-1 ${stage === 'done' ? 'invisible' : ''}`}
        >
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
    aria-pressed={active || undefined}
    style={tilt(
      active ? 2 : -2,
      glow ? { animation: 'tag-nudge 1.2s ease-in-out infinite' } : {}
    )}
    className="paper-btn tag paper-white h-11 pl-5 pr-3 text-xl whitespace-nowrap"
  >
    {children}
  </button>
);
