"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import PhraseMixGame, {
  type CourseMixConfig,
  type CourseMixPhrase,
  type CourseMixPhraseResult,
} from "@/components/game/PhraseMixGame";
import { Button } from "@/components/ui/button";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { calculateCourseProgress } from "@/lib/courses/courseProgress";
import { calculateGameAccuracy } from "@/lib/game/accuracy";

type CourseReview = {
  id: string;
  slug: string;
  title: string;
  description: string;
  requiredReviewRounds: number;
  completedReviewRounds: number;
  isCompleted: boolean;
  allCollectionsCompleted: boolean;
  phraseCount: number;
  completedPhraseCount: number;
  progressPercent: number;
  nextReviewAt: string | null;
  collectionsCompletedAt: string | null;
  mixPosition: number;
  mixPhraseIds: string[];
  mixPhraseMemory: Record<string, PhraseMemory>;
  mixResults: CourseMixPhraseResult[];
  mixStartedAt: string | null;
};

type PhraseMemory = { accuracy: number; skipped: boolean };
type SavedRound = {
  roundIndex: number;
  position: number;
  phraseIds: string[];
  phraseMemory: Record<string, PhraseMemory>;
  startedAt: number;
  results: CourseMixPhraseResult[];
};
type RoundSummary = { accuracy: number; rate: number; completedRounds: number };

function isPhraseResult(value: unknown): value is CourseMixPhraseResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return typeof result.phraseId === "string" &&
    typeof result.accuracy === "number" &&
    typeof result.skipped === "boolean" &&
    typeof result.correct === "number" &&
    typeof result.attempts === "number" &&
    typeof result.durationMs === "number";
}

function shuffle<T>(values: T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function createRoundDeck(
  phrases: CourseMixPhrase[],
  memory: Record<string, PhraseMemory>,
): CourseMixPhrase[] {
  const buckets = new Map<number, CourseMixPhrase[]>();
  for (const phrase of phrases) {
    const phraseMemory = memory[phrase.id];
    const priority = phraseMemory?.skipped ? -1 : phraseMemory ? phraseMemory.accuracy : 101;
    const bucket = buckets.get(priority) ?? [];
    bucket.push(phrase);
    buckets.set(priority, bucket);
  }
  return [...buckets.entries()]
    .sort(([left], [right]) => left - right)
    .flatMap(([, bucket]) => shuffle(bucket));
}

function readSavedRound(key: string): SavedRound | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const saved = value as Record<string, unknown>;
    if (!Number.isInteger(saved.roundIndex) || !Number.isInteger(saved.position) ||
      !Array.isArray(saved.phraseIds) || !saved.phraseIds.every((id) => typeof id === "string") ||
      typeof saved.phraseMemory !== "object" || saved.phraseMemory === null ||
      typeof saved.startedAt !== "number" || !Array.isArray(saved.results) ||
      !saved.results.every(isPhraseResult)) return null;
    return saved as SavedRound;
  } catch {
    return null;
  }
}

function saveRoundState(key: string, value: SavedRound) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Keep the current round playable if browser storage is unavailable.
  }
}

export default function CourseReviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { t, uiLanguage } = useLanguage();
  const { loading: authLoading, userId } = useAuthState();
  const [course, setCourse] = useState<CourseReview | null>(null);
  const [items, setItems] = useState<CourseMixPhrase[]>([]);
  const [deck, setDeck] = useState<CourseMixPhrase[]>([]);
  const [phraseMemory, setPhraseMemory] = useState<Record<string, PhraseMemory>>({});
  const [roundIndex, setRoundIndex] = useState(0);
  const [position, setPosition] = useState(0);
  const [roundStartedAt, setRoundStartedAt] = useState(0);
  const [roundResults, setRoundResults] = useState<CourseMixPhraseResult[]>([]);
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [saveError, setSaveError] = useState<"auth" | "save" | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [redirectingSlug, setRedirectingSlug] = useState<string | null>(null);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const roundResultsRef = useRef<CourseMixPhraseResult[]>([]);
  const pendingResultsRef = useRef<CourseMixPhraseResult[]>([]);
  const savingRoundRef = useRef(false);
  const savedRoundRef = useRef<number | null>(null);
  const storageKey = `lingo-clips:course-mix:${userId ?? "guest"}:${slug}:v1`;

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/courses/${encodeURIComponent(slug)}/review`, { cache: "no-store" });
        const payload = await response.json().catch(() => null) as {
          course?: CourseReview;
          items?: CourseMixPhrase[];
          code?: string;
        } | null;
        if (!active) return;
        if (response.status === 409 && payload?.code === "REVIEW_NOT_AVAILABLE") {
          setRedirectingSlug(slug);
          router.replace(`/courses/${encodeURIComponent(slug)}`);
          return;
        }
        if (!response.ok || !payload?.course || !Array.isArray(payload.items)) throw new Error("COURSE_REVIEW_FAILED");
        if (
          !payload.course.allCollectionsCompleted ||
          payload.course.completedReviewRounds >= payload.course.requiredReviewRounds ||
          !payload.course.nextReviewAt ||
          Date.now() < Date.parse(payload.course.nextReviewAt)
        ) {
          setRedirectingSlug(slug);
          router.replace(`/courses/${encodeURIComponent(payload.course.slug)}`);
          return;
        }

        const saved = readSavedRound(storageKey);
        const serverMemory = payload.course.mixPhraseMemory &&
          typeof payload.course.mixPhraseMemory === "object"
          ? payload.course.mixPhraseMemory
          : {};
        const serverResults = Array.isArray(payload.course.mixResults)
          ? payload.course.mixResults.filter(isPhraseResult)
          : [];
        const serverSaved = payload.course.mixPhraseIds.length &&
          payload.course.mixStartedAt
          ? {
            roundIndex: payload.course.completedReviewRounds,
            position: payload.course.mixPosition,
            phraseIds: payload.course.mixPhraseIds,
            phraseMemory: serverMemory,
            startedAt: Date.parse(payload.course.mixStartedAt),
            results: serverResults,
          } satisfies SavedRound
          : null;
        const savedForRestore = serverSaved ?? saved;
        const restoredMemory = savedForRestore?.phraseMemory ?? {};
        const coursePhrases = payload.items;
        const expectedSize = coursePhrases.length;
        const restoredDeck = savedForRestore?.roundIndex === payload.course.completedReviewRounds &&
          savedForRestore.phraseIds.length === expectedSize &&
          new Set(savedForRestore.phraseIds).size === savedForRestore.phraseIds.length
          ? savedForRestore.phraseIds.map((id) => coursePhrases.find((phrase) => phrase.id === id)).filter((phrase): phrase is CourseMixPhrase => Boolean(phrase))
          : [];
        const canRestoreDeck = restoredDeck.length === expectedSize;
        const nextDeck = canRestoreDeck
          ? restoredDeck
          : createRoundDeck(coursePhrases, restoredMemory);
        const nextPosition = canRestoreDeck
          ? Math.min(Math.max(savedForRestore?.position ?? 0, 0), nextDeck.length)
          : 0;
        const nextStartedAt = canRestoreDeck && savedForRestore?.startedAt ? savedForRestore.startedAt : Date.now();
        const nextResults = canRestoreDeck ? (savedForRestore?.results ?? []) : [];

        setCourse(payload.course);
        setItems(coursePhrases);
        setPhraseMemory(restoredMemory);
        setDeck(nextDeck);
        setRoundIndex(payload.course.completedReviewRounds);
        setPosition(nextPosition);
        setRoundStartedAt(nextStartedAt);
        roundResultsRef.current = nextResults;
        setRoundResults(nextResults);
        setSummary(null);
        setSaveError(null);
        setError(false);
        savedRoundRef.current = null;
        saveRoundState(storageKey, {
          roundIndex: payload.course.completedReviewRounds,
          position: nextPosition,
          phraseIds: nextDeck.map((phrase) => phrase.id),
          phraseMemory: restoredMemory,
          startedAt: nextStartedAt,
          results: nextResults,
        });
      } catch (loadError) {
        console.error("[course-review] Could not load course mix.", loadError);
        if (active) setError(true);
      } finally {
        if (active) {
          setLoadedSlug(slug);
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [authLoading, slug, storageKey, router]);

  const persistState = useCallback((nextPosition: number, nextResults = roundResultsRef.current, nextMemory = phraseMemory) => {
    if (!course) return;
    const value: SavedRound = {
      roundIndex,
      position: nextPosition,
      phraseIds: deck.map((phrase) => phrase.id),
      phraseMemory: nextMemory,
      startedAt: roundStartedAt,
      results: nextResults,
    };
    saveRoundState(storageKey, value);
    void fetch(`/api/courses/${encodeURIComponent(slug)}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        completedReviewRounds: roundIndex,
        mixPosition: nextPosition,
        mixPhraseIds: value.phraseIds,
        mixPhraseMemory: value.phraseMemory,
        mixResults: value.results,
        mixStartedAt: value.startedAt,
      }),
    }).catch((syncError) => {
      console.error("[course-review] Could not sync course mix state.", syncError);
    });
  }, [course, deck, phraseMemory, roundIndex, roundStartedAt, slug, storageKey]);

  const handlePositionChange = useCallback((nextPosition: number) => {
    setPosition(nextPosition);
    persistState(nextPosition);
  }, [persistState]);

  const handlePhraseComplete = useCallback((result: CourseMixPhraseResult) => {
    const nextResults = [
      ...roundResultsRef.current.filter((entry) => entry.phraseId !== result.phraseId),
      result,
    ];
    roundResultsRef.current = nextResults;
    setRoundResults(nextResults);
    persistState(position, nextResults);
  }, [persistState, position]);

  const commitRound = useCallback(async (results: CourseMixPhraseResult[]) => {
    if (!course || savingRoundRef.current) return;
    const completedRounds = course.completedReviewRounds + 1;
    if (savedRoundRef.current === completedRounds) return;
    savingRoundRef.current = true;
    pendingResultsRef.current = results;
    setSaving(true);
    setSaveError(null);

    const nextMemory = { ...phraseMemory };
    for (const result of results) {
      nextMemory[result.phraseId] = { accuracy: result.accuracy, skipped: result.skipped };
    }
    setPhraseMemory(nextMemory);
    persistState(deck.length, results, nextMemory);
    const correct = results.reduce((sum, result) => sum + result.correct, 0);
    const attempts = results.reduce((sum, result) => sum + result.attempts, 0);
    const elapsedMs = Math.max(1, Date.now() - roundStartedAt);
    const nextSummary = {
      accuracy: calculateGameAccuracy(correct, attempts - correct),
      rate: Math.round(results.length * 60000 / elapsedMs * 10) / 10,
      completedRounds,
    };

    try {
      const response = await fetch(`/api/courses/${encodeURIComponent(slug)}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completedReviewRounds: completedRounds }),
      });
      if (!response.ok) {
        setSaveError(response.status === 401 ? "auth" : "save");
        setSummary(nextSummary);
        return;
      }
      const payload = await response.json() as {
        completedReviewRounds?: number;
        isCompleted?: boolean;
        nextReviewAt?: string | null;
      };
      const savedCount = payload.completedReviewRounds;
      const isCompleted = payload.isCompleted;
      const nextReviewAt = payload.nextReviewAt;
      if (typeof savedCount !== "number" || !Number.isInteger(savedCount) || typeof isCompleted !== "boolean" ||
        !(typeof nextReviewAt === "string" || nextReviewAt === null)) {
        throw new Error("INVALID_COURSE_PROGRESS_RESPONSE");
      }
      savedRoundRef.current = savedCount;
      setCourse((current) => current ? {
        ...current,
        completedReviewRounds: savedCount,
        isCompleted,
        nextReviewAt,
      } : current);
      setRoundIndex(savedCount);
      setSummary({ ...nextSummary, completedRounds: savedCount });
      saveRoundState(storageKey, {
        roundIndex: savedCount,
        position: 0,
        phraseIds: [],
        phraseMemory: nextMemory,
        startedAt: Date.now(),
        results: [],
      });
    } catch (saveProgressError) {
      console.error("[course-review] Could not save course round.", saveProgressError);
      setSaveError("save");
      setSummary(nextSummary);
    } finally {
      savingRoundRef.current = false;
      setSaving(false);
    }
  }, [course, deck, phraseMemory, persistState, roundStartedAt, slug, storageKey]);

  const handleRoundComplete = useCallback((results: CourseMixPhraseResult[]) => {
    void commitRound(results);
  }, [commitRound]);

  const retrySave = useCallback(() => {
    void commitRound(pendingResultsRef.current);
  }, [commitRound]);

  const startNextRound = useCallback(() => {
    const nextReviewTimestamp = course?.nextReviewAt ? Date.parse(course.nextReviewAt) : NaN;
    if (!course || saving || saveError || course.completedReviewRounds >= course.requiredReviewRounds ||
      !Number.isFinite(nextReviewTimestamp) || now < nextReviewTimestamp) return;
    const nextDeck = createRoundDeck(items, phraseMemory);
    const nextStartedAt = Date.now();
    roundResultsRef.current = [];
    pendingResultsRef.current = [];
    setRoundResults([]);
    setDeck(nextDeck);
    setPosition(0);
    setRoundStartedAt(nextStartedAt);
    setSummary(null);
    saveRoundState(storageKey, {
      roundIndex: course.completedReviewRounds,
      position: 0,
      phraseIds: nextDeck.map((phrase) => phrase.id),
      phraseMemory,
      startedAt: nextStartedAt,
      results: [],
    });
  }, [course, items, now, phraseMemory, saveError, saving, storageKey]);

  if (loading || loadedSlug !== slug || redirectingSlug === slug) return <main className="mx-auto w-full max-w-6xl px-4 py-6"><p className="text-sm text-muted-foreground">{t("courses.loading")}</p></main>;
  if (error || !course) return <main className="mx-auto w-full max-w-6xl px-4 py-6"><p role="alert" className="text-sm text-destructive">{t("courses.loadError")}</p></main>;

  const completed = Math.min(course.completedReviewRounds, course.requiredReviewRounds);
  const isReviewComplete = completed >= course.requiredReviewRounds;
  const nextReviewTimestamp = course.nextReviewAt ? Date.parse(course.nextReviewAt) : NaN;
  const canStartNextRound = Number.isFinite(nextReviewTimestamp) && now >= nextReviewTimestamp;
  const formattedNextReview = Number.isFinite(nextReviewTimestamp)
    ? new Intl.DateTimeFormat(uiLanguage, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(nextReviewTimestamp))
    : null;
  const accuracyDisplay = summary?.accuracy ?? 0;
  const speedDisplay = new Intl.NumberFormat(uiLanguage, { maximumFractionDigits: 1 }).format(summary?.rate ?? 0);
  const courseProgressPercent = calculateCourseProgress({
    phraseCount: course.phraseCount,
    completedPhraseCount: course.completedPhraseCount,
    requiredReviewRounds: course.requiredReviewRounds,
    completedReviewRounds: completed,
    currentReviewPhrase: summary ? 0 : position,
  });
  const mixConfig: CourseMixConfig = {
    slug: course.slug,
    title: course.title,
    round: roundIndex + 1,
    rounds: course.requiredReviewRounds,
    progressPercent: courseProgressPercent,
    phrases: deck,
    position,
    initialResults: roundResults,
    onPositionChange: handlePositionChange,
    onPhraseComplete: handlePhraseComplete,
    onRoundComplete: handleRoundComplete,
  };

  return (
    <main className="mx-auto w-full max-w-6xl space-y-3 px-4 pb-5 pt-3 sm:pt-5">
      {items.length === 0 ? (
        <section>
          <h1 className="text-xl font-bold sm:text-2xl">{course.title}</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("courses.mixDescription")}</p>
          <p className="mt-4 rounded-xl border p-6 text-sm text-muted-foreground">{t("courses.mixNoPhrases")}</p>
          <Link href={`/courses/${encodeURIComponent(course.slug)}`} className="mt-4 inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">{t("courses.backToCourse")}</Link>
        </section>
      ) : course.isCompleted && !summary ? (
        <section>
          <h1 className="text-xl font-bold sm:text-2xl">{course.title}</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("courses.mixDescription")}</p>
          <p className="mt-4 rounded-xl border p-6 text-sm font-medium">{t("courses.completedBadge")}</p>
          <Link href={`/courses/${encodeURIComponent(course.slug)}`} className="mt-4 inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">{t("courses.backToCourse")}</Link>
        </section>
      ) : isReviewComplete && !summary ? (
        <section>
          <h1 className="text-xl font-bold sm:text-2xl">{course.title}</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("courses.mixDescription")}</p>
          <p className="mt-4 rounded-xl border p-6 text-sm text-muted-foreground">{t("courses.mixRoundsComplete")}</p>
          <Link href={`/courses/${encodeURIComponent(course.slug)}`} className="mt-4 inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">{t("courses.backToCourse")}</Link>
        </section>
      ) : summary ? (
        <section className="space-y-4">
          <header className="space-y-1">
            <h1 className="text-xl font-bold sm:text-2xl">{course.title}</h1>
            <p className="hidden text-sm text-muted-foreground sm:block">{t("courses.mixSummary")}</p>
          </header>
          <div className="rounded-xl border p-5">
            <dl className="grid gap-3 sm:grid-cols-3">
              <div><dt className="text-xs text-muted-foreground">{t("courses.mixAccuracy")}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{accuracyDisplay}%</dd></div>
              <div><dt className="text-xs text-muted-foreground">{t("courses.mixSpeed")}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{t("courses.mixSpeedValue", { rate: speedDisplay })}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{t("courses.mixProgress", { completed: summary.completedRounds, total: course.requiredReviewRounds })}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{summary.completedRounds} / {course.requiredReviewRounds}</dd></div>
            </dl>
          </div>
          {saveError && (
            <div className="space-y-2" role="alert">
              <p className="text-sm text-destructive">{t(saveError === "auth" ? "courses.mixSignInRequired" : "courses.mixSaveError")}</p>
              <Button type="button" variant="outline" size="sm" disabled={saving} onClick={retrySave}>{saving ? t("courses.saving") : t("courses.mixRetry")}</Button>
            </div>
          )}
          {summary.completedRounds < course.requiredReviewRounds && (
            <p className="text-sm text-muted-foreground">
              {formattedNextReview
                ? t("courses.nextReviewAvailable", { date: formattedNextReview })
                : t("courses.reviewTimeUnavailable")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={saving || Boolean(saveError) || summary.completedRounds >= course.requiredReviewRounds || !canStartNextRound} onClick={startNextRound}>
              {t("courses.mixNextRound")}
            </Button>
            <Link href={`/courses/${encodeURIComponent(course.slug)}`} className="inline-flex min-h-10 items-center justify-center rounded-md border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t("courses.backToCourse")}
            </Link>
          </div>
        </section>
      ) : (
        <PhraseMixGame key={`${course.slug}:${roundIndex}`} courseMix={mixConfig} />
      )}
    </main>
  );
}
