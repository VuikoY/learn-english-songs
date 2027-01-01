"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuthState } from "@/context/AuthContext";
import { useDailyWordCounter } from "@/context/DailyWordCounterContext";
import { useLanguage } from "@/context/LanguageContext";
import { getMistakeCounts, type MistakeCounts } from "@/lib/game/mistakes";
import { getUnknownWordCounts, type UnknownWordCounts } from "@/lib/game/unknownWords";
import { useMistakeTracking } from "@/context/MistakeTrackingContext";

type Plan = {
  config: { daily_words_goal: number; mistakes_enabled: boolean; media_enabled: boolean; collection_enabled: boolean; sprint_enabled: boolean; include_unknown_words: boolean };
  today: { date: string; media_done: boolean; collection_done: boolean; sprint_done: boolean };
};
const fallback: Plan = { config: { daily_words_goal: 300, mistakes_enabled: true, media_enabled: true, collection_enabled: true, sprint_enabled: true, include_unknown_words: false }, today: { date: "", media_done: false, collection_done: false, sprint_done: false } };

export default function DailyPlanCard({ compact = false, onClose }: { compact?: boolean; onClose?: () => void }) {
  const { t, sourceLanguage } = useLanguage();
  const router = useRouter();
  const { userId } = useAuthState();
  const { wordsToday } = useDailyWordCounter();
  const { setMistakesEnabled } = useMistakeTracking();
  const [plan, setPlan] = useState(fallback);
  const [loadedPlanUserId, setLoadedPlanUserId] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [sprintTarget, setSprintTarget] = useState(0);
  const [mistakeCounts, setMistakeCounts] = useState<MistakeCounts | null>(null);
  const [unknownWordCounts, setUnknownWordCounts] = useState<UnknownWordCounts | null>(null);

  useEffect(() => {
    const syncSprintTarget = (event?: Event) => {
      const eventTarget = (event as CustomEvent<number> | undefined)?.detail;
      if (typeof eventTarget === "number") {
        setSprintTarget(eventTarget);
        return;
      }
      try { setSprintTarget(Number(localStorage.getItem("lingo-clips:phrase-mix-sprint-target:v2")) || 0); } catch {}
    };
    syncSprintTarget();
    window.addEventListener("phrase-mix-sprint-target", syncSprintTarget);
    window.addEventListener("storage", syncSprintTarget);
    return () => {
      window.removeEventListener("phrase-mix-sprint-target", syncSprintTarget);
      window.removeEventListener("storage", syncSprintTarget);
    };
  }, []);

  useEffect(() => {
    const markSprintDone = () => setPlan((current) => ({
      ...current,
      today: { ...current.today, sprint_done: true },
    }));
    window.addEventListener("learning-sprint-completed", markSprintDone);
    return () => window.removeEventListener("learning-sprint-completed", markSprintDone);
  }, []);

  useEffect(() => {
    if (!userId) {
      queueMicrotask(() => {
        setMistakeCounts(null);
        setUnknownWordCounts(null);
      });
      return;
    }
    let active = true;
    let matchedReviewDates: string[] = [];
    const updateDueCount = () => {
      const now = Date.now();
      const dueCount = matchedReviewDates.filter((nextReviewAt) => new Date(nextReviewAt).getTime() <= now).length;
      setMistakeCounts((current) => current ? { ...current, due_count: dueCount } : current);
    };
    const loadMatchingRows = async () => {
      try {
        const matchesResponse = await fetch("/api/my-mistakes/transcript-matches", { cache: "no-store" });
        if (!matchesResponse.ok) {
          throw new Error(`TRANSCRIPT_MATCHES_LOOKUP_FAILED_${matchesResponse.status}`);
        }

        const payload: unknown = await matchesResponse.json();
        if (typeof payload !== "object" || payload === null || !("rows" in payload) || !Array.isArray(payload.rows)) {
          throw new Error("INVALID_TRANSCRIPT_MATCHES_RESPONSE");
        }
        matchedReviewDates = payload.rows.flatMap((row): string[] => {
          if (
            typeof row !== "object" ||
            row === null ||
            !("transcriptStatus" in row) ||
            row.transcriptStatus !== "matched" ||
            !("next_review_at" in row) ||
            typeof row.next_review_at !== "string"
          ) {
            return [];
          }
          return [row.next_review_at];
        });
        if (active) updateDueCount();
      } catch (reason: unknown) {
        if (active) {
          console.error("[daily-plan] Could not load matching mistake rows.", {
            code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
          });
        }
      }
    };
    const loadCounts = async () => {
      const { data, error } = await getMistakeCounts(sourceLanguage);
      if (error) {
        console.error("[daily-plan] Could not load mistake counts.", { code: error.message });
        return;
      }
      if (!active || !data) return;
      setMistakeCounts(data);
      await loadMatchingRows();
      updateDueCount();
    };
    const loadUnknownCounts = async () => {
      const { data, error } = await getUnknownWordCounts();
      if (error) {
        console.error("[daily-plan] Could not load unknown word counts.", { code: error.message });
        return;
      }
      if (active && data) setUnknownWordCounts(data);
    };
    void loadCounts();
    void loadUnknownCounts();
    const intervalId = window.setInterval(updateDueCount, 60_000);
    window.addEventListener("focus", updateDueCount);
    document.addEventListener("visibilitychange", updateDueCount);
    const handleCountsChanged = (event: Event) => {
      const detail = (event as CustomEvent<Partial<MistakeCounts>>).detail;
      if (!detail) return;
      setMistakeCounts((current) => ({
        total_count: detail.total_count ?? current?.total_count ?? 0,
        due_count: current?.due_count ?? 0,
        resolved_mistakes_count: detail.resolved_mistakes_count ?? current?.resolved_mistakes_count ?? 0,
      }));
      void loadMatchingRows();
    };
    window.addEventListener("lingomix-mistake-counts-changed", handleCountsChanged);
    const handleUnknownCountsChanged = (event: Event) => {
      const detail = (event as CustomEvent<Partial<UnknownWordCounts> & { delta_total_count?: number }>).detail;
      if (!detail) return;
      setUnknownWordCounts((current) => ({
        total_count: detail.delta_total_count
          ? (current?.total_count ?? 0) + detail.delta_total_count
          : detail.total_count ?? current?.total_count ?? 0,
        due_count: detail.due_count ?? current?.due_count ?? 0,
        resolved_unknown_words_count: detail.resolved_unknown_words_count ?? current?.resolved_unknown_words_count ?? 0,
      }));
    };
    window.addEventListener("lingomix-unknown-word-counts-changed", handleUnknownCountsChanged);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", updateDueCount);
      document.removeEventListener("visibilitychange", updateDueCount);
      window.removeEventListener("lingomix-mistake-counts-changed", handleCountsChanged);
      window.removeEventListener("lingomix-unknown-word-counts-changed", handleUnknownCountsChanged);
    };
  }, [sourceLanguage, userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void fetch("/api/learning-plan", { cache: "no-store" })
      .then((response) => response.json())
      .then((value: { plan?: Plan }) => {
        if (active && value.plan) setPlan(value.plan);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadedPlanUserId(userId); });
    return () => { active = false; };
  }, [userId]);

  async function save(next: Plan) {
    setPlan(next);
    await fetch("/api/learning-plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: next.config }) });
  }

  const goal = plan.config.daily_words_goal;
  const estimatedMinutes = goal === 100 ? 5 : goal === 700 ? 40 : 15;
  const wordsGoalDone = wordsToday !== null && wordsToday >= goal;
  const options = ["mistakes", "media", "collection", "sprint"] as const;
  const optionKeys = { mistakes: "dailyPlan.mistakes", media: "dailyPlan.media", collection: "dailyPlan.collection", sprint: "dailyPlan.sprint" } as const;

  if (userId && loadedPlanUserId !== userId) {
    return <div aria-hidden="true" className={`grid w-full gap-3 ${compact ? "max-w-md" : "xl:max-w-none"}`}>
      <div className="h-28 animate-pulse rounded-xl border border-border bg-card" />
      <div className="h-32 animate-pulse rounded-xl border border-border bg-card" />
    </div>;
  }

  return <div className={`grid w-full gap-3 ${compact ? "max-w-md" : "xl:max-w-none"}`}>
    <section className="w-full rounded-xl border border-border bg-card p-4 shadow-sm">
      <h2 className="text-base font-semibold">🎯 {t("dailyPlan.title")}</h2>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("dailyPlan.description")}</p>
      {userId ? <>
        <button type="button" onClick={() => setSettings((open) => !open)} className="mt-3 flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Settings2 className="size-4" aria-hidden="true" />{t("dailyPlan.configure")}
        </button>
        {settings && <div className="mt-3 space-y-2 rounded-lg border border-border bg-muted/30 p-3">
          <label className="flex items-center justify-between gap-3 text-sm">{t("dailyPlan.goal")}<select className="rounded border border-border bg-background px-2 py-1" value={goal} onChange={(event) => void save({ ...plan, config: { ...plan.config, daily_words_goal: Number(event.target.value) } })}>{([100, 300, 700] as const).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          {options.map((key) => {
            const property = `${key}_enabled` as keyof Plan["config"];
            return <div key={key}>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(plan.config[property])} onChange={(event) => {
                const enabled = event.target.checked;
                void save({ ...plan, config: { ...plan.config, [property]: enabled } });
                if (key === "mistakes") setMistakesEnabled(enabled);
                if (key === "sprint" && enabled && sprintTarget === 0) {
                  const target = 100;
                  setSprintTarget(target);
                  try { localStorage.setItem("lingo-clips:phrase-mix-sprint-target:v2", String(target)); } catch {}
                  window.dispatchEvent(new CustomEvent("phrase-mix-sprint-target", { detail: target }));
                  onClose?.();
                  router.push(`/?sprint=${target}`);
                }
              }} />{t(optionKeys[key])}</label>
              {key === "media" && <p className="ml-6 mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("dailyPlan.mediaNote")}</p>}
              {key === "collection" && <p className="ml-6 mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("dailyPlan.collectionNote")}</p>}
              {key === "mistakes" && <p className="ml-6 mt-0.5 text-xs leading-relaxed text-muted-foreground">{t("dailyPlan.mistakesExplanation")}</p>}
            </div>;
          })}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={plan.config.include_unknown_words} onChange={(event) => {
            void save({ ...plan, config: { ...plan.config, include_unknown_words: event.target.checked } });
          }} />{t("dailyPlan.unknownWords")}</label>
        </div>}
      </> : null}
    </section>

    <section aria-label={t("dailyPlan.title")} className="w-full rounded-xl border border-border bg-card p-3 shadow-sm">
      <h3 className="mb-2 text-xs text-muted-foreground">{t("dailyPlan.todayGoal")}</h3>
      {userId ? <ul className="space-y-2">
        <li className="flex items-center gap-2 text-sm"><StatusMark done={wordsGoalDone} /><span>{t("dailyPlan.words")}</span><span className="ml-auto text-right text-xs leading-4 text-muted-foreground">{goal} {t("dailyPlan.wordsUnit")} · {t("dailyPlan.estimatedTime", { minutes: estimatedMinutes })}</span></li>
        {plan.config.media_enabled && <li><Link onClick={onClose} href="/media" className="flex items-center gap-2 text-sm hover:text-primary"><StatusMark done={plan.today.media_done} />{t("dailyPlan.media")}</Link></li>}
        {plan.config.collection_enabled && <li><Link onClick={onClose} href="/collections" className="flex items-center gap-2 text-sm hover:text-primary"><StatusMark done={plan.today.collection_done} />{t("dailyPlan.collection")}</Link></li>}
        {plan.config.sprint_enabled && <li className="flex items-center gap-2 text-sm"><StatusMark done={plan.today.sprint_done} /><label htmlFor="daily-plan-sprint" className="shrink-0">{t("dailyPlan.sprint")}</label><select id="daily-plan-sprint" aria-label={t("game.phraseMix.sprint.label")} value={sprintTarget} onChange={(event) => { const target = Number(event.target.value); setSprintTarget(target); try { if (target === 0) localStorage.removeItem("lingo-clips:phrase-mix-sprint-target:v2"); else localStorage.setItem("lingo-clips:phrase-mix-sprint-target:v2", String(target)); } catch {} window.dispatchEvent(new CustomEvent("phrase-mix-sprint-target", { detail: target })); onClose?.(); router.push(`/?sprint=${target}`); }} className="ml-auto h-8 rounded-md border border-input bg-background px-2 text-xs"><option value={0}>{t("game.phraseMix.sprint.none")}</option><option value={100}>{t("game.phraseMix.sprint.words100")}</option><option value={200}>{t("game.phraseMix.sprint.words200")}</option><option value={500}>{t("game.phraseMix.sprint.words500")}</option><option value={1000}>{t("game.phraseMix.sprint.words1000")}</option></select></li>}
        {plan.config.mistakes_enabled && <li>
          <Link onClick={onClose} href="/mistakes" className="flex min-w-0 items-start gap-2 text-sm hover:text-primary">
            <StatusMark className="mt-1.5" done={Boolean(mistakeCounts && mistakeCounts.due_count === 0)} />
            <div className="min-w-0 flex-1">
              <span className="block">{t("dailyPlan.mistakes")}</span>
              <dl className="mt-1 space-y-0.5 text-right text-[11px] leading-4 text-muted-foreground">
                <div><dt className="inline">{t("mistakes.statsDue")}</dt><dd className="inline tabular-nums"> {mistakeCounts?.due_count ?? 0}</dd></div>
                <div><dt className="inline">{t("mistakes.statsActive")}</dt><dd className="inline tabular-nums"> {mistakeCounts?.total_count ?? 0}</dd></div>
                <div><dt className="inline">{t("mistakes.statsResolved")}</dt><dd className="inline tabular-nums"> {mistakeCounts?.resolved_mistakes_count ?? 0}</dd></div>
              </dl>
            </div>
          </Link>
        </li>}
        {plan.config.include_unknown_words && <li>
          <Link onClick={onClose} href="/unknown-words" className="flex min-w-0 items-start gap-2 text-sm hover:text-primary">
            <StatusMark className="mt-1.5" done={unknownWordCounts?.due_count === 0} />
            <div className="min-w-0 flex-1">
              <span className="block">{t("dailyPlan.unknownWords")}</span>
              <dl className="mt-1 space-y-0.5 text-right text-[11px] leading-4 text-muted-foreground">
                <div><dt className="inline">{t("mistakes.statsDue")}</dt><dd className="inline tabular-nums"> {unknownWordCounts?.due_count ?? 0}</dd></div>
                <div><dt className="inline">{t("mistakes.statsActive")}</dt><dd className="inline tabular-nums"> {unknownWordCounts?.total_count ?? 0}</dd></div>
                <div><dt className="inline">{t("mistakes.statsResolved")}</dt><dd className="inline tabular-nums"> {unknownWordCounts?.resolved_unknown_words_count ?? 0}</dd></div>
              </dl>
            </div>
          </Link>
        </li>}
      </ul> : <div className="relative min-h-28 overflow-hidden rounded-md">
        <ul aria-hidden="true" className="space-y-2 p-1 opacity-40 blur-[2px]">
          {["dailyPlan.words", "dailyPlan.media", "dailyPlan.collection", "dailyPlan.sprint"].map((key) => <li key={key} className="flex items-center gap-2 text-sm"><StatusMark done={false} />{t(key as "dailyPlan.words" | "dailyPlan.media" | "dailyPlan.collection" | "dailyPlan.sprint")}</li>)}
        </ul>
        <div className="absolute inset-0 flex flex-col items-center justify-center rounded-md bg-card/75 px-3 text-center backdrop-blur-[1px]">
          <span aria-hidden="true" className="text-lg">🔒</span>
          <p className="mt-1 text-xs font-medium">{t("dailyPlan.unlock")}</p>
          <Link href="/auth" className="mt-2 inline-flex min-h-8 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90">{t("dailyPlan.login")}</Link>
        </div>
      </div>}
    </section>
  </div>;
}

function StatusMark({ done, className = "" }: { done: boolean; className?: string }) {
  return done
    ? <span aria-hidden="true" className="text-emerald-600 dark:text-emerald-400">✓</span>
    : <span aria-hidden="true" className={`ml-0.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/60 ${className}`} />;
}

