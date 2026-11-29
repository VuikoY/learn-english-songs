"use client";

import Link from "next/link";
import { ArrowUpRight, Flame } from "lucide-react";
import { useAuthState } from "@/context/AuthContext";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTrainingStats } from "@/context/TrainingStatsContext";

export default function TrainingStatsBar() {
  const { userId } = useAuthState();
  const { wordsToday, increaseId } = useDailyWordCounter();
  const { currentStreak, dailyBest, allTimeBest, recordFlash } = useTrainingStats();
  const { t, uiLanguage } = useLanguage();
  const todayLabel = uiLanguage === "uk" ? "Сьогодні" : uiLanguage === "en" ? "Today" : t("game.phraseMix.wordsToday");
  const detailsTitle = uiLanguage === "uk" ? "Переглянути детальну статистику"
    : uiLanguage === "en" ? "View detailed statistics"
      : uiLanguage === "ru" ? "Посмотреть подробную статистику"
        : uiLanguage === "pl" ? "Zobacz szczegółowe statystyki"
          : "Ver estadísticas detalladas";
  const formattedWordsToday = wordsToday === null ? "—" : new Intl.NumberFormat(uiLanguage).format(wordsToday);

  return (
    <div className="grid w-full grid-cols-4 gap-1 rounded-xl border border-neutral-800 bg-neutral-900/80 p-2.5 text-center text-[10px] text-neutral-100 sm:gap-3 sm:px-4 sm:text-sm">
      <Link
        href={userId ? "/learning-stats" : "/auth"}
        title={detailsTitle}
        aria-label={`${detailsTitle}: ${formattedWordsToday}`}
        className="min-w-0 cursor-pointer rounded-lg transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      >
        <p className="flex items-center justify-center gap-0.5 truncate text-neutral-300 sm:gap-1">
          <Flame key={increaseId} aria-hidden="true" className={`size-4 shrink-0 fill-yellow-400 text-yellow-500${increaseId ? " daily-counter-flash" : ""}`} />
          {todayLabel}
          <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
        </p>
        <p className="font-semibold tabular-nums" aria-live="polite">{formattedWordsToday}</p>
      </Link>
      <Stat label={t("game.phraseMix.currentStreak")} value={currentStreak} />
      <Stat label={t("game.phraseMix.dailyBest")} value={dailyBest} highlight={recordFlash} />
      <Stat label={t("game.phraseMix.allTimeBest")} value={allTimeBest} highlight={recordFlash} />
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`min-w-0 ${highlight ? "animate-pulse text-amber-300" : ""}`}>
      <p className="truncate text-neutral-300">{label}</p>
      <p className="font-semibold tabular-nums">{value}</p>
    </div>
  );
}
