import './fonts';
import './index.css';

import {
  StrictMode,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import {
  nextHint,
  replay,
  undersidePattern,
  type Fold,
  type Hint,
} from '../shared/fold';
import { shareText } from '../shared/share';
import { setMuted as setSfxMuted, sfx } from './sfx';
import { Board, type Offset } from './components/Board';
import { PatternView } from './components/PatternView';
import { Confetti } from './components/Confetti';
import { Maker } from './components/Maker';
import { ResultCard } from './components/ResultCard';
import { Sheet3D } from './components/Sheet3D';
import { Tutorial } from './components/Tutorial';
import { buzz } from './haptics';
import { landingOffset } from './landing';
import { FitBox } from './components/FitBox';
import { fitCell, useSize } from './fit';
import { tilt } from './tilt';
import { DEFAULT_VIEW, type View3D } from './view3d';
import { useCrease } from './hooks/useCrease';

/** The goal picture's cells: big enough to read, at most ~88px on its long side. */
const goalCellSize = (w: number, h: number) =>
  Math.max(12, Math.min(22, Math.floor(88 / Math.max(w, h))));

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
const setFlag = (key: string, on = true) => {
  try {
    window.localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // Not saved; the hints show again next visit.
  }
};
/** Logged-out players' mute button (logged in, the server remembers it). */
const MUTED_KEY = 'crease:muted';

export const App = () => {
  const game = useCrease();
  // The board fills the space left between the header and the buttons.
  const [slotRef, slot] = useSize();
  const cellSize = fitCell(slot, 6, 6);
  // Keyboard folds keep focus on the (remounted) board.
  const [keyboardFolding, setKeyboardFolding] = useState(false);
  // First visit: hand hints until the first fold, then one tip about the goal.
  // "Seen" = this device remembers it, or the server does for this account
  // (players who solved before always count as seen).
  const [onDevice] = useState(() => ({
    tutorial: readFlag(TUTORIAL_KEY),
    coached: readFlag(COACH_KEY),
  }));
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
  // Sound effects: on unless muted (per account on the server, else on this device).
  const [mutedChoice, setMutedChoice] = useState<boolean | null>(null);
  const muted =
    mutedChoice ??
    (game.init
      ? game.init.username
        ? game.init.muted
        : readFlag(MUTED_KEY)
      : false);
  useEffect(() => setSfxMuted(muted), [muted]);
  const { saveMuted } = game;
  const toggleSound = () => {
    const next = !muted;
    setMutedChoice(next);
    setSfxMuted(next);
    if (!next) sfx.select(); // you hear that it is on
    if (game.init?.username) saveMuted(next);
    else setFlag(MUTED_KEY, next);
  };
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
  const tip =
    coach && foldCount === 1
      ? 'goal'
      : coach && foldCount === 2
        ? 'back'
        : null;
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
  const [hint, setHint] = useState<{
    folds: Fold[];
    level: 1 | 2;
    result: Hint | null;
  } | null>(null);
  const [thinking, setThinking] = useState(false);
  const hintMemo = useRef(new Map<string, Fold[] | null>());
  const activeHint =
    hint && hint.folds === game.folds && !game.solved ? hint : null;
  const hintFold =
    activeHint?.result?.kind === 'fold' ? activeHint.result.fold : null;
  const hintUndo =
    activeHint?.result?.kind === 'undo' ? activeHint.result.count : 0;
  const canHint =
    game.phase === 'playing' &&
    !game.solved &&
    !thinking &&
    !(activeHint && (activeHint.level === 2 || !hintFold));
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
    sfx.match();
    const folds = game.folds;
    const id = window.setTimeout(() => setCelebratedFolds(folds), CELEBRATE_MS);
    return () => window.clearTimeout(id);
  }, [game.solved, game.folds]);

  // After a fold, start the new sheet where the paper physically landed.
  const enterFrom = useMemo((): Offset | null => {
    const last = game.folds[game.folds.length - 1];
    if (
      game.lastAction !== 'fold' ||
      !last ||
      !game.init ||
      !game.sheet ||
      cellSize === null
    )
      return null;
    const before = replay(game.init.puzzle.start, game.folds.slice(0, -1));
    return landingOffset(before, last, game.sheet, cellSize);
  }, [game.folds, game.lastAction, game.init, game.sheet, cellSize]);

  // The back as "Flip over" shows it, for the header swatch.
  const back = useMemo(
    () => (game.init ? undersidePattern(game.init.puzzle.start) : null),
    [game.init]
  );

  if (game.phase === 'loading') {
    return (
      <Screen>
        <p className="text-ink/80 m-auto">Unfolding today's sheet…</p>
      </Screen>
    );
  }
  if (game.phase === 'error' || !game.init || !game.sheet) {
    return (
      <Screen>
        <p className="text-red-800 dark:text-red-200 m-auto">
          {game.error ?? 'Something went wrong'}
        </p>
      </Screen>
    );
  }

  if (tutorial) return <Tutorial onClose={closeTutorial} />;

  const { puzzle, username, challenge } = game.init;
  if (making && username) {
    return (
      <Maker
        puzzle={puzzle}
        challengesLeft={game.init.challengesLeft}
        username={username}
        onPost={game.postChallenge}
        onClose={() => setMaking(false)}
      />
    );
  }
  const title = challenge ? 'Challenge' : `Crease #${puzzle.number}`;
  const share = async () => {
    try {
      await game.share();
      showToast('Posted under the Results comment');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share');
    }
  };

  const showResult =
    game.phase === 'solved' && game.outcome !== null && !celebrating;
  const welcomeBox = welcome &&
    game.phase === 'playing' &&
    !game.solved &&
    foldCount === 0 && (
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
    );

  if (showResult && game.outcome) {
    return (
      <Screen>
        <div className="relative flex-1 w-full">
          <FitBox>
            <ResultCard
              title={
                challenge
                  ? `u/${challenge.author}’s Crease challenge`
                  : `Crease #${puzzle.number}`
              }
              isChallenge={challenge !== null}
              outcome={game.outcome}
              shared={game.shared}
              username={username}
              shareText={shareText({
                number: puzzle.number,
                ...(challenge
                  ? { title: `u/${challenge.author}’s Crease challenge` }
                  : {}),
                folds: game.outcome.result.folds,
                par: game.outcome.result.par,
                streak: game.outcome.streak.current,
                hints: game.outcome.result.hints,
                target: puzzle.target,
                palette: puzzle.palette,
              })}
              onShare={() => void share()}
              onPractice={game.practice}
              bonus={game.init.bonus}
              onMake={
                username && game.init.challengesLeft > 0
                  ? () => setMaking(true)
                  : null
              }
            />
          </FitBox>
        </div>
      </Screen>
    );
  }

  return (
    <Screen>
      <div className="play flex-1 min-h-0 w-full">
        <header className="[grid-area:head] w-full max-w-sm wide:w-auto flex items-start justify-between gap-3 pt-2">
          <div className="index-card relative flex-1 min-w-0 max-w-[15rem] wide:w-56 wide:flex-none px-3.5 pt-3 pb-2 -rotate-2">
            <span
              className="tape -top-2.5 left-16 rotate-[4deg]"
              aria-hidden="true"
            />
            <h1 className="font-marker text-[28px] leading-8 flex items-center gap-2">
              {title}
              <button
                type="button"
                onClick={() => setTutorial(true)}
                className="size-7 shrink-0 rounded-full border-2 border-paper-ink/60 font-hand text-base leading-none hover:bg-paper-ink/10 cursor-pointer"
                aria-label="How to play"
                title="How to play"
              >
                ?
              </button>
              <button
                type="button"
                onClick={toggleSound}
                className="size-7 shrink-0 rounded-full border-2 border-paper-ink/60 font-hand text-sm leading-none hover:bg-paper-ink/10 cursor-pointer"
                aria-label={muted ? 'Turn sound on' : 'Mute sound'}
                aria-pressed={muted}
                title={muted ? 'Sound off' : 'Sound on'}
              >
                {muted ? '🔇' : '🔊'}
              </button>
            </h1>
            {challenge && (
              <p className="text-sm leading-5 truncate">
                by u/{challenge.author}
                {challenge.featuredOn && (
                  <span className="text-pen"> · ⭐ bonus</span>
                )}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[17px] leading-6">
              <span>
                {game.phase === 'solved'
                  ? `par ${puzzle.par}`
                  : `folds: ${game.folds.length} of par ${puzzle.par}`}
                {game.hints > 0 &&
                  game.phase !== 'solved' &&
                  ` · 💡 ${game.hints}`}
                {!game.init.isToday && !challenge && ' · archive'}
              </span>
              {game.phase !== 'solved' && (
                <FoldMarks used={game.folds.length} par={puzzle.par} />
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-6">
              <span className="flex items-center gap-1.5">
                back
                {back && (
                  <span
                    className="rounded-sm bg-[#3b2e22] p-[3px]"
                    style={tip === 'back' ? glow : undefined}
                  >
                    <PatternView
                      pattern={back}
                      palette={puzzle.palette}
                      cellSize={3}
                      gridLines={false}
                    />
                  </span>
                )}
              </span>
              <div
                className={`ml-auto flex rounded-full border-2 border-paper-ink/40 p-0.5 text-sm ${game.solved ? 'invisible' : ''}`}
                role="group"
                aria-label="View"
              >
                {[false, true].map((is3d) => {
                  const on = is3d === threeD;
                  return (
                    <button
                      key={is3d ? '3d' : 'flat'}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setThreeD(is3d)}
                      className={`rounded-full px-2.5 leading-6 cursor-pointer ${
                        on ? 'bg-paper-ink text-paper' : 'text-paper-ink/85'
                      }`}
                    >
                      {is3d ? '3D' : 'Flat'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="polaroid mt-1 rotate-3 flex shrink-0 flex-col items-center">
            <span className="pin" aria-hidden="true" />
            <div
              className="polaroid-photo"
              style={tip === 'goal' ? glow : undefined}
            >
              <PatternView
                pattern={puzzle.target}
                palette={puzzle.palette}
                cellSize={goalCellSize(puzzle.target.w, puzzle.target.h)}
              />
            </div>
            <span className="font-marker text-lg leading-7">make this!</span>
          </div>
        </header>

        <div
          ref={slotRef}
          className="[grid-area:board] relative w-full h-full min-h-0"
        >
          <div className="absolute inset-0 flex items-center justify-center">
            {celebrating && (
              <Confetti colors={[...puzzle.palette, '#ffd166']} />
            )}
            {cellSize === null ? null : threeD && !game.solved ? (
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
                <p
                  className="text-base leading-6 h-6 text-ink/85"
                  aria-live="polite"
                >
                  Drag to turn it ·{' '}
                  <button
                    type="button"
                    onClick={() => setView3d(DEFAULT_VIEW)}
                    className="underline underline-offset-2 cursor-pointer"
                  >
                    reset view
                  </button>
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
                coach={
                  activeHint?.level === 2 && hintFold
                    ? hintFold
                    : coach && foldCount === 0
                }
                hintLine={activeHint?.level === 1 ? hintFold : null}
                idleHint={
                  game.solved
                    ? `Matched in ${game.folds.length} ${game.folds.length === 1 ? 'fold' : 'folds'} ${
                        game.folds.length <= puzzle.par
                          ? '⛳ par!'
                          : `· +${game.folds.length - puzzle.par} over par`
                      }`
                    : (hintText ??
                      (tip === 'goal'
                        ? `Now match “Make this” ↗︎ · par ${puzzle.par}`
                        : tip === 'back'
                          ? 'Folded parts show the paper’s back ↖︎'
                          : undefined))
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
        </div>

        <div className="[grid-area:ctrl] flex flex-col items-center gap-1 pb-1">
          {game.phase === 'solved' && game.error && (
            <p className="text-sm text-amber-800 dark:text-amber-200">
              {game.error}
            </p>
          )}
          <div className="flex gap-1.5 wide:grid wide:grid-cols-2 wide:gap-x-5 wide:gap-y-3">
            <ControlButton
              onClick={() => {
                sfx.undo();
                game.undo();
              }}
              disabled={locked || game.folds.length === 0}
              glow={hintUndo > 0 && hintUndo < game.folds.length}
              tilt={-3}
            >
              Undo
            </ControlButton>
            <ControlButton
              onClick={() => {
                sfx.flip();
                game.setPeek(!game.peek);
              }}
              disabled={locked}
              active={game.peek}
              color="blue"
              tilt={2}
            >
              {game.peek ? 'Flip back' : 'Flip over'}
            </ControlButton>
            <ControlButton
              onClick={() => {
                sfx.reset();
                game.reset();
              }}
              disabled={locked || game.folds.length === 0}
              glow={hintUndo > 0 && hintUndo === game.folds.length}
              tilt={3}
            >
              Reset
            </ControlButton>
            <ControlButton
              onClick={askHint}
              disabled={locked || !canHint}
              color="yellow"
              tilt={-2}
              label={
                activeHint?.level === 1 && hintFold
                  ? 'Hint: show the side'
                  : 'Hint'
              }
            >
              {thinking
                ? '…'
                : activeHint?.level === 1 && hintFold
                  ? '💡 Side'
                  : '💡 Hint'}
            </ControlButton>
          </div>
        </div>
      </div>
      {welcomeBox}
    </Screen>
  );
};

/** First visit: offer the tutorial before the real sheet. */
const Welcome = ({
  onStart,
  onSkip,
}: {
  onStart: () => void;
  onSkip: () => void;
}) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-6">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      className="notebook relative w-full max-w-xs pl-10 pr-5 py-6 -rotate-1 flex flex-col gap-3 text-center"
    >
      <span
        className="tape -top-2.5 left-1/2 -ml-10 -rotate-3"
        aria-hidden="true"
      />
      <h2 id="welcome-title" className="font-marker text-3xl leading-9">
        First time folding?
      </h2>
      <p className="text-[17px] leading-7">
        Crease is a daily paper-folding puzzle: fold the sheet until it looks
        like the small picture. A one-minute practice round shows you how.
      </p>
      <button
        type="button"
        autoFocus
        onClick={onStart}
        className="paper-btn paper-orange h-12 text-2xl"
        style={tilt(-1.5)}
      >
        Show me how
      </button>
      <button
        type="button"
        onClick={onSkip}
        className="paper-btn h-11 text-xl"
        style={tilt(1)}
      >
        Skip, I’ll figure it out
      </button>
    </div>
  </div>
);

/** The whole view, never scrolling (see fit.tsx). */
const Screen = ({ children }: { children: ReactNode }) => (
  <div className="desk screen flex flex-col items-center p-3">{children}</div>
);

/** One circle per par fold, filled as the player folds; extra folds show as "+N". */
const FoldMarks = ({ used, par }: { used: number; par: number }) => (
  <span className="flex items-center gap-1.5" aria-hidden="true">
    {Array.from({ length: par }, (_, i) => (
      <span
        key={i}
        className={`size-3.5 border-2 border-paper-ink ${i < used ? 'bg-paper-ink' : ''}`}
        style={{
          borderRadius: [
            '50% 45% 55% 50%',
            '45% 55% 50% 50%',
            '55% 50% 45% 50%',
            '50% 50% 55% 45%',
          ][i % 4],
        }}
      />
    ))}
    {used > par && (
      <span className="font-marker text-lg leading-none text-pen">
        +{used - par}
      </span>
    )}
  </span>
);

const ControlButton = ({
  onClick,
  disabled,
  active = false,
  glow = false,
  color = 'white',
  tilt: deg = 0,
  label,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  active?: boolean;
  /** Nudge to draw the eye (a hint points at this button). */
  glow?: boolean;
  color?: 'white' | 'blue' | 'yellow';
  /** Degrees; each tag hangs a little differently. */
  tilt?: number;
  /** Accessible name, when the visible text is an emoji or "…". */
  label?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    aria-pressed={active || undefined}
    style={tilt(
      deg,
      glow ? { animation: 'tag-nudge 1.2s ease-in-out infinite' } : {}
    )}
    className={`paper-btn tag paper-${color} h-11 pl-3.5 pr-2 text-lg whitespace-nowrap`}
  >
    {children}
  </button>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
