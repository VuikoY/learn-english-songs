"use client";

import Link from "next/link";
import { ArrowUpRight, Flame, Medal, Trophy } from "lucide-react";
import { useAuthState } from "@/context/AuthContext";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTrainingStats } from "@/context/TrainingStatsContext";

type TodayWordsLinkProps = {
  compact?: boolean;
};

export function TodayWordsLink({ compact = false }: TodayWordsLinkProps) {
  const { userId } = useAuthState();
  const { wordsToday, increaseId } = useDailyWordCounter();
  const { t, uiLanguage } = useLanguage();
  const todayLabel = uiLanguage === "uk" ? "Сьогодні" : uiLanguage === "en" ? "Today" : t("game.phraseMix.wordsToday");
  const detailsTitle = uiLanguage === "uk" ? "Переглянути детальну статистику"
    : uiLanguage === "en" ? "View detailed statistics"
      : uiLanguage === "ru" ? "Посмотреть подробную статистику"
        : uiLanguage === "pl" ? "Zobacz szczegółowe statystyki"
          : "Ver estadísticas detalladas";
  const formattedWordsToday = wordsToday === null ? "—" : new Intl.NumberFormat(uiLanguage).format(wordsToday);
  const flameClassName = `size-3 shrink-0 fill-yellow-400 text-yellow-500 sm:size-4${increaseId ? " daily-counter-flash" : ""}`;

  return (
    <Link
      href={userId ? "/learning-stats" : "/auth"}
      title={`${detailsTitle}: ${formattedWordsToday}`}
      aria-label={`${detailsTitle}: ${formattedWordsToday}`}
      className={compact
        ? "max-md:order-2 max-md:flex max-md:min-w-0 max-md:flex-col max-md:items-center max-md:justify-center max-md:rounded-lg max-md:transition-colors max-md:hover:bg-white/10 max-md:focus-visible:outline-none max-md:focus-visible:ring-2 max-md:focus-visible:ring-orange-400 md:hidden"
        : "min-w-0 cursor-pointer rounded-lg transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"}
    >
      {compact ? (
        <>
          <p className="max-md:truncate max-md:text-[10px] max-md:leading-tight max-md:text-neutral-300">{todayLabel}</p>
          <p className="max-md:flex max-md:items-center max-md:justify-center max-md:gap-1" aria-live="polite">
            <Flame key={increaseId} aria-hidden="true" className={`size-3 shrink-0 fill-yellow-400 text-yellow-500${increaseId ? " daily-counter-flash" : ""}`} />
            <span className="text-[10px] font-semibold tabular-nums">{formattedWordsToday}</span>
          </p>
        </>
      ) : (
        <>
          <p className="hidden items-center justify-center gap-0.5 truncate text-neutral-300 sm:flex sm:gap-1">
            <Flame key={increaseId} aria-hidden="true" className={flameClassName} />
            {todayLabel}
            <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
          </p>
          <p className="truncate text-neutral-300 sm:hidden">{todayLabel}</p>
          <p className="flex items-center justify-center gap-1 sm:hidden" aria-label={`${todayLabel}: ${formattedWordsToday}`} title={`${todayLabel}: ${formattedWordsToday}`} aria-live="polite">
            <Flame key={increaseId} aria-hidden="true" className={`size-3 shrink-0 fill-yellow-400 text-yellow-500${increaseId ? " daily-counter-flash" : ""}`} />
            <span className="font-semibold tabular-nums">{formattedWordsToday}</span>
          </p>
          <p className="hidden font-semibold tabular-nums sm:block" aria-live="polite">{formattedWordsToday}</p>
        </>
      )}
    </Link>
  );
}

export default function TrainingStatsBar() {
  const { currentStreak, dailyBest, allTimeBest, recordFlash } = useTrainingStats();
  const { t } = useLanguage();

  return (
    <div className="grid w-full grid-cols-4 gap-0.5 rounded-xl border border-neutral-800 bg-neutral-900/80 px-1.5 py-1.5 text-center text-[10px] leading-tight text-neutral-100 sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm">
      <TodayWordsLink />
      <Stat label={t("game.phraseMix.currentStreak")} value={currentStreak} icon={<Flame aria-hidden="true" className="size-3 sm:hidden" />} />
      <Stat label={t("game.phraseMix.dailyBest")} value={dailyBest} icon={<Trophy aria-hidden="true" className="size-3 sm:hidden" />} highlight={recordFlash} />
      <Stat label={t("game.phraseMix.allTimeBest")} value={allTimeBest} icon={<Medal aria-hidden="true" className="size-3 sm:hidden" />} highlight={recordFlash} />
    </div>
  );
}

function Stat({ label, value, icon, highlight = false }: { label: string; value: number; icon: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col items-center justify-center sm:block ${highlight ? "animate-pulse text-amber-300" : ""}`} title={label} aria-label={`${label}: ${value}`}>
      <p className="truncate text-neutral-300 sm:text-sm">{label}</p>
      <p className="flex items-center justify-center gap-1 font-semibold tabular-nums">{icon}<span>{value}</span></p>
    </div>
  );
}
