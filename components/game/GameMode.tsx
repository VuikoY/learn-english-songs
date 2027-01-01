// components/game/GameMode.tsx
// Main game flow: mode and difficulty selection, song-line rounds, and results.
"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import GameCompletionModal from "@/components/game/GameCompletionModal";
import WordBank from "@/components/game/WordBank";
import KeyboardLayoutWarning from "@/components/game/KeyboardLayoutWarning";
import TranslatableWord from "@/components/game/TranslatableWord";
import PlayerControlBar from "@/components/game/PlayerControlBar";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  buildRound,
  buildWordPool,
  countHideableWords,
  firstLetterOf,
  normalizeLetter,
  sameWord,
} from "@/lib/game/buildRound";
import { gameReducer, initialGameState } from "@/lib/game/gameState";
import type { LyricLine } from "@/lib/types";
import TranscriptTimingModal, { type TranscriptEditContext, type TranscriptEditSave } from "@/components/TranscriptTimingEditor";
import { AUDIO_END_BUFFER_SECONDS } from "@/lib/lyricTiming";
import { queueLearningActivitySave, type LearningActivitySource } from "@/lib/learningActivity";
import { requestTranslationWithCache } from "@/lib/translation";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useTrainingStats } from "@/context/TrainingStatsContext";
import { calculateGameAccuracy } from "@/lib/game/accuracy";
import { recordMistakeAttempt } from "@/lib/game/mistakes";
import { isKeyboardLayoutMismatch } from "@/lib/game/keyboardLayout";
import { syncAchievementEvent } from "@/lib/achievements";
import { useMistakeTracking } from "@/context/MistakeTrackingContext";
import {
  DIFFICULTIES,
  HIDE_RATIO,
  type Difficulty,
  type BankItem,
  type GamePhase,
  type GameSettings,
  type Round,
  type WordToken,
} from "@/types/game";

type Props = {
  lines: LyricLine[];
  currentTime: number;
  youtubeId?: string;
  getLineYoutubeId?: (lineIndex: number) => string | undefined;
  songId?: string | null;
  collectionId?: string | null;
  canEdit?: boolean;
  getLineEditContext?: (lineIndex: number) => TranscriptEditContext | undefined;
  onEditPlayLine?: (seconds: number, lineIndex: number, duration: number) => void;
  onLineSaved?: (save: TranscriptEditSave) => void;
  /** Seeks to a song line and starts playback. */
  onPlayLine?: (startSeconds: number, lineIndex: number) => void;
  onStart?: (startSeconds: number, lineIndex: number) => void;
  /** Called when playback reaches the next line without an explicit seek. */
  onAutoAdvance?: (lineIndex: number, startSeconds: number) => void;
  /** Pauses playback after the current line's audio buffer. */
  onPauseAtBoundary?: () => void;
  onPause?: () => void;
  settings: GameSettings;
  onDifficultyChange: (difficulty: Difficulty) => void;
  onProgressChange: (current: number, total: number) => void;
  startRequest: number;
  hasPlaybackStarted: boolean;
  active: boolean;
  learningActivitySource?: LearningActivitySource;
  activeRecall?: boolean;
  activeRecallRewardReady?: boolean;
  onActiveRecallComplete?: (lineIndex: number, nextLineIndex: number | null, onRewardFinished: () => void) => void;
  onPlayActiveRecallReward?: (lineIndex: number) => void;
};

function maskWordPreservingApostrophes(word: string): string {
  return Array.from(word, (character) =>
    /['’]/u.test(character) ? character : "\u2022",
  ).join("");
}

export default function GameMode({ lines, currentTime, youtubeId, getLineYoutubeId, songId, collectionId, canEdit = false, getLineEditContext, onEditPlayLine, onLineSaved, onPlayLine, onStart, onAutoAdvance, onPauseAtBoundary, onPause, settings, onDifficultyChange, onProgressChange, startRequest, hasPlaybackStarted, active, learningActivitySource, activeRecall = false, activeRecallRewardReady = false, onActiveRecallComplete, onPlayActiveRecallReward }: Props) {
  const { userId } = useAuthState();
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const { incrementWordsToday, syncLearningActivity } = useDailyWordCounter();
  const { recordCorrectAnswer, resetCurrentStreak } = useTrainingStats();
  const { mistakesEnabled } = useMistakeTracking();
  const activitySource = learningActivitySource ?? (songId ? "media" : "collection");
  const [lineTranslations, setLineTranslations] = useState<Record<string, string>>({});
  const [cachedLineTranslations, setCachedLineTranslations] = useState<Record<string, boolean>>({});
  const [lineTranslationStates, setLineTranslationStates] = useState<Record<string, "loading" | "error">>({});
  const [lineTranslationErrors, setLineTranslationErrors] = useState<Record<string, string>>({});
  const [expandedTranslationKey, setExpandedTranslationKey] = useState<string | null>(null);
  const [transcriptEditOpen, setTranscriptEditOpen] = useState(false);

  // ---------- State ----------
  const [phase, setPhase] = useState<GamePhase>("setup");
  const [game, dispatch] = useReducer(gameReducer, initialGameState);
  const [round, setRound] = useState<Round | null>(null); // Current line round.
  const [position, setPosition] = useState(0); // Position among playable lines.
  const [consecutiveMistakes, setConsecutiveMistakes] = useState(0);
  const consecutiveMistakesRef = useRef(0);
  const [eliminatedBankIds, setEliminatedBankIds] = useState<string[]>([]);
  const [progressStatus, setProgressStatus] = useState<"idle" | "saving" | "saved" | "error" | "sign-in">("idle");
  const pauseRequestedRoundRef = useRef<Round | null>(null);
  const progressSavedRef = useRef(false);
  const activitySavedRef = useRef(false);
  const activitySessionIdRef = useRef<string | null>(null);
  const activityWordsCoveredRef = useRef(0);
  const activitySyncedWordsRef = useRef(0);
  const [activitySaveError, setActivitySaveError] = useState<"error" | "sign-in" | null>(null);
  const [mistakeSaveError, setMistakeSaveError] = useState(false);
  const [shakeKey, setShakeKey] = useState(0); // Increment to trigger the error shake animation.
  const [keyboardLayoutWarningSequence, setKeyboardLayoutWarningSequence] = useState(0);
  const [keyboardLayoutWarningVisible, setKeyboardLayoutWarningVisible] = useState(false);
  const [keyboardLayoutWarningFaded, setKeyboardLayoutWarningFaded] = useState(false);
  const effectiveSettings = useMemo<GameSettings>(
    () => activeRecall ? { ...settings, mode: "fill-blanks" } : settings,
    [activeRecall, settings],
  );

  const lineRef = useRef<HTMLDivElement>(null);
  const handledStartRequestRef = useRef(startRequest);
  // Keep the original index for each line with enough words to play.
  const playable = useMemo(
    () =>
      lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => countHideableWords(line.text) >= 1),
    [lines],
  );
  const totalHiddenWords = useMemo(
    () => playable.reduce(
      (total, { line }) => total + Math.max(1, Math.round(countHideableWords(line.text) * HIDE_RATIO[settings.difficulty])),
      0,
    ),
    [playable, settings.difficulty],
  );
  const completedWords = Math.min(game.wordsCompleted, totalHiddenWords);
  const progressPercent = totalHiddenWords > 0 ? (completedWords / totalHiddenWords) * 100 : 0;
  const accuracy = calculateGameAccuracy(game.correct, game.mistakes);
  const latestActivityRef = useRef({ sessionId: null as string | null, source: activitySource, wordsCovered: completedWords });

  useLayoutEffect(() => {
    latestActivityRef.current = {
      sessionId: activitySessionIdRef.current,
      source: activitySource,
      wordsCovered: activityWordsCoveredRef.current,
    };
  });

  useEffect(() => {
    const saveBeforeExit = () => {
      const activity = latestActivityRef.current;
      if (!userId || !activity.sessionId || activity.wordsCovered <= activitySyncedWordsRef.current || activitySavedRef.current) return;
      activitySavedRef.current = true;
      queueLearningActivitySave({
        sessionId: activity.sessionId,
        source: activity.source,
        wordsCovered: activity.wordsCovered,
      });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") saveBeforeExit();
      else activitySavedRef.current = false;
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) activitySavedRef.current = false;
    };

    window.addEventListener("pagehide", saveBeforeExit);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", saveBeforeExit);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      saveBeforeExit();
    };
  }, [userId]);

  useEffect(() => {
    const current = phase === "setup" ? 0 : Math.min(position + 1, Math.max(playable.length, 1));
    onProgressChange(current, playable.length);
  }, [onProgressChange, phase, playable.length, position]);

  useEffect(() => {
    if (keyboardLayoutWarningSequence === 0) return;
    const fadeTimeout = window.setTimeout(() => setKeyboardLayoutWarningFaded(true), 2000);
    const hideTimeout = window.setTimeout(() => setKeyboardLayoutWarningVisible(false), 2500);
    return () => {
      window.clearTimeout(fadeTimeout);
      window.clearTimeout(hideTimeout);
    };
  }, [keyboardLayoutWarningSequence]);

  // Words from the full song are used as distractors.
  const wordPool = useMemo(() => buildWordPool(lines.map((l) => l.text)), [lines]);

  // Derived values are calculated during render rather than stored in state.
  const nextBlank = round?.tokens.find((tok) => tok.hidden && !round.filledIds.includes(tok.id));
  const isRoundComplete = round !== null && nextBlank === undefined;
  const currentLine = round ? lines[round.lineIndex] : null;
  const currentTranslationKey = currentLine && round
    ? `${sourceLanguage}:${targetLanguage}:${round.lineIndex}:${currentLine.text}`
    : "";
  const currentLineTranslation = currentLine
    ? currentLine.translations?.[targetLanguage] ?? lineTranslations[currentTranslationKey]
    : undefined;
  const currentLineTranslationCached = Boolean(currentLine?.translations?.[targetLanguage] || cachedLineTranslations[currentTranslationKey]);
  const lineEditContext = round && currentLine
    ? getLineEditContext?.(round.lineIndex) ?? (songId ? {
      songId,
      videoId: getLineYoutubeId?.(round.lineIndex) ?? youtubeId,
      lines,
      lineIndex: round.lineIndex,
      line: currentLine,
      previousLineIndex: round.lineIndex > 0 ? round.lineIndex - 1 : undefined,
      previousLine: lines[round.lineIndex - 1],
      nextLineIndex: round.lineIndex + 1 < lines.length ? round.lineIndex + 1 : undefined,
      nextLine: lines[round.lineIndex + 1],
      canEdit,
    } : undefined)
    : undefined;

  const startRound = useCallback((nextPosition: number, activeSettings: GameSettings = settings) => {
    const entry = playable[nextPosition];
    if (!entry) return;
    pauseRequestedRoundRef.current = null;
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);
    setEliminatedBankIds([]);
    setPosition(nextPosition);
    const roundSettings = activeRecall
      ? { ...activeSettings, mode: "fill-blanks" as const }
      : activeSettings;
    setRound(buildRound(entry.index, entry.line.text, roundSettings, wordPool, { disableDistractors: activeRecall }));
  }, [activeRecall, playable, settings, wordPool]);

  // Apply a changed mode to the same active lyric line without advancing or seeking.
  useEffect(() => {
    if (phase !== "playing") return;
    queueMicrotask(() => {
      setRound((previous) => {
        if (!previous) return previous;
        const line = lines[previous.lineIndex];
        return line
          ? buildRound(
              previous.lineIndex,
              line.text,
              effectiveSettings,
              wordPool,
              { disableDistractors: activeRecall },
            )
          : previous;
      });
    });
  }, [activeRecall, effectiveSettings, phase, lines, wordPool]);
  const showLineTranslation = useCallback(async () => {
    if (!currentLine || !round || !currentTranslationKey) return;
    setExpandedTranslationKey(currentTranslationKey);
    if (currentLineTranslation || lineTranslationStates[currentTranslationKey] === "loading") return;

    setLineTranslationStates((previous) => ({ ...previous, [currentTranslationKey]: "loading" }));
    try {
      const result = await requestTranslationWithCache({
        text: currentLine.text,
        sourceLang: sourceLanguage,
        targetLang: targetLanguage,
        ...((getLineYoutubeId?.(round.lineIndex) ?? youtubeId) ? { videoId: getLineYoutubeId?.(round.lineIndex) ?? youtubeId, lineIndex: round.lineIndex } : {}),
      });
      setLineTranslations((previous) => ({ ...previous, [currentTranslationKey]: result.translation }));
      setCachedLineTranslations((previous) => ({ ...previous, [currentTranslationKey]: result.cached }));
      setLineTranslationErrors((previous) => {
        const next = { ...previous };
        delete next[currentTranslationKey];
        return next;
      });
      setLineTranslationStates((previous) => {
        const next = { ...previous };
        delete next[currentTranslationKey];
        return next;
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "translation_unavailable";
      const message = code === "invalid_request"
        ? t("lyrics.translationInvalid")
        : code === "unsupported_language"
          ? t("lyrics.translationUnsupported")
          : t("lyrics.translationError");
      setLineTranslationStates((previous) => ({ ...previous, [currentTranslationKey]: "error" }));
      setLineTranslationErrors((previous) => ({ ...previous, [currentTranslationKey]: message }));
    }
  }, [currentLine, currentLineTranslation, currentTranslationKey, getLineYoutubeId, lineTranslationStates, round, sourceLanguage, t, targetLanguage, youtubeId]);

  const toggleLineTranslation = useCallback(() => {
    if (expandedTranslationKey === currentTranslationKey) {
      setExpandedTranslationKey(null);
      return;
    }
    void showLineTranslation();
  }, [currentTranslationKey, expandedTranslationKey, showLineTranslation]);

  useEffect(() => {
    if (!activeRecall || phase !== "playing" || !currentLine || !round || transcriptEditOpen) return;
    if (currentLineTranslation || lineTranslationStates[currentTranslationKey]) return;
    const timeoutId = window.setTimeout(() => void showLineTranslation(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [activeRecall, currentLine, currentLineTranslation, currentTranslationKey, lineTranslationStates, phase, round, showLineTranslation, transcriptEditOpen]);

  useEffect(() => {
    if (!active || phase !== "playing" || !currentLine || transcriptEditOpen) {
      return;
    }
    if (activeRecall) return;

    const nextLineStart = playable[position + 1]?.line.start;
    const lineEnd = currentLine.start + currentLine.duration;

    // Keep the line tied to the song timeline, but pause at its boundary if
    // the learner has not filled every blank yet.
    const lineBoundary = lineEnd + AUDIO_END_BUFFER_SECONDS;
    if (!isRoundComplete && currentTime >= lineBoundary) {
      if (pauseRequestedRoundRef.current !== round) {
        pauseRequestedRoundRef.current = round;
        onPauseAtBoundary?.();
      }
      return;
    }

    // Keep an incomplete round active until its timeout pauses playback.
    if (!isRoundComplete && nextLineStart !== undefined && currentTime >= nextLineStart) return;

    // A completed round follows the song timeline without seeking or interrupting playback.
    if (nextLineStart !== undefined && currentTime >= nextLineStart) {
      let timePosition = position + 1;
      while (timePosition + 1 < playable.length && currentTime >= playable[timePosition + 1].line.start) {
        timePosition += 1;
      }
      const nextEntry = playable[timePosition];
      queueMicrotask(() => {
        startRound(timePosition);
        if (nextEntry) onAutoAdvance?.(nextEntry.index, nextEntry.line.start);
      });
      return;
    }

    if (position === playable.length - 1 && currentTime >= lineEnd + AUDIO_END_BUFFER_SECONDS) {
      onPause?.();
      queueMicrotask(() => setPhase("finished"));
    }
  }, [active, activeRecall, currentTime, currentLine, isRoundComplete, onAutoAdvance, onPauseAtBoundary, onPause, phase, playable, position, transcriptEditOpen, round, startRound]);

  useEffect(() => {
    if (phase !== "finished" || progressSavedRef.current) return;
    progressSavedRef.current = true;
    void (async () => {
      await Promise.resolve();
      setProgressStatus("saving");
      let saveError: "error" | "sign-in" | null = null;
      if (songId || collectionId) {
        try {
          const response = await fetch("/api/media-progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(songId ? { mediaId: songId } : { collectionId }),
              difficulty: `${settings.difficulty[0].toUpperCase()}${settings.difficulty.slice(1)}`,
              accuracy,
              wordsCompleted: completedWords,
              totalWords: totalHiddenWords,
              mistakesCount: game.mistakes,
            }),
          });
          const result = await response.json().catch(() => null) as { error?: unknown } | null;
          if (!response.ok) {
            saveError = result?.error === "AUTH_REQUIRED" ? "sign-in" : "error";
          } else if (collectionId) {
            window.dispatchEvent(new CustomEvent("collection-progress-saved", { detail: { collectionId } }));
          }
        } catch {
          saveError = "error";
        }
      }

      const sessionId = activitySessionIdRef.current;
      if (userId && sessionId && completedWords > activitySyncedWordsRef.current && !activitySavedRef.current) {
        try {
          const saved = await syncLearningActivity({ sessionId, source: activitySource, wordsCovered: completedWords });
          if (!saved) throw new Error("ACTIVITY_SAVE_FAILED");
          activitySyncedWordsRef.current = Math.max(activitySyncedWordsRef.current, completedWords);
          activitySavedRef.current = true;
          setActivitySaveError(null);
        } catch (error) {
          console.error("[game] Could not save learning activity.", error);
          saveError = error instanceof Error && error.message === "AUTH_REQUIRED" ? "sign-in" : "error";
          setActivitySaveError(saveError);
        }
      }

      if (userId) {
        const hour = new Date().getHours();
        const day = new Date().getDay();
        const achievementResult = await syncAchievementEvent({
          sniper: accuracy === 100 && game.mistakes === 0,
          sapper: game.mistakes === 2,
          nightOwl: hour >= 0 && hour < 4,
          earlyBird: hour >= 0 && hour < 8 && new Date().getHours() * 60 + new Date().getMinutes() < 450,
          weekendEnglish: day === 0 || day === 6,
        });
        if (achievementResult.newlyUnlocked.length > 0) {
          window.dispatchEvent(new CustomEvent("achievement-unlocked", { detail: achievementResult.newlyUnlocked }));
        }
      }

      setProgressStatus(saveError ?? (songId || collectionId || completedWords > 0 ? "saved" : "idle"));
    })();
  }, [accuracy, activitySource, collectionId, completedWords, game.mistakes, phase, settings.difficulty, songId, syncLearningActivity, totalHiddenWords, userId]);

  // ---------- Round controls ----------

  function startGame() {
    if (playable.length === 0) return;
    dispatch({ type: "reset" });
    progressSavedRef.current = false;
    activitySavedRef.current = false;
    activitySessionIdRef.current = crypto.randomUUID();
    activityWordsCoveredRef.current = 0;
    activitySyncedWordsRef.current = 0;
    setActivitySaveError(null);
    setProgressStatus("idle");
    startRound(0);
    setPhase("playing");
    onPause?.();
    const firstLine = playable[0];
    if (firstLine && !activeRecall) onStart?.(firstLine.line.start, firstLine.index);
  }

  useEffect(() => {
    if (handledStartRequestRef.current === startRequest) return;
    if (!active || playable.length === 0) return;

    if (phase === "playing" && round) {
      handledStartRequestRef.current = startRequest;
      if (activeRecall) onPause?.();
      else onPlayLine?.(currentLine?.start ?? playable[position].line.start, round?.lineIndex ?? playable[position].index);
      return;
    }
    if (!hasPlaybackStarted) return;

    let startPosition = -1;
    for (let index = 0; index < playable.length; index += 1) {
      const line = playable[index].line;
      if (currentTime >= line.start && currentTime < line.start + line.duration) {
        startPosition = index;
        break;
      }
    }
    if (startPosition < 0) return;

    handledStartRequestRef.current = startRequest;
    queueMicrotask(() => {
      dispatch({ type: "reset" });
      progressSavedRef.current = false;
      activitySavedRef.current = false;
      activitySessionIdRef.current = crypto.randomUUID();
      activityWordsCoveredRef.current = 0;
      activitySyncedWordsRef.current = 0;
      setActivitySaveError(null);
      setProgressStatus("idle");
      startRound(startPosition);
      setPhase("playing");
      if (activeRecall) onPause?.();
      else onPlayLine?.(playable[startPosition].line.start, playable[startPosition].index);
    });
  }, [active, activeRecall, currentLine, currentTime, hasPlaybackStarted, onPause, onPlayLine, phase, playable, position, round, startRequest, startRound]);

  const goPrevious = useCallback(() => {
    if (position <= 0) return;
    const previousPosition = position - 1;
    const previousLine = playable[previousPosition]?.line;
    if (!previousLine) return;
    startRound(previousPosition);
    onPlayLine?.(previousLine.start, playable[previousPosition].index);
  }, [onPlayLine, playable, position, startRound]);
  const replayCurrentLine = useCallback(() => {
    if (activeRecall && !activeRecallRewardReady) return;
    if (activeRecall && onPlayActiveRecallReward && round) {
      onPlayActiveRecallReward(round.lineIndex);
      return;
    }
    if (!currentLine || !onPlayLine) return;
    pauseRequestedRoundRef.current = null;
    onPlayLine(currentLine.start, round?.lineIndex ?? position);
  }, [activeRecall, activeRecallRewardReady, currentLine, onPlayActiveRecallReward, onPlayLine, position, round]);

  // ---------- Answer handling ----------

  function completeActiveRecallLine(lineIndex: number) {
    const nextEntry = playable[position + 1];
    const advance = () => {
      if (nextEntry) {
        startRound(position + 1);
      } else {
        onPause?.();
        setPhase("finished");
      }
    };
    if (onActiveRecallComplete) onActiveRecallComplete(lineIndex, nextEntry?.index ?? null, advance);
    else advance();
  }

  function registerCorrect(tokenId: number, bankItemId?: string) {
    const wordKey = `${round?.lineIndex ?? ""}:${tokenId}`;
    dispatch({ type: "correct", wordKey });
    const sessionId = activitySessionIdRef.current;
    let wordsCovered = activityWordsCoveredRef.current;
    if (sessionId) {
      wordsCovered += 1;
      activityWordsCoveredRef.current = wordsCovered;
      activitySavedRef.current = false;
    }
    incrementWordsToday();
    void recordCorrectAnswer();
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);
    const hiddenCount = round?.tokens.filter((token) => token.hidden).length ?? 0;
    const phraseCompletedCorrectly = Boolean(
      round &&
      round.filledIds.length + 1 >= hiddenCount &&
      round.revealedIds.length === 0,
    );
    if (sessionId && phraseCompletedCorrectly && wordsCovered > activitySyncedWordsRef.current) {
      void syncLearningActivity({ sessionId, source: activitySource, wordsCovered }).then((saved) => {
        if (saved) {
          if (userId) activitySyncedWordsRef.current = Math.max(activitySyncedWordsRef.current, wordsCovered);
          setActivitySaveError(null);
        } else {
          setActivitySaveError("error");
        }
      });
    }
    if (round && round.filledIds.length + 1 >= hiddenCount && phase === "playing" && pauseRequestedRoundRef.current === round) {
      const nextEntry = playable[position + 1];
      if (nextEntry) onPlayLine?.(nextEntry.line.start, nextEntry.index);
    }
    setRound((prev) =>
      prev
        ? {
            ...prev,
            filledIds: [...prev.filledIds, tokenId],
            bank: bankItemId
              ? prev.bank.map((item) => (item.id === bankItemId ? { ...item, used: true } : item))
              : prev.bank,
          }
        : prev,
    );
    if (activeRecall && round && round.filledIds.length + 1 >= hiddenCount) {
      completeActiveRecallLine(round.lineIndex);
    }
  }

  function registerWrong(token: WordToken) {
    resetCurrentStreak();
    setShakeKey((key) => key + 1); // Trigger the shake animation.
    const wordKey = `${round?.lineIndex ?? ""}:${token.id}`;
    const count = consecutiveMistakesRef.current + 1;
    consecutiveMistakesRef.current = count;
    setConsecutiveMistakes(count);
    if (!round) return;
    if (count === 1) {
      void showLineTranslation();
    } else if (count === 2) {
      replayCurrentLine();
    }
    if (count < 2) return;
    const correctBankItem = round.bank.find((item) => sameWord(item.text, token.core));
    if (correctBankItem) {
      setEliminatedBankIds((current) => current.includes(correctBankItem.id)
        ? current
        : [...current, correctBankItem.id]);
    }

    if (count === 2 && userId && mistakesEnabled === true) {
      const lineContext = getLineEditContext?.(round.lineIndex);
      const videoId = lineContext?.videoId ?? getLineYoutubeId?.(round.lineIndex) ?? youtubeId;
      const lineId = currentLine?.id;
      if (!videoId || !lineId) {
        console.error("[game-mode] Could not identify a phrase for mistake tracking.");
        setMistakeSaveError(true);
      } else {
        void recordMistakeAttempt({ videoId, lineId, isCorrect: false })
          .then(({ data: attempt, error }) => {
            if (!error && attempt) {
              window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
                detail: { total_count: attempt.total_count, due_count: attempt.due_count },
              }));
              return;
            }
            console.error("[game-mode] Could not record a mistake.", { code: error.message });
            setMistakeSaveError(true);
          })
          .catch((reason: unknown) => {
            console.error("[game-mode] Could not record a mistake.", {
              code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
            });
            setMistakeSaveError(true);
          });
      }
    }

    dispatch({ type: "wrong" });
    dispatch({ type: "revealed", wordKey });
    setRound((previous) => previous && previous.lineIndex === round.lineIndex
      ? {
          ...previous,
          filledIds: [...previous.filledIds, token.id],
          revealedIds: [...previous.revealedIds, token.id],
        }
      : previous);
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);

    const hiddenCount = round.tokens.filter((item) => item.hidden).length;
    if (activeRecall && round.filledIds.length + 1 >= hiddenCount) {
      completeActiveRecallLine(round.lineIndex);
    }

    if (round.filledIds.length + 1 >= hiddenCount && phase === "playing" && pauseRequestedRoundRef.current === round) {
      const nextEntry = playable[position + 1];
      if (nextEntry) onPlayLine?.(nextEntry.line.start, nextEntry.index);
    }
  }

  /** Fill-in mode: the selected word must match the next blank. */
  function handlePickWord(item: BankItem): string | null {
    if (!nextBlank || item.used) return null;
    if (sameWord(item.text, nextBlank.core)) {
      registerCorrect(nextBlank.id, item.id);
      return null;
    } else {
      const revealCorrectWord = consecutiveMistakesRef.current + 1 >= 2;
      registerWrong(nextBlank);
      return revealCorrectWord
        ? round?.bank.find((bankItem) => sameWord(bankItem.text, nextBlank.core))?.id ?? null
        : null;
    }
  }

  /** First-letter mode: the key must match the next hidden word's first letter. */
  function handleLetter(letter: string) {
    if (!nextBlank) return;
    const normalizedLetter = letter.normalize("NFC");
    if (isKeyboardLayoutMismatch(normalizedLetter, sourceLanguage)) {
      setKeyboardLayoutWarningVisible(true);
      setKeyboardLayoutWarningFaded(false);
      setKeyboardLayoutWarningSequence((sequence) => sequence + 1);
      return;
    } else if (normalizeLetter(normalizedLetter) === normalizeLetter(firstLetterOf(nextBlank))) {
      registerCorrect(nextBlank.id);
    } else {
      registerWrong(nextBlank);
    }
  }

  const pickWordHandlerRef = useRef(handlePickWord);
  useEffect(() => {
    pickWordHandlerRef.current = handlePickWord;
  });
  const wrongHandlerRef = useRef(registerWrong);
  useEffect(() => {
    wrongHandlerRef.current = registerWrong;
  });

  // ---------- Physical keyboard support for first-letter mode ----------

  // Subscribe once; the ref always points to the latest handleLetter callback.
  const letterHandlerRef = useRef(handleLetter);
  useEffect(() => {
    letterHandlerRef.current = handleLetter;
  });

  const lastNumberShortcutRef = useRef<{ key: "1" | "2"; time: number } | null>(null);
  const handleNumberShortcut = useCallback((key: "1" | "2") => {
    const now = Date.now();
    const lastShortcut = lastNumberShortcutRef.current;
    if (lastShortcut?.key === key && now - lastShortcut.time < 100) return;
    lastNumberShortcutRef.current = { key, time: now };

    if (key === "1") {
      if (currentLine && onPlayLine && (!activeRecall || activeRecallRewardReady)) replayCurrentLine();
    } else if (currentLine) {
      toggleLineTranslation();
    }
  }, [activeRecall, activeRecallRewardReady, currentLine, onPlayLine, replayCurrentLine, toggleLineTranslation]);

  const isGamePlaying = phase === "playing" && active && !transcriptEditOpen;
  useEffect(() => {
    if (!isGamePlaying && effectiveSettings.mode !== "fill-blanks") return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return; // Leave browser shortcuts available.
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [aria-modal="true"]') && !(activeRecall && effectiveSettings.mode === "fill-blanks")) return;
      if (target instanceof HTMLInputElement && target.type === "search") return;
      if (event.key === "1" || event.key === "2") {
        event.preventDefault();
        event.stopPropagation();
        handleNumberShortcut(event.key);
        return;
      }
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        && !(activeRecall && effectiveSettings.mode === "fill-blanks")) {
        return; // Typing into a field does not count as a game answer.
      }
      if (event.key === "ArrowLeft") {
        if (activeRecall) return;
        if (!currentLine || !onPlayLine || position === 0) return;
        event.preventDefault();
        goPrevious();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        toggleLineTranslation();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (activeRecall && !activeRecallRewardReady) return;
        if (!currentLine || !onPlayLine) return;
        event.preventDefault();
        replayCurrentLine();
        return;
      }
      if (event.key.length !== 1 || !/\p{L}/u.test(event.key)) return;

      if (effectiveSettings.mode === "fill-blanks") {
        if (!round || !nextBlank) return;
        event.preventDefault();
        if (isKeyboardLayoutMismatch(event.key, sourceLanguage)) {
          setKeyboardLayoutWarningVisible(true);
          setKeyboardLayoutWarningFaded(false);
          setKeyboardLayoutWarningSequence((sequence) => sequence + 1);
          return;
        }
        const keyMatchesFirstLetter = normalizeLetter(event.key) === normalizeLetter(firstLetterOf(nextBlank));
        if (keyMatchesFirstLetter) {
          const correctItem = round.bank.find((item) => !item.used && sameWord(item.text, nextBlank.core));
          if (!correctItem) return;
          pickWordHandlerRef.current(correctItem);
        } else {
          const wrongItem = round.bank.find((item) => !item.used && !sameWord(item.text, nextBlank.core));
          if (wrongItem) {
            pickWordHandlerRef.current(wrongItem);
          } else {
            wrongHandlerRef.current(nextBlank);
          }
        }
        return;
      }
      if (effectiveSettings.mode !== "first-letter") return;

      event.preventDefault();
      letterHandlerRef.current(event.key);
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activeRecall, activeRecallRewardReady, currentLine, effectiveSettings.mode, goPrevious, handleNumberShortcut, isGamePlaying, nextBlank, onPlayLine, position, replayCurrentLine, round, sourceLanguage, toggleLineTranslation]);

  // ---------- Shake animation for incorrect answers ----------
  // Use the Web Animations API instead of CSS keyframes.
  useEffect(() => {
    if (shakeKey === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    lineRef.current?.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-8px)" },
        { transform: "translateX(8px)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(6px)" },
        { transform: "translateX(-3px)" },
        { transform: "translateX(3px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 400, easing: "ease-in-out" },
    );
  }, [shakeKey]);

  // =====================================================================
  // SCREEN 1: setup.
  // =====================================================================
  if (phase === "setup") {
    return (
      <section className="space-y-6 rounded-xl border bg-card p-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t("game.difficulty.label")}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {DIFFICULTIES.map((difficulty) => {
              const selected = settings.difficulty === difficulty;
              return (
                <button
                  key={difficulty}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onDifficultyChange(difficulty)}
                  className={`flex min-h-20 flex-col items-start justify-center gap-1 rounded border p-3 text-left transition-all duration-200 ${
                    selected ? "scale-[1.02] border-primary bg-primary font-bold text-primary-foreground shadow-lg ring-2 ring-primary/50" : "border-border bg-card text-muted-foreground hover:border-primary/60 hover:bg-muted"
                  }`}
                >
                  <span className="font-medium">{t(`game.difficulty.${difficulty}`)}</span>
                  <span className={`text-sm ${selected ? "text-primary-foreground/85" : "text-muted-foreground"}`}>
                    {t(`game.difficulty.${difficulty}.desc`)}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {playable.length === 0 && (
          <p role="alert" className="text-sm text-destructive">
            {t("game.noLines")}
          </p>
        )}
        {mistakeSaveError && (
          <p role="alert" className="text-sm text-destructive">
            {t("game.phraseMix.mistakeSaveError")}
          </p>
        )}
        {activitySaveError && (
          <p role="alert" className="text-sm text-destructive">
            {t(activitySaveError === "sign-in" ? "game.progressSignInRequired" : "game.progressSaveError")}
          </p>
        )}

        <Button type="button" className="w-full" disabled={playable.length === 0} onClick={startGame}>
          {t("game.start")}
        </Button>

      </section>
    );
  }

  // =====================================================================
  // SCREEN 3: results.
  // =====================================================================
  if (phase === "finished") {
    return (
      <GameCompletionModal
        accuracy={accuracy}
        wordsCompleted={completedWords}
        totalWords={totalHiddenWords}
        mistakesCount={game.mistakes}
        isCompleted={accuracy >= 80}
        progressStatus={progressStatus}
        onClose={() => setPhase("setup")}
      />
    );
  }

  // =====================================================================
  // SCREEN 2: game.
  // =====================================================================
  if (!round || !currentLine) return null;

  return (
    <section className="space-y-4">
      {mistakeSaveError && (
        <p role="alert" className="text-sm text-destructive">
          {t("game.phraseMix.mistakeSaveError")}
        </p>
      )}
      {activitySaveError && (
        <p role="alert" className="text-sm text-destructive">
          {t(activitySaveError === "sign-in" ? "game.progressSignInRequired" : "game.progressSaveError")}
        </p>
      )}
      <PlayerControlBar
        phraseMixLayout
        replayDisabled={!onPlayLine || (activeRecall && !activeRecallRewardReady)}
        replayLocked={activeRecall}
        onReplay={replayCurrentLine}
        accuracy={accuracy}
        progressPercent={progressPercent}
        progressLabel={`${completedWords}/${totalHiddenWords} ${t("game.words").toLowerCase()}`}
        compactProgressLabel={`${completedWords}/${totalHiddenWords}`}
        progressAriaLabel={t("game.wordProgress")}
        mistakeCount={consecutiveMistakes}
        translationLoading={lineTranslationStates[currentTranslationKey] === "loading"}
        translationExpanded={expandedTranslationKey === currentTranslationKey}
        translationDisabled={false}
        onTranslation={() => void toggleLineTranslation()}
      />
      {activeRecall && (
        <div className="rounded-xl border border-primary/40 bg-primary/10 px-5 py-4 text-center" aria-live="polite">
          {lineTranslationStates[currentTranslationKey] === "loading" && (
            <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("lyrics.translationLoading")}</p>
          )}
          {lineTranslationStates[currentTranslationKey] === "error" && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">{lineTranslationErrors[currentTranslationKey] ?? t("lyrics.translationError")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void showLineTranslation()}>{t("game.tryAgain")}</Button>
            </div>
          )}
          {currentLineTranslation && <p className={`text-center text-xl font-semibold leading-snug sm:text-2xl ${currentLineTranslationCached ? "text-green-700 dark:text-green-400" : "text-foreground"}`}>{currentLineTranslation}</p>}
        </div>
      )}

      {/* Song line. The ref is used for the shake animation. */}
      <div ref={lineRef} className="rounded-xl border bg-card p-5">
        <div className="flex items-start gap-3">
        <div className="hidden sm:block">
        <TranscriptTimingModal
          context={lineEditContext}
          onPause={() => onPause?.()}
          onPlayLine={(seconds, lineIndex, duration) => {
            if (onEditPlayLine) onEditPlayLine(seconds, lineIndex, duration);
            else onPlayLine?.(seconds, lineIndex);
          }}
          onOpenChange={setTranscriptEditOpen}
          onSaved={(save) => {
            const savedLine = save.collectionItemId
              ? save.updates[0]?.line
              : save.updates.find((update) => update.lineIndex === round?.lineIndex)?.line;
            const savedTranslation = savedLine?.translations?.[targetLanguage];
            if (savedLine && savedTranslation) {
              const savedKey = `${sourceLanguage}:${targetLanguage}:${round?.lineIndex}:${savedLine.text}`;
              setLineTranslations((previous) => ({ ...previous, [savedKey]: savedTranslation }));
              setCachedLineTranslations((previous) => ({ ...previous, [savedKey]: true }));
            }
            onLineSaved?.(save);
          }}
        />
        </div>
        <div className="relative min-w-0 flex-1">
          <p className={`flex flex-wrap items-baseline justify-center gap-x-[14px] gap-y-3 text-center text-xl leading-snug ${effectiveSettings.mode === "fill-blanks" ? "sm:gap-x-1" : "sm:gap-x-[28px]"}`}>
            {round.tokens.map((token) => {
              // 1) This word is not hidden; show it as-is.
              if (!token.hidden) {
                const currentLine = lines[round.lineIndex];
                return (
                  <span key={token.id}>
                    <TranslatableWord
                      word={token.core}
                      videoId={getLineYoutubeId?.(round.lineIndex) ?? youtubeId}
                      lineId={currentLine?.id}
                    >
                      {token.raw}
                    </TranslatableWord>
                  </span>
                );
              }

              // 2) This word was guessed; show it with its punctuation.
              if (round.filledIds.includes(token.id)) {
                const revealed = round.revealedIds.includes(token.id);
                return (
                  <span
                    key={token.id}
                    className={`font-semibold duration-200 animate-in zoom-in-90 ${revealed ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}
                  >
                    <TranslatableWord
                      key={`${round.lineIndex}:${token.id}:${token.core}:${targetLanguage}`}
                      word={token.core}
                      videoId={getLineYoutubeId?.(round.lineIndex) ?? youtubeId}
                      lineId={lines[round.lineIndex]?.id}
                    >
                      {token.raw}
                    </TranslatableWord>
                  </span>
                );
              }

              // 3) This word is hidden; size the blank based on its length.
              return (
                <span key={token.id}>
                  {token.leading}
                  <span
                    role="img"
                    aria-label={t("game.hiddenWord")}
                    style={effectiveSettings.mode === "first-letter"
                      ? undefined
                      : { width: `${Math.min(Math.max(token.core.length, 2), 14)}ch` }}
                    className={`inline-flex items-center justify-center text-center leading-none text-foreground ${effectiveSettings.mode === "first-letter" ? "" : "word-blank min-w-8 px-1"}`}
                  >
                    {effectiveSettings.mode === "first-letter" ? maskWordPreservingApostrophes(token.core) : "___"}
                  </span>
                  {token.trailing}
                </span>
              );
            })}
          </p>
          {effectiveSettings.mode === "first-letter" && (
            <input
              type="text"
              aria-label={t("game.mode.firstLetter")}
              tabIndex={-1}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="text"
              value=""
              onBeforeInput={(event) => {
                const data = (event.nativeEvent as InputEvent).data;
                if (data !== "1" && data !== "2") return;
                event.preventDefault();
                event.stopPropagation();
                handleNumberShortcut(data);
              }}
              onChange={(event) => {
                const input = event.currentTarget;
                const typed = input.value;
                input.value = "";
                for (const letter of Array.from(typed)) {
                  if (letter === "1" || letter === "2") handleNumberShortcut(letter);
                  else letterHandlerRef.current(letter);
                }
              }}
              onKeyDown={(event) => {
                if (event.key !== "Backspace" && event.key !== "Enter" && event.key !== "Tab") return;
                if (event.key !== "Tab") event.preventDefault();
                event.currentTarget.value = "";
              }}
              className="absolute inset-0 z-10 hidden h-full w-full cursor-text opacity-0 [@media(pointer:coarse)]:block"
            />
          )}
        </div>
        </div>
        {!activeRecall && expandedTranslationKey === currentTranslationKey && (
          <div className="mt-3 rounded bg-muted/50 px-3 py-2 text-center text-sm text-muted-foreground" aria-live="polite">
            {lineTranslationStates[currentTranslationKey] === "loading" && t("lyrics.translationLoading")}
            {lineTranslationStates[currentTranslationKey] === "error" && (
              <p role="alert" className="text-destructive">
                {lineTranslationErrors[currentTranslationKey] ?? t("lyrics.translationError")}
              </p>
            )}
            {currentLineTranslation && <p className={currentLineTranslationCached ? "text-green-700 dark:text-green-400" : undefined}>{currentLineTranslation}</p>}
          </div>
        )}
      </div>

      {effectiveSettings.mode === "first-letter" && (
        <p className="relative -top-3 -mb-3 hidden text-center text-xs font-medium leading-snug uppercase tracking-tight text-muted-foreground sm:block">
          {t("game.phraseMix.firstLetterWordHint")}
        </p>
      )}
      <KeyboardLayoutWarning visible={keyboardLayoutWarningVisible} faded={keyboardLayoutWarningFaded} />

      {/* Bottom panel for the word bank. */}
      <div className="sticky bottom-3 z-10 space-y-2">
        {effectiveSettings.mode === "fill-blanks" && (
          <WordBank items={round.bank} onPick={handlePickWord} disabled={isRoundComplete} resetKey={round.lineIndex} eliminatedIds={eliminatedBankIds} />
        )}
      </div>
    </section>
  );
}
