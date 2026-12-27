"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookOpenCheck } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

type Course = {
  id: string;
  slug: string;
  title: string;
  collectionCount: number;
  phraseCount: number;
  wordCount: number;
  thumbnailUrl: string | null;
  requiredReviewRounds: number;
  completedReviewRounds: number;
  isCompleted: boolean;
};

function chooseRandom<T,>(items: T[]): T | null {
  return items.length ? items[Math.floor(Math.random() * items.length)] : null;
}

export default function RecommendedCourseCard() {
  const { t } = useLanguage();
  const [recommended, setRecommended] = useState<Course | null>(null);
  const [tryNext, setTryNext] = useState<Course | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/courses?scope=public", { cache: "no-store" });
        const payload = await response.json().catch(() => null) as { courses?: Course[] } | null;
        if (!response.ok || !Array.isArray(payload?.courses)) return;
        const courses = payload.courses;
        if (!active) return;
        const unfinished = courses.filter((course) => !course.isCompleted);
        const selected = chooseRandom(unfinished.length ? unfinished : courses);
        setRecommended(selected);
        setTryNext(chooseRandom(courses.filter((course) => course.id !== selected?.id)) ?? selected);
      } catch (error) {
        console.error("[home] Could not load recommended courses.", error);
      }
    })();
    return () => { active = false; };
  }, []);

  if (!recommended) return null;

  const courseHref = (course: Course) => `/courses/${encodeURIComponent(course.slug)}`;
  const totalRounds = Math.max(1, recommended.requiredReviewRounds ?? 1);
  const completedRounds = Math.min(recommended.completedReviewRounds ?? 0, totalRounds);
  const currentRound = Math.min(completedRounds + 1, totalRounds);

  return (
    <>
      <section aria-labelledby="recommended-course-title" className="w-full max-w-3xl rounded-xl border border-border bg-card p-4 shadow-sm xl:max-w-none">
        <h2 id="recommended-course-title" className="text-base font-semibold">{t("courses.recommended")}</h2>
        <Link href={courseHref(recommended)} className="group mt-2 block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <div className="relative aspect-video overflow-hidden rounded-lg bg-muted">
            {recommended.thumbnailUrl && <Image src={recommended.thumbnailUrl} alt="" fill sizes="(min-width: 1280px) 268px, (min-width: 640px) 672px, 100vw" unoptimized className="object-cover" />}
          </div>
          <h3 className="mt-2 truncate text-sm font-semibold group-hover:text-primary" title={recommended.title}>{recommended.title}</h3>
        </Link>
        <p className="mt-2 text-xs text-muted-foreground">{t("courses.courseStats", { collections: recommended.collectionCount, phrases: recommended.phraseCount, words: recommended.wordCount })}</p>
        <div className="mt-2 flex min-w-0 items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
          <span className="grid size-7 shrink-0 place-items-center rounded bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
            <BookOpenCheck className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold">{t("courses.recommendedMix")}</span>
            <span className="block text-[11px] leading-4 text-muted-foreground">{t("courses.mixRoundProgress", { round: currentRound, total: totalRounds })}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1" role="img" aria-label={t("courses.mixRounds", { completed: completedRounds, total: totalRounds })}>
            {Array.from({ length: totalRounds }, (_, index) => (
              <span key={index} aria-hidden="true" className={`size-2 rounded-full border ${index < completedRounds ? "border-primary bg-primary" : "border-muted-foreground/50"}`} />
            ))}
          </span>
        </div>
        <Link href={courseHref(recommended)} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("courses.startCourse")}
        </Link>
      </section>
      {tryNext && (
        <Link href={courseHref(tryNext)} className="block w-full max-w-3xl rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:max-w-none">
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm">
            <span className="shrink-0 text-xs text-muted-foreground">{t("courses.tryNext")}</span>
            <span className="min-w-0 truncate font-medium">{tryNext.title}</span>
          </span>
        </Link>
      )}
    </>
  );
}
