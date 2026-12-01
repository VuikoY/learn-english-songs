"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

type Course = {
  id: string;
  slug: string;
  title: string;
  description: string;
  languagePair: string;
  unitCount: number;
  collectionCount: number;
  phraseCount: number;
  progressPercent: number;
  isCompleted: boolean;
};

export default function CoursesPage() {
  const { t } = useLanguage();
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
        if (active) setCourses(payload.courses);
      } catch (loadError) {
        console.error("[courses] Could not load public courses.", loadError);
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 overflow-x-hidden px-3 py-5 sm:px-4">
      <header className="space-y-1">
        <h1 className="text-xl font-bold sm:text-2xl">{t("courses.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("courses.subtitle")}</p>
      </header>
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{t("courses.loading")}</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">{t("courses.loadError")}</p>
      ) : courses.length === 0 ? (
        <p className="rounded-xl border p-5 text-sm text-muted-foreground">{t("courses.empty")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <Link
              key={course.id}
              href={`/courses/${encodeURIComponent(course.slug)}`}
              className="group flex min-w-0 flex-col rounded-xl border p-4 transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 flex-1 truncate font-semibold">{course.title}</h2>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${course.isCompleted ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-primary/10 text-primary"}`}>
                  {course.isCompleted ? t("courses.completedBadge") : t("courses.inProgress")}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 min-h-10 text-sm text-muted-foreground">
                {course.description || t("courses.subtitle")}
              </p>
              <p className="mt-3 truncate text-xs text-muted-foreground">
                {t("courses.catalogStats", { units: course.unitCount, collections: course.collectionCount })}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t("courses.progress", { percent: course.progressPercent })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={course.progressPercent}>
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${course.progressPercent}%` }} />
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="truncate">{course.languagePair} · {course.progressPercent}%</span>
                <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
