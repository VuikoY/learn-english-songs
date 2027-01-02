"use client";

import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import YouTubePlayer, { type PlayerHandle } from "@/components/YouTubePlayer";
import PlayerControlBar from "@/components/game/PlayerControlBar";
import TrainingStatsBar from "@/components/game/TrainingStatsBar";
import TranscriptTimingModal, { type TranscriptEditContext, type TranscriptEditSave } from "@/components/TranscriptTimingEditor";
import KeyboardLayoutWarning from "@/components/game/KeyboardLayoutWarning";
import { useAuthState } from "@/context/AuthContext";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMistakeTracking } from "@/context/MistakeTrackingContext";
import { useTrainingStats } from "@/context/TrainingStatsContext";
import { queueLearningActivitySave } from "@/lib/learningActivity";
import { isKeyboardLayoutMismatch } from "@/lib/game/keyboardLayout";
import { recordMistakeAttempt } from "@/lib/game/mistakes";
import { recordUnknownWordReview } from "@/lib/game/unknownWords";
import { maskUnknownWord } from "@/lib/game/unknownWordText";
import { requestTranslationWithCache } from "@/lib/translation";
import type { LearningActivity } from "@/lib/learningActivity";
import type { LyricLine } from "@/lib/types";

const FOCUS_MODE_KEY = "lingo-clips:phrase-mix-focus-mode:v1";

export type UnknownWordReviewPhrase = {
  id: string;
  lineId: string;
  lineIndex: number;
  youtubeId: string;
  songTitle: string;
  hasSongTitle: boolean;
  collectionTitle?: string;
  lineText: string;
  startTime: number;
  endTime: number;
  words: string[];
  correctStreak: number;
  line: LyricLine;
  songId: string;
  canEdit: boolean;
  lines?: LyricLine[];
  collectionId?: string;
  collectionItemId?: string;
};

type Props = {
  initialPhrases: UnknownWordReviewPhrase[];
  loadError: boolean;
};

type PendingReviewAttempt = {
  phrase: UnknownWordReviewPhrase;
  isCorrect: boolean;
};

function createSessionId(): string {
  const cryptoApi = typeof globalThis.crypto === "undefined" ? undefined : globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();

  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default function UnknownWordsReview({ initialPhrases, loadError }: Props) {
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const { userId, loading: authLoading } = useAuthState();
  const { mistakesEnabled } = useMistakeTracking();
  const { incrementWordsToday, syncLearningActivity } = useDailyWordCounter();
  const { error: statsError, recordCorrectAnswer, resetCurrentStreak } = useTrainingStats();
  const [phrases, setPhrases] = useState(initialPhrases);
  const [focusMode, setFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<"none" | "correct" | "incorrect">("none");
  const [lineTranslation, setLineTranslation] = useState<string | null>(null);
  const [lineTranslationCached, setLineTranslationCached] = useState(false);
  const [lineTranslationStatus, setLineTranslationStatus] = useState<"idle" | "loading" | "error">("idle");
  const [lineTranslationError, setLineTranslationError] = useState("");
  const [translationExpanded, setTranslationExpanded] = useState(false);
  const [completedPhrases, setCompletedPhrases] = useState(0);
  const [completedWords, setCompletedWords] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [consecutiveMistakes, setConsecutiveMistakes] = useState(0);
  const [reviewStreak, setReviewStreak] = useState(initialPhrases[0]?.correctStreak ?? 0);
  const [pendingPhrase, setPendingPhrase] = useState<UnknownWordReviewPhrase | null>(null);
  const [isSavingReview, setIsSavingReview] = useState(false);
  const [reviewSaveError, setReviewSaveError] = useState(false);
  const [activitySaveError, setActivitySaveError] = useState(false);
  const [statsSaveError, setStatsSaveError] = useState(false);
  const [mistakeSaveError, setMistakeSaveError] = useState(false);
  const [keyboardWarningSequence, setKeyboardWarningSequence] = useState(0);
  const [keyboardWarningVisible, setKeyboardWarningVisible] = useState(false);
  const [keyboardWarningFaded, setKeyboardWarningFaded] = useState(false);
  const playerRef = useRef<PlayerHandle>(null);
  const answerInputRef = useRef<HTMLInputElement>(null);
  const wrongAttemptCountRef = useRef(0);
  const phraseHadMistakeRef = useRef(false);
  const answerProcessingRef = useRef(false);
  const lineTranslationRequestIdRef = useRef(0);
  const pendingReviewRef = useRef<PendingReviewAttempt | null>(null);
  const activitySessionIdRef = useRef<string | null>(null);
  const activityWordsCoveredRef = useRef(0);
  const activitySyncedWordsRef = useRef(0);
  const activitySavedRef = useRef(false);
  const activePhrase = phrases[0] ?? null;
  const [readyPhraseId, setReadyPhraseId] = useState<string | null>(null);
  const playerReady = activePhrase !== null && readyPhraseId === activePhrase.id;
  const activeWord = activePhrase?.words[wordIndex] ?? "";
  const maskedParts = activePhrase ? maskUnknownWord(activePhrase.lineText, activeWord) : null;
  const lineEditContext: TranscriptEditContext | undefined = activePhrase ? {
    songId: activePhrase.songId,
    videoId: activePhrase.youtubeId,
    lineIndex: activePhrase.lineIndex,
    line: activePhrase.line,
    canEdit: activePhrase.canEdit,
    lines: activePhrase.lines,
    ...(activePhrase.collectionId && activePhrase.collectionItemId
      ? { collectionId: activePhrase.collectionId, collectionItemId: activePhrase.collectionItemId }
      : {}),
  } : undefined;
  const totalWords = initialPhrases.reduce((total, phrase) => total + phrase.words.length, 0);
  const accuracy = attemptCount === 0 ? 100 : Math.round((correctCount / attemptCount) * 100);
  const progressPercent = totalWords === 0 ? 100 : Math.min(100, (completedWords / totalWords) * 100);
  const answerDisabled = authLoading || isSavingReview || feedback === "incorrect";
  const focusOrder = (order: number) => {
    if (!focusMode) return "";
    switch (order) {
      case 10: return "order-[10]";
      case 15: return "order-[15]";
      case 20: return "order-[20]";
      case 30: return "order-[30]";
      case 40: return "order-[40]";
      case 50: return "order-[50]";
      case 80: return "order-[80]";
      default: return "";
    }
  };

  useEffect(() => {
    if (answerDisabled) return;
    const timeoutId = window.setTimeout(() => {
      answerInputRef.current?.focus({ preventScroll: true });
    }, 50);
    return () => window.clearTimeout(timeoutId);
  }, [activePhrase?.id, answerDisabled, playerReady, wordIndex]);

  const showKeyboardWarning = useCallback(() => {
    setKeyboardWarningVisible(true);
    setKeyboardWarningFaded(false);
    setKeyboardWarningSequence((sequence) => sequence + 1);
  }, []);

  const showLineTranslation = useCallback(async () => {
    if (!activePhrase) return;
    setTranslationExpanded(true);
    if (lineTranslation || lineTranslationStatus === "loading") return;

    const requestId = ++lineTranslationRequestIdRef.current;
    setLineTranslationStatus("loading");
    setLineTranslationError("");
    try {
      const result = await requestTranslationWithCache({
        text: activePhrase.lineText,
        sourceLang: sourceLanguage,
        targetLang: targetLanguage,
        videoId: activePhrase.youtubeId,
        lineIndex: activePhrase.lineIndex,
      });
      if (requestId !== lineTranslationRequestIdRef.current) return;
      setLineTranslation(result.translation);
      setLineTranslationCached(result.cached);
      setLineTranslationStatus("idle");
    } catch (reason: unknown) {
      if (requestId !== lineTranslationRequestIdRef.current) return;
      const code = reason instanceof Error ? reason.message : "translation_unavailable";
      setLineTranslationError(code === "invalid_request"
        ? t("lyrics.translationInvalid")
        : code === "unsupported_language"
          ? t("lyrics.translationUnsupported")
          : t("lyrics.translationError"));
      setLineTranslationStatus("error");
    }
  }, [activePhrase, lineTranslation, lineTranslationStatus, sourceLanguage, t, targetLanguage]);

  useEffect(() => {
    if (!activePhrase || lineTranslation || lineTranslationStatus !== "idle") return;
    const timeoutId = window.setTimeout(() => void showLineTranslation(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [activePhrase, lineTranslation, lineTranslationStatus, showLineTranslation]);

  const toggleTranslation = useCallback(() => {
    if (translationExpanded) {
      setTranslationExpanded(false);
      return;
    }
    void showLineTranslation();
  }, [showLineTranslation, translationExpanded]);

  useEffect(() => {
    let frameId: number | undefined;
    try {
      const savedFocusMode = localStorage.getItem(FOCUS_MODE_KEY) === "true";
      frameId = window.requestAnimationFrame(() => setFocusMode(savedFocusMode));
    } catch (reason: unknown) {
      console.error("[unknown-words] Could not load focus mode preference.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
    }
    return () => {
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSettingsOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [settingsOpen]);

  useEffect(() => {
    function handleNumberShortcut(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.key !== "1" && event.key !== "2")) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('[role="dialog"], [aria-modal="true"]')) return;

      event.preventDefault();
      event.stopPropagation();
      if (event.key === "1") {
        if (activePhrase && playerReady) playerRef.current?.playRange(activePhrase.startTime, activePhrase.endTime);
      } else {
        toggleTranslation();
      }
    }

    window.addEventListener("keydown", handleNumberShortcut, true);
    return () => window.removeEventListener("keydown", handleNumberShortcut, true);
  }, [activePhrase, playerReady, toggleTranslation]);

  const saveReview = useCallback(async (phrase: UnknownWordReviewPhrase, isCorrect: boolean) => {
    setIsSavingReview(true);
    setReviewSaveError(false);
    try {
      const { data, error } = await recordUnknownWordReview(phrase.youtubeId, phrase.lineId, isCorrect);
      if (error || !data) {
        console.error("[unknown-words] Could not save a review.", {
          code: error?.message ?? "UNKNOWN_WORD_REVIEW_NOT_RECORDED",
        });
        setReviewSaveError(true);
        return;
      }

      pendingReviewRef.current = null;
      setPendingPhrase(null);

      window.dispatchEvent(new CustomEvent("lingomix-unknown-word-counts-changed", {
        detail: {
          total_count: data.total_count,
          due_count: data.due_count,
          resolved_unknown_words_count: data.resolved_unknown_words_count,
        },
      }));

      if (!isCorrect) {
        setReviewStreak(0);
        return;
      }

      phraseHadMistakeRef.current = false;
      setReviewStreak(data.correct_streak);
      setPhrases((current) => current.filter((item) => item.id !== phrase.id));
      setCompletedPhrases((count) => count + 1);
      setWordIndex(0);
      setAnswer("");
      setFeedback("none");
      lineTranslationRequestIdRef.current += 1;
      setLineTranslation(null);
      setLineTranslationCached(false);
      setLineTranslationStatus("idle");
      setLineTranslationError("");
      setTranslationExpanded(false);
      wrongAttemptCountRef.current = 0;
      setConsecutiveMistakes(0);

      const activitySessionId = activitySessionIdRef.current;
      const wordsCovered = activityWordsCoveredRef.current;
      if (userId && activitySessionId && wordsCovered > activitySyncedWordsRef.current) {
        const activity: LearningActivity = {
          sessionId: activitySessionId,
          source: "phrase-mix",
          wordsCovered,
        };
        const saved = await syncLearningActivity(activity);
        if (saved) {
          activitySyncedWordsRef.current = Math.max(activitySyncedWordsRef.current, wordsCovered);
        } else {
          setActivitySaveError(true);
        }
      }

      const nextPhrase = phrases.find((item) => item.id !== phrase.id);
      setReviewStreak(nextPhrase?.correctStreak ?? 0);
    } catch (reason: unknown) {
      console.error("[unknown-words] Could not save a review.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
      setReviewSaveError(true);
    } finally {
      setIsSavingReview(false);
    }
  }, [phrases, syncLearningActivity, userId]);

  useEffect(() => {
    if (keyboardWarningSequence === 0) return;
    const fadeTimeout = window.setTimeout(() => setKeyboardWarningFaded(true), 2000);
    const hideTimeout = window.setTimeout(() => setKeyboardWarningVisible(false), 2500);
    return () => {
      window.clearTimeout(fadeTimeout);
      window.clearTimeout(hideTimeout);
    };
  }, [keyboardWarningSequence]);

  useEffect(() => {
    if (authLoading) return;
    activitySessionIdRef.current = createSessionId();
    activityWordsCoveredRef.current = 0;
    activitySyncedWordsRef.current = 0;
    activitySavedRef.current = false;

    const saveBeforeExit = () => {
      if (
        !userId ||
        !activitySessionIdRef.current ||
        activityWordsCoveredRef.current <= activitySyncedWordsRef.current ||
        activitySavedRef.current
      ) return;
      activitySavedRef.current = true;
      queueLearningActivitySave({
        sessionId: activitySessionIdRef.current,
        source: "phrase-mix",
        wordsCovered: activityWordsCoveredRef.current,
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
  }, [authLoading, userId]);

  function handleAnswerChange(value: string) {
    const mismatch = Array.from(value).some((character) =>
      /\p{L}/u.test(character) && isKeyboardLayoutMismatch(character, sourceLanguage),
    );
    if (mismatch) {
      showKeyboardWarning();
      setAnswer("");
      return;
    }
    setAnswer(value);
    setFeedback("none");
  }

  function advancePastPhrase(phrase: UnknownWordReviewPhrase) {
    setPhrases((current) => current[0]?.id === phrase.id ? current.slice(1) : current);
    setCompletedPhrases((count) => count + 1);
    setWordIndex(0);
    setAnswer("");
    setFeedback("none");
    wrongAttemptCountRef.current = 0;
    setConsecutiveMistakes(0);
    phraseHadMistakeRef.current = false;
    const nextPhrase = phrases.find((item) => item.id !== phrase.id);
    setReviewStreak(nextPhrase?.correctStreak ?? 0);
    lineTranslationRequestIdRef.current += 1;
    setLineTranslation(null);
    setLineTranslationCached(false);
    setLineTranslationStatus("idle");
    setLineTranslationError("");
    setTranslationExpanded(false);
  }

  function advanceAfterIncorrectAnswer() {
    if (!activePhrase || feedback !== "incorrect") return;
    if (pendingReviewRef.current) return;
    if (wordIndex + 1 < activePhrase.words.length) {
      setWordIndex((index) => index + 1);
      setAnswer("");
      setFeedback("none");
      return;
    }
    advancePastPhrase(activePhrase);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePhrase || !activeWord || pendingReviewRef.current || answerProcessingRef.current || !answer.trim()) return;
    answerProcessingRef.current = true;

    setAttemptCount((count) => count + 1);
    if (answer.trim().toLowerCase() !== activeWord.trim().toLowerCase()) {
      setAnswer("");
      setFeedback("incorrect");
      pendingReviewRef.current = { phrase: activePhrase, isCorrect: false };
      setPendingPhrase(activePhrase);
      phraseHadMistakeRef.current = true;
      resetCurrentStreak();
      const nextMistakeCount = wrongAttemptCountRef.current + 1;
      wrongAttemptCountRef.current = nextMistakeCount;
      setConsecutiveMistakes(nextMistakeCount);
      if (nextMistakeCount >= 2) {
        wrongAttemptCountRef.current = 0;
        setConsecutiveMistakes(0);
        if (userId && mistakesEnabled === true) {
          void recordMistakeAttempt({
              videoId: activePhrase.youtubeId,
              lineId: activePhrase.lineId,
              isCorrect: false,
            }).then(({ data: attempt, error }) => {
              if (error) {
                console.error("[unknown-words] Could not record a mistake.", { code: error.message });
                setMistakeSaveError(true);
              } else if (attempt) {
                window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
                  detail: { total_count: attempt.total_count, due_count: attempt.due_count },
                }));
              }
            }).catch((reason: unknown) => {
              console.error("[unknown-words] Could not record a mistake.", {
                code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
              });
              setMistakeSaveError(true);
            });
        }
      }
      answerProcessingRef.current = false;
      void saveReview(activePhrase, false);
      return;
    }

    setAnswer("");
    setFeedback("correct");
    wrongAttemptCountRef.current = 0;
    setConsecutiveMistakes(0);
    setCorrectCount((count) => count + 1);
    setCompletedWords((count) => count + 1);
    incrementWordsToday();
    activityWordsCoveredRef.current += 1;
    activitySavedRef.current = false;
    const saved = await recordCorrectAnswer();
    if (!saved) setStatsSaveError(true);

    if (wordIndex + 1 < activePhrase.words.length) {
      setWordIndex((index) => index + 1);
      answerProcessingRef.current = false;
      return;
    }

    if (phraseHadMistakeRef.current) {
      advancePastPhrase(activePhrase);
      answerProcessingRef.current = false;
      return;
    }

    pendingReviewRef.current = { phrase: activePhrase, isCorrect: true };
    setPendingPhrase(activePhrase);
    answerProcessingRef.current = false;
    void saveReview(activePhrase, true);
  }

  const retryReviewSave = () => {
    if (pendingReviewRef.current) {
      void saveReview(pendingReviewRef.current.phrase, pendingReviewRef.current.isCorrect);
    }
  };

  function handleTranscriptSaved(save: TranscriptEditSave) {
    if (!activePhrase) return;
    const updatedLineIndex = save.collectionItemId
      ? activePhrase.lineIndex
      : save.lines?.findIndex((line) => line.id === activePhrase.lineId) ?? save.editedLineIndex ?? activePhrase.lineIndex;
    const updatedLine = save.collectionItemId
      ? save.updates[0]?.line
      : save.lines?.[updatedLineIndex] ?? save.updates.find(({ lineIndex }) => lineIndex === updatedLineIndex)?.line;
    if (!updatedLine) return;

    const updatedPhrase: UnknownWordReviewPhrase = {
      ...activePhrase,
      lineId: updatedLine.id ?? activePhrase.lineId,
      lineIndex: updatedLineIndex,
      line: updatedLine,
      lineText: updatedLine.text,
      startTime: updatedLine.start,
      endTime: updatedLine.start + updatedLine.duration,
      ...(save.lines && !save.collectionItemId ? { lines: save.lines } : {}),
    };
    setPhrases((current) => current.map((phrase) => phrase.id === activePhrase.id ? updatedPhrase : phrase));
    setLineTranslation(updatedLine.translations?.[targetLanguage] ?? null);
    setLineTranslationCached(Boolean(updatedLine.translations?.[targetLanguage]));
    setLineTranslationStatus("idle");
    setLineTranslationError("");
    setTranslationExpanded(false);
  }

  if (!activePhrase) {
    const completed = completedPhrases > 0;
    return (
      <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
        <LearningPageSidebar side="left" />
        <section className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1">
          <header>
            <h1 className="text-xl font-bold sm:text-2xl">{t("unknownWords.title")}</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("unknownWords.description")}</p>
          </header>
          <div className="rounded-xl border p-6 text-center">
            {loadError ? (
              <>
                <p role="alert" className="text-sm text-destructive">{t("unknownWords.loadError")}</p>
                <Button type="button" className="mt-4" onClick={() => window.location.reload()}>{t("unknownWords.retry")}</Button>
              </>
            ) : (
              <>
                <p className="text-lg font-semibold">🎉 {t(completed ? "unknownWords.completedTitle" : "unknownWords.emptyTitle")}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {completed
                    ? t("unknownWords.completedDescription", { count: completedPhrases })
                    : t("unknownWords.emptyDescription")}
                </p>
                <Link href="/" className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
                  {t("unknownWords.backHome")}
                </Link>
              </>
            )}
          </div>
        </section>
        <LearningPageSidebar side="right" />
      </main>
    );
  }

  const mediaTitleStrip = (
    <div className={`flex h-10 items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-zinc-700 px-3 text-sm text-zinc-100 ${focusMode ? "mt-1 order-[15]" : ""}`} aria-live="polite">
      {activePhrase.hasSongTitle ? (
        <span className="min-w-0 truncate font-medium">{activePhrase.songTitle}</span>
      ) : activePhrase.collectionId && activePhrase.collectionTitle ? (
        <Link
          href={`/collections/${encodeURIComponent(activePhrase.collectionId)}`}
          className="min-w-0 truncate font-medium text-zinc-100 hover:underline"
          title={activePhrase.collectionTitle}
        >
          {activePhrase.collectionTitle}
        </Link>
      ) : (
        <span className="min-w-0 truncate font-medium">{activePhrase.songTitle}</span>
      )}
      <span className="shrink-0 tracking-[0.15em] text-emerald-300" aria-label={t("unknownWords.reviewStreak", { count: Math.min(3, reviewStreak) })}>
        {[0, 1, 2].map((index) => index < Math.min(3, reviewStreak) ? "●" : "○").join("")}
      </span>
    </div>
  );
  const translationPanel = translationExpanded ? (
    <div className={`mt-3 rounded bg-muted/50 px-3 py-2 text-center text-sm text-muted-foreground ${focusOrder(30)}`} aria-live="polite">
      {lineTranslationStatus === "loading" && t("lyrics.translationLoading")}
      {lineTranslationStatus === "error" && <p role="alert" className="text-destructive">{lineTranslationError}</p>}
      {lineTranslation && <p className={lineTranslationCached ? "text-green-700 dark:text-green-400" : undefined}>{lineTranslation}</p>}
    </div>
  ) : null;
  const answerPanel = (
    <div className={`mt-2 rounded-xl border bg-card p-4 ${focusOrder(30)}`}>
      {maskedParts && (
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-center text-lg font-semibold leading-relaxed sm:text-xl" aria-live="polite">
            {maskedParts[0]}<span className="whitespace-nowrap tracking-widest" aria-label={t("game.hiddenWord")}>{feedback === "incorrect" ? activeWord : maskedParts[1]}</span>{maskedParts[2]}
          </p>
          <TranscriptTimingModal
            context={lineEditContext}
            onPause={() => playerRef.current?.pause()}
            onPlayLine={(seconds, _lineIndex, duration) => {
              playerRef.current?.playRange(seconds, seconds + duration);
            }}
            onSaved={handleTranscriptSaved}
          />
        </div>
      )}
      {feedback === "correct" && <p role="status" className="mt-2 text-center text-sm text-emerald-600 dark:text-emerald-400">{t("unknownWords.correct")}</p>}
      {feedback === "incorrect" && <p role="status" className="mt-2 text-center text-sm text-destructive">{t("unknownWords.revealedAnswer", { word: activeWord })}</p>}
      {!pendingPhrase && !isSavingReview && (
        <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="unknown-word-answer">{t("unknownWords.answerLabel")}</label>
          <input
            ref={answerInputRef}
            id="unknown-word-answer"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={answer}
            onChange={(event) => handleAnswerChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (
                event.key.length === 1 &&
                /\p{L}/u.test(event.key) &&
                isKeyboardLayoutMismatch(event.key, sourceLanguage)
              ) {
                event.preventDefault();
                showKeyboardWarning();
                setAnswer("");
              }
            }}
            placeholder={t("unknownWords.answerPlaceholder")}
            disabled={answerDisabled}
            className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" disabled={authLoading || isSavingReview || feedback === "incorrect" || !answer.trim()}>{t("unknownWords.check")}</Button>
          <Button
            type="button"
            variant="outline"
            disabled={isSavingReview || feedback !== "incorrect"}
            onClick={advanceAfterIncorrectAnswer}
          >
            {t("unknownWords.next")}
          </Button>
        </form>
      )}
      {isSavingReview && <p role="status" className="mt-3 text-center text-sm text-muted-foreground">{t("unknownWords.saving")}</p>}
      {reviewSaveError && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <p role="alert" className="text-sm text-destructive">{t("unknownWords.saveError")}</p>
          <Button type="button" size="sm" variant="outline" disabled={isSavingReview} onClick={retryReviewSave}>{t("unknownWords.retry")}</Button>
        </div>
      )}
    </div>
  );

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className={`mx-auto flex w-full min-w-0 max-w-3xl flex-col ${focusMode ? "gap-1" : "gap-3"} max-md:gap-0.5 xl:col-start-2 xl:row-start-1 xl:justify-self-center`}>
        <header className={`flex flex-wrap items-start justify-between gap-3 ${focusMode ? "mt-[350px]" : ""} ${focusOrder(focusMode ? 80 : 60)}`}>
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">{t("unknownWords.title")}</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("unknownWords.description")}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 w-fit shrink-0 gap-1.5 px-2.5"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>{t("game.phraseMix.settings")}</span>
          </Button>
        </header>
        {settingsOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSettingsOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t("game.phraseMix.settings")}
              className="relative w-full max-w-3xl rounded-xl border bg-card p-4 pt-11 text-sm shadow-xl"
            >
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="absolute right-2 top-2 size-8 min-h-8 p-0"
                aria-label={t("game.phraseMix.closeSettings")}
                title={t("game.phraseMix.closeSettings")}
                onClick={() => setSettingsOpen(false)}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={focusMode}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setFocusMode(enabled);
                    try {
                      localStorage.setItem(FOCUS_MODE_KEY, enabled ? "true" : "false");
                    } catch (reason: unknown) {
                      console.error("[unknown-words] Could not save focus mode preference.", {
                        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
                      });
                    }
                  }}
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span>
                  <span className="block font-medium">{t("game.phraseMix.focusMode")}</span>
                  <span className="block text-xs text-muted-foreground">{t("game.phraseMix.focusModeDescription")}</span>
                </span>
              </label>
            </div>
          </div>
        )}
        {loadError && <p role="alert" className={`text-sm text-destructive ${focusOrder(50)}`}>{t("unknownWords.loadError")}</p>}
        {!focusMode && mediaTitleStrip}
        <div className={`relative w-full min-w-0 bg-card ${focusMode ? "flex flex-col" : ""}`}>
        <div className={focusMode ? "grid grid-cols-[36px_minmax(0,1fr)_36px] gap-1" : ""}>
          {focusMode && (
            <PlayerControlBar
              phraseMixLayout
              compactMobile
              compactRail="left"
              compactTodayDesktopVisible
              replayDisabled={!playerReady}
              accuracy={accuracy}
              progressPercent={progressPercent}
              progressLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
              compactProgressLabel={`${completedWords}/${totalWords}`}
              progressAriaLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
              mistakeCount={consecutiveMistakes}
              translationLoading={lineTranslationStatus === "loading"}
              translationExpanded={translationExpanded}
              translationDisabled={!activePhrase}
              onReplay={() => playerRef.current?.playRange(activePhrase.startTime, activePhrase.endTime)}
              onTranslation={toggleTranslation}
            />
          )}
          <div>
            <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
              <YouTubePlayer
                key={activePhrase.id}
                ref={playerRef}
                videoId={activePhrase.youtubeId}
                snippetRange={{ start: activePhrase.startTime, end: activePhrase.endTime }}
                onReady={() => {
                  setReadyPhraseId(activePhrase.id);
                  playerRef.current?.playRange(activePhrase.startTime, activePhrase.endTime);
                }}
                onTimeUpdate={(seconds) => {
                  if (seconds >= activePhrase.endTime + 0.4) playerRef.current?.pause();
                }}
              />
            </div>
          </div>
          {focusMode && (
            <PlayerControlBar
              phraseMixLayout
              compactMobile
              compactRail="right"
              onCompactSettings={() => setSettingsOpen((open) => !open)}
              compactSettingsExpanded={settingsOpen}
              compactTodayDesktopVisible
              replayDisabled={!playerReady}
              accuracy={accuracy}
              progressPercent={progressPercent}
              progressLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
              compactProgressLabel={`${completedWords}/${totalWords}`}
              progressAriaLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
              mistakeCount={consecutiveMistakes}
              translationLoading={lineTranslationStatus === "loading"}
              translationExpanded={translationExpanded}
              translationDisabled={!activePhrase}
              onReplay={() => playerRef.current?.playRange(activePhrase.startTime, activePhrase.endTime)}
              onTranslation={toggleTranslation}
            />
          )}
        </div>
          {focusMode && mediaTitleStrip}
          {focusMode && translationPanel}
          {focusMode && answerPanel}
          {focusMode && <div className={focusOrder(50)}><KeyboardLayoutWarning visible={keyboardWarningVisible} faded={keyboardWarningFaded} /></div>}
        </div>
        <div className={`${focusMode ? "hidden" : "hidden md:block"} ${focusOrder(focusMode ? 20 : 50)}`}><TrainingStatsBar /></div>
        <div className={`${focusMode ? "hidden" : ""} ${focusOrder(40)}`}>
          <PlayerControlBar
            phraseMixLayout
            compactMobile
            replayDisabled={!playerReady}
            accuracy={accuracy}
            progressPercent={progressPercent}
            progressLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
            compactProgressLabel={`${completedWords}/${totalWords}`}
            progressAriaLabel={t("unknownWords.wordsProgress", { current: completedWords, total: totalWords })}
            mistakeCount={consecutiveMistakes}
            translationLoading={lineTranslationStatus === "loading"}
            translationExpanded={translationExpanded}
            translationDisabled={!activePhrase}
            onReplay={() => playerRef.current?.playRange(activePhrase.startTime, activePhrase.endTime)}
            onTranslation={toggleTranslation}
          />
        </div>
        {!focusMode && translationPanel}
        {!focusMode && answerPanel}
        {!focusMode && <KeyboardLayoutWarning visible={keyboardWarningVisible} faded={keyboardWarningFaded} />}
        <div className={`${focusMode ? "hidden" : "max-md:block md:hidden"} ${focusOrder(focusMode ? 20 : 50)}`}><TrainingStatsBar hideToday /></div>
        <div className={focusOrder(50)}>
          {(statsSaveError || statsError) && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.saveError")}</p>}
          {activitySaveError && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.activitySaveError")}</p>}
          {mistakeSaveError && <p role="alert" className="text-sm text-destructive">{t("mistakes.saveError")}</p>}
        </div>
      </section>
      <LearningPageSidebar side="right" />
    </main>
  );
}
