import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { navigateTo, showToast } from '@devvit/web/client';
import {
  MAX_CHALLENGES_PER_DAY,
  type ChallengeResponse,
} from '../../shared/api';
import {
  CHALLENGE_MAX_FOLDS,
  CHALLENGE_MIN_PAR,
  checkChallenge,
  replay,
  undersidePattern,
  visiblePattern,
  type ChallengeCheck,
  type Fold,
  type Puzzle,
  type Sheet,
} from '../../shared/fold';
import {
  MAKER_PALETTES,
  PAPER_SIZE,
  PATTERNS,
  paperOf,
  paperSheet,
  patternBits,
  randomPaper,
  samePaper,
  sideColor,
  sideView,
  squareAt,
  type Paper,
  type PaperSide,
} from '../../shared/paper';
import { challengeTitle } from '../../shared/share';
import { sfx } from '../sfx';
import { fitCell, useSize } from '../fit';
import { FitBox } from './FitBox';
import { landingOffset } from '../landing';
import { tilt } from '../tilt';
import { Board } from './Board';
import { PaperEditor } from './PaperEditor';
import { PatternView } from './PatternView';

type MakerProps = {
  /** The post's puzzle: its sheet is where the paper starts; its goal can't be reused on it. */
  puzzle: Puzzle;
  challengesLeft: number;
  /** Shown on the post button's note: the challenge is posted from this account. */
  username: string;
  onPost: (paper: Paper, folds: Fold[]) => Promise<ChallengeResponse>;
  onClose: () => void;
};

const SIDES: readonly PaperSide[] = ['front', 'back'];
const glow = { animation: 'goal-glow 1.2s ease-in-out infinite' };

const blankPaper = (): Paper => ({
  palette: 0,
  front: patternBits('front', () => 0),
  back: patternBits('back', () => 0),
});

/**
 * "Make your own", in two steps. Paper: pick colors and patterns for the
 * front and back, and paint single squares. Fold: fold it freely; the top
 * view becomes the goal of a new challenge post. Par is worked out live
 * (shortest way, not the maker's fold count), with the daily puzzles' rules.
 * Folds are kept when going back to change the paper.
 */
export const Maker = ({
  puzzle,
  challengesLeft,
  username,
  onPost,
  onClose,
}: MakerProps) => {
  // The editor (step 1) and the board (step 2) fill the space that is left.
  const [slotRef, slot] = useSize();
  const cellSize = fitCell(slot, PAPER_SIZE, PAPER_SIZE);
  // The paper starts as this post's sheet ("Use this puzzle's sheet" goes back to it).
  const original = useMemo(
    () => paperOf(puzzle.start, puzzle.palette),
    [puzzle.start, puzzle.palette]
  );
  const [paper, setPaper] = useState<Paper>(() => original ?? blankPaper());
  const [step, setStep] = useState<'paper' | 'fold'>('paper');
  const [side, setSide] = useState<PaperSide>('front');
  const [folds, setFolds] = useState<Fold[]>([]);
  const [peek, setPeek] = useState(false);
  const [lastWasFold, setLastWasFold] = useState(false);
  const [checked, setChecked] = useState<{
    start: Sheet;
    folds: Fold[];
    result: ChallengeCheck;
  } | null>(null);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<ChallengeResponse | null>(null);

  const { start, palette } = useMemo(() => paperSheet(paper), [paper]);
  // On this post's own paper its goal is taken (the server also refuses the day's goal).
  const taken = useMemo(
    () => (original && samePaper(original, paper) ? [puzzle.target] : []),
    [original, paper, puzzle.target]
  );
  const sheet = useMemo(() => replay(start, folds), [start, folds]);
  const goal = useMemo(() => visiblePattern(sheet), [sheet]);
  const back = useMemo(() => undersidePattern(start), [start]);
  const enterFrom = useMemo(() => {
    const last = folds[folds.length - 1];
    if (!last || !lastWasFold || cellSize === null) return null;
    return landingOffset(
      replay(start, folds.slice(0, -1)),
      last,
      sheet,
      cellSize
    );
  }, [folds, lastWasFold, start, sheet, cellSize]);

  // The par search can take a few hundred ms: run it after the fold paints.
  useEffect(() => {
    if (step !== 'fold' || folds.length < CHALLENGE_MIN_PAR) return;
    const id = window.setTimeout(() => {
      setChecked({ start, folds, result: checkChallenge(start, folds, taken) });
    }, 450);
    return () => window.clearTimeout(id);
  }, [step, start, folds, taken]);
  const check =
    checked?.folds === folds && checked.start === start ? checked.result : null;
  const ready = check?.ok === true;
  const full = folds.length >= CHALLENGE_MAX_FOLDS;

  const change = (next: Fold[], fold: boolean) => {
    setFolds(next);
    setLastWasFold(fold);
    setError(null);
  };
  const edit = (next: Paper) => {
    setPaper(next);
    setError(null);
  };
  const paint = (i: number, bit: number) => {
    const square = squareAt(side, i % PAPER_SIZE, Math.floor(i / PAPER_SIZE));
    setPaper((prev) => ({
      ...prev,
      [side]: prev[side].map((b, j) => (j === square ? bit : b)),
    }));
  };
  const post = async () => {
    if (!ready || posting) return;
    setPosting(true);
    setError(null);
    try {
      const done = await onPost(paper, folds);
      setPosted(done);
      showToast('Challenge posted');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not post your challenge'
      );
    }
    setPosting(false);
  };

  if (posted) {
    return (
      <Screen>
        <div className="relative flex-1 w-full">
          <FitBox>
            <div className="notebook relative my-3 w-full max-w-xs pl-10 pr-5 py-6 -rotate-1 flex flex-col items-center gap-3 text-center">
              <span
                className="tape -top-2.5 left-1/2 -ml-10 -rotate-3"
                aria-hidden="true"
              />
              <p className="text-4xl" aria-hidden="true">
                🎉
              </p>
              <h2 className="font-marker text-3xl leading-9">
                Challenge posted!
              </h2>
              <PatternView
                pattern={goal}
                palette={palette}
                cellSize={Math.floor(96 / Math.max(goal.w, goal.h))}
              />
              <p className="text-[17px] leading-6">
                Par {posted.par}. Upvotes count: the top-voted challenge of the
                week becomes a bonus puzzle on the daily post.
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => navigateTo(posted.url)}
                className="paper-btn paper-orange w-full h-12 text-[22px]"
                style={tilt(-1.5)}
              >
                See your post
              </button>
              <button
                type="button"
                onClick={onClose}
                className="paper-btn w-full h-11 text-xl"
                style={tilt(1)}
              >
                Done
              </button>
            </div>
          </FitBox>
        </div>
      </Screen>
    );
  }

  if (step === 'paper') {
    const view = sideView(paper, side);
    const other: PaperSide = side === 'front' ? 'back' : 'front';
    const otherView = sideView(paper, other);
    const editorCell = fitCell(slot, PAPER_SIZE, PAPER_SIZE, 48);
    return (
      <Screen>
        <div className="play flex-1 min-h-0 w-full">
          <div className="[grid-area:head] w-full max-w-sm flex flex-col gap-3 pt-1">
            <header className="w-full flex items-start justify-between">
              <div>
                <h1 className="font-marker text-3xl leading-9 text-ink">
                  Make a challenge
                </h1>
                <p className="text-sm text-ink/75">
                  Step 1 of 2 · design your paper
                </p>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-[11px] uppercase tracking-wider text-ink/75">
                  {other}
                </span>
                <PatternView
                  pattern={{
                    w: PAPER_SIZE,
                    h: PAPER_SIZE,
                    colors: otherView.map((b) => sideColor(other, b)),
                  }}
                  palette={palette}
                  cellSize={7}
                  gridLines={false}
                />
              </div>
            </header>

            <div className="w-full max-w-sm flex items-center justify-between">
              <div
                className="flex rounded-full border border-ink/45 p-0.5 text-sm"
                role="group"
                aria-label="Side to edit"
              >
                {SIDES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === side}
                    onClick={() => setSide(s)}
                    className={`rounded-full px-4 py-1 capitalize cursor-pointer ${
                      s === side
                        ? 'bg-ink text-on-ink font-semibold'
                        : 'text-ink/85'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => edit(randomPaper(Math.random))}
                className="paper-btn paper-yellow h-10 px-4 text-lg"
                style={tilt(2)}
              >
                🎲 Surprise me
              </button>
            </div>
          </div>

          <div
            ref={slotRef}
            className="[grid-area:board] relative w-full h-full min-h-0"
          >
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              {editorCell !== null && (
                <PaperEditor
                  bits={view}
                  side={side}
                  palette={palette}
                  cellSize={editorCell}
                  onPaint={paint}
                />
              )}
              <p className="text-sm leading-5 text-ink/75">
                Tap or drag over squares to swap their color
              </p>
            </div>
          </div>

          <div className="[grid-area:ctrl] w-full max-w-sm flex flex-col gap-2.5">
            <section className="w-full flex flex-col gap-1" aria-label="Colors">
              <span className="text-[11px] uppercase tracking-wider text-ink/65">
                Colors
              </span>
              <div className="flex justify-between">
                {MAKER_PALETTES.map((colors, index) => (
                  <button
                    key={colors.join()}
                    type="button"
                    aria-label={`Color set ${index + 1}`}
                    aria-pressed={index === paper.palette}
                    onClick={() => edit({ ...paper, palette: index })}
                    className={`grid grid-cols-2 size-11 overflow-hidden rounded-lg border-2 cursor-pointer ${
                      index === paper.palette ? 'border-glow' : 'border-ink/20'
                    }`}
                  >
                    {[colors[2], colors[3], colors[0], colors[1]].map(
                      (color, k) => (
                        <span key={k} style={{ background: color }} />
                      )
                    )}
                  </button>
                ))}
              </div>
            </section>

            <section
              className="w-full flex flex-col gap-1"
              aria-label={`Patterns for the ${side}`}
            >
              <span className="text-[11px] uppercase tracking-wider text-ink/65">
                Pattern for the {side}
              </span>
              <div className="grid grid-cols-6 gap-2 justify-items-center">
                {PATTERNS.map((pattern) => {
                  const bits = patternBits(side, pattern.at);
                  const on = bits.every((b, i) => b === paper[side][i]);
                  return (
                    <button
                      key={pattern.name}
                      type="button"
                      aria-label={pattern.name}
                      title={pattern.name}
                      aria-pressed={on}
                      onClick={() => edit({ ...paper, [side]: bits })}
                      className={`rounded-md border-2 p-0.5 cursor-pointer ${on ? 'border-glow' : 'border-transparent'}`}
                    >
                      <PatternView
                        pattern={{
                          w: PAPER_SIZE,
                          h: PAPER_SIZE,
                          colors: Array.from(
                            { length: PAPER_SIZE * PAPER_SIZE },
                            (_, i) =>
                              sideColor(
                                side,
                                pattern.at(
                                  i % PAPER_SIZE,
                                  Math.floor(i / PAPER_SIZE)
                                )
                                  ? 1
                                  : 0
                              )
                          ),
                        }}
                        palette={palette}
                        cellSize={6}
                        gridLines={false}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-4 text-xs text-ink/75">
                <button
                  type="button"
                  onClick={() =>
                    edit({ ...paper, [side]: paper[side].map((b) => 1 - b) })
                  }
                  className="underline underline-offset-2 cursor-pointer"
                >
                  Swap the {side}’s colors
                </button>
                {original && !samePaper(original, paper) && (
                  <button
                    type="button"
                    onClick={() => edit(original)}
                    className="underline underline-offset-2 cursor-pointer"
                  >
                    Use this puzzle’s sheet
                  </button>
                )}
              </div>
            </section>

            <div className="w-full flex gap-2 pb-1">
              <button
                type="button"
                onClick={() => {
                  setPeek(false);
                  setStep('fold');
                }}
                className="paper-btn paper-orange flex-1 h-12 text-[22px]"
                style={tilt(-1.5)}
              >
                Next: fold it →
              </button>
              <button
                type="button"
                onClick={onClose}
                className="paper-btn h-12 px-5 text-xl"
                style={tilt(1.5)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </Screen>
    );
  }

  const status: ReactNode = error ? (
    <span className="text-amber-800 dark:text-amber-200">{error}</span>
  ) : folds.length === 0 ? (
    'Fold your paper into a new picture. Other players try to match it.'
  ) : folds.length < CHALLENGE_MIN_PAR ? (
    'Good. Fold at least once more.'
  ) : !check ? (
    'Working out par…'
  ) : !check.ok ? (
    <span className="text-amber-800 dark:text-amber-200">✗ {check.reason}</span>
  ) : (
    <>
      <b className="text-accent">✓ Ready: par {check.par}</b>
      {check.par < folds.length &&
        ` (the shortest way takes ${check.par} folds, not ${folds.length})`}
    </>
  );

  return (
    <Screen>
      <div className="play flex-1 min-h-0 w-full">
        <div className="[grid-area:head] w-full max-w-sm flex flex-col gap-2 pt-1">
          <header className="w-full flex items-start justify-between">
            <div>
              <h1 className="font-marker text-3xl leading-9 text-ink">
                Make a challenge
              </h1>
              <p className="text-sm text-ink/75">
                Step 2 of 2 · {folds.length} / {CHALLENGE_MAX_FOLDS} folds
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-xs text-ink/75">
                Paper back
                <PatternView
                  pattern={back}
                  palette={palette}
                  cellSize={3}
                  gridLines={false}
                />
                <button
                  type="button"
                  onClick={() => {
                    setPeek(false);
                    setStep('paper');
                  }}
                  disabled={posting}
                  className="ml-2 underline underline-offset-2 cursor-pointer"
                >
                  ← Change paper
                </button>
              </div>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] uppercase tracking-wider text-ink/75">
                Your goal
              </span>
              <div className="rounded-sm" style={ready ? glow : undefined}>
                <PatternView
                  pattern={goal}
                  palette={palette}
                  cellSize={Math.max(
                    8,
                    Math.min(16, Math.floor(80 / Math.max(goal.w, goal.h)))
                  )}
                />
              </div>
            </div>
          </header>

          <p
            className="w-full min-h-10 text-sm text-ink/90 leading-5"
            role="status"
            aria-live="polite"
          >
            {status}
          </p>
        </div>

        <div
          ref={slotRef}
          className="[grid-area:board] relative w-full h-full min-h-0"
        >
          <div className="absolute inset-0 flex items-center justify-center">
            {cellSize !== null && (
              <Board
                key={folds.length}
                sheet={sheet}
                palette={palette}
                cellSize={cellSize}
                peek={peek}
                enterFrom={enterFrom}
                coach={false}
                idleHint={
                  full
                    ? `That’s ${CHALLENGE_MAX_FOLDS} folds: Undo to change one`
                    : undefined
                }
                disabled={full || posting}
                onFold={(fold) => change([...folds, fold], true)}
              />
            )}
          </div>
        </div>

        <div className="[grid-area:ctrl] w-full max-w-sm flex flex-col items-center gap-2.5">
          <div className="flex gap-2">
            <MakerButton
              onClick={() => {
                sfx.undo();
                change(folds.slice(0, -1), false);
              }}
              disabled={posting || folds.length === 0}
            >
              Undo
            </MakerButton>
            <MakerButton
              onClick={() => {
                sfx.flip();
                setPeek(!peek);
              }}
              disabled={posting}
              active={peek}
            >
              {peek ? 'Flip back' : 'Flip over'}
            </MakerButton>
            <MakerButton
              onClick={() => {
                sfx.reset();
                change([], false);
              }}
              disabled={posting || folds.length === 0}
            >
              Reset
            </MakerButton>
          </div>
          <div className="w-full flex gap-2">
            <button
              type="button"
              onClick={() => void post()}
              disabled={!ready || posting || challengesLeft <= 0}
              className="paper-btn paper-orange flex-1 h-12 text-[22px]"
              style={tilt(-1.5)}
            >
              {posting
                ? 'Posting…'
                : check?.ok
                  ? `Post challenge · par ${check.par}`
                  : 'Post challenge'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="paper-btn h-12 px-5 text-xl"
              style={tilt(1.5)}
            >
              Cancel
            </button>
          </div>
          <p className="text-xs text-ink/70 -mt-1 pb-1">
            {challengesLeft > 0
              ? `Posts “${check?.ok ? challengeTitle(check.par) : 'Crease challenge'}” to this subreddit from your account u/${username} · ${challengesLeft} of ${MAX_CHALLENGES_PER_DAY} left today`
              : `That’s ${MAX_CHALLENGES_PER_DAY} challenges today: come back tomorrow`}
          </p>
        </div>
      </div>
    </Screen>
  );
};

/** The whole view, never scrolling (see fit.tsx). */
const Screen = ({ children }: { children: ReactNode }) => (
  <div className="desk screen flex flex-col items-center p-3">{children}</div>
);

const MakerButton = ({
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
    aria-pressed={active || undefined}
    style={tilt(active ? 2 : -2)}
    className="paper-btn tag paper-white h-11 pl-5 pr-3 text-xl whitespace-nowrap"
  >
    {children}
  </button>
);
