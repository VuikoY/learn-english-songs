"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Check, Trash2 } from "lucide-react";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Language } from "@/types/game";

export type UnknownWordListItem = {
  id: string;
  videoId: string;
  lineId: string;
  lineIndex: number;
  words: string[];
  correctStreak: number;
  nextReviewAt: string;
  songTitle: string;
  hasSongTitle: boolean;
  collectionId?: string;
  collectionTitle?: string;
  context: string;
  contextTranslations?: Partial<Record<Language, string>>;
  startTime: number;
};

type UnknownWordCounts = {
  total_count: number;
  due_count: number;
  resolved_unknown_words_count: number;
};

type Props = {
  initialItems: UnknownWordListItem[];
  initialCounts: UnknownWordCounts;
  loadError: boolean;
};

type Filter = "all" | "ready" | "scheduled";

export default function MyUnknownWordsList({ initialItems, initialCounts, loadError }: Props) {
  const { t, uiLanguage, targetLanguage } = useLanguage();
  const [items, setItems] = useState(initialItems);
  const [counts, setCounts] = useState(initialCounts);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState(loadError ? t("unknownWordsList.loadError") : "");
  const [busyId, setBusyId] = useState<string | null>(null);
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

  function scheduledLabel(nextReviewAt: string) {
    if (now === null) return "";
    const date = new Date(nextReviewAt);
    const today = new Date(now);
    if (date.toDateString() === today.toDateString()) return t("unknownWordsList.today");
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    if (date.toDateString() === tomorrow.toDateString()) return t("unknownWordsList.tomorrow");
    const diffDays = Math.max(1, Math.ceil((date.getTime() - now) / 86_400_000));
    return t("unknownWordsList.inDays", { count: diffDays });
  }

  function formatDate(nextReviewAt: string) {
    return new Intl.DateTimeFormat(uiLanguage, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(nextReviewAt));
  }

  function highlightContext(context: string, words: string[]) {
    const uniqueWords = [...new Set(words.map((word) => word.trim()).filter(Boolean))];
    if (!context || uniqueWords.length === 0) return context || t("unknownWordsList.contextUnavailable");
    const escaped = uniqueWords.map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped.join("|")})(?=$|[^\\p{L}\\p{N}])`, "giu");
    const parts: ReactNode[] = [];
    let lastIndex = 0;
    for (const match of context.matchAll(pattern)) {
      const prefix = match[1] ?? "";
      const word = match[2] ?? "";
      const start = (match.index ?? 0) + prefix.length;
      if (start > lastIndex) parts.push(context.slice(lastIndex, start));
      parts.push(<mark key={`${start}-${word}`} className="rounded bg-primary/15 px-0.5 text-inherit">{context.slice(start, start + word.length)}</mark>);
      lastIndex = start + word.length;
    }
    if (lastIndex < context.length) parts.push(context.slice(lastIndex));
    return parts;
  }

  async function removeWord(item: UnknownWordListItem, markLearned: boolean) {
    const confirmKey = markLearned ? "unknownWordsList.markLearnedConfirm" : "unknownWordsList.deleteConfirm";
    if (!window.confirm(t(confirmKey))) return;
    setBusyId(item.id);
    setError("");
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError(t(markLearned ? "unknownWordsList.markLearnedError" : "unknownWordsList.deleteError"));
      setBusyId(null);
      return;
    }
    const { data, error: removeError } = await supabase.rpc("remove_unknown_word", {
      p_video_id: item.videoId,
      p_line_id: item.lineId,
      p_mark_learned: markLearned,
    });
    if (removeError || !data?.[0]) {
      console.error("[my-unknown-words] Could not remove unknown word.", { code: removeError?.code });
      setError(t(markLearned ? "unknownWordsList.markLearnedError" : "unknownWordsList.deleteError"));
      setBusyId(null);
      return;
    }
    const result = data[0];
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    setCounts({
      total_count: result.total_count,
      due_count: result.due_count,
      resolved_unknown_words_count: result.resolved_unknown_words_count,
    });
    setBusyId(null);
  }

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1">
        <header>
          <h1 className="text-xl font-bold sm:text-2xl">{t("unknownWordsList.title")}</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("unknownWordsList.description")}</p>
        </header>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("unknownWordsList.active")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{counts.total_count}</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("unknownWordsList.ready")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-green-700 dark:text-green-400">{readyCount ?? "—"}</p>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("unknownWordsList.resolved")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{counts.resolved_unknown_words_count}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/unknown-words"
            className={`inline-flex min-h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-medium ${
              readyCount !== null && readyCount > 0
                ? "bg-primary text-primary-foreground hover:opacity-90"
                : "border bg-card text-foreground hover:bg-muted"
            }`}
          >
            {readyCount === null ? t("unknownWordsList.reviewShort") : readyCount > 0 ? t("unknownWordsList.review") : t("unknownWordsList.reviewShort")}
          </Link>
          <Link href="/my-mistakes" className="inline-flex min-h-10 items-center justify-center rounded-md border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
            {t("mistakesList.title")}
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
            <p className="text-lg font-semibold">{t("unknownWordsList.empty")}</p>
            <Link href="/" className="mt-4 inline-flex min-h-10 items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted">
              {t("unknownWordsList.backHome")}
            </Link>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("unknownWordsList.emptyFilter")}</div>
        ) : (
          <div className="space-y-2">
            {visibleItems.map((item) => {
              const ready = now !== null && new Date(item.nextReviewAt).getTime() <= now;
              const streak = Math.max(0, Math.min(3, item.correctStreak));
              const contextTranslation = item.contextTranslations?.[targetLanguage]?.trim();
              const href = `/song/${encodeURIComponent(item.videoId)}?title=${encodeURIComponent(item.songTitle)}&t=${Math.floor(item.startTime)}&line=${item.lineIndex}`;
              return (
                <article key={item.id} className="rounded-xl border bg-card p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-[minmax(8rem,0.8fr)_minmax(12rem,1.7fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">{t("unknownWordsList.words")}</p>
                      <p className="mt-1 text-sm font-semibold">{item.words.join(", ")}</p>
                      {item.hasSongTitle ? (
                        <Link href={href} className="mt-2 block truncate text-xs text-primary hover:underline" title={item.songTitle}>
                          {item.songTitle}
                        </Link>
                      ) : item.collectionId && item.collectionTitle ? (
                        <Link
                          href={`/collections/${encodeURIComponent(item.collectionId)}`}
                          className="mt-1 block truncate text-xs text-primary hover:underline"
                          title={item.collectionTitle}
                        >
                          {item.collectionTitle}
                        </Link>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="mt-1 text-sm leading-6">{highlightContext(item.context, item.words)}</p>
                      {contextTranslation && (
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">{contextTranslation}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2 sm:flex-col sm:items-end">
                      <div aria-label={t("unknownWordsList.progress")} className="text-lg tracking-tight" title={`${streak}/3`}>
                        {[0, 1, 2].map((dot) => (
                          <span key={dot} className={dot < streak ? "text-primary" : "text-muted-foreground/60"}>
                            {dot < streak ? "●" : "○"}
                          </span>
                        ))}
                      </div>
                      {ready ? (
                        <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-800 dark:bg-green-950 dark:text-green-300">
                          {t("unknownWordsList.readyStatus")}
                        </span>
                      ) : (
                        <span className="max-w-52 text-right text-xs text-muted-foreground">
                          {t("unknownWordsList.nextReview")} {scheduledLabel(item.nextReviewAt)} · {formatDate(item.nextReviewAt)}
                        </span>
                      )}
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label={t("unknownWordsList.markLearned")}
                          title={t("unknownWordsList.markLearned")}
                          disabled={busyId === item.id}
                          onClick={() => void removeWord(item, true)}
                          className="inline-flex size-8 items-center justify-center rounded-md text-green-700 hover:bg-green-100 disabled:opacity-50 dark:text-green-400 dark:hover:bg-green-950"
                        >
                          <Check className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={t("unknownWordsList.delete")}
                          title={t("unknownWordsList.delete")}
                          disabled={busyId === item.id}
                          onClick={() => void removeWord(item, false)}
                          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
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
