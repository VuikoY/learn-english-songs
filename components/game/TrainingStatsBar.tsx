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
  const todayLabel = compact ? t("game.phraseMix.compactToday") : t("game.phraseMix.wordsToday");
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
        ? "flex size-9 shrink-0 flex-col items-center justify-center rounded border border-neutral-800 bg-neutral-900 text-neutral-100 transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 md:hidden"
        : "min-w-0 cursor-pointer rounded-lg transition-colors duration-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"}
    >
      {compact ? (
        <>
          <p className="max-w-full truncate text-[7px] leading-tight text-neutral-300">{todayLabel}</p>
          <p className="mt-0.5 flex items-center justify-center" aria-live="polite">
            <span className="text-[8px] font-semibold tabular-nums">{formattedWordsToday}</span>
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

export function CompactStreakBadge() {
  const { currentStreak } = useTrainingStats();
  const { t } = useLanguage();

  return (
    <div
      className="flex size-9 shrink-0 flex-col items-center justify-center rounded border border-neutral-800 bg-neutral-900 px-0.5 text-center text-neutral-100"
      title={`${t("game.phraseMix.currentStreak")}: ${currentStreak}`}
      aria-label={`${t("game.phraseMix.currentStreak")}: ${currentStreak}`}
    >
      <span className="max-w-full truncate text-[7px] font-medium leading-tight text-neutral-300">{t("game.phraseMix.compactStreak")}</span>
      <span className="text-[8px] font-semibold tabular-nums">{currentStreak}</span>
    </div>
  );
}

export default function TrainingStatsBar({ hideToday = false }: { hideToday?: boolean }) {
  const { currentStreak, dailyBest, allTimeBest, recordFlash } = useTrainingStats();
  const { t } = useLanguage();

  return (
    <div className={`grid w-full ${hideToday ? "grid-cols-3" : "grid-cols-4"} gap-0.5 rounded-xl border border-neutral-800 bg-neutral-900/80 px-1.5 py-1.5 text-center text-[10px] leading-tight text-neutral-100 sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm`}>
      {!hideToday && <TodayWordsLink />}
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
