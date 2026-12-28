"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import PhraseMixGame, { type MistakeMixConfig, type MistakeMixPhrase } from "@/components/game/PhraseMixGame";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import { useLanguage } from "@/context/LanguageContext";
import { getMistakeCounts, type MistakeCounts } from "@/lib/game/mistakes";

type Props = {
  initialPhrases: MistakeMixPhrase[];
  initialCounts: MistakeCounts;
};

export default function MistakesReview({ initialPhrases, initialCounts }: Props) {
  const { t } = useLanguage();
  const [phrases, setPhrases] = useState(initialPhrases);
  const [counts, setCounts] = useState(initialCounts);
  const [queueComplete, setQueueComplete] = useState(initialPhrases.length === 0);

  useEffect(() => {
    let active = true;
    void getMistakeCounts().then(({ data, error }) => {
      if (active && !error && data) setCounts(data);
    });
    return () => { active = false; };
  }, []);

  const handleResolved = (phraseId: string) => {
    setPhrases((current) => current.filter((phrase) => phrase.id !== phraseId));
  };

  const config = useMemo<MistakeMixConfig>(() => ({
    title: t("mistakes.title"),
    phrases,
    onCountsChange: (next) => setCounts((current) => ({
      total_count: next.total_count,
      due_count: next.due_count,
      resolved_mistakes_count: next.resolved_mistakes_count || current.resolved_mistakes_count,
    })),
    onResolved: handleResolved,
    onQueueComplete: () => setQueueComplete(true),
  }), [phrases, t]);

  if (queueComplete || phrases.length === 0) {
    return (
      <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
        <LearningPageSidebar side="left" />
        <section className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1">
          <header>
            <h1 className="text-xl font-bold sm:text-2xl">{t("mistakes.title")}</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("mistakes.description")}</p>
          </header>
          <div className="rounded-xl border p-6 text-center">
            <p className="text-lg font-semibold">🎉 {t("mistakes.completedTitle")}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("mistakes.completedDescription", {
                total: counts.total_count,
                resolved: counts.resolved_mistakes_count,
              })}
            </p>
            <Link href="/" className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
              {t("mistakes.backHome")}
            </Link>
          </div>
        </section>
        <LearningPageSidebar side="right" />
      </main>
    );
  }

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <div className="w-full min-w-0 max-w-3xl xl:col-start-2 xl:row-start-1 xl:justify-self-center">
        <PhraseMixGame key={phrases.map((phrase) => phrase.id).join("|")} mistakeMix={config} />
      </div>
      <LearningPageSidebar side="right" />
    </main>
  );
}
