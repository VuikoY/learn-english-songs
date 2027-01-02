"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import YouTubePlayer, { type PlayerHandle } from "@/components/YouTubePlayer";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import TranscriptTimingModal, { type TranscriptEditContext, type TranscriptEditSave } from "@/components/TranscriptTimingEditor";
import PhraseMixFavoriteButton from "@/components/game/PhraseMixFavoriteButton";
import TrainingStatsBar from "@/components/game/TrainingStatsBar";
import DailyPlanLauncher from "@/components/DailyPlanLauncher";
import TranslatableWord from "@/components/game/TranslatableWord";
import WordBank from "@/components/game/WordBank";
import KeyboardLayoutWarning from "@/components/game/KeyboardLayoutWarning";
import LearningModeControls from "@/components/LearningModeControls";
import { buildRound, buildWordPool, countHideableWords, firstLetterOf, normalizeLetter, sameWord } from "@/lib/game/buildRound";
import { isKeyboardLayoutMismatch } from "@/lib/game/keyboardLayout";
import { AUDIO_END_BUFFER_SECONDS } from "@/lib/lyricTiming";
import { queueLearningActivitySave } from "@/lib/learningActivity";
import { requestTranslationWithCache } from "@/lib/translation";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useTrainingStats } from "@/context/TrainingStatsContext";
import PhraseMixRoundModal from "@/components/game/PhraseMixRoundModal";
import PlayerControlBar from "@/components/game/PlayerControlBar";
import { calculateGameAccuracy } from "@/lib/game/accuracy";
import { syncAchievementEvent } from "@/lib/achievements";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { isReportableYouTubeError } from "@/lib/reportBrokenVideo";
import { getMistakeCounts, recordMistakeAttempt } from "@/lib/game/mistakes";
import { useMistakeTracking } from "@/context/MistakeTrackingContext";
import {
  loadOnboardingCollection,
  ONBOARDING_COLLECTION_IDS,
  readOnboardingProgress,
  recordOnboardingPhrase as saveOnboardingPhrase,
  selectOnboardingSession,
  writeOnboardingProgress,
  type OnboardingCollection,
} from "@/lib/onboarding";
import type { CollectionLearningItem } from "@/components/CollectionLearningSession";
import type { LyricLine } from "@/lib/types";
import type { LearningLanguage, Round } from "@/types/game";

type Phrase = {
  songId: string;
  canEdit: boolean;
  collectionItemId?: string;
  lineId: string;
  youtubeId: string;
  text: string;
  lineIndex: number;
  start: number;
  duration: number;
  sourceType: "media" | "collection";
  sourceTitle: string;
  sourceSlug: string;
  isPublic: boolean | null;
  isFavorite: boolean;
  activeRecall?: boolean;
  gameMode?: "fill-blanks" | "first-letter";
  previousLine?: { text: string; start: number; duration: number };
  nextLine?: { text: string; start: number; duration: number };
  lines?: { text: string; start: number; duration: number }[];
  onboardingLanguage?: LearningLanguage;
  onboardingItemCount?: number;
};

export type CourseMixPhrase = {
  id: string;
  lineId: string;
  lineIndex: number;
  youtubeId: string;
  songTitle: string;
  lineText: string;
  startTime: number;
  endTime: number;
  songId: string;
  collectionId?: string;
  collectionOwner?: boolean;
};

export type CourseMixPhraseResult = {
  phraseId: string;
  accuracy: number;
  skipped: boolean;
  correct: number;
  attempts: number;
  durationMs: number;
};

export type CourseMixConfig = {
  slug: string;
  title: string;
  round: number;
  rounds: number;
  phrases: CourseMixPhrase[];
  position: number;
  initialResults: CourseMixPhraseResult[];
  onPositionChange: (position: number) => void;
  onPhraseComplete: (result: CourseMixPhraseResult, position: number) => void;
  onRoundComplete: (results: CourseMixPhraseResult[]) => void;
};

export type MistakeMixPhrase = {
  id: string;
  lineId: string;
  lineIndex: number;
  youtubeId: string;
  songTitle: string;
  lineText: string;
  startTime: number;
  endTime: number;
  songId: string;
  correctStreak: number;
  canEdit: boolean;
  lines?: LyricLine[];
};

export type MistakeMixConfig = {
  title: string;
  phrases: MistakeMixPhrase[];
  onCountsChange: (counts: { total_count: number; due_count: number; resolved_mistakes_count: number }) => void;
  onResolved: (phraseId: string) => void;
  onQueueComplete: () => void;
};

type PhraseMixGameProps = {
  courseMix?: CourseMixConfig;
  mistakeMix?: MistakeMixConfig;
  fallbackPreviewMedia?: { youtubeId: string; title: string }[];
  skipFirstAutoPlay?: boolean;
};

const ONLY_FAVORITES_KEY = "lingo-clips:phrase-mix-only-favorites:v1";
const FAVORITE_SOURCES_KEY = "lingo-clips:phrase-mix-favorite-sources:v1";
const FIRST_LETTERS_KEY = "lingo-clips:phrase-mix-first-letters:v1";
const FIRST_LETTERS_HINT_KEY = "hint_first_letters_seen";
const WORD_BANK_HINT_KEY = "hint_word_bank_seen";
const WORD_CLICKED_HINT_KEY = "lingomix_word_clicked";
const HIDE_MIX_ROUND_MODALS_KEY = "hideMixRoundModals";
const PAUSE_MIX_ROUNDS_KEY = "lingo-clips:phrase-mix-pause-rounds:v1";
const SPRINT_TARGET_KEY = "lingo-clips:phrase-mix-sprint-target:v2";
const SPRINT_RECORDS_KEY = "lingo-clips:phrase-mix-sprint-records:v2";
const GUEST_SPRINT_MEDALS_KEY = "lingo-clips:phrase-mix-guest-sprint-medals:v2";
const FOCUS_MODE_KEY = "lingo-clips:phrase-mix-focus-mode:v1";

type SprintTarget = 0 | 100 | 200 | 500 | 1000;

type OnboardingDeck = {
  key: string;
  collection: OnboardingCollection | null;
  remaining: CollectionLearningItem[];
};

type PhraseMixToast =
  | { type: "round"; completedRound: number; nextRound: number }
  | { type: "video-unavailable" }
  | { type: "skip-limit" };

function maskWord(word: string): string {
  return Array.from(word, (character) => /['’]/u.test(character) ? character : "\u2022").join("");
}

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

export default function PhraseMixGame({ courseMix, mistakeMix, fallbackPreviewMedia = [], skipFirstAutoPlay = false }: PhraseMixGameProps = {}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t, sourceLanguage, targetLanguage } = useLanguage();
  const { incrementWordsToday, syncLearningActivity } = useDailyWordCounter();
  const { loading: statsLoading, error: statsError, recordCorrectAnswer, resetCurrentStreak } = useTrainingStats();
  const { userId, loading: authLoading } = useAuthState();
  const { mistakesEnabled } = useMistakeTracking();
  const [favoriteMedia, setFavoriteMedia] = useState(false);
  const [favoriteCollections, setFavoriteCollections] = useState(false);
  const [firstLetters, setFirstLetters] = useState(false);
  const [mixRoundNumber, setMixRoundNumber] = useState(1);
  const [mixRoundProgress, setMixRoundProgress] = useState(1);
  const [mixRoundWordsPassed, setMixRoundWordsPassed] = useState(0);
  const [mixRoundMistakes, setMixRoundMistakes] = useState(0);
  const [courseLiveCorrect, setCourseLiveCorrect] = useState(0);
  const [courseLiveMistakes, setCourseLiveMistakes] = useState(0);
  const [courseSkipPaused, setCourseSkipPaused] = useState(false);
  const [hideMixRoundModals, setHideMixRoundModals] = useState(false);
  const [pauseMixRounds, setPauseMixRounds] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [sprintTarget, setSprintTarget] = useState<SprintTarget>(0);
  const [sprintWords, setSprintWords] = useState(0);
  const [sprintElapsedSeconds, setSprintElapsedSeconds] = useState(0);
  const [sprintRunning, setSprintRunning] = useState(false);
  const [sprintResult, setSprintResult] = useState<{
    targetWords: number;
    durationSeconds: number;
    accuracy: number;
    pace: number;
    isNewRecord: boolean;
    medalIds: string[];
  } | null>(null);
  const [mixRoundModal, setMixRoundModal] = useState<{ roundNumber: number; accuracy: number; wordsPassed: number } | null>(null);
  const [mixToast, setMixToast] = useState<PhraseMixToast | null>(null);
  const firstLettersPreferenceRef = useRef(false);
  const activeRecallModeRef = useRef(false);
  const roundModalPreviewShownRef = useRef(false);
  const [favoritesPreferenceLoaded, setFavoritesPreferenceLoaded] = useState(false);
  const [phrase, setPhrase] = useState<Phrase | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [consecutiveMistakes, setConsecutiveMistakes] = useState(0);
  const consecutiveMistakesRef = useRef(0);
  const [eliminatedBankIds, setEliminatedBankIds] = useState<string[]>([]);
  const [mistakeCorrectStreak, setMistakeCorrectStreak] = useState(0);
  const [loadingPhrase, setLoadingPhrase] = useState(true);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || courseMix || !phrase || roundModalPreviewShownRef.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("previewRoundModal") !== "1") return;

    roundModalPreviewShownRef.current = true;
    url.searchParams.delete("previewRoundModal");
    window.history.replaceState(window.history.state, "", url);
    window.requestAnimationFrame(() => setMixRoundModal({ roundNumber: 1, accuracy: 92, wordsPassed: 42 }));
  }, [courseMix, phrase]);
  const [error, setError] = useState<"none" | "empty" | "load" | "save" | "activity-save" | "mistake-save" | "onboarding-save" | "word-click-hint-save" | "round-settings-save">("none");
  const [shakeKey, setShakeKey] = useState(0);
  const [lineTranslation, setLineTranslation] = useState<string | null>(null);
  const [lineTranslationCached, setLineTranslationCached] = useState(false);
  const [lineTranslationStatus, setLineTranslationStatus] = useState<"idle" | "loading" | "error">("idle");
  const [lineTranslationError, setLineTranslationError] = useState("");
  const [translationExpanded, setTranslationExpanded] = useState(false);
  const [transcriptEditOpen, setTranscriptEditOpen] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [phraseInstanceId, setPhraseInstanceId] = useState(0);
  const [rewardRevealed, setRewardRevealed] = useState(false);
  const [rewardReady, setRewardReady] = useState(false);
  const [wordBankHintSeen, setWordBankHintSeen] = useState(false);
  const [wordClickHintVisible, setWordClickHintVisible] = useState(false);
  const [wordClickHintFaded, setWordClickHintFaded] = useState(false);
  const [firstLettersHintSeen, setFirstLettersHintSeen] = useState(false);
  const [firstLettersHintVisible, setFirstLettersHintVisible] = useState(false);
  const [firstLettersHintFaded, setFirstLettersHintFaded] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [hasEnteredFirstLetter, setHasEnteredFirstLetter] = useState(false);
  const [keyboardLayoutWarningSequence, setKeyboardLayoutWarningSequence] = useState(0);
  const [keyboardLayoutWarningVisible, setKeyboardLayoutWarningVisible] = useState(false);
  const [keyboardLayoutWarningFaded, setKeyboardLayoutWarningFaded] = useState(false);
  const playerRef = useRef<PlayerHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const gameSectionRef = useRef<HTMLElement>(null);
  const keyboardBaseHeightRef = useRef<number | null>(null);
  const inputFocusScrollTimeoutRef = useRef<number | null>(null);
  const [inputViewportHeight, setInputViewportHeight] = useState<number | null>(null);
  const wordClickHintSeenRef = useRef(false);
  const pausedAtBoundaryRef = useRef(false);
  const phraseRequestIdRef = useRef(0);
  const lineTranslationRequestIdRef = useRef(0);
  const phraseRef = useRef<HTMLDivElement>(null);
  const firstLettersHintBannerRef = useRef<HTMLDivElement>(null);
  const firstLettersHintCloseTimeoutRef = useRef<number | null>(null);
  const autoStartRef = useRef(false);
  const favoriteFilterKeyRef = useRef<string | null>(null);
  const nextSourceTypeRef = useRef<"media" | "collection">("media");
  const activitySessionIdRef = useRef<string | null>(null);
  const activityWordsCoveredRef = useRef(0);
  const activitySyncedWordsRef = useRef(0);
  const activitySavedRef = useRef(false);
  const consecutiveSkipsRef = useRef(0);
  const handledUnavailablePlayerRef = useRef<string | null>(null);
  const unavailableVideoIdsRef = useRef(new Set<string>());
  const autoPlayedPhraseRef = useRef<string | null>(null);
  const firstPhraseAutoPlaySkippedRef = useRef(false);
  const courseRoundKeyRef = useRef<string | null>(null);
  const courseIndexRef = useRef(0);
  const courseResultsRef = useRef<CourseMixPhraseResult[]>([]);
  const courseRoundDoneRef = useRef(false);
  const courseLastRecordedIndexRef = useRef<number | null>(null);
  const mistakeIndexRef = useRef(0);
  const phraseCorrectCountRef = useRef(0);
  const phraseMistakeCountRef = useRef(0);
  const phraseStartedAtRef = useRef(0);
  const mixRoundCompletedPhrasesRef = useRef(0);
  const mixRoundWordsPassedRef = useRef(0);
  const mixRoundMistakesRef = useRef(0);
  const sprintWordsRef = useRef(0);
  const sprintMistakesRef = useRef(0);
  const sprintStartedAtRef = useRef(0);
  const sprintCompletedRef = useRef(false);
  const onboardingDeckRef = useRef<OnboardingDeck | null>(null);
  const nextBlank = round?.tokens.find((token) => token.hidden && !round.filledIds.includes(token.id));
  const wordClickHintTokenId = wordClickHintVisible && round
    ? round.tokens.find((token) => {
        const alreadyVisible = round.revealedIds.includes(token.id) || round.filledIds.includes(token.id);
        return /^\p{L}/u.test(token.core) && (!token.hidden || alreadyVisible);
      })?.id
    : undefined;
  const hasOnboarding = Boolean(ONBOARDING_COLLECTION_IDS[sourceLanguage]);
  const mixRoundAccuracy = mixRoundModal?.accuracy ?? (() => {
    return calculateGameAccuracy(mixRoundWordsPassed, mixRoundMistakes);
  })();
  const courseMixAccuracy = courseMix
    ? calculateGameAccuracy(
        courseMix.initialResults.reduce((sum, result) => sum + result.correct, 0) + courseLiveCorrect,
        courseMix.initialResults.reduce((sum, result) => sum + (result.attempts - result.correct), 0) + courseLiveMistakes,
      )
    : 0;
  const courseMixTotalWords = useMemo(
    () => courseMix?.phrases.reduce((total, item) => total + countHideableWords(item.lineText), 0) ?? 0,
    [courseMix?.phrases],
  );
  const courseMixCompletedWords = courseMix
    ? Math.min(
        courseMixTotalWords,
        courseMix.initialResults.reduce((total, result) => total + result.correct, 0) + courseLiveCorrect,
      )
    : 0;
  const courseMixProgressPercent = courseMixTotalWords > 0
    ? courseMixCompletedWords / courseMixTotalWords * 100
    : 0;
  const compactMobileLayout = !courseMix;
  const focusOrder = (order: number) => {
    if (!focusMode) return "";
    switch (order) {
      case 10: return "order-[10]";
      case 15: return "order-[15]";
      case 20: return "order-[20]";
      case 30: return "order-[30]";
      case 40: return "order-[40]";
      case 50: return "order-[50]";
      case 60: return "order-[60]";
      case 70: return "order-[70]";
      case 80: return "order-[80]";
      default: return "";
    }
  };
  const keyboardViewportHeight = compactMobileLayout && isInputFocused ? inputViewportHeight : null;

  useEffect(() => {
    nextSourceTypeRef.current = "media";
  }, [favoriteMedia, favoriteCollections, sourceLanguage]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        const savedSources: unknown = JSON.parse(localStorage.getItem(FAVORITE_SOURCES_KEY) ?? "null");
        const savedFirstLetters = localStorage.getItem(FIRST_LETTERS_KEY);
        if (active) {
          const enabled = savedFirstLetters === "true";
          firstLettersPreferenceRef.current = enabled;
          setFirstLetters(enabled);
        }
        if (active && typeof savedSources === "object" && savedSources !== null) {
          const value = savedSources as { favoriteMedia?: unknown; favoriteCollections?: unknown };
          setFavoriteMedia(value.favoriteMedia === true);
          setFavoriteCollections(value.favoriteCollections === true);
        } else {
          const legacyPreference = localStorage.getItem(ONLY_FAVORITES_KEY);
          if (active && legacyPreference === "true") {
            setFavoriteMedia(true);
            setFavoriteCollections(true);
          }
        }
      } catch {
        // Keep the default when browser storage is unavailable.
      }
      if (active) setFavoritesPreferenceLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isInputFocused) return;

    const scrollToTop = () => {
      if (inputFocusScrollTimeoutRef.current !== null) {
        window.clearTimeout(inputFocusScrollTimeoutRef.current);
      }
      inputFocusScrollTimeoutRef.current = window.setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
        inputFocusScrollTimeoutRef.current = null;
      }, 200);
    };

    scrollToTop();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", scrollToTop);
    return () => {
      viewport?.removeEventListener("resize", scrollToTop);
      if (inputFocusScrollTimeoutRef.current !== null) {
        window.clearTimeout(inputFocusScrollTimeoutRef.current);
        inputFocusScrollTimeoutRef.current = null;
      }
    };
  }, [isInputFocused]);

  useEffect(() => {
    if (!loadingPhrase && phrase?.activeRecall) {
      inputRef.current?.blur();
    }
  }, [loadingPhrase, phrase?.activeRecall, phraseInstanceId]);

  useEffect(() => {
    if (!compactMobileLayout || !isInputFocused) {
      return;
    }

    const viewport = window.visualViewport;
    const updateViewportHeight = () => {
      const section = gameSectionRef.current;
      if (!section) return;
      const visibleHeight = viewport?.height ?? window.innerHeight;
      const baseHeight = keyboardBaseHeightRef.current;
      if (baseHeight === null || baseHeight - visibleHeight < 120) {
        setInputViewportHeight(null);
        return;
      }
      const visibleTop = viewport?.offsetTop ?? 0;
      const sectionTop = section.getBoundingClientRect().top;
      setInputViewportHeight(Math.max(0, Math.floor(visibleHeight - Math.max(0, sectionTop - visibleTop))));
    };

    updateViewportHeight();
    viewport?.addEventListener("resize", updateViewportHeight);
    viewport?.addEventListener("scroll", updateViewportHeight);
    window.addEventListener("resize", updateViewportHeight);
    window.addEventListener("scroll", updateViewportHeight, { passive: true });
    return () => {
      viewport?.removeEventListener("resize", updateViewportHeight);
      viewport?.removeEventListener("scroll", updateViewportHeight);
      window.removeEventListener("resize", updateViewportHeight);
      window.removeEventListener("scroll", updateViewportHeight);
    };
  }, [compactMobileLayout, isInputFocused]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        const savedTarget = Number(localStorage.getItem(SPRINT_TARGET_KEY) ?? 0);
        if (active && ([100, 200, 500, 1000] as number[]).includes(savedTarget)) {
          const target = savedTarget as SprintTarget;
          setSprintTarget(target);
          setSprintWords(0);
          setSprintElapsedSeconds(0);
          setSprintRunning(false);
          sprintStartedAtRef.current = Date.now();
        }
      } catch (reason) {
        console.error("[phrase-mix] Could not read sprint preference.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        const hideRoundModals = localStorage.getItem(HIDE_MIX_ROUND_MODALS_KEY) === "true";
        if (active) setHideMixRoundModals(hideRoundModals);
        if (active) {
          const savedPause = localStorage.getItem(PAUSE_MIX_ROUNDS_KEY);
          setPauseMixRounds(savedPause !== "false" && !hideRoundModals);
        }
      } catch (reason) {
        console.error("[phrase-mix] Could not read the round modal preference.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
        if (active) setError("round-settings-save");
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!mixToast) return;
    const timeoutId = window.setTimeout(() => setMixToast(null), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [mixToast]);

  useEffect(() => {
    if (!favoritesPreferenceLoaded) return;
    try {
      localStorage.setItem(FAVORITE_SOURCES_KEY, JSON.stringify({ favoriteMedia, favoriteCollections }));
      if (!phrase?.activeRecall) {
        localStorage.setItem(FIRST_LETTERS_KEY, String(firstLetters));
      }
    } catch {
      // Skip persistence when browser storage is unavailable.
    }
  }, [favoritesPreferenceLoaded, favoriteMedia, favoriteCollections, firstLetters, phrase?.activeRecall]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      try {
        if (active) {
          setWordBankHintSeen(localStorage.getItem(WORD_BANK_HINT_KEY) === "true");
          setFirstLettersHintSeen(localStorage.getItem(FIRST_LETTERS_HINT_KEY) === "true");
          wordClickHintSeenRef.current = localStorage.getItem(WORD_CLICKED_HINT_KEY) === "true";
          setWordClickHintVisible(!wordClickHintSeenRef.current);
        }
      } catch (reason) {
        console.error("[phrase-mix] Could not read onboarding hints.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
        if (active) {
          setWordClickHintVisible(true);
          setError("onboarding-save");
        }
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (keyboardLayoutWarningSequence === 0) return;
    const fadeTimeout = window.setTimeout(() => setKeyboardLayoutWarningFaded(true), 2000);
    const hideTimeout = window.setTimeout(() => setKeyboardLayoutWarningVisible(false), 2500);
    return () => {
      window.clearTimeout(fadeTimeout);
      window.clearTimeout(hideTimeout);
    };
  }, [keyboardLayoutWarningSequence]);

  useEffect(() => {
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
  }, [userId]);

  const loadNextPhrase = useCallback(async (excludedVideoId?: string, strictExclude = false): Promise<Phrase | null> => {
    const requestId = ++phraseRequestIdRef.current;
    lineTranslationRequestIdRef.current += 1;
    setLoadingPhrase(true);
    setHasEnteredFirstLetter(false);
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);
    setEliminatedBankIds([]);
    playerRef.current?.pause();
    pausedAtBoundaryRef.current = false;
    setLineTranslation(null);
    setLineTranslationCached(false);
    setLineTranslationStatus("idle");
    setLineTranslationError("");
    setTranslationExpanded(false);
    setRewardRevealed(false);
    setRewardReady(false);
    setError("none");
    try {
      if (mistakeMix) {
        const index = mistakeIndexRef.current;
        if (index >= mistakeMix.phrases.length) {
          setPhrase(null);
          setRound(null);
          mistakeMix.onQueueComplete();
          return null;
        }
        const item = mistakeMix.phrases[index];
        const nextPhrase: Phrase = {
          songId: item.songId,
          canEdit: item.canEdit,
          lineId: item.lineId,
          youtubeId: item.youtubeId,
          text: item.lineText,
          lineIndex: item.lineIndex,
          start: item.startTime,
          duration: Math.max(0, item.endTime - item.startTime),
          sourceType: "media",
          sourceTitle: item.songTitle,
          sourceSlug: item.youtubeId,
          isPublic: true,
          isFavorite: false,
          lines: item.lines,
          gameMode: firstLetters ? "first-letter" : "fill-blanks",
        };
        phraseCorrectCountRef.current = 0;
        phraseMistakeCountRef.current = 0;
        phraseStartedAtRef.current = Date.now();
        setMistakeCorrectStreak(item.correctStreak);
        setCourseLiveCorrect(0);
        setCourseLiveMistakes(0);
        setPhraseInstanceId(requestId);
        setPlayerReady(false);
        setPhrase(nextPhrase);
        setTranslationExpanded(false);
        setRound(buildRound(0, nextPhrase.text, { mode: nextPhrase.gameMode ?? "fill-blanks", difficulty: "hard" }, buildWordPool([nextPhrase.text])));
        return nextPhrase;
      }
      if (courseMix) {
        const index = courseIndexRef.current;
        if (index >= courseMix.phrases.length) {
          setPhrase(null);
          setRound(null);
          courseMix.onPositionChange(index);
          if (!courseRoundDoneRef.current) {
            courseRoundDoneRef.current = true;
            courseMix.onRoundComplete([...courseResultsRef.current]);
          }
          return null;
        }
        const item = courseMix.phrases[index];
        const nextPhrase: Phrase = {
          songId: item.songId,
          canEdit: Boolean(item.collectionOwner),
          collectionItemId: item.id,
          lineId: item.lineId,
          youtubeId: item.youtubeId,
          text: item.lineText,
          lineIndex: item.lineIndex,
          start: item.startTime,
          duration: Math.max(0, item.endTime - item.startTime),
          sourceType: "collection",
          sourceTitle: item.songTitle,
          sourceSlug: item.collectionId ?? "",
          isPublic: null,
          isFavorite: false,
          gameMode: firstLetters ? "first-letter" : "fill-blanks",
        };
        phraseCorrectCountRef.current = 0;
        phraseMistakeCountRef.current = 0;
        phraseStartedAtRef.current = Date.now();
        setCourseLiveCorrect(0);
        setCourseLiveMistakes(0);
        courseLastRecordedIndexRef.current = null;
        courseMix.onPositionChange(index);
        setPhraseInstanceId(requestId);
        setPlayerReady(false);
        setPhrase(nextPhrase);
        setTranslationExpanded(false);
        setRound(buildRound(0, nextPhrase.text, { mode: nextPhrase.gameMode ?? "fill-blanks", difficulty: "hard" }, buildWordPool([nextPhrase.text])));
        return nextPhrase;
      }
      const onboardingCollectionId = ONBOARDING_COLLECTION_IDS[sourceLanguage];
      if (onboardingCollectionId) {
        const progress = readOnboardingProgress(sourceLanguage);
        if (!progress.isCompleted) {
          const key = `${sourceLanguage}:${onboardingCollectionId}`;
          let deck = onboardingDeckRef.current;
          if (!deck || deck.key !== key) {
            const collection = await loadOnboardingCollection(sourceLanguage, userId ?? null);
            if (requestId !== phraseRequestIdRef.current) return null;
            deck = { key, collection, remaining: [] };
            onboardingDeckRef.current = deck;
          }

          const collection = deck.collection;
          if (collection?.items.length) {
            const availableItems = collection.items.filter((item) => !unavailableVideoIdsRef.current.has(item.youtubeId));
            const itemIds = new Set(availableItems.map((item) => item.id));
            const completedItemIds = progress.completedItemIds.filter((id) => itemIds.has(id));
            if (completedItemIds.length !== progress.completedItemIds.length) {
              writeOnboardingProgress(sourceLanguage, { completedItemIds, isCompleted: false });
            }
            const target = Math.min(5, availableItems.length);
            if (completedItemIds.length >= target) {
              writeOnboardingProgress(sourceLanguage, { completedItemIds, isCompleted: true });
              deck.remaining = [];
            } else {
              const completed = new Set(completedItemIds);
              let remaining = deck.remaining.filter((item) =>
                !completed.has(item.id) && !unavailableVideoIdsRef.current.has(item.youtubeId),
              );
              if (remaining.length === 0) {
                remaining = selectOnboardingSession(availableItems, completedItemIds);
              }
              const [item, ...nextItems] = remaining;
              deck.remaining = nextItems;
              if (item) {
                const introduceFirstLetters = completedItemIds.length === 2 && !firstLettersHintSeen;
                if (introduceFirstLetters) {
                  setFirstLetters(true);
                  setFirstLettersHintVisible(true);
                  setFirstLettersHintFaded(false);
                }
                const onboardingGameMode = firstLetters || introduceFirstLetters ? "first-letter" : "fill-blanks";
                const nextPhrase: Phrase = {
                  songId: item.songId,
                  canEdit: collection.isOwner,
                  collectionItemId: item.id,
                  lineId: item.lineId,
                  youtubeId: item.youtubeId,
                  text: item.lineText,
                  lineIndex: item.sourceLineIndex ?? 0,
                  start: item.startTime,
                  duration: item.endTime - item.startTime,
                  sourceType: "collection",
                  sourceTitle: collection.title,
                  sourceSlug: collection.id,
                  isPublic: true,
                  isFavorite: false,
                  activeRecall: false,
                  gameMode: onboardingGameMode,
                  onboardingLanguage: sourceLanguage,
                  onboardingItemCount: availableItems.length,
                };
                phraseCorrectCountRef.current = 0;
                phraseMistakeCountRef.current = 0;
                phraseStartedAtRef.current = Date.now();
                setPhraseInstanceId(requestId);
                setPlayerReady(false);
                setPhrase(nextPhrase);
                setTranslationExpanded(false);
                setRound(buildRound(0, nextPhrase.text, { mode: onboardingGameMode, difficulty: "hard" }, buildWordPool([nextPhrase.text])));
                return nextPhrase;
              }
            }
          }
        }
      }

      const useFavoriteMedia = favoriteMedia && Boolean(userId);
      const useFavoriteCollections = favoriteCollections && Boolean(userId);
      const alternatingSources = useFavoriteMedia === useFavoriteCollections;
      const requestedSource = alternatingSources
        ? nextSourceTypeRef.current
        : useFavoriteCollections ? "collection" : "media";
      const sourceOrder: Array<"media" | "collection"> = alternatingSources
        ? [requestedSource, requestedSource === "media" ? "collection" : "media"]
        : [requestedSource];
      let response: Response | null = null;
      let result: { phrase?: Phrase; error?: string } = {};
      for (const sourceType of sourceOrder) {
        const excludeIds = excludedVideoId
          ? strictExclude ? [excludedVideoId] : [excludedVideoId, ""]
          : [""];
        for (const excludeId of excludeIds) {
          const params = new URLSearchParams({
            action: "next",
            language: sourceLanguage,
            favoriteMedia: String(useFavoriteMedia),
            favoriteCollections: String(useFavoriteCollections),
            sourceType,
          });
          if (excludeId) params.set("excludeVideoId", excludeId);
          if (strictExclude) params.set("strictExclude", "true");
          response = await fetch(`/api/phrase-mix?${params.toString()}`, { cache: "no-store" });
          result = await response.json() as { phrase?: Phrase; error?: string };
          if (response.ok && result.phrase) break;
          if (response.status !== 404) break;
        }
        if (response?.ok && result.phrase) break;
        if (response && response.status !== 404) break;
      }
      if (requestId !== phraseRequestIdRef.current) return null;
      if (!response?.ok || !result.phrase) {
        setError(result.error === "NO_PHRASES" ? "empty" : "load");
        return null;
      }
      const selectedSource = result.phrase.sourceType;
      if (alternatingSources) nextSourceTypeRef.current = selectedSource === "media" ? "collection" : "media";
      const useActiveRecall = selectedSource === "collection" && Math.random() < 0.5;
      if (useActiveRecall) {
        if (!activeRecallModeRef.current) {
          firstLettersPreferenceRef.current = firstLetters;
        }
        activeRecallModeRef.current = true;
        setFirstLetters(false);
      } else if (activeRecallModeRef.current) {
        setFirstLetters(firstLettersPreferenceRef.current);
        activeRecallModeRef.current = false;
      }
      const gameMode: NonNullable<Phrase["gameMode"]> = useActiveRecall
        ? "fill-blanks"
        : (firstLettersPreferenceRef.current ? "first-letter" : "fill-blanks");
      const nextPhrase = { ...result.phrase, activeRecall: useActiveRecall, gameMode };
      setPhraseInstanceId(requestId);
      setPlayerReady(false);
      setPhrase(nextPhrase);
      setTranslationExpanded(useActiveRecall);
      setRound(buildRound(
        0,
        nextPhrase.text,
        { mode: gameMode, difficulty: "hard" },
        buildWordPool([nextPhrase.text]),
        { disableDistractors: useActiveRecall },
      ));
      return nextPhrase;
    } catch {
      if (requestId === phraseRequestIdRef.current) setError("load");
      return null;
    } finally {
      if (requestId === phraseRequestIdRef.current) setLoadingPhrase(false);
    }
  }, [courseMix, mistakeMix, favoriteMedia, favoriteCollections, firstLetters, firstLettersHintSeen, sourceLanguage, userId]);

  const startNextMixRound = useCallback((completedRound: number, showToast: boolean, excludedVideoId?: string) => {
    const nextRound = completedRound + 1;
    setMixRoundModal(null);
    setMixRoundNumber(nextRound);
    setMixRoundProgress(1);
    setMixRoundWordsPassed(0);
    setMixRoundMistakes(0);
    mixRoundCompletedPhrasesRef.current = 0;
    mixRoundWordsPassedRef.current = 0;
    mixRoundMistakesRef.current = 0;
    setMixToast(showToast ? { type: "round", completedRound, nextRound } : null);
    void loadNextPhrase(excludedVideoId);
  }, [loadNextPhrase]);

  const completeMixPhrase = useCallback((excludedVideoId?: string) => {
    mixRoundCompletedPhrasesRef.current += 1;
    setMixRoundProgress(Math.min(mixRoundCompletedPhrasesRef.current + 1, 5));

    if (mixRoundCompletedPhrasesRef.current < 5) {
      void loadNextPhrase(excludedVideoId);
      return;
    }

    setMixRoundProgress(5);
    const accuracy = calculateGameAccuracy(
      mixRoundWordsPassedRef.current,
      mixRoundMistakesRef.current,
    );
    if (userId) {
      const hour = new Date().getHours();
      const day = new Date().getDay();
      void syncAchievementEvent({
        sniper: accuracy === 100 && mixRoundMistakesRef.current === 0,
        nightOwl: hour >= 0 && hour < 4,
        earlyBird: hour >= 0 && hour < 8 && hour * 60 + new Date().getMinutes() < 450,
        weekendEnglish: day === 0 || day === 6,
      }).then((result) => {
        if (result.newlyUnlocked.length > 0) {
          window.dispatchEvent(new CustomEvent("achievement-unlocked", { detail: result.newlyUnlocked }));
        }
      });
    }
    const shouldShowModal = pauseMixRounds && !hideMixRoundModals;

    if (shouldShowModal) {
      playerRef.current?.pause();
      setMixRoundModal({
        roundNumber: mixRoundNumber,
        accuracy,
        wordsPassed: mixRoundWordsPassedRef.current,
      });
      return;
    }

    startNextMixRound(mixRoundNumber, !pauseMixRounds, excludedVideoId);
  }, [hideMixRoundModals, loadNextPhrase, mixRoundNumber, pauseMixRounds, startNextMixRound, userId]);

  const continueMixRound = useCallback(() => {
    if (!mixRoundModal) return;
    startNextMixRound(mixRoundModal.roundNumber, !pauseMixRounds, phrase?.youtubeId);
  }, [mixRoundModal, pauseMixRounds, phrase?.youtubeId, startNextMixRound]);

  const handleHideMixRoundModalsChange = useCallback((hide: boolean) => {
    try {
      if (hide) {
        localStorage.setItem(HIDE_MIX_ROUND_MODALS_KEY, "true");
        localStorage.setItem(PAUSE_MIX_ROUNDS_KEY, "false");
        setPauseMixRounds(false);
      } else {
        localStorage.removeItem(HIDE_MIX_ROUND_MODALS_KEY);
        localStorage.setItem(PAUSE_MIX_ROUNDS_KEY, "true");
        setPauseMixRounds(true);
      }
      setHideMixRoundModals(hide);
    } catch (reason) {
      console.error("[phrase-mix] Could not save the round modal preference.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
      setError("round-settings-save");
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    try {
      const raw = localStorage.getItem(GUEST_SPRINT_MEDALS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        targetWords?: 100 | 200 | 500 | 1000;
        durationSeconds?: number;
        accuracy?: number;
      };
      if (!saved.targetWords || typeof saved.durationSeconds !== "number" || typeof saved.accuracy !== "number") return;
      void syncAchievementEvent({
        firstSprint: true,
        targetWords: saved.targetWords,
        durationSeconds: saved.durationSeconds,
        accuracy: saved.accuracy,
      }).then((result) => {
        localStorage.removeItem(GUEST_SPRINT_MEDALS_KEY);
        if (result.newlyUnlocked.length > 0) {
          window.dispatchEvent(new CustomEvent("achievement-unlocked", { detail: result.newlyUnlocked }));
        }
      });
    } catch (reason) {
      console.error("[phrase-mix] Could not transfer guest sprint record.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
    }
  }, [userId]);

  const completeSprintSession = useCallback(() => {
    if (sprintTarget === 0 || sprintCompletedRef.current) return;
    sprintCompletedRef.current = true;
    void fetch("/api/learning-plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: "sprint" }) })
      .then((response) => {
        if (!response.ok) throw new Error(`Learning plan update failed (${response.status}).`);
        window.dispatchEvent(new Event("learning-sprint-completed"));
      })
      .catch((reason) => console.error("[phrase-mix] Could not mark the daily sprint as completed.", reason));
    playerRef.current?.pause();

    const words = sprintWordsRef.current;
    const mistakes = sprintMistakesRef.current;
    const accuracy = calculateGameAccuracy(words, mistakes);
    const durationSeconds = Math.max(0, Math.floor((Date.now() - sprintStartedAtRef.current) / 1000));
    const elapsedMinutes = Math.max(durationSeconds / 60, 1 / 60);
    const pace = Math.round(words / elapsedMinutes);
    const medalIds: string[] = ["first_sprint"];
    if (sprintTarget === 100 && durationSeconds < 360) medalIds.push("quick_start");
    if (sprintTarget === 100 && durationSeconds < 240) medalIds.push("turbo_100");
    if (sprintTarget === 200 && durationSeconds < 720) medalIds.push("lightning_200");
    if (sprintTarget === 200 && durationSeconds < 480) medalIds.push("supersonic_200");
    if (sprintTarget === 500 && durationSeconds < 1200) medalIds.push("iron_focus");
    if (sprintTarget === 1000 && durationSeconds < 1800) medalIds.push("legend_1k");

    let isNewRecord = false;
    if (!userId) {
      try {
        const raw = JSON.parse(localStorage.getItem(SPRINT_RECORDS_KEY) ?? "{}") as Record<string, number>;
        const previous = Number(raw[String(sprintTarget)] ?? 0);
        isNewRecord = previous === 0 || durationSeconds < previous;
        if (isNewRecord) {
          localStorage.setItem(SPRINT_RECORDS_KEY, JSON.stringify({ ...raw, [String(sprintTarget)]: durationSeconds }));
        }
        localStorage.setItem(GUEST_SPRINT_MEDALS_KEY, JSON.stringify({
          targetWords: sprintTarget,
          durationSeconds,
          accuracy,
          medalIds,
        }));
      } catch (reason) {
        console.error("[phrase-mix] Could not save sprint record.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
      }
    }

    setSprintResult({ targetWords: sprintTarget, durationSeconds, accuracy, pace, isNewRecord, medalIds });

    if (userId) {
      void syncAchievementEvent({
        firstSprint: true,
        targetWords: sprintTarget,
        durationSeconds,
        accuracy,
      }).then((result) => {
        if (result.isNewSprintRecord) {
          setSprintResult((current) => current ? { ...current, isNewRecord: true } : current);
        }
        trackAnalyticsEvent("sprint_completed", {
          target_words: sprintTarget,
          duration_seconds: durationSeconds,
          accuracy,
          is_new_record: result.isNewSprintRecord,
          is_guest: false,
        });
        if (result.newlyUnlocked.length > 0) {
          window.dispatchEvent(new CustomEvent("achievement-unlocked", { detail: result.newlyUnlocked }));
        }
      });
    } else {
      trackAnalyticsEvent("sprint_completed", {
        target_words: sprintTarget,
        duration_seconds: durationSeconds,
        accuracy,
        is_new_record: isNewRecord,
        is_guest: true,
      });
    }
  }, [sprintTarget, userId]);

  const startSprintSession = useCallback((target: SprintTarget) => {
    setSprintTarget(target);
    setSprintResult(null);
    setSprintWords(0);
    setSprintElapsedSeconds(0);
    setSprintRunning(false);
    sprintCompletedRef.current = false;
    sprintWordsRef.current = 0;
    sprintMistakesRef.current = 0;
    sprintStartedAtRef.current = 0;

    try {
      if (target === 0) {
        localStorage.removeItem(SPRINT_TARGET_KEY);
      } else {
        localStorage.setItem(SPRINT_TARGET_KEY, String(target));
      }
    } catch (reason) {
      console.error("[phrase-mix] Could not save sprint preference.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
    }
    window.dispatchEvent(new CustomEvent("phrase-mix-sprint-target", { detail: target }));

    if (target > 0) trackAnalyticsEvent("sprint_started", { target_words: target });
  }, []);

  useEffect(() => {
    if (courseMix) return;
    const sprintParam = searchParams.get("sprint");
    if (sprintParam === null) return;
    const requestedTarget = Number(sprintParam);
    if (![0, 100, 200, 500, 1000].includes(requestedTarget)) return;
    const timeoutId = window.setTimeout(() => {
      startSprintSession(requestedTarget as SprintTarget);
      window.history.replaceState(null, "", window.location.pathname);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [courseMix, searchParams, startSprintSession]);

  const ensureSprintStarted = useCallback(() => {
    if (sprintTarget === 0 || sprintCompletedRef.current || sprintRunning) return;
    sprintStartedAtRef.current = Date.now();
    setSprintRunning(true);
  }, [sprintRunning, sprintTarget]);

  const startSprintTimer = useCallback(() => {
    ensureSprintStarted();
  }, [ensureSprintStarted]);

  useEffect(() => {
    if (sprintTarget === 0 || !sprintRunning || sprintResult) return;
    const timeoutId = window.setTimeout(() => {
      setSprintElapsedSeconds(Math.floor((Date.now() - sprintStartedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearTimeout(timeoutId);
  }, [sprintElapsedSeconds, sprintResult, sprintRunning, sprintTarget]);

  useEffect(() => {
    if (mistakeMix) {
      mistakeIndexRef.current = 0;
      if (!activitySessionIdRef.current) {
        activitySessionIdRef.current = createSessionId();
        activityWordsCoveredRef.current = 0;
        activitySyncedWordsRef.current = 0;
        activitySavedRef.current = false;
      }
      queueMicrotask(() => {
        setMistakeCorrectStreak(0);
        void loadNextPhrase();
      });
      return;
    }
    if (courseMix) {
      if (!favoritesPreferenceLoaded) return;
      const roundKey = `${courseMix.slug}:${courseMix.round}`;
      if (courseRoundKeyRef.current === roundKey) return;
      courseRoundKeyRef.current = roundKey;
      setCourseSkipPaused(false);
      courseIndexRef.current = courseMix.position;
      courseResultsRef.current = [...courseMix.initialResults];
      courseRoundDoneRef.current = false;
      courseLastRecordedIndexRef.current = null;
      if (!activitySessionIdRef.current) {
        activitySessionIdRef.current = createSessionId();
        activityWordsCoveredRef.current = 0;
        activitySyncedWordsRef.current = 0;
        activitySavedRef.current = false;
      }
      void loadNextPhrase();
      return;
    }
    if (authLoading || statsLoading || !favoritesPreferenceLoaded || autoStartRef.current) return;
    autoStartRef.current = true;
    consecutiveSkipsRef.current = 0;
    handledUnavailablePlayerRef.current = null;
    unavailableVideoIdsRef.current.clear();
    activitySessionIdRef.current = createSessionId();
    activityWordsCoveredRef.current = 0;
    activitySyncedWordsRef.current = 0;
    activitySavedRef.current = false;
    void loadNextPhrase();
  }, [authLoading, courseMix, mistakeMix, favoritesPreferenceLoaded, loadNextPhrase, statsLoading]);

  useEffect(() => {
    if (authLoading || !favoritesPreferenceLoaded) return;
    const filterKey = `${userId ?? "guest"}:${sourceLanguage}:${favoriteMedia}:${favoriteCollections}`;
    if (favoriteFilterKeyRef.current === null) {
      favoriteFilterKeyRef.current = filterKey;
      return;
    }
    if (favoriteFilterKeyRef.current === filterKey) return;
    favoriteFilterKeyRef.current = filterKey;
    resetCurrentStreak();
    void loadNextPhrase();
  }, [authLoading, favoriteCollections, favoriteMedia, favoritesPreferenceLoaded, loadNextPhrase, resetCurrentStreak, sourceLanguage, userId]);

  const markOnboardingPhrase = useCallback((completedPhrase: Phrase | null): boolean => {
    if (
      !completedPhrase?.onboardingLanguage ||
      !completedPhrase.collectionItemId ||
      !completedPhrase.onboardingItemCount
    ) return true;
    try {
      saveOnboardingPhrase(
        completedPhrase.onboardingLanguage,
        completedPhrase.collectionItemId,
        completedPhrase.onboardingItemCount,
      );
      return true;
    } catch (saveError) {
      console.error("[phrase-mix] Could not save onboarding progress.", {
        code: saveError instanceof Error ? saveError.message : "UNKNOWN_ERROR",
      });
      setError("onboarding-save");
      return false;
    }
  }, []);

  const recordCoursePhrase = useCallback((skipped = false) => {
    if (!courseMix || !phrase || courseLastRecordedIndexRef.current === courseIndexRef.current) return;
    const correct = phraseCorrectCountRef.current;
    const mistakes = phraseMistakeCountRef.current;
    const attempts = correct + mistakes;
    const result: CourseMixPhraseResult = {
      phraseId: phrase.collectionItemId ?? phrase.songId,
      accuracy: calculateGameAccuracy(correct, mistakes),
      skipped,
      correct,
      attempts,
      durationMs: Date.now() - phraseStartedAtRef.current,
    };
    courseLastRecordedIndexRef.current = courseIndexRef.current;
    courseResultsRef.current.push(result);
    setCourseLiveCorrect(0);
    courseMix.onPhraseComplete(result, courseIndexRef.current);
  }, [courseMix, phrase]);

  const advanceCoursePhrase = useCallback(() => {
    if (!courseMix) return;
    courseIndexRef.current += 1;
    while (
      courseIndexRef.current < courseMix.phrases.length &&
      unavailableVideoIdsRef.current.has(courseMix.phrases[courseIndexRef.current].youtubeId)
    ) {
      const index = courseIndexRef.current;
      const item = courseMix.phrases[index];
      const result: CourseMixPhraseResult = {
        phraseId: item.id,
        accuracy: 0,
        skipped: true,
        correct: 0,
        attempts: 0,
        durationMs: 0,
      };
      courseResultsRef.current.push(result);
      courseMix.onPhraseComplete(result, index);
      courseIndexRef.current += 1;
    }
    setCourseSkipPaused(false);
    void loadNextPhrase();
  }, [courseMix, loadNextPhrase]);

  const handlePlayerError = useCallback((errorCode: number): boolean => {
    if (!phrase || !isReportableYouTubeError(errorCode)) return false;

    const playerKey = `${phraseInstanceId}:${phrase.youtubeId}`;
    if (handledUnavailablePlayerRef.current === playerKey) return true;
    handledUnavailablePlayerRef.current = playerKey;
    unavailableVideoIdsRef.current.add(phrase.youtubeId);

    const consecutiveSkips = consecutiveSkipsRef.current + 1;
    consecutiveSkipsRef.current = consecutiveSkips;
    setMixToast({ type: consecutiveSkips >= 3 ? "skip-limit" : "video-unavailable" });

    if (consecutiveSkips >= 3) {
      if (courseMix) setCourseSkipPaused(true);
    } else if (courseMix) {
      recordCoursePhrase(true);
      advanceCoursePhrase();
    } else {
      void loadNextPhrase(phrase.youtubeId, true);
    }
    return true;
  }, [advanceCoursePhrase, courseMix, loadNextPhrase, phrase, phraseInstanceId, recordCoursePhrase]);

  function registerWrongAnswer() {
    ensureSprintStarted();
    setShakeKey((value) => value + 1);
    resetCurrentStreak();
    if (!nextBlank || !round) return;

    const mistakeCount = consecutiveMistakesRef.current + 1;
    consecutiveMistakesRef.current = mistakeCount;
    setConsecutiveMistakes(mistakeCount);
    if (mistakeCount === 1) {
      void showLineTranslation();
    } else if (mistakeCount === 2 && !phrase?.activeRecall) {
      replayPhrase();
    }
    if (mistakeCount < 2) return;
    const correctBankItem = round.bank.find((item) => sameWord(item.text, nextBlank.core));
    if (correctBankItem) {
      setEliminatedBankIds((current) => current.includes(correctBankItem.id)
        ? current
        : [...current, correctBankItem.id]);
    }

    if (mistakeMix && userId && phrase) {
      setMistakeCorrectStreak(0);
      void recordMistakeAttempt({
        videoId: phrase.youtubeId,
        lineId: phrase.lineId,
        isCorrect: false,
        fromMistakesPage: true,
      }).then(({ data: attempt, error: recordError }) => {
        if (!recordError && attempt) {
          setMistakeCorrectStreak(attempt.correct_streak ?? 0);
          mistakeMix.onCountsChange({
            total_count: attempt.total_count,
            due_count: attempt.due_count,
            resolved_mistakes_count: 0,
          });
          window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
            detail: { total_count: attempt.total_count, due_count: attempt.due_count },
          }));
        } else {
          console.error("[phrase-mix] Could not record a mistake-page attempt.", {
            code: recordError?.message ?? "MISTAKE_ATTEMPT_NOT_RECORDED",
          });
          setError("mistake-save");
        }
      }).catch((reason: unknown) => {
        console.error("[phrase-mix] Could not record a mistake-page attempt.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
        setError("mistake-save");
      });
    }

    if (mistakeCount === 2 && userId && phrase && !mistakeMix && mistakesEnabled === true) {
      void recordMistakeAttempt({
        videoId: phrase.youtubeId,
        lineId: phrase.lineId,
        isCorrect: false,
      }).then(({ data: attempt, error: recordError }) => {
        if (!recordError && attempt) {
          window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
            detail: { total_count: attempt.total_count, due_count: attempt.due_count },
          }));
          return;
        }
        console.error("[phrase-mix] Could not record a mistake.", {
          code: recordError.message,
        });
        setError("mistake-save");
      }).catch((reason: unknown) => {
        console.error("[phrase-mix] Could not record a mistake.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
        setError("mistake-save");
      });
    }

    phraseMistakeCountRef.current += 1;
    if (sprintTarget > 0 && !sprintCompletedRef.current) {
      sprintMistakesRef.current += 1;
    }
    if (courseMix) setCourseLiveMistakes((current) => current + 1);
    if (!courseMix && !mistakeMix) {
      mixRoundMistakesRef.current += 1;
      setMixRoundMistakes(mixRoundMistakesRef.current);
    }
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);
    const filledIds = [...round.filledIds, nextBlank.id];
    setRound({
      ...round,
      filledIds,
      revealedIds: [...round.revealedIds, nextBlank.id],
    });
    if (!round.tokens.some((token) => token.hidden && !filledIds.includes(token.id))) {
      finishPhrase(false);
    }
  }

  const replayPhrase = useCallback(() => {
    if (!phrase || !playerReady) return;
    pausedAtBoundaryRef.current = false;
    if (phrase.activeRecall) {
      if (!rewardReady) return;
      playerRef.current?.playTimedRange(phrase.start, phrase.start + phrase.duration);
      return;
    }
    playerRef.current?.playRange(phrase.start, phrase.start + phrase.duration);
  }, [phrase, playerReady, rewardReady]);

  useEffect(() => {
    if (!phrase || loadingPhrase || transcriptEditOpen) return;
    const phraseKey = String(phraseInstanceId);
    if (autoPlayedPhraseRef.current === phraseKey) return;
    if (skipFirstAutoPlay && !firstPhraseAutoPlaySkippedRef.current) {
      firstPhraseAutoPlaySkippedRef.current = true;
      autoPlayedPhraseRef.current = phraseKey;
      return;
    }
    if (phrase.activeRecall || !playerReady) return;
    autoPlayedPhraseRef.current = phraseKey;
    replayPhrase();
  }, [loadingPhrase, phrase, phraseInstanceId, playerReady, replayPhrase, skipFirstAutoPlay, transcriptEditOpen]);

  const finishPhrase = useCallback((answeredCorrectly: boolean) => {
    if (!phrase) return;
    if (mistakeMix) {
      if (!answeredCorrectly) {
        const mistakeId = `${phrase.youtubeId}:${phrase.lineId}`;
        mistakeMix.onResolved(mistakeId);
        setPhrase(null);
        setRound(null);
        void getMistakeCounts().then(({ data: counts, error: countsError }) => {
          if (!countsError && counts) {
            mistakeMix.onCountsChange(counts);
            window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
              detail: counts,
            }));
          }
        });
      }
      if (answeredCorrectly && phraseMistakeCountRef.current > 0) {
        const mistakeId = `${phrase.youtubeId}:${phrase.lineId}`;
        mistakeMix.onResolved(mistakeId);
        setPhrase(null);
        setRound(null);
        void getMistakeCounts().then(({ data: counts, error: countsError }) => {
          if (!countsError && counts) {
            mistakeMix.onCountsChange(counts);
            window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
              detail: counts,
            }));
          }
        });
      }
      if (answeredCorrectly && phraseMistakeCountRef.current === 0 && userId) {
        void recordMistakeAttempt({
          videoId: phrase.youtubeId,
          lineId: phrase.lineId,
          isCorrect: true,
          fromMistakesPage: true,
        }).then(({ data: attempt, error: recordError }) => {
          if (!recordError && attempt) {
            setMistakeCorrectStreak(attempt.correct_streak ?? 0);
            mistakeMix.onCountsChange({
              total_count: attempt.total_count,
              due_count: attempt.due_count,
              resolved_mistakes_count: attempt.resolved ? 1 : 0,
            });
            window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
              detail: { total_count: attempt.total_count, due_count: attempt.due_count },
            }));
            const mistakeId = `${phrase.youtubeId}:${phrase.lineId}`;
            if (attempt.resolved) {
              mistakeMix.onResolved(mistakeId);
              void getMistakeCounts().then(({ data: counts, error: countsError }) => {
                if (!countsError && counts) {
                  mistakeMix.onCountsChange(counts);
                  window.dispatchEvent(new CustomEvent("lingomix-mistake-counts-changed", {
                    detail: counts,
                  }));
                }
              });
            } else {
              mistakeMix.onResolved(mistakeId);
            }
            setPhrase(null);
            setRound(null);
          } else {
            console.error("[phrase-mix] Could not record a mistake-page correct attempt.", {
              code: recordError?.message ?? "MISTAKE_ATTEMPT_NOT_RECORDED",
            });
            setError("mistake-save");
          }
        }).catch((reason: unknown) => {
          console.error("[phrase-mix] Could not record a mistake-page correct attempt.", {
            code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
          });
          setError("mistake-save");
        });
      }
      return;
    }
    if (courseMix) recordCoursePhrase();
    else if (!markOnboardingPhrase(phrase)) return;
    if (phrase.activeRecall && answeredCorrectly) {
      setRewardRevealed(true);
      playerRef.current?.playTimedRange(phrase.start, phrase.start + phrase.duration, () => {
        setRewardReady(true);
        if (courseMix) advanceCoursePhrase();
        else completeMixPhrase(phrase.youtubeId);
      });
      return;
    }
    if (courseMix) advanceCoursePhrase();
    else completeMixPhrase(phrase.youtubeId);
  }, [advanceCoursePhrase, completeMixPhrase, courseMix, mistakeMix, markOnboardingPhrase, phrase, recordCoursePhrase, userId]);

  const handleTimeUpdate = useCallback((seconds: number) => {
    if (
      phrase && !loadingPhrase && !transcriptEditOpen &&
      seconds >= phrase.start + phrase.duration + AUDIO_END_BUFFER_SECONDS &&
      !pausedAtBoundaryRef.current
    ) {
      pausedAtBoundaryRef.current = true;
      playerRef.current?.pause();
    }
  }, [loadingPhrase, phrase, transcriptEditOpen]);

  const showLineTranslation = useCallback(async () => {
    if (!phrase) return;
    setTranslationExpanded(true);
    if (lineTranslation || lineTranslationStatus === "loading") return;

    const requestId = ++lineTranslationRequestIdRef.current;
    setLineTranslationStatus("loading");
    setLineTranslationError("");
    try {
      const result = await requestTranslationWithCache({
        text: phrase.text,
        sourceLang: sourceLanguage,
        targetLang: targetLanguage,
        videoId: phrase.youtubeId,
        lineIndex: phrase.lineIndex,
      });
      if (requestId !== lineTranslationRequestIdRef.current) return;
      setLineTranslation(result.translation);
      setLineTranslationCached(result.cached);
      setLineTranslationStatus("idle");
    } catch (reason) {
      if (requestId !== lineTranslationRequestIdRef.current) return;
      const code = reason instanceof Error ? reason.message : "translation_unavailable";
      setLineTranslationError(code === "invalid_request"
        ? t("lyrics.translationInvalid")
        : code === "unsupported_language"
          ? t("lyrics.translationUnsupported")
          : t("lyrics.translationError"));
      setLineTranslationStatus("error");
    }
  }, [lineTranslation, lineTranslationStatus, phrase, sourceLanguage, t, targetLanguage]);

  useEffect(() => {
    if (!phrase?.activeRecall || loadingPhrase || lineTranslation || lineTranslationStatus !== "idle") return;
    const timeoutId = window.setTimeout(() => void showLineTranslation(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [lineTranslation, lineTranslationStatus, loadingPhrase, phrase, showLineTranslation]);

  const toggleTranslation = useCallback(() => {
    if (translationExpanded) {
      setTranslationExpanded(false);
      return;
    }
    void showLineTranslation();
  }, [showLineTranslation, translationExpanded]);

  const markFirstLettersHintSeen = useCallback(() => {
    if (firstLettersHintSeen) return;
    setFirstLettersHintSeen(true);
    setFirstLettersHintFaded(true);
    if (firstLettersHintCloseTimeoutRef.current !== null) {
      window.clearTimeout(firstLettersHintCloseTimeoutRef.current);
    }
    firstLettersHintCloseTimeoutRef.current = window.setTimeout(() => {
      setFirstLettersHintVisible(false);
      setFirstLettersHintFaded(false);
      firstLettersHintCloseTimeoutRef.current = null;
    }, 200);
    try {
      localStorage.setItem(FIRST_LETTERS_HINT_KEY, "true");
    } catch (reason) {
      console.error("[phrase-mix] Could not save the first-letters hint state.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
      setError("onboarding-save");
    }
  }, [firstLettersHintSeen]);

  const markWordClicked = useCallback(() => {
    if (wordClickHintSeenRef.current) return;
    wordClickHintSeenRef.current = true;
    try {
      localStorage.setItem(WORD_CLICKED_HINT_KEY, "true");
    } catch (reason) {
      console.error("[phrase-mix] Could not save the word-translation hint state.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
      setError("word-click-hint-save");
    }
    setWordClickHintFaded(true);
    window.setTimeout(() => setWordClickHintVisible(false), 300);
  }, []);

  function showKeyboardLayoutWarning() {
    setKeyboardLayoutWarningVisible(true);
    setKeyboardLayoutWarningFaded(false);
    setKeyboardLayoutWarningSequence((sequence) => sequence + 1);
  }

  function registerCorrectAnswer(bankItemId?: string) {
    if (!nextBlank || !round || loadingPhrase || mixRoundModal || sprintResult) return;
    ensureSprintStarted();
    consecutiveMistakesRef.current = 0;
    setConsecutiveMistakes(0);
    phraseCorrectCountRef.current += 1;
    if (sprintTarget > 0 && !sprintCompletedRef.current) {
      sprintWordsRef.current += 1;
      setSprintWords(sprintWordsRef.current);
    }
    if (courseMix) setCourseLiveCorrect((current) => current + 1);
    if (!courseMix) {
      mixRoundWordsPassedRef.current += 1;
      setMixRoundWordsPassed(mixRoundWordsPassedRef.current);
    }
    incrementWordsToday();
    activityWordsCoveredRef.current += 1;
    activitySavedRef.current = false;
    const sessionId = activitySessionIdRef.current;
    const wordsCovered = activityWordsCoveredRef.current;
    const filledIds = [...round.filledIds, nextBlank.id];
    const phraseCompletedCorrectly = round.revealedIds.length === 0 &&
      !round.tokens.some((token) => token.hidden && !filledIds.includes(token.id));
    if (sessionId && phraseCompletedCorrectly && wordsCovered > activitySyncedWordsRef.current) {
      void syncLearningActivity({
        sessionId,
        source: "phrase-mix",
        wordsCovered,
      }).then((saved) => {
        if (saved) {
          if (userId) activitySyncedWordsRef.current = Math.max(activitySyncedWordsRef.current, wordsCovered);
        } else {
          setError("activity-save");
        }
      });
    }
    void recordCorrectAnswer().then((saved) => { if (!saved) setError("save"); });
    setRound({
      ...round,
      filledIds,
      bank: bankItemId ? round.bank.map((item) => item.id === bankItemId ? { ...item, used: true } : item) : round.bank,
    });
    if (sprintTarget > 0 && sprintWordsRef.current >= sprintTarget) {
      completeSprintSession();
      return;
    }
    if (!round.tokens.some((token) => token.hidden && !filledIds.includes(token.id))) finishPhrase(true);
  }

  function handleLetter(letter: string) {
    if (!nextBlank || !round || loadingPhrase || (phrase?.activeRecall && !playerReady)) return;
    setHasEnteredFirstLetter(true);
    const normalizedLetter = letter.normalize("NFC");
    if (isKeyboardLayoutMismatch(normalizedLetter, sourceLanguage)) {
      showKeyboardLayoutWarning();
      return;
    }
    if (normalizeLetter(normalizedLetter) !== normalizeLetter(firstLetterOf(nextBlank))) {
      registerWrongAnswer();
      return;
    }
    if (firstLettersHintVisible && phraseCorrectCountRef.current === 0) markFirstLettersHintSeen();
    registerCorrectAnswer();
  }

  function handlePickWord(item: { id: string; text: string; used: boolean }): string | null {
    if (!nextBlank || !round || loadingPhrase || (phrase?.activeRecall && !playerReady) || item.used) return null;
    if (!userId && phrase?.onboardingLanguage && !wordBankHintSeen) {
      setWordBankHintSeen(true);
      try {
        localStorage.setItem(WORD_BANK_HINT_KEY, "true");
      } catch (reason) {
        console.error("[phrase-mix] Could not save the word-bank hint state.", {
          code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
        });
        setError("onboarding-save");
      }
    }
    if (!sameWord(item.text, nextBlank.core)) {
      const revealCorrectWord = consecutiveMistakesRef.current + 1 >= 2;
      registerWrongAnswer();
      return revealCorrectWord
        ? round.bank.find((bankItem) => sameWord(bankItem.text, nextBlank.core))?.id ?? null
        : null;
    }
    const completesPhrase = !round.tokens.some((token) =>
      token.hidden && token.id !== nextBlank.id && !round.filledIds.includes(token.id),
    );
    if (phrase?.activeRecall && completesPhrase) {
      inputRef.current?.focus({ preventScroll: true });
    }
    registerCorrectAnswer(item.id);
    return null;
  }

  const pickWordHandlerRef = useRef(handlePickWord);
  useEffect(() => {
    pickWordHandlerRef.current = handlePickWord;
  });
  const wrongAnswerHandlerRef = useRef(registerWrongAnswer);
  useEffect(() => {
    wrongAnswerHandlerRef.current = registerWrongAnswer;
  });

  const focusListeningInput = useCallback(() => {
    if (!phrase || phrase.activeRecall || phrase.gameMode !== "first-letter") return;
    inputRef.current?.focus({ preventScroll: true });
  }, [phrase]);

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
      if (phrase && playerReady && (!phrase.activeRecall || rewardReady)) replayPhrase();
    } else if (phrase && !phrase.activeRecall) {
      toggleTranslation();
    }
  }, [phrase, playerReady, replayPhrase, rewardReady, toggleTranslation]);

  useEffect(() => {
    if (loadingPhrase || !round || transcriptEditOpen || mixRoundModal) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [aria-modal="true"]') && !(phrase?.activeRecall && phrase.gameMode === "fill-blanks")) return;
      if (target instanceof HTMLInputElement && target.type === "search") return;
      if (event.key === "1" || event.key === "2") {
        event.preventDefault();
        event.stopPropagation();
        handleNumberShortcut(event.key);
        return;
      }
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        && !(phrase?.activeRecall && phrase.gameMode === "fill-blanks")) return;
      if (event.key === "ArrowRight") {
        if (!phrase || phrase.activeRecall) return;
        event.preventDefault();
        toggleTranslation();
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        if (!phrase || !playerReady) return;
        event.preventDefault();
        replayPhrase();
        return;
      }
      if (event.key.length !== 1 || !/\p{L}/u.test(event.key)) return;
      if (phrase?.gameMode === "fill-blanks") {
        if (!round || !nextBlank) return;
        event.preventDefault();
        if (isKeyboardLayoutMismatch(event.key, sourceLanguage)) {
          showKeyboardLayoutWarning();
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
            wrongAnswerHandlerRef.current();
          }
        }
        return;
      }
      event.preventDefault();
      letterHandlerRef.current(event.key);
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [handleNumberShortcut, loadingPhrase, mixRoundModal, nextBlank, phrase, playerReady, rewardReady, sourceLanguage, transcriptEditOpen, replayPhrase, round, toggleTranslation]);

  useEffect(() => {
    if (shakeKey === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    phraseRef.current?.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "translateX(0)" }],
      { duration: 250, easing: "ease-in-out" },
    );
  }, [shakeKey]);

  const videoPlayer = phrase ? (
    <YouTubePlayer
      key={`${phraseInstanceId}:${phrase.youtubeId}`}
      ref={playerRef}
      videoId={phrase.youtubeId}
      snippetRange={{ start: phrase.start, end: phrase.start + phrase.duration }}
      snippetHotkey={false}
      autoPlay={false}
      onReady={() => setPlayerReady(true)}
      onPlayerError={handlePlayerError}
      onTimeUpdate={handleTimeUpdate}
      onPlayingChange={(isPlaying) => {
        if (isPlaying) {
          consecutiveSkipsRef.current = 0;
          handledUnavailablePlayerRef.current = null;
        }
      }}
    />
  ) : (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black" aria-busy={loadingPhrase}>
    </div>
  );
  const lineEditContext: TranscriptEditContext | undefined = phrase ? {
    songId: phrase.songId,
    videoId: phrase.youtubeId,
    lines: phrase.lines,
    canEdit: phrase.canEdit,
    ...(phrase.sourceType === "collection" ? { collectionId: phrase.sourceSlug, collectionItemId: phrase.collectionItemId } : {}),
    lineIndex: phrase.lineIndex,
    line: { id: phrase.lineId, text: phrase.text, start: phrase.start, duration: phrase.duration },
    previousLineIndex: phrase.previousLine ? phrase.lineIndex - 1 : undefined,
    previousLine: phrase.previousLine,
    nextLineIndex: phrase.nextLine ? phrase.lineIndex + 1 : undefined,
    nextLine: phrase.nextLine,
  } : undefined;
  const showSignInPrompt = !courseMix && !authLoading && !userId && !hasOnboarding;
  const showInputFocusHint = phrase?.gameMode === "first-letter" &&
    !loadingPhrase && !isInputFocused && !hasEnteredFirstLetter;
  const showFirstLettersHint = firstLettersHintVisible &&
    (firstLettersHintFaded || (!loadingPhrase && phrase?.gameMode === "first-letter"));

  useEffect(() => {
    let frameId: number | undefined;
    try {
      const savedFocusMode = localStorage.getItem(FOCUS_MODE_KEY) === "true";
      frameId = window.requestAnimationFrame(() => setFocusMode(savedFocusMode));
    } catch (reason) {
      console.error("[phrase-mix] Could not load focus mode preference.", {
        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
      });
    }
    return () => {
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  }, []);

  useEffect(() => {
    if (!filtersOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setFiltersOpen(false);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [filtersOpen]);

  useEffect(() => {
    if (!showFirstLettersHint) return;
    function handlePointerDown(event: PointerEvent) {
      const banner = firstLettersHintBannerRef.current;
      if (banner && event.target instanceof Node && !banner.contains(event.target)) {
        markFirstLettersHintSeen();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [markFirstLettersHintSeen, showFirstLettersHint]);

  useEffect(() => () => {
    if (firstLettersHintCloseTimeoutRef.current !== null) {
      window.clearTimeout(firstLettersHintCloseTimeoutRef.current);
    }
  }, []);

  return (
    <section
      ref={gameSectionRef}
      className={`flex flex-col ${focusMode ? "gap-1" : "gap-3"} ${compactMobileLayout ? "max-md:gap-0.5" : ""} ${courseMix ? "w-full" : ""}`}
      style={keyboardViewportHeight === null
        ? undefined
        : { height: `${keyboardViewportHeight}px`, overflowY: "auto" }}
      aria-busy={loadingPhrase}
    >
      <header className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 ${focusMode ? "mt-[350px]" : ""} ${compactMobileLayout && !focusMode ? "order-[51] md:order-none" : ""} ${focusOrder(focusMode ? 80 : 60)}`}>
        <h1 className="col-start-1 row-start-1 text-left text-xl font-bold tracking-tight max-md:text-center sm:text-2xl">{mistakeMix?.title ?? courseMix?.title ?? t("game.phraseMix.title")}</h1>
        <p className="col-start-1 row-start-2 hidden text-left text-sm leading-relaxed text-muted-foreground sm:block max-md:block max-md:text-center">{mistakeMix ? t("mistakes.description") : courseMix ? t("courses.mixDescription") : t("game.phraseMix.description")}</p>
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={`row-start-1 h-8 w-fit shrink-0 justify-self-end gap-1.5 px-2.5 md:col-start-2 ${courseMix ? "inline-flex" : "hidden md:inline-flex"}`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>{t("game.phraseMix.settings")}</span>
          </Button>
        </>
      </header>
      {!courseMix && !mistakeMix && <DailyPlanLauncher className={compactMobileLayout && !focusMode ? "max-md:order-[50]" : ""} />}
      {filtersOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setFiltersOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label={t("game.phraseMix.settings")} className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border bg-card p-3 pt-11 text-sm shadow-xl sm:p-4 sm:pt-11">
            <Button type="button" size="sm" variant="ghost" className="absolute right-2 top-2 size-8 min-h-8 p-0" aria-label={t("game.phraseMix.closeSettings")} title={t("game.phraseMix.closeSettings")} onClick={() => setFiltersOpen(false)}>
              <X className="size-4" aria-hidden="true" />
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <label className="hidden items-start gap-2 md:flex">
                <input type="checkbox" checked={focusMode} onChange={(event) => {
                  const enabled = event.target.checked;
                  setFocusMode(enabled);
                  try { localStorage.setItem(FOCUS_MODE_KEY, enabled ? "true" : "false"); }
                  catch (reason) { console.error("[phrase-mix] Could not save focus mode preference.", { code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR" }); }
                }} className="mt-0.5 size-4 shrink-0 accent-primary" />
                <span><span className="block font-medium">{t("game.phraseMix.focusMode")}</span><span className="block text-xs text-muted-foreground">{t("game.phraseMix.focusModeDescription")}</span></span>
              </label>
              {!courseMix && <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={favoriteMedia && Boolean(userId)}
                  onChange={(event) => setFavoriteMedia(event.target.checked)}
                  disabled={authLoading || !userId || !favoritesPreferenceLoaded || loadingPhrase}
                  className="size-4 accent-primary"
                />
                <span>❤️ {t("game.phraseMix.favoriteMedia")}</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={favoriteCollections && Boolean(userId)}
                  onChange={(event) => setFavoriteCollections(event.target.checked)}
                  disabled={authLoading || !userId || !favoritesPreferenceLoaded || loadingPhrase}
                  className="size-4 accent-primary"
                />
                <span>❤️ {t("game.phraseMix.favoriteCollections")}</span>
              </label>
              <label className="flex items-center gap-2">
                <span>{t("game.phraseMix.sprint.label")}</span>
                <select
                  value={sprintTarget}
                  onChange={(event) => startSprintSession(Number(event.target.value) as SprintTarget)}
                  className="h-9 rounded-md border border-input bg-background px-2"
                  aria-label={t("game.phraseMix.sprint.label")}
                >
                  <option value={0}>{t("game.phraseMix.sprint.none")}</option>
                  <option value={100}>{t("game.phraseMix.sprint.words100")}</option>
                  <option value={200}>{t("game.phraseMix.sprint.words200")}</option>
                  <option value={500}>{t("game.phraseMix.sprint.words500")}</option>
                  <option value={1000}>{t("game.phraseMix.sprint.words1000")}</option>
                </select>
              </label>
              <label className="flex items-center gap-2 sm:ml-auto">
                <input
                  type="checkbox"
                  checked={pauseMixRounds}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setPauseMixRounds(enabled);
                    try {
                      localStorage.setItem(PAUSE_MIX_ROUNDS_KEY, enabled ? "true" : "false");
                      if (enabled) {
                        localStorage.removeItem(HIDE_MIX_ROUND_MODALS_KEY);
                        setHideMixRoundModals(false);
                      } else {
                        localStorage.setItem(HIDE_MIX_ROUND_MODALS_KEY, "true");
                        setHideMixRoundModals(true);
                      }
                    } catch (reason) {
                      console.error("[phrase-mix] Could not save the round pause preference.", {
                        code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
                      });
                    }
                  }}
                  className="size-4 accent-primary"
                />
                <span>{pauseMixRounds ? t("game.phraseMix.round.pauseEveryFive") : t("game.phraseMix.round.noStops")}</span>
              </label>
              </>}
            </div>
          </div>
      </div>}
      {mixToast && (!courseMix || (!courseSkipPaused && mixToast.type !== "round")) && (
        <p role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg border border-primary/30 bg-card px-4 py-3 text-center text-sm text-foreground shadow-lg">
          {mixToast.type === "round"
            ? t("game.phraseMix.round.toast", { roundNumber: mixToast.completedRound, nextRound: mixToast.nextRound })
            : t(mixToast.type === "video-unavailable"
              ? "game.videoUnavailable"
              : "game.skipLimit")}
        </p>
      )}
      {mistakeMix ? <div className="flex h-10 min-w-0 items-center justify-between gap-3 overflow-hidden rounded-xl border border-neutral-800 bg-zinc-700 px-3 text-sm text-zinc-100" aria-live="polite">
        <span className="shrink-0 font-medium">{t("mistakes.title")}</span>
        <span
          className="shrink-0 tracking-[0.15em] text-emerald-300"
          aria-label={`${Math.min(3, mistakeCorrectStreak)} / 3`}
          title={`${Math.min(3, mistakeCorrectStreak)} / 3`}
        >
          {[0, 1, 2].map((index) => index < Math.min(3, mistakeCorrectStreak) ? "●" : "○").join("")}
        </span>
      </div> : !courseMix && <div className={`flex h-10 min-w-0 items-center justify-between gap-3 overflow-hidden rounded-xl border border-neutral-800 bg-zinc-700 px-3 text-sm text-zinc-100 ${focusMode ? "mt-1" : ""} ${focusMode ? "max-md:order-[48] md:order-[15]" : compactMobileLayout ? "order-[48] md:order-none" : ""}`} aria-live="polite">
        {phrase ? <>
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-xs font-medium text-zinc-200">{t(phrase.sourceType === "collection" ? "favorites.collectionBadge" : "favorites.mediaBadge")}</span>
            {phrase.isPublic === true && phrase.sourceSlug
              ? <a className="min-w-0 truncate text-zinc-100 underline-offset-4 hover:underline" href={phrase.sourceType === "collection" ? `/collections/${encodeURIComponent(phrase.sourceSlug)}` : `/song/${encodeURIComponent(phrase.sourceSlug)}`}>{phrase.sourceTitle}</a>
              : <span className="min-w-0 truncate text-zinc-100">{phrase.sourceTitle}</span>}
          </div>
          <PhraseMixFavoriteButton key={`${phrase.sourceType}:${phrase.sourceType === "media" ? phrase.songId : phrase.sourceSlug}:${phrase.isFavorite}`} sourceType={phrase.sourceType} sourceId={phrase.sourceType === "media" ? phrase.songId : phrase.sourceSlug} initialFavorite={phrase.isFavorite} />
        </> : <span className="text-muted-foreground">&nbsp;</span>}
      </div>}
      {!courseMix && sprintTarget > 0 && (
        <div className={`grid h-10 grid-cols-[auto_minmax(40px,1fr)_auto] items-center gap-2 rounded-xl border border-[#8295a8] bg-[#8295a8] px-2.5 text-xs text-white sm:text-sm ${focusMode ? "mb-1" : ""} ${focusOrder(30)}`} aria-live="polite">
          <span className="shrink-0 font-semibold tabular-nums">🏃 {sprintWords} / {sprintTarget}</span>
          <div className="h-1.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(sprintWords / sprintTarget * 100))}>
            <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-300" style={{ width: `${Math.min(100, sprintWords / sprintTarget * 100)}%` }} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 font-semibold tabular-nums">⏱ {String(Math.floor(sprintElapsedSeconds / 60)).padStart(2, "0")}:{String(sprintElapsedSeconds % 60).padStart(2, "0")}</span>
            {!sprintRunning && (
              <button type="button" onClick={startSprintTimer} className="h-7 rounded-md border border-neutral-600 bg-neutral-700 px-2.5 text-xs font-semibold text-neutral-100 hover:bg-neutral-600 hover:text-white">
                {t("game.phraseMix.sprint.start")}
              </button>
            )}
            <button type="button" onClick={() => startSprintSession(0)} aria-label={t("game.phraseMix.sprint.exit")} title={t("game.phraseMix.sprint.exit")} className="flex size-7 items-center justify-center rounded-md text-neutral-300 hover:bg-neutral-700 hover:text-white">
              ✕
            </button>
          </div>
        </div>
      )}
      {courseMix && (
        <LearningModeControls
          hideRead
          className={`w-full ${focusOrder(30)}`}
          view="play"
          gameMode={phrase?.gameMode ?? (firstLetters ? "first-letter" : "fill-blanks")}
          onRead={() => undefined}
          onGameMode={(gameMode) => {
            const enabled = gameMode === "first-letter";
            firstLettersPreferenceRef.current = enabled;
            setFirstLetters(enabled);
            setIsInputFocused(false);
            setHasEnteredFirstLetter(false);
            if (phrase) {
              setPhrase({ ...phrase, gameMode });
              setRound(buildRound(
                0,
                phrase.text,
                { mode: gameMode, difficulty: "hard" },
                buildWordPool([phrase.text]),
                { disableDistractors: Boolean(phrase.activeRecall) },
              ));
            }
          }}
        />
      )}
      {courseMix && (
        <p className={`text-right text-xs text-muted-foreground ${focusOrder(40)}`} aria-live="polite">
          {t("game.line", {
            current: Math.min(courseMix.position + 1, courseMix.phrases.length),
            total: courseMix.phrases.length,
          })}
        </p>
      )}
      <div className={`relative w-full min-w-0 bg-card ${keyboardViewportHeight !== null ? "shrink-0" : ""}`}>
      {(compactMobileLayout || focusMode) && (
      <div className={`absolute inset-y-0 left-0.5 z-20 w-9 ${focusMode ? "flex" : "hidden max-md:flex"}`}>
        {(!courseMix || focusMode) && (
          <PlayerControlBar
            phraseMixLayout
            compactMobile
            compactRail="left"
            compactTodayDesktopVisible={focusMode}
            replayDisabled={!playerReady || loadingPhrase || (courseMix ? (Boolean(phrase?.activeRecall) && !rewardReady) : Boolean(mixRoundModal))}
            replayLocked={Boolean(phrase?.activeRecall)}
            accuracy={courseMix ? courseMixAccuracy : mixRoundAccuracy}
            progressPercent={courseMix ? courseMixProgressPercent : mixRoundProgress * 20}
            progressLabel={courseMix ? `${courseMixCompletedWords}/${courseMixTotalWords} ${t("game.words").toLowerCase()}` : t("game.phraseMix.round.phraseInRound", { phrase: mixRoundProgress })}
            compactProgressLabel={courseMix ? `${courseMixCompletedWords}/${courseMixTotalWords}` : `${mixRoundProgress}/5`}
            progressAriaLabel={courseMix ? t("game.wordProgress") : t("game.phraseMix.round.progress", { roundNumber: mixRoundNumber, progress: mixRoundProgress })}
            mistakeCount={consecutiveMistakes}
            translationLoading={lineTranslationStatus === "loading"}
            translationExpanded={translationExpanded}
            translationDisabled={!phrase || Boolean(phrase?.activeRecall)}
            onActionPointerDown={phrase?.gameMode === "first-letter" && !phrase.activeRecall ? focusListeningInput : undefined}
            onReplay={() => {
              focusListeningInput();
              replayPhrase();
            }}
            onTranslation={() => {
              focusListeningInput();
              void toggleTranslation();
            }}
          />
        )}
      </div>
      )}
      <div className={`relative ${focusMode ? "mx-10 w-[calc(100%-80px)]" : compactMobileLayout ? "w-full max-md:mx-10 max-md:w-[calc(100%-80px)]" : "w-full"} ${focusOrder(10)}`}>
        {videoPlayer}
      </div>
      {courseMix && courseSkipPaused && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-3 rounded-lg border p-3 text-center text-sm">
          <p>{t("game.skipLimit")}</p>
          <Button type="button" size="sm" onClick={() => {
            recordCoursePhrase(true);
            advanceCoursePhrase();
          }}>
            {t("game.phraseMix.skip")}
          </Button>
        </div>
      )}
      {phrase?.activeRecall && !rewardRevealed && (
        <p role="status" className="text-center text-sm text-muted-foreground">{t("collections.activeRecallOverlay")}</p>
      )}
      {(compactMobileLayout || focusMode) && (
      <div className={`absolute inset-y-0 right-0.5 z-20 w-9 ${focusMode ? "flex" : "hidden max-md:flex"}`}>
        {(!courseMix || focusMode) && (
          <PlayerControlBar
            phraseMixLayout
            compactMobile
            compactRail="right"
            onCompactSettings={() => setFiltersOpen((open) => !open)}
            compactSettingsExpanded={filtersOpen}
            compactTodayDesktopVisible={focusMode}
            replayDisabled={!playerReady || loadingPhrase || (courseMix ? (Boolean(phrase?.activeRecall) && !rewardReady) : Boolean(mixRoundModal))}
            replayLocked={Boolean(phrase?.activeRecall)}
            accuracy={courseMix ? courseMixAccuracy : mixRoundAccuracy}
            progressPercent={courseMix ? courseMixProgressPercent : mixRoundProgress * 20}
            progressLabel={courseMix ? `${courseMixCompletedWords}/${courseMixTotalWords} ${t("game.words").toLowerCase()}` : t("game.phraseMix.round.phraseInRound", { phrase: mixRoundProgress })}
            compactProgressLabel={courseMix ? `${courseMixCompletedWords}/${courseMixTotalWords}` : `${mixRoundProgress}/5`}
            progressAriaLabel={courseMix ? t("game.wordProgress") : t("game.phraseMix.round.progress", { roundNumber: mixRoundNumber, progress: mixRoundProgress })}
            mistakeCount={consecutiveMistakes}
            translationLoading={lineTranslationStatus === "loading"}
            translationExpanded={translationExpanded}
            translationDisabled={!phrase || Boolean(phrase?.activeRecall)}
            onActionPointerDown={phrase?.gameMode === "first-letter" && !phrase.activeRecall ? focusListeningInput : undefined}
            onReplay={() => {
              focusListeningInput();
              replayPhrase();
            }}
            onTranslation={() => {
              focusListeningInput();
              void toggleTranslation();
            }}
          />
        )}
      </div>
      )}
      </div>

      <div className={`${compactMobileLayout ? "max-md:hidden" : ""} ${focusOrder(focusMode ? 20 : 50)}`}>
        {!focusMode && <TrainingStatsBar />}
      </div>

      {courseMix && (
        <div className={`${focusMode ? "hidden" : ""} ${focusOrder(40)}`}><PlayerControlBar
          phraseMixLayout
          replayDisabled={!playerReady || loadingPhrase || (Boolean(phrase?.activeRecall) && !rewardReady)}
          replayLocked={Boolean(phrase?.activeRecall)}
          accuracy={courseMixAccuracy}
          progressPercent={courseMixProgressPercent}
          progressLabel={`${courseMixCompletedWords}/${courseMixTotalWords} ${t("game.words").toLowerCase()}`}
          compactProgressLabel={`${courseMixCompletedWords}/${courseMixTotalWords}`}
          progressAriaLabel={t("game.wordProgress")}
          mistakeCount={consecutiveMistakes}
          translationLoading={lineTranslationStatus === "loading"}
          translationExpanded={translationExpanded}
          translationDisabled={!phrase || Boolean(phrase?.activeRecall)}
          onActionPointerDown={phrase?.gameMode === "first-letter" && !phrase.activeRecall ? focusListeningInput : undefined}
          onReplay={() => {
            focusListeningInput();
            replayPhrase();
          }}
          onTranslation={() => {
            focusListeningInput();
            void toggleTranslation();
          }}
        /></div>
      )}
      {!courseMix && (
        <div className={`${focusMode ? "hidden" : ""} ${focusOrder(40)}`}><PlayerControlBar
          phraseMixLayout
          compactMobile={compactMobileLayout}
          compactTodayDesktopVisible={focusMode}
          replayDisabled={!playerReady || loadingPhrase || Boolean(mixRoundModal)}
          replayLocked={Boolean(phrase?.activeRecall)}
          accuracy={mixRoundAccuracy}
          progressPercent={mixRoundProgress * 20}
          progressLabel={t("game.phraseMix.round.phraseInRound", { phrase: mixRoundProgress })}
          compactProgressLabel={`${mixRoundProgress}/5`}
          progressAriaLabel={t("game.phraseMix.round.progress", { roundNumber: mixRoundNumber, progress: mixRoundProgress })}
          mistakeCount={consecutiveMistakes}
          translationLoading={lineTranslationStatus === "loading"}
          translationExpanded={translationExpanded}
          translationDisabled={!phrase || Boolean(phrase?.activeRecall)}
          onActionPointerDown={phrase?.gameMode === "first-letter" && !phrase.activeRecall ? focusListeningInput : undefined}
          onReplay={() => {
            focusListeningInput();
            replayPhrase();
          }}
          onTranslation={() => {
            focusListeningInput();
            void toggleTranslation();
          }}
        /></div>
      )}

      {showSignInPrompt && <p className={`text-center text-sm font-medium text-slate-500 dark:text-slate-500 ${focusOrder(30)}`}>{t("game.phraseMix.signInFavorites")}</p>}

      {phrase?.activeRecall && (
        <div className={`rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-center sm:py-4 ${focusOrder(30)}`} aria-live="polite">
          {lineTranslationStatus === "loading" && <p className="text-sm text-muted-foreground">{t("lyrics.translationLoading")}</p>}
          {lineTranslationStatus === "error" && <div className="space-y-2"><p role="alert" className="text-sm text-destructive">{lineTranslationError}</p><Button type="button" size="sm" variant="outline" onClick={() => void showLineTranslation()}>{t("game.tryAgain")}</Button></div>}
          {lineTranslation && <p className={`text-center text-lg font-semibold leading-snug sm:text-xl ${lineTranslationCached ? "text-green-700 dark:text-green-400" : "text-foreground"}`}>{lineTranslation}</p>}
        </div>
      )}

      <div
        ref={phraseRef}
        className={`rounded-xl border bg-card px-3 py-1 sm:p-4 ${phrase ? "" : "hidden"} ${focusOrder(30)} ${showInputFocusHint ? "max-sm:border-primary/60 max-sm:ring-1 max-sm:ring-primary/30 [@media(pointer:coarse)]:border-primary/60 [@media(pointer:coarse)]:ring-1 [@media(pointer:coarse)]:ring-primary/30" : ""}`}
      >
          {showFirstLettersHint && (
            <div ref={firstLettersHintBannerRef} className={`mb-4 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm text-foreground transition-opacity duration-200 ${firstLettersHintFaded ? "opacity-0" : "opacity-100"}`} role="status" aria-live="polite">
              <p className="hidden sm:block [@media(pointer:coarse)]:hidden">{t("game.phraseMix.firstLettersHintDesktop")}</p>
              <p className="block sm:hidden [@media(pointer:coarse)]:block">{t("game.phraseMix.firstLettersHintMobile")}</p>
              <Button className="ml-auto size-8 min-w-8 shrink-0 p-0 text-muted-foreground" type="button" size="sm" variant="ghost" aria-label={t("game.phraseMix.firstLettersHintDismiss")} title={t("game.phraseMix.firstLettersHintDismiss")} onClick={markFirstLettersHintSeen}>×</Button>
            </div>
          )}
          <div className="flex items-start gap-3">
            {phrase && <div className={mistakeMix ? "shrink-0" : compactMobileLayout ? "hidden md:block" : "hidden sm:block"}><TranscriptTimingModal
              context={lineEditContext}
              onPause={() => playerRef.current?.pause()}
              onOpenChange={setTranscriptEditOpen}
              onPlayLine={(seconds, _lineIndex, duration) => {
                if (!phrase) return;
                playerRef.current?.playRange(seconds, seconds + duration);
              }}
              onSaved={(save: TranscriptEditSave) => {
                if (!phrase) return;
                const currentLineIndex = save.editedLineIndex ?? (save.insert && save.insert.afterIndex < phrase.lineIndex
                  ? phrase.lineIndex + 1
                  : save.deleteLineIndex !== undefined && save.deleteLineIndex < phrase.lineIndex
                    ? phrase.lineIndex - 1
                    : phrase.lineIndex);
                const updatedLine = save.lines?.[currentLineIndex]
                  ?? save.updates.find(({ lineIndex }) => lineIndex === phrase.lineIndex)?.line;
                const previousLine = save.lines?.[currentLineIndex - 1]
                  ?? save.updates.find(({ lineIndex }) => lineIndex === phrase.lineIndex - 1)?.line;
                const nextLine = save.lines?.[currentLineIndex + 1]
                  ?? save.updates.find(({ lineIndex }) => lineIndex === phrase.lineIndex + 1)?.line;
                if (!updatedLine) return;
                const savedTranslation = updatedLine.translations?.[targetLanguage];
                setLineTranslation(savedTranslation ?? null);
                setLineTranslationCached(Boolean(savedTranslation));
                setPhrase({ ...phrase, ...(save.lines ? { lines: save.lines } : {}), lineId: updatedLine.id ?? phrase.lineId, lineIndex: currentLineIndex, text: updatedLine.text, start: updatedLine.start, duration: updatedLine.duration });
                setHasEnteredFirstLetter(false);
                setRound(buildRound(
                  0,
                  updatedLine.text,
                  { mode: phrase.gameMode ?? "first-letter", difficulty: "hard" },
                  buildWordPool([updatedLine.text]),
                  { disableDistractors: Boolean(phrase.activeRecall) },
                ));
                if (updatedLine.text !== phrase.text) {
                  lineTranslationRequestIdRef.current += 1;
                  setLineTranslation(null);
                  setLineTranslationCached(false);
                  setLineTranslationStatus("idle");
                  setLineTranslationError("");
                  setTranslationExpanded(false);
                }
                if (previousLine || nextLine) {
                  setPhrase((current) => current ? {
                    ...current,
                    ...(previousLine ? { previousLine } : {}),
                    ...(nextLine ? { nextLine } : {}),
                  } : current);
                }
              }}
            /></div>}
            <div className="relative min-w-0 flex-1">
              {phrase && (
                <>
              <p className={`flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-1 text-center text-lg leading-snug ${phrase?.gameMode === "first-letter" ? "phrase-mix-variable-gaps" : "sm:gap-x-[24px]"}`}>
                {round && round.tokens.map((token, tokenIndex) => {
                  const wasRevealed = round.revealedIds.includes(token.id);
                  const wasFilled = round.filledIds.includes(token.id);
                  const hasVisibleWord = !token.hidden || wasRevealed || wasFilled;
                  const gapClass = phrase.gameMode === "first-letter" && tokenIndex > 0
                    ? "phrase-mix-word-gap"
                    : "";
                  if (token.hidden && !wasRevealed && !wasFilled) {
                    return <span key={token.id} className={gapClass} data-filled-word={hasVisibleWord ? "true" : "false"}>{token.leading}<span
                      role="img"
                      aria-label={t("game.hiddenWord")}
                      className={`inline-flex items-center justify-center text-center leading-none text-foreground ${phrase.gameMode === "first-letter" ? "" : "word-blank min-w-8 px-1"}`}
                      style={phrase.gameMode === "first-letter" ? undefined : { width: `${Math.min(Math.max(token.core.length, 2), 14)}ch` }}
                    >{phrase.gameMode === "first-letter" ? maskWord(token.core) : "___"}</span>{token.trailing}</span>;
                  }
                  const isHinted = token.id === wordClickHintTokenId;
                  const descriptionId = "phrase-mix-word-click-hint";
                  const word = (
                    <TranslatableWord
                      key={`${phrase.lineIndex}:${token.id}:${token.core}:${targetLanguage}`}
                      word={token.core}
                      videoId={phrase.youtubeId}
                      lineId={phrase.lineId}
                      onWordClick={markWordClicked}
                      hinted={isHinted && !wordClickHintFaded}
                      descriptionId={isHinted && wordClickHintVisible ? descriptionId : undefined}
                    >
                      {token.raw}
                    </TranslatableWord>
                  );
                  return (
                    <span
                      key={token.id}
                      className={`relative inline-block ${gapClass} ${wasRevealed ? "font-semibold text-amber-700 dark:text-amber-300" : wasFilled ? "font-semibold text-emerald-700 dark:text-emerald-300" : ""}`}
                      data-filled-word={hasVisibleWord ? "true" : "false"}
                    >
                      {isHinted && wordClickHintVisible && (
                        <span
                          id={descriptionId}
                          role="tooltip"
                          className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-primary/30 bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-sm transition-opacity duration-300 ${wordClickHintFaded ? "opacity-0" : "opacity-100"}`}
                        >
                          {t("game.phraseMix.wordClickHint")}
                        </span>
                      )}
                      {word}
                    </span>
                  );
                })}
              </p>
              {!userId && !loadingPhrase && !wordBankHintSeen && phrase.onboardingLanguage && phrase.gameMode === "fill-blanks" && round?.filledIds.length === 0 && (
                <p className={`mt-2 text-center text-sm text-muted-foreground/75 ${compactMobileLayout ? "max-md:hidden" : ""}`}>{t("game.phraseMix.wordBankHint")}</p>
              )}
              </>
              )}
              <input
                ref={inputRef}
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
                  const typed = input.value.normalize("NFC");
                  input.value = "";
                  for (const letter of Array.from(typed)) {
                    if (letter === "1" || letter === "2") handleNumberShortcut(letter);
                    else letterHandlerRef.current(letter);
                  }
                }}
                onFocus={() => {
                  keyboardBaseHeightRef.current = window.visualViewport?.height ?? window.innerHeight;
                  setIsInputFocused(true);
                }}
                onBlur={() => {
                  keyboardBaseHeightRef.current = null;
                  setIsInputFocused(false);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Backspace" && event.key !== "Enter" && event.key !== "Tab") return;
                  if (event.key !== "Tab") event.preventDefault();
                  event.currentTarget.value = "";
                }}
                className={`absolute inset-0 z-10 hidden h-full w-full opacity-0 max-sm:block [@media(pointer:coarse)]:block ${phrase?.gameMode === "first-letter" && !phrase.activeRecall ? "cursor-text" : "pointer-events-none"}`}
              />
            </div>
          </div>
          {phrase && (
            <>
          {showInputFocusHint && (
            <p className="mt-2 block text-sm text-muted-foreground/75 sm:hidden [@media(pointer:coarse)]:block">
              {t("game.phraseMix.firstLetterTapHint")}
            </p>
          )}
          <KeyboardLayoutWarning visible={keyboardLayoutWarningVisible} faded={keyboardLayoutWarningFaded} />
          {translationExpanded && !phrase.activeRecall && (
            <div className={`mt-3 rounded bg-muted/50 px-3 py-2 text-center text-sm text-muted-foreground sm:py-3 ${focusOrder(30)}`} aria-live="polite">
              {lineTranslationStatus === "loading" && t("lyrics.translationLoading")}
              {lineTranslationStatus === "error" && <p role="alert" className="text-destructive">{lineTranslationError}</p>}
              {lineTranslation && <p className={lineTranslationCached ? "text-green-700 dark:text-green-400" : undefined}>{lineTranslation}</p>}
            </div>
          )}
            </>
          )}
      </div>

      {!focusMode && phrase?.gameMode === "first-letter" && (
        <p className={`${courseMix ? "relative -top-3 -mb-3" : "relative -top-1"} hidden text-center text-xs font-medium leading-snug uppercase tracking-tight text-muted-foreground sm:block`}>
          {t("game.phraseMix.firstLetterWordHint")}
        </p>
      )}

      {phrase?.gameMode === "fill-blanks" && round && (
        <div className={`flex flex-col ${focusOrder(30)}`}>
          <WordBank compact items={round.bank} onPick={handlePickWord} disabled={loadingPhrase || (phrase.activeRecall && !playerReady)} showFirstLetterHint={!focusMode} resetKey={phraseInstanceId} eliminatedIds={eliminatedBankIds} />
        </div>
      )}

      {!courseMix && <div className="order-[49] hidden max-md:block"><TrainingStatsBar hideToday /></div>}

      {error === "empty" && <p role="status" className="text-sm text-muted-foreground">{t("game.phraseMix.noPhrases")}</p>}
      {error === "load" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.loadError")}</p>
          <Button type="button" size="sm" variant="outline" disabled={loadingPhrase} onClick={() => void loadNextPhrase()}>{t("game.tryAgain")}</Button>
        </div>
      )}
      {(error === "save" || statsError) && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.saveError")}</p>}
      {error === "activity-save" && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.activitySaveError")}</p>}
      {error === "mistake-save" && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.mistakeSaveError")}</p>}
      {error === "onboarding-save" && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.onboardingSaveError")}</p>}
      {error === "word-click-hint-save" && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.wordClickHintSaveError")}</p>}
      {error === "round-settings-save" && <p role="alert" className="text-sm text-destructive">{t("game.phraseMix.round.settingsSaveError")}</p>}
      {sprintResult && sprintTarget > 0 && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="phrase-mix-sprint-result-title" className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-xl">
            <h2 id="phrase-mix-sprint-result-title" className="text-lg font-semibold">{t("game.phraseMix.sprint.resultsTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("game.phraseMix.sprint.distance", { words: sprintResult.targetWords })}</p>
            {sprintResult.isNewRecord && (
              <p className="mt-2 text-sm font-semibold text-amber-600">{t("game.phraseMix.sprint.newRecord")}</p>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-lg border p-2">
                <dt className="text-xs text-muted-foreground">{t("game.phraseMix.sprint.totalTime")}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{String(Math.floor(sprintResult.durationSeconds / 60)).padStart(2, "0")}:{String(sprintResult.durationSeconds % 60).padStart(2, "0")}</dd>
              </div>
              <div className="rounded-lg border p-2">
                <dt className="text-xs text-muted-foreground">{t("game.phraseMix.round.accuracy")}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{sprintResult.accuracy}%</dd>
              </div>
              <div className="rounded-lg border p-2">
                <dt className="text-xs text-muted-foreground">{t("game.phraseMix.sprint.averagePace")}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{sprintResult.pace}</dd>
              </div>
              <div className="rounded-lg border p-2">
                <dt className="text-xs text-muted-foreground">{t("game.phraseMix.sprint.distanceLabel")}</dt>
                <dd className="mt-1 font-semibold tabular-nums">{sprintResult.targetWords}</dd>
              </div>
            </dl>
            {!userId && sprintResult.medalIds.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-sm">
                <p className="font-medium">{t("game.phraseMix.sprint.guestMedalsPreview")}</p>
                <p className="mt-1 text-muted-foreground">{sprintResult.medalIds.join(", ")}</p>
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {!userId ? (
                <>
                  <Button type="button" onClick={() => router.push("/auth")}>
                    {t("game.phraseMix.sprint.saveAndSignIn")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => {
                    const target = sprintResult.targetWords as SprintTarget;
                    startSprintSession(target);
                    void loadNextPhrase(phrase?.youtubeId);
                  }}>
                    {t("game.phraseMix.sprint.playAgain")}
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={() => {
                  const target = sprintResult.targetWords as SprintTarget;
                  startSprintSession(target);
                  void loadNextPhrase(phrase?.youtubeId);
                }}>
                  {t("game.phraseMix.sprint.playAgain")}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => startSprintSession(0)}>
                {t("game.phraseMix.sprint.exit")}
              </Button>
            </div>
          </section>
        </div>
      )}
      {!courseMix && mixRoundModal && (
        <PhraseMixRoundModal
          roundNumber={mixRoundModal.roundNumber}
          accuracy={mixRoundModal.accuracy}
          wordsPassed={mixRoundModal.wordsPassed}
          videoId={phrase?.youtubeId ?? ""}
          videoTitle={phrase?.sourceTitle ?? ""}
          fallbackPreviews={fallbackPreviewMedia.map((preview) => ({ videoId: preview.youtubeId, title: preview.title }))}
          hideModals={hideMixRoundModals}
          onContinue={continueMixRound}
          onHideModalsChange={handleHideMixRoundModalsChange}
        />
      )}
    </section>
  );
}
