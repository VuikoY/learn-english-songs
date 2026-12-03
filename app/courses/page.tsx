"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Loader2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { calculateCourseProgress } from "@/lib/courses/courseProgress";

type Course = {
  id: string;
  slug: string;
  title: string;
  description: string;
  languagePair: string;
  unitCount: number;
  collectionCount: number;
  phraseCount: number;
  completedPhraseCount: number;
  thumbnailUrl: string | null;
  progressPercent: number;
  requiredReviewRounds: number;
  completedReviewRounds: number;
  allCollectionsCompleted: boolean;
  mixPosition: number;
  isCompleted: boolean;
  units: {
    lessons: {
      collectionId: string;
      collectionTitle: string;
      customTitle: string | null;
      isCompleted: boolean;
    }[];
  }[];
};

function getPreviewCollections(course: Course) {
  const uniqueCollections = new Map<string, Course["units"][number]["lessons"][number]>();
  for (const unit of course.units ?? []) {
    for (const lesson of unit.lessons ?? []) {
      if (!uniqueCollections.has(lesson.collectionId)) {
        uniqueCollections.set(lesson.collectionId, lesson);
      }
    }
  }
  return [...uniqueCollections.values()].slice(0, 3);
}

export default function CoursesPage() {
  const { t, sourceLanguage } = useLanguage();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/courses?scope=public", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { courses?: Course[] } | null;
        if (!response.ok || !Array.isArray(payload?.courses)) throw new Error("COURSES_FAILED");
        if (active) {
          setCourses(payload.courses.map((course) => {
            const currentReviewPhrase = course.mixPosition ?? 0;
            return {
              ...course,
              progressPercent: calculateCourseProgress({
                phraseCount: course.phraseCount,
                completedPhraseCount: course.completedPhraseCount ?? 0,
                requiredReviewRounds: course.requiredReviewRounds,
                completedReviewRounds: course.completedReviewRounds,
                currentReviewPhrase,
              }),
            };
          }));
        }
      } catch (loadError) {
        console.error("[courses] Could not load public courses.", loadError);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const filteredCourses = courses.filter((course) => {
    const targetLanguage = String(course.languagePair ?? "").split(":")[0]?.trim().toLowerCase();
    return targetLanguage === sourceLanguage;
  });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 overflow-x-hidden px-3 py-5 sm:px-4">
      <header className="space-y-1">
        <h1 className="text-xl font-bold sm:text-2xl">{t("courses.title")}</h1>
        <p className="hidden text-sm text-muted-foreground sm:block">{t("courses.subtitle")}</p>
      </header>
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("courses.loading")}</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">{t("courses.loadError")}</p>
      ) : filteredCourses.length === 0 ? (
        <p className="rounded-xl border p-5 text-sm text-muted-foreground">{t("courses.empty")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCourses.map((course) => (
            (() => {
              const previewCollections = getPreviewCollections(course);
              const remainingCount = Math.max(0, course.collectionCount - 3);
              return (
                <Link
                  key={course.id}
                  href={`/courses/${encodeURIComponent(course.slug)}`}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="relative aspect-video overflow-hidden bg-muted">
                    {course.thumbnailUrl ? (
                      <Image
                        src={course.thumbnailUrl}
                        alt=""
                        width={640}
                        height={360}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full" />
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-3 px-4 pt-3">
                    <h2 className="min-w-0 flex-1 truncate font-semibold" title={course.title}>{course.title}</h2>
                  </div>
                  <ul className="mt-2 min-h-14 space-y-1 px-4">
                    {previewCollections.map((lesson, index) => {
                      const title = lesson.collectionTitle.trim() || lesson.customTitle?.trim();
                      return (
                        <li key={lesson.collectionId} className="flex min-w-0 items-center gap-2 text-sm">
                          <span className={`w-4 h-4 text-[10px] rounded-full flex items-center justify-center shrink-0 ${lesson.isCompleted ? "bg-emerald-600 text-white" : "border border-muted-foreground/40 text-muted-foreground"}`}>
                            {lesson.isCompleted ? "✓" : index + 1}
                          </span>
                          <span className="min-w-0 truncate text-muted-foreground" title={title || undefined}>
                            {title || t("courses.lessonFallback", { number: index + 1 })}
                          </span>
                        </li>
                      );
                    })}
                    {remainingCount > 0 && (
                      <li className="pl-6 text-xs text-muted-foreground">
                        {t("courses.moreCollections", { count: remainingCount })}
                      </li>
                    )}
                  </ul>
                  <div className="mt-auto flex items-center gap-3 px-4 pb-4 pt-3">
                    <div
                      className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label={t("courses.progress", { percent: course.progressPercent })}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={course.progressPercent}
                    >
                      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${course.progressPercent}%` }} />
                    </div>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{course.progressPercent}%</span>
                    {course.isCompleted && (
                      <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{t("courses.completedBadge")}</span>
                    )}
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </Link>
              );
            })()
          ))}
        </div>
      )}
    </main>
  );
}
