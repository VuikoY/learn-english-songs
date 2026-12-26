"use client";

import { useEffect, useState } from "react";
import { Crown, Loader2 } from "lucide-react";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = { collectionId: string; compact?: boolean; completionOnly?: boolean };
type Progress = { isCompleted: boolean; difficulty: string | null; averageAccuracy: number | null } | null;
const DIFFICULTY_ORDER: Record<string, number> = { Easy: 1, Medium: 2, Hard: 3 };

export default function CollectionProgressBadge({ collectionId, compact = false, completionOnly = false }: Props) {
  const { userId } = useAuthState();
  const { t } = useLanguage();
  const [progress, setProgress] = useState<Progress>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [loadFailedUserId, setLoadFailedUserId] = useState<string | null>(null);
  const [updateFailed, setUpdateFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const db = getSupabaseBrowserClient();
    if (!db) {
      void Promise.resolve().then(() => {
        if (!active) return;
        setLoadFailedUserId(userId);
        setLoadedUserId(userId);
      });
      return () => { active = false; };
    }
    const load = async () => {
      const completionQuery = db.from("user_collection_completion")
        .select("is_completed")
        .eq("user_id", userId)
        .eq("collection_id", collectionId)
        .maybeSingle();
      const [progressResult, completionResult] = completionOnly
        ? [null, await completionQuery]
        : await Promise.all([
          db.from("user_collection_progress")
            .select("difficulty,accuracy,is_completed")
            .eq("user_id", userId)
            .eq("collection_id", collectionId),
          completionQuery,
        ]);
      if (!active) return;
      if ((!completionOnly && progressResult?.error) || completionResult.error) {
        console.error("[collection-progress] Could not load collection completion.", progressResult?.error?.code ?? completionResult.error?.code);
        setLoadFailedUserId(userId);
        setLoadedUserId(userId);
        return;
      }
      const rows = progressResult?.data ?? [];
      const best = [...rows].filter((row) => row.is_completed).sort((a, b) =>
        (DIFFICULTY_ORDER[b.difficulty] ?? 0) - (DIFFICULTY_ORDER[a.difficulty] ?? 0),
      )[0];
      const isCompleted = completionResult.data?.is_completed ?? Boolean(best);
      setProgress(rows.length || isCompleted ? {
        isCompleted,
        difficulty: isCompleted ? best?.difficulty ?? null : null,
        averageAccuracy: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.accuracy, 0) / rows.length) : null,
      } : null);
      setLoadFailedUserId(null);
      setLoadedUserId(userId);
    };
    void load();
    const onSaved = (event: Event) => {
      if ((event as CustomEvent<{ collectionId?: string }>).detail?.collectionId === collectionId) void load();
    };
    window.addEventListener("collection-progress-saved", onSaved);
    window.addEventListener("collection-completion-changed", onSaved);
    return () => {
      active = false;
      window.removeEventListener("collection-progress-saved", onSaved);
      window.removeEventListener("collection-completion-changed", onSaved);
    };
  }, [collectionId, completionOnly, userId]);

  const statusLoaded = loadedUserId === userId;
  const loadFailed = loadFailedUserId === userId;
  const currentProgress = statusLoaded ? progress : null;

  async function toggleCompletion() {
    if (!userId || saving || !statusLoaded || loadFailed) return;
    const wasCompleted = currentProgress?.isCompleted === true;
    const previousProgress = currentProgress;
    const completed = !wasCompleted;
    setProgress(completed ? {
      isCompleted: true,
      difficulty: previousProgress?.difficulty ?? null,
      averageAccuracy: previousProgress?.averageAccuracy ?? null,
    } : null);
    setSaving(true);
    setUpdateFailed(false);
    try {
      const response = await fetch("/api/word-collections/completion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectionId, completed }),
      });
      if (!response.ok) throw new Error("COMPLETION_SAVE_FAILED");
      window.dispatchEvent(new CustomEvent("collection-completion-changed", { detail: { collectionId } }));
    } catch (error) {
      console.error("[collection-progress] Could not update collection completion.", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      setProgress(previousProgress);
      setUpdateFailed(true);
    } finally {
      setSaving(false);
    }
  }

  if (!userId || (!compact && !currentProgress)) return null;
  const difficultyLabel = currentProgress?.difficulty
    ? t(`game.difficulty.${currentProgress.difficulty.toLowerCase() as "easy" | "medium" | "hard"}`)
    : null;
  const highAccuracy = (currentProgress?.averageAccuracy ?? 0) > 80;
  const isCompleted = currentProgress?.isCompleted === true;
  return (
    <div className={`flex flex-col items-end ${compact ? "gap-0.5" : "gap-1.5"}`}>
      {compact && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={t(isCompleted ? "collections.unmarkCompleted" : "collections.markCompleted")}
            aria-label={t(isCompleted ? "collections.unmarkCompleted" : "collections.markCompleted")}
            aria-pressed={isCompleted}
            aria-busy={saving}
            disabled={!statusLoaded || loadFailed || saving}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void toggleCompletion();
            }}
            className="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-60"
          >
            <span
              aria-hidden="true"
              className={`flex size-6 items-center justify-center rounded-full text-sm font-bold transition-colors ${isCompleted ? "bg-emerald-600 text-white" : "text-muted-foreground"}`}
            >
              {isCompleted ? "✓" : "○"}
            </span>
          </button>
          {saving && <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" />}
          {!completionOnly && isCompleted && currentProgress?.difficulty === "Hard" && (
            <span className={`flex items-center gap-1 text-xs font-bold ${highAccuracy ? "text-emerald-400" : "text-amber-400"}`}>
              <Crown className="size-3.5" aria-hidden="true" /> {difficultyLabel}
            </span>
          )}
          {!completionOnly && isCompleted && currentProgress?.difficulty === "Medium" && <span className={`text-xs font-semibold ${highAccuracy ? "text-emerald-400" : "text-blue-400"}`}>⚡ {difficultyLabel}</span>}
          {!completionOnly && isCompleted && currentProgress?.difficulty === "Easy" && <span className="text-xs font-semibold text-emerald-400">{difficultyLabel}</span>}
        </div>
      )}
      {!completionOnly && !compact && currentProgress?.isCompleted && (
        <div className="flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 drop-shadow-md backdrop-blur-sm">
          <span className="text-xs font-bold text-emerald-400" aria-label={t("catalog.completedBadge")}>✓</span>
          {currentProgress.difficulty === "Hard" && (
            <span className={`flex items-center gap-1 text-xs font-bold ${highAccuracy ? "text-emerald-400" : "text-amber-400"}`}>
              <Crown className="size-3.5" aria-hidden="true" /> {difficultyLabel}
            </span>
          )}
          {currentProgress.difficulty === "Medium" && <span className={`text-xs font-semibold ${highAccuracy ? "text-emerald-400" : "text-blue-400"}`}>⚡ {difficultyLabel}</span>}
          {currentProgress.difficulty === "Easy" && <span className="text-xs font-semibold text-emerald-400">{difficultyLabel}</span>}
        </div>
      )}
      {!completionOnly && currentProgress?.averageAccuracy !== null && currentProgress?.averageAccuracy !== undefined && (
        <span
          aria-label={t("catalog.averageAccuracy", { percent: currentProgress.averageAccuracy })}
          className={`rounded-full bg-black/30 px-2.5 py-1 text-xs font-bold drop-shadow-md backdrop-blur-sm ${currentProgress.averageAccuracy >= 80 ? "text-emerald-400" : "text-amber-300"}`}
        >
          🎯 {currentProgress.averageAccuracy}%
        </span>
      )}
      {compact && loadFailed && (
        <span role="alert" className="text-right text-[10px] text-destructive">{t("collections.completionLoadError")}</span>
      )}
      {compact && updateFailed && (
        <span role="alert" className="text-right text-[10px] text-destructive">{t("collections.completionUpdateError")}</span>
      )}
    </div>
  );
}
