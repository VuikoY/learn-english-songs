"use client";
import { useState } from "react";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useLanguage } from "@/context/LanguageContext";
import DailyPlanCard from "@/components/DailyPlanCard";
export default function DailyPlanLauncher({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false); const { wordsToday } = useDailyWordCounter(); const { t } = useLanguage();
  return <><button type="button" onClick={() => setOpen(true)} className={`mb-2 inline-flex min-h-9 w-full items-center justify-center rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-muted xl:hidden ${className}`}>{t("dailyPlan.pill", { count: wordsToday ?? 0 })}</button>{open && <div role="presentation" onClick={() => setOpen(false)} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-3 sm:items-center"><div role="dialog" aria-modal="true" aria-label={t("dailyPlan.title")} onClick={(e) => e.stopPropagation()} className="w-full max-w-md"><DailyPlanCard compact onClose={() => setOpen(false)} /></div></div>}</>;
}
