"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { MistakeCounts } from "@/lib/game/mistakes";

export type MistakeListItem = {
  id: string;
  videoId: string;
  lineId: string;
  lineIndex: number;
  correctStreak: number;
  nextReviewAt: string;
  songTitle: string;
  phrase: string;
  translation: string | null;
  startTime: number;
};

type Props = {
  initialItems: MistakeListItem[];
  initialCounts: MistakeCounts;
  loadError: boolean;
};

type Filter = "all" | "ready" | "scheduled";

export default function MyMistakesList({ initialItems, initialCounts, loadError }: Props) {
  const { t, uiLanguage } = useLanguage();
  const [items, setItems] = useState(initialItems);
  const [counts, setCounts] = useState(initialCounts);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState(loadError ? t("mistakesList.loadError") : "");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const refreshNow = () => setNow(Date.now());
    refreshNow();
    const intervalId = window.setInterval(refreshNow, 60_000);
    window.addEventListener("focus", refreshNow);
    document.addEventListener("visibilitychange", refreshNow);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshNow);
      document.removeEventListener("visibilitychange", refreshNow);
    };
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mistakesDebug") !== "1") return;

    const controller = new AbortController();
    void Promise.all([
      fetch("/api/my-mistakes/raw", { cache: "no-store", signal: controller.signal }),
      fetch("/api/my-mistakes/transcript-matches", { cache: "no-store", signal: controller.signal }),
    ]).then((responses) => {
      const failedResponse = responses.find((response) => !response.ok);
      if (failedResponse) {
        console.error("[my-mistakes] Diagnostic API request failed", {
          status: failedResponse.status,
          url: failedResponse.url,
        });
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) {
        console.error("[my-mistakes] Could not load mistake diagnostics", {
          errorType: reason instanceof Error ? reason.name : "UnknownError",
        });
      }
    });

    return () => controller.abort();
  }, []);

  const readyCount = now === null
    ? null
    : items.filter((item) => new Date(item.nextReviewAt).getTime() <= now).length;

  const visibleItems = useMemo(() => {
    if (filter === "ready") {
      return now === null ? [] : items.filter((item) => new Date(item.nextReviewAt).getTime() <= now);
    }
    if (filter === "scheduled") {
      return now === null ? [] : items.filter((item) => new Date(item.nextReviewAt).getTime() > now);
    }
    return items;
  }, [filter, items, now]);

  async function deleteMistake(item: MistakeListItem) {
    if (!window.confirm(t("mistakesList.deleteConfirm"))) return;
    setDeletingId(item.id);
    setError("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError(t("mistakesList.deleteError"));
      setDeletingId(null);
      return;
    }
    const { error: deleteError } = await supabase
      .from("user_mistakes")
      .delete()
      .eq("id", item.id);
    if (deleteError) {
      setError(t("mistakesList.deleteError"));
      setDeletingId(null);
      return;
    }
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    const wasReady = now !== null && new Date(item.nextReviewAt).getTime() <= now;
    setCounts((current) => ({
      ...current,
      total_count: Math.max(0, current.total_count - 1),
      due_count: Math.max(0, current.due_count - (wasReady ? 1 : 0)),
    }));
    setDeletingId(null);
  }

  function scheduledLabel(nextReviewAt: string) {
    if (now === null) return "";
    const date = new Date(nextReviewAt);
    const today = new Date(now);
    if (date.toDateString() === today.toDateString()) return t("mistakesList.today");
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    if (date.toDateString() === tomorrow.toDateString()) return t("mistakesList.tomorrow");
    const diffDays = Math.max(1, Math.ceil((date.getTime() - now) / 86_400_000));
    return t("mistakesList.inDays", { count: diffDays });
  }

  function formatDate(nextReviewAt: string) {
    return new Intl.DateTimeFormat(uiLanguage, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(nextReviewAt));
  }

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1">
        <header>
          <h1 className="text-xl font-bold sm:text-2xl">{t("mistakesList.title")}</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("mistakesList.description")}</p>
        </header>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("mistakesList.active")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{counts.total_count}</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("mistakesList.ready")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-green-700 dark:text-green-400">{readyCount ?? "—"}</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("mistakesList.resolved")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{counts.resolved_mistakes_count}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/mistakes"
            className={`inline-flex min-h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium ${
              readyCount !== null && readyCount > 0
                ? "bg-primary text-primary-foreground hover:opacity-90"
                : "border bg-card text-foreground hover:bg-muted"
            }`}
          >
            {readyCount === null ? t("mistakesList.reviewShort") : readyCount > 0 ? t("mistakesList.review") : t("mistakesList.reviewShort")}
          </Link>
          <Link href="/my-unknown-words" className="inline-flex min-h-10 items-center justify-center rounded-md border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
            {t("unknownWordsList.title")}
          </Link>
        </div>

        {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("mistakesList.status")}>
          {([
            ["all", t("mistakesList.all")],
            ["ready", t("mistakesList.readyTab")],
            ["scheduled", t("mistakesList.scheduled")],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                filter === value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border p-6 text-center">
            <p className="text-lg font-semibold">{t("mistakesList.empty")}</p>
            <Link href="/" className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted">
              {t("mistakesList.backHome")}
            </Link>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("mistakesList.emptyFilter")}</div>
        ) : (
          <div className="space-y-2">
            {visibleItems.map((item) => {
              const ready = now !== null && new Date(item.nextReviewAt).getTime() <= now;
              const streak = Math.max(0, Math.min(2, item.correctStreak));
              const href = `/song/${encodeURIComponent(item.videoId)}?title=${encodeURIComponent(item.songTitle)}&t=${Math.floor(item.startTime)}&line=${item.lineIndex}`;
              return (
                <article key={item.id} className="rounded-xl border bg-card p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-[minmax(8rem,0.8fr)_minmax(12rem,1.7fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">{t("mistakesList.source")}</p>
                      <Link href={href} className="mt-1 block truncate text-sm font-medium text-primary hover:underline" title={item.songTitle}>
                        {item.songTitle}
                      </Link>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {item.phrase || t("mistakesList.phraseUnavailable")}
                      </p>
                      {item.translation && <p className="mt-1 text-sm text-muted-foreground">{item.translation}</p>}
                    </div>
                    <div className="flex items-center justify-end gap-3 sm:flex-col sm:items-end">
                      <div aria-label={t("mistakesList.progress")} className="text-lg tracking-tight" title={`${streak}/3`}>
                        {[0, 1, 2].map((dot) => (
                          <span key={dot} className={dot < streak ? "text-primary" : "text-muted-foreground/60"}>
                            {dot < streak ? "●" : "○"}
                          </span>
                        ))}
                      </div>
                      {ready ? (
                        <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-800 dark:bg-green-950 dark:text-green-300">
                          {t("mistakesList.readyStatus")}
                        </span>
                      ) : (
                        <span className="max-w-52 text-right text-xs text-muted-foreground">
                          {t("mistakesList.nextReview")} {scheduledLabel(item.nextReviewAt)} · {formatDate(item.nextReviewAt)}
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={t("mistakesList.delete")}
                        title={t("mistakesList.delete")}
                        disabled={deletingId === item.id}
                        onClick={() => void deleteMistake(item)}
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <LearningPageSidebar side="right" />
    </main>
  );
}
