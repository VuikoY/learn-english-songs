"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, Loader2, Lock } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { Button } from "@/components/ui/button";
import { calculateCourseProgress } from "@/lib/courses/courseProgress";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import DailyPlanLauncher from "@/components/DailyPlanLauncher";

type Lesson = {
  id: string;
  collectionId: string;
  collectionTitle: string;
  customTitle: string | null;
  phraseCount: number;
  wordCount: number;
  isCompleted: boolean;
  averageAccuracy: number | null;
  thumbnailUrl: string | null;
};

type Unit = { id: string; title: string; lessons: Lesson[] };

type Course = {
  id: string;
  slug: string;
  title: string;
  description: string;
  languagePair: string;
  requiredReviewRounds: number;
  completedReviewRounds: number;
  collectionCount: number;
  phraseCount: number;
  completedPhraseCount: number;
  progressPercent: number;
  isCompleted: boolean;
  allCollectionsCompleted: boolean;
  mixPosition: number;
  collectionsCompletedAt: string | null;
  nextReviewAt: string | null;
  averageAccuracy: number | null;
  wordCount: number;
  units: Unit[];
};

export default function CoursePage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, uiLanguage } = useLanguage();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/courses?scope=public", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { courses?: Course[] } | null;
        if (!response.ok || !Array.isArray(payload?.courses)) throw new Error("COURSES_FAILED");
        const selected = payload.courses.find((item) => item.slug === slug);
        if (!selected) throw new Error("COURSE_NOT_FOUND");
        if (active) {
          const currentReviewPhrase = selected.mixPosition ?? 0;
          setCourse({
            ...selected,
            progressPercent: calculateCourseProgress({
              phraseCount: selected.phraseCount,
              completedPhraseCount: selected.completedPhraseCount ?? 0,
              requiredReviewRounds: selected.requiredReviewRounds,
              completedReviewRounds: selected.completedReviewRounds,
              currentReviewPhrase,
            }),
          });
          setError(false);
        }
      } catch (loadError) {
        console.error("[course] Could not load published course.", loadError);
        if (active) setError(true);
      } finally {
        if (active) {
          setLoadedSlug(slug);
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(intervalId);
  }, []);

  if (loading || loadedSlug !== slug) {
    return (
      <main className="mx-auto w-full max-w-3xl overflow-x-hidden px-3 py-5 sm:px-4">
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("courses.loading")}</p>
      </main>
    );
  }
  if (error || !course) {
    return (
      <main className="mx-auto w-full max-w-3xl overflow-x-hidden px-3 py-5 sm:px-4">
        <p role="alert" className="text-sm text-destructive">{t("courses.loadError")}</p>
      </main>
    );
  }

  const units = course.units;
  const lessons = units.flatMap((unit) => unit.lessons);
  const activeLessonIndex = lessons.findIndex((lesson) => !lesson.isCompleted);
  const currentLessonIndex = activeLessonIndex;
  const activeUnitIndex = activeLessonIndex >= 0
    ? Math.max(0, units.findIndex((unit) => unit.lessons.some((lesson) => lesson.id === lessons[currentLessonIndex]?.id)))
    : Math.max(0, units.length - 1);
  const completedRounds = Math.min(course.completedReviewRounds, course.requiredReviewRounds);
  const mixUnlocked = course.allCollectionsCompleted;
  const nextReviewTimestamp = course.nextReviewAt ? Date.parse(course.nextReviewAt) : NaN;
  const isReviewAvailable = mixUnlocked && !course.isCompleted &&
    Number.isFinite(nextReviewTimestamp) && now >= nextReviewTimestamp;
  const formattedNextReview = Number.isFinite(nextReviewTimestamp)
    ? new Intl.DateTimeFormat(uiLanguage, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(nextReviewTimestamp))
    : null;
  const returnTo = `/courses/${encodeURIComponent(course.slug)}`;

  function renderLessons(unit: Unit) {
    const unitLessonIndex = lessons.findIndex((lesson) => lesson.id === unit.lessons[0]?.id);
    return (
      <ol className="space-y-0">
        {unit.lessons.map((lesson, index) => {
          const globalIndex = unitLessonIndex + index;
          const isCurrent = globalIndex === currentLessonIndex && !lesson.isCompleted;
          const isDisabled = globalIndex > currentLessonIndex && currentLessonIndex >= 0;
          const title = lesson.customTitle?.trim() || lesson.collectionTitle || t("courses.lessonFallback", { number: globalIndex + 1 });
          const href = `/collections/${encodeURIComponent(lesson.collectionId)}`;
          return (
            <li key={lesson.id} className={`relative flex min-h-16 gap-2 pb-2 last:pb-0 sm:gap-3 ${isDisabled ? "pointer-events-none opacity-50" : ""}`}>
              <span className="relative flex w-8 shrink-0 justify-center">
                <span className={`z-10 flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold ${lesson.isCompleted ? "border-emerald-600 bg-emerald-600 text-white" : isCurrent ? "border-primary bg-background text-primary" : "border-muted-foreground/40 bg-background text-muted-foreground"}`}>
                  {lesson.isCompleted ? "✓" : globalIndex + 1}
                </span>
                {index < unit.lessons.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-1/2 top-7 -translate-x-1/2 border-l-2 border-dotted border-muted-foreground/30" />}
              </span>
              {lesson.thumbnailUrl ? (
                <Image
                  src={lesson.thumbnailUrl}
                  alt=""
                  width={64}
                  height={36}
                  unoptimized
                  className="mt-1 h-8 w-14 shrink-0 self-start rounded object-cover sm:h-9 sm:w-16"
                />
              ) : (
                <span aria-hidden="true" className="mt-1 h-8 w-14 shrink-0 self-start rounded bg-muted sm:h-9 sm:w-16" />
              )}
              {isDisabled ? (
                <div
                  aria-disabled="true"
                  aria-label={`${title} · ${t("courses.lessonLocked")}`}
                  className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-1 py-1.5 sm:gap-2 sm:px-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t("courses.lessonStats", { phrases: lesson.phraseCount, words: lesson.wordCount })}
                      {lesson.averageAccuracy !== null && ` · ${t("courses.lessonAccuracy", { percent: lesson.averageAccuracy })}`}
                    </span>
                  </span>
                  <Lock className="size-4 shrink-0 text-muted-foreground" aria-label={t("courses.lessonLocked")} />
                </div>
              ) : (
                <Link
                  href={href}
                  aria-label={`${title} · ${t("courses.lessonStats", { phrases: lesson.phraseCount, words: lesson.wordCount })}`}
                  className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg px-1 py-1.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2 sm:px-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t("courses.lessonStats", { phrases: lesson.phraseCount, words: lesson.wordCount })}
                      {lesson.averageAccuracy !== null && ` · ${t("courses.lessonAccuracy", { percent: lesson.averageAccuracy })}`}
                    </span>
                  </span>
                  {isCurrent ? (
                    <span className="shrink-0 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground">{t("courses.startLesson")}</span>
                  ) : (
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className="min-w-0 overflow-x-hidden px-3 pb-2 sm:px-0 sm:pb-4 xl:col-start-2 xl:row-start-1">
      <DailyPlanLauncher />
      <header className="space-y-2">
        <h1 title={course.title} className="truncate text-xl font-bold sm:text-2xl">{course.title}</h1>
        <p className="hidden break-words text-sm text-muted-foreground sm:block">{course.description || t("courses.subtitle")}</p>
        {course.isCompleted && <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{t("courses.completedBadge")}</p>}
        <p className="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-muted-foreground sm:text-xs">
          {t("courses.courseStats", {
            collections: course.collectionCount,
            phrases: course.phraseCount,
            words: course.wordCount,
          })}
        </p>
        <div className="flex items-center gap-2">
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t("courses.progress", { percent: course.progressPercent })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={course.progressPercent}>
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${course.progressPercent}%` }} />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{course.progressPercent}%</span>
        </div>
      </header>

      <section className={`mt-4 flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 ${mixUnlocked ? "" : "opacity-50"}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="shrink-0 font-semibold">{t("courses.mixTitle")}</h2>
          {mixUnlocked ? (
            <>
              <p className="text-xs text-muted-foreground">{t("courses.mixRounds", { completed: completedRounds, total: course.requiredReviewRounds })}</p>
              <div className="flex items-center gap-1.5" role="img" aria-label={t("courses.mixRounds", { completed: completedRounds, total: course.requiredReviewRounds })}>
                {Array.from({ length: course.requiredReviewRounds }, (_, index) => (
                  <span key={index} aria-hidden="true" className={`text-sm leading-none ${index < completedRounds ? "text-primary" : "text-muted-foreground/40"}`}>{index < completedRounds ? "●" : "○"}</span>
                ))}
              </div>
              {course.isCompleted && (
                <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{t("courses.completedBadge")}</p>
              )}
              {!course.isCompleted && !isReviewAvailable && (
                <>
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("courses.mixRoundProgress", { round: completedRounds + 1, total: course.requiredReviewRounds })}
                  </p>
                  {formattedNextReview
                    ? <p className="text-xs text-muted-foreground">{t("courses.nextReviewAvailable", { date: formattedNextReview })}</p>
                    : <p role="status" className="text-xs text-muted-foreground">{t("courses.reviewTimeUnavailable")}</p>}
                </>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t("courses.mixLocked")}</p>
          )}
        </div>
        {!mixUnlocked ? (
          <button type="button" disabled aria-disabled="true" className="shrink-0 inline-flex min-h-10 cursor-not-allowed items-center justify-center rounded-md bg-muted px-4 py-2 text-sm font-medium text-muted-foreground">
            {t("courses.mixStart")}
          </button>
        ) : !course.isCompleted ? (
          isReviewAvailable ? (
            <Link href={`${returnTo}/review`} className="shrink-0 inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t("courses.mixStart")}
            </Link>
          ) : (
            <Button type="button" disabled className="shrink-0">
              {t("courses.mixStart")}
            </Button>
          )
        ) : null}
      </section>

      <section className="mt-5 space-y-3">
        {lessons.length === 0 ? (
          <p className="rounded-xl border p-4 text-sm text-muted-foreground">{t("courses.noLessons")}</p>
        ) : units.length === 1 && !units[0].title.trim() ? (
          renderLessons(units[0])
        ) : (
          units.map((unit, unitIndex) => {
            const completed = unit.lessons.filter((lesson) => lesson.isCompleted).length;
            const percent = unit.lessons.length ? Math.round(completed / unit.lessons.length * 100) : 0;
            return (
              <details key={unit.id} className="group rounded-xl border" open={unitIndex === activeUnitIndex}>
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl p-3 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{unit.title || t("courses.unitFallback", { number: unitIndex + 1 })}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t("courses.unitStats", { count: unit.lessons.length, percent })}
                    </span>
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="px-2 pb-3 sm:px-3">{renderLessons(unit)}</div>
              </details>
            );
          })
        )}
      </section>
      </section>
      <LearningPageSidebar side="right" />
    </main>
  );
}
