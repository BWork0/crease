import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Paper } from '../../shared/paper';
import type {
  ChallengeRequest,
  ChallengeResponse,
  ErrorResponse,
  HintResponse,
  InitResponse,
  OnboardingStep,
  ShareResponse,
  SoundRequest,
  SubmitResponse,
} from '../../shared/api';
import {
  isLegalFold,
  matchesPattern,
  replay,
  type Fold,
} from '../../shared/fold';

export type Outcome = Omit<SubmitResponse, 'type'>;

type Phase = 'loading' | 'error' | 'playing' | 'submitting' | 'solved';

/** Hints per puzzle on this device: only for logged-out players (the server counts the rest). */
const hintsKey = (key: string) => `crease:hints:${key}`;
const readHints = (key: string): number => {
  try {
    const n = Number(window.localStorage.getItem(hintsKey(key)));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
};
const saveHints = (key: string, n: number) => {
  try {
    window.localStorage.setItem(hintsKey(key), String(n));
  } catch {
    // Best effort; the count still goes out with this session's solve.
  }
};

const readError = async (res: Response): Promise<string> => {
  try {
    const body: ErrorResponse = await res.json();
    return body.message;
  } catch {
    return `HTTP ${res.status}`;
  }
};

export const useCrease = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [folds, setFolds] = useState<Fold[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [shared, setShared] = useState(false);
  const [peek, setPeek] = useState(false);
  /** Whether the latest change to `folds` was a new fold (drives the glide-in). */
  const [lastAction, setLastAction] = useState<'fold' | 'undo' | 'reset' | null>(null);
  const submitted = useRef(false);
  /** Hints used on this day's puzzle before the first solve. */
  const [hints, setHints] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(await readError(res));
        const data: InitResponse = await res.json();
        setInit(data);
        setShared(data.shared);
        setHints(data.username ? data.hints : readHints(data.key));
        if (data.result && data.stats) {
          setOutcome({ result: data.result, streak: data.streak, stats: data.stats, newFlair: null });
          setPhase('solved');
        } else {
          setPhase('playing');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setPhase('error');
      }
    };
    void load();
  }, []);

  const sheet = useMemo(
    () => (init ? replay(init.puzzle.start, folds) : null),
    [init, folds]
  );

  const solved =
    sheet !== null && init !== null && matchesPattern(sheet, init.puzzle.target);

  // Submit the first time the sheet matches the target.
  useEffect(() => {
    if (!solved || !init || submitted.current) return;
    submitted.current = true;
    setPhase('submitting');
    const submit = async () => {
      try {
        const res = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: init.key, folds }),
        });
        if (!res.ok) throw new Error(await readError(res));
        const data: SubmitResponse = await res.json();
        setOutcome({ result: data.result, streak: data.streak, stats: data.stats, newFlair: data.newFlair });
      } catch (err) {
        // Still a solve on screen; just not saved (e.g. logged out).
        setError(err instanceof Error ? err.message : String(err));
      }
      setPhase('solved');
    };
    void submit();
  }, [solved, init, folds]);

  const fold = useCallback(
    (next: Fold) => {
      if (phase !== 'playing' || solved || !sheet) return;
      if (!isLegalFold(sheet, next)) return;
      setLastAction('fold');
      setFolds((prev) => [...prev, next]);
    },
    [phase, solved, sheet]
  );

  const undo = useCallback(() => {
    if (phase !== 'playing') return;
    setLastAction('undo');
    setFolds((prev) => prev.slice(0, -1));
  }, [phase]);

  const reset = useCallback(() => {
    if (phase !== 'playing') return;
    setLastAction('reset');
    setFolds([]);
  }, [phase]);

  /**
   * A hint was revealed. Only hints before the first solve count. Logged in,
   * the server counts it (and its total wins); logged out, this device does.
   */
  const countHint = useCallback(() => {
    if (!init || submitted.current || init.result) return;
    const key = init.key;
    setHints((n) => {
      if (!init.username) saveHints(key, n + 1);
      return n + 1;
    });
    if (!init.username) return;
    const send = async () => {
      try {
        const res = await fetch('/api/hint', { method: 'POST' });
        if (!res.ok) return;
        const data: HintResponse = await res.json();
        setHints(data.hints);
      } catch {
        // Keep the local count on screen; the server keeps its own.
      }
    };
    void send();
  }, [init]);

  /** Remember a first-visit step for this Reddit account (logged-out: nothing to do). */
  const markSeen = useCallback(
    (step: OnboardingStep) => {
      if (!init?.username) return;
      void fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step }),
      }).catch(() => undefined);
    },
    [init]
  );

  /** Remember the mute button for this Reddit account (logged-out: the caller keeps it on the device). */
  const saveMuted = useCallback(
    (muted: boolean) => {
      if (!init?.username) return;
      const request: SoundRequest = { muted };
      void fetch('/api/sound', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      }).catch(() => undefined);
    },
    [init]
  );

  /** Replay an already-solved puzzle for fun; results are not re-recorded. */
  const practice = useCallback(() => {
    submitted.current = true;
    setLastAction('reset');
    setFolds([]);
    setPhase('playing');
  }, []);

  const share = useCallback(async (): Promise<string> => {
    const res = await fetch('/api/share', { method: 'POST' });
    if (!res.ok) throw new Error(await readError(res));
    const data: ShareResponse = await res.json();
    setShared(true);
    return data.commentId;
  }, []);

  /** Post a player-made challenge: their paper and their folds of it. */
  const postChallenge = useCallback(async (paper: Paper, made: Fold[]): Promise<ChallengeResponse> => {
    const request: ChallengeRequest = { paper, folds: made };
    const res = await fetch('/api/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (!res.ok) throw new Error(await readError(res));
    const data: ChallengeResponse = await res.json();
    setInit((prev) => (prev ? { ...prev, challengesLeft: data.challengesLeft } : prev));
    return data;
  }, []);

  return {
    init,
    phase,
    error,
    sheet,
    folds,
    solved,
    outcome,
    shared,
    peek,
    setPeek,
    lastAction,
    fold,
    undo,
    reset,
    practice,
    share,
    hints,
    countHint,
    markSeen,
    saveMuted,
    postChallenge,
  } as const;
};
