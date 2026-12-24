"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { ACHIEVEMENT_TOTAL } from "@/lib/achievements";

type AchievementFilter = "all" | "unlocked" | "locked" | "secret";
type UnlockedRow = { achievement_id: string; newly_unlocked: boolean; unlocked_at: string };

const ACHIEVEMENTS = [
  { id: "first-chord", emoji: "🎵", secret: false, threshold: 1, kind: "media" },
  { id: "on-your-mark", emoji: "🚀", secret: false, threshold: 100, kind: "words" },
  { id: "steady-step", emoji: "🧭", secret: false, threshold: 1000, kind: "words" },
  { id: "music-lover", emoji: "🎧", secret: false, threshold: 5000, kind: "words" },
  { id: "polyglot", emoji: "👑", secret: false, threshold: 25000, kind: "words" },
  { id: "marathoner", emoji: "🔥", secret: false, threshold: 7, kind: "days" },
  { id: "iron-habit", emoji: "💎", secret: false, threshold: 30, kind: "days" },
  { id: "cinema-fan", emoji: "🎬", secret: false, threshold: 10, kind: "movies" },
  { id: "grammar-expert", emoji: "🎓", secret: false, threshold: 1, kind: "courses" },
  { id: "producer", emoji: "🎥", secret: false, threshold: 1, kind: "videos" },
  { id: "word-architect", emoji: "📚", secret: false, threshold: 1, kind: "lists" },
  { id: "sniper", emoji: "🎯", secret: true, kind: "secret" },
  { id: "sapper", emoji: "💣", secret: true, kind: "secret" },
  { id: "night-owl", emoji: "🦉", secret: true, kind: "secret" },
  { id: "early-bird", emoji: "🌅", secret: true, kind: "secret" },
  { id: "weekend-english", emoji: "☕", secret: true, kind: "secret" },
  { id: "first_sprint", emoji: "🏁", secret: false, threshold: 1, kind: "sprint" },
  { id: "quick_start", emoji: "⚡", secret: false, threshold: 360, kind: "sprint100" },
  { id: "turbo_100", emoji: "🚀", secret: false, threshold: 240, kind: "sprint100" },
  { id: "lightning_200", emoji: "⚡", secret: false, threshold: 720, kind: "sprint200" },
  { id: "supersonic_200", emoji: "🚀", secret: false, threshold: 480, kind: "sprint200" },
  { id: "iron_focus", emoji: "🧲", secret: false, threshold: 1200, kind: "sprint500" },
  { id: "legend_1k", emoji: "👑", secret: false, threshold: 1800, kind: "sprint1000" },
  { id: "words_50k", emoji: "🏆", secret: false, threshold: 50000, kind: "words" },
  { id: "words_100k", emoji: "🌌", secret: false, threshold: 100000, kind: "words" },
  { id: "daily_2000", emoji: "💪", secret: false, threshold: 2000, kind: "daily" },
  { id: "daily_3000", emoji: "🌪️", secret: false, threshold: 3000, kind: "daily" },
  { id: "media_50", emoji: "🎞️", secret: false, threshold: 50, kind: "media" },
] as const;

function nameKey(id: string): TranslationKey {
  const names: Record<string, TranslationKey> = {
    "first-chord": "achievements.name.firstChord", "on-your-mark": "achievements.name.onYourMark",
    "steady-step": "achievements.name.steadyStep", "music-lover": "achievements.name.musicLover",
    polyglot: "achievements.name.polyglot", marathoner: "achievements.name.marathoner",
    "iron-habit": "achievements.name.ironHabit", "cinema-fan": "achievements.name.cinemaFan",
    "grammar-expert": "achievements.name.grammarExpert", producer: "achievements.name.producer",
    "word-architect": "achievements.name.wordArchitect", sniper: "achievements.name.sniper",
    sapper: "achievements.name.sapper", "night-owl": "achievements.name.nightOwl",
    "early-bird": "achievements.name.earlyBird", "weekend-english": "achievements.name.weekendEnglish",
    first_sprint: "achievements.name.firstSprint", quick_start: "achievements.name.quickStart",
    turbo_100: "achievements.name.turbo100", lightning_200: "achievements.name.lightning200",
    supersonic_200: "achievements.name.supersonic200", iron_focus: "achievements.name.ironFocus",
    legend_1k: "achievements.name.legend1k", words_50k: "achievements.name.words50k",
    words_100k: "achievements.name.words100k", daily_2000: "achievements.name.daily2000",
    daily_3000: "achievements.name.daily3000", media_50: "achievements.name.media50",
  };
  return names[id];
}

function descriptionKey(id: string): TranslationKey {
  const names: Record<string, TranslationKey> = {
    "first-chord": "achievements.desc.firstChord", "on-your-mark": "achievements.desc.onYourMark",
    "steady-step": "achievements.desc.steadyStep", "music-lover": "achievements.desc.musicLover",
    polyglot: "achievements.desc.polyglot", marathoner: "achievements.desc.marathoner",
    "iron-habit": "achievements.desc.ironHabit", "cinema-fan": "achievements.desc.cinemaFan",
    "grammar-expert": "achievements.desc.grammarExpert", producer: "achievements.desc.producer",
    "word-architect": "achievements.desc.wordArchitect", sniper: "achievements.desc.sniper",
    sapper: "achievements.desc.sapper", "night-owl": "achievements.desc.nightOwl",
    "early-bird": "achievements.desc.earlyBird", "weekend-english": "achievements.desc.weekendEnglish",
    first_sprint: "achievements.desc.firstSprint", quick_start: "achievements.desc.quickStart",
    turbo_100: "achievements.desc.turbo100", lightning_200: "achievements.desc.lightning200",
    supersonic_200: "achievements.desc.supersonic200", iron_focus: "achievements.desc.ironFocus",
    legend_1k: "achievements.desc.legend1k", words_50k: "achievements.desc.words50k",
    words_100k: "achievements.desc.words100k", daily_2000: "achievements.desc.daily2000",
    daily_3000: "achievements.desc.daily3000", media_50: "achievements.desc.media50",
  };
  return names[id];
}

export default function AchievementsPage() {
  const router = useRouter();
  const { userId, loading } = useAuthState();
  const { t } = useLanguage();
  const [filter, setFilter] = useState<AchievementFilter>("all");
  const [unlocked, setUnlocked] = useState<Map<string, string>>(new Map());
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!loading && !userId) router.replace("/auth");
  }, [loading, router, userId]);

  useEffect(() => {
    if (loading || !userId) return;
    const db = getSupabaseBrowserClient();
    if (!db) {
      void Promise.resolve().then(() => setLoaded(true));
      return;
    }
    void (async () => {
      const [sync, words, media, collections, courses, videos, daily, catalog, sprintRecords] = await Promise.all([
        db.rpc("sync_user_achievements", { p_event: {} }),
        db.rpc("get_learning_word_totals"),
        db.from("user_media_progress").select("media_id,is_completed").eq("user_id", userId),
        db.from("word_collections").select("id").eq("user_id", userId),
        db.from("user_course_progress").select("is_completed").eq("user_id", userId),
        db.from("songs").select("id").eq("created_by", userId),
        db.from("user_daily_stats").select("date,words_count").eq("user_id", userId),
        db.from("songs").select("id,content_type"),
        db.from("user_phrase_mix_sprint_records").select("target_words,best_time_seconds").eq("user_id", userId),
      ]);
      const rows = (sync.data ?? []) as unknown as UnlockedRow[];
      setUnlocked(new Map(rows.map((row) => [row.achievement_id, row.unlocked_at])));

      const wordsCount = Number(words.data?.[0]?.words_covered ?? 0);
      const mediaRows = media.data ?? [];
      const completedMedia = mediaRows.filter((row) => row.is_completed).length;
      const listCount = collections.data?.length ?? 0;
      const courseCount = (courses.data ?? []).filter((row) => row.is_completed).length;
      const videoCount = videos.data?.length ?? 0;
      const catalogRows = catalog.data ?? [];
      const contentById = new Map(catalogRows.map((row) => [row.id, row.content_type]));
      const movieCount = mediaRows.filter((row) =>
        row.is_completed &&
        ["movie_clip", "interview", "podcast", "shorts"].includes(contentById.get(row.media_id) ?? ""),
      ).length;
      const sprintRows = sprintRecords.data ?? [];
      const sprintBest = new Map(sprintRows.map((row) => [Number(row.target_words), Number(row.best_time_seconds)]));

      const dailyRows = daily.data ?? [];
      const dayNumbers = new Set(dailyRows.map((row) => Date.parse(`${row.date}T00:00:00Z`) / 86400000));
      const today = Math.floor(Date.now() / 86400000);
      let currentStreak = 0;
      let cursor = dayNumbers.has(today) ? today : today - 1;
      while (dayNumbers.has(cursor)) {
        currentStreak += 1;
        cursor -= 1;
      }
      const dailyWords = dailyRows.reduce((max, row) => Math.max(max, Number(row.words_count ?? 0)), 0);

      setProgress({
        words: wordsCount,
        media: completedMedia,
        lists: listCount,
        courses: courseCount,
        videos: videoCount,
        days: currentStreak,
        dailyWords,
        movies: movieCount,
        sprint100: sprintBest.get(100) ?? 0,
        sprint200: sprintBest.get(200) ?? 0,
        sprint500: sprintBest.get(500) ?? 0,
        sprint1000: sprintBest.get(1000) ?? 0,
      });
      setLoaded(true);
    })();
  }, [loading, userId]);

  const unlockedCount = unlocked.size;
  const filtered = useMemo(() => ACHIEVEMENTS.filter((achievement) => {
    const isUnlocked = unlocked.has(achievement.id);
    if (filter === "unlocked") return isUnlocked;
    if (filter === "locked") return !isUnlocked;
    if (filter === "secret") return achievement.secret;
    return true;
  }), [filter, unlocked]);

  if (loading || !userId) return null;

  function progressFor(achievement: (typeof ACHIEVEMENTS)[number]) {
    if (achievement.kind === "words") return progress.words ?? 0;
    if (achievement.kind === "daily") return Math.min(achievement.threshold, progress.dailyWords ?? 0);
    if (achievement.kind === "media") return progress.media ?? 0;
    if (achievement.kind === "days") return progress.days ?? 0;
    if (achievement.kind === "movies") return progress.movies ?? 0;
    if (achievement.kind === "courses") return progress.courses ?? 0;
    if (achievement.kind === "videos") return progress.videos ?? 0;
    if (achievement.kind === "lists") return progress.lists ?? 0;
    if (achievement.kind === "sprint") return unlocked.has(achievement.id) ? 1 : 0;
    if (achievement.kind === "sprint100") return progress.sprint100 ? Math.min(360, progress.sprint100) : 0;
    if (achievement.kind === "sprint200") return progress.sprint200 ? Math.min(720, progress.sprint200) : 0;
    if (achievement.kind === "sprint500") return progress.sprint500 ? Math.min(1200, progress.sprint500) : 0;
    if (achievement.kind === "sprint1000") return progress.sprint1000 ? Math.min(1800, progress.sprint1000) : 0;
    return 0;
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-12 pt-3 sm:pt-6">
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t("achievements.title")}</h1>
      <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("achievements.subtitle")}</p>

      <section className="mt-5 rounded-xl border bg-card p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-medium">{t("achievements.opened", { unlocked: unlockedCount, total: ACHIEVEMENT_TOTAL })}</span>
          <span className="tabular-nums text-muted-foreground">{Math.round((unlockedCount / ACHIEVEMENT_TOTAL) * 100)}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500 transition-[width]" style={{ width: `${(unlockedCount / ACHIEVEMENT_TOTAL) * 100}%` }} />
        </div>
      </section>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {([
          ["all", "achievements.filter.all"],
          ["unlocked", "achievements.filter.unlocked"],
          ["locked", "achievements.filter.locked"],
          ["secret", "achievements.filter.secret"],
        ] as const).map(([value, key]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${filter === value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
          >
            {t(key)}
          </button>
        ))}
      </div>

      {!loaded ? (
        <p className="mt-8 text-sm text-muted-foreground">{t("achievements.loading")}</p>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((achievement) => {
            const isUnlocked = unlocked.has(achievement.id);
            const current = progressFor(achievement);
            const threshold = "threshold" in achievement ? achievement.threshold : 1;
            const percent = Math.min(100, (current / threshold) * 100);
            return (
              <article key={achievement.id} className={`relative flex min-h-52 flex-col items-center rounded-2xl border p-4 text-center ${isUnlocked ? "border-amber-300/70 bg-card shadow-[0_8px_30px_rgba(245,158,11,0.10)]" : "bg-card/60"}`}>
                {achievement.secret && !isUnlocked ? (
                  <div className="flex size-[72px] items-center justify-center rounded-full border border-zinc-500/30 bg-gradient-to-br from-zinc-700 to-zinc-900 text-4xl leading-none text-zinc-300">❓</div>
                ) : (
                  <div
                    className={`flex size-[72px] items-center justify-center rounded-full border text-[42px] leading-none ${isUnlocked ? "border-amber-300/60 bg-gradient-to-br from-amber-100 via-rose-100 to-sky-100 shadow-[0_6px_22px_rgba(245,158,11,0.22)]" : "border-border bg-gradient-to-br from-muted to-muted/40 grayscale opacity-40"}`}
                  >
                    <span aria-hidden="true">{achievement.emoji}</span>
                  </div>
                )}
                <h2 className={`mt-3 text-sm font-semibold ${isUnlocked ? "" : "text-muted-foreground"}`}>
                  {achievement.secret && !isUnlocked ? t("achievements.secretName") : t(nameKey(achievement.id))}
                </h2>
                {(!achievement.secret || isUnlocked) && (
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(descriptionKey(achievement.id))}</p>
                )}
                {achievement.secret && !isUnlocked && (
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t("achievements.secretHint")}</p>
                )}
                {isUnlocked ? (
                  <p className="mt-auto pt-3 text-xs font-medium text-amber-600">
                    {t("achievements.unlocked")}
                    {unlocked.get(achievement.id) && (
                      <span className="block text-[11px] text-muted-foreground">
                        {new Date(unlocked.get(achievement.id) as string).toLocaleDateString()}
                      </span>
                    )}
                  </p>
                ) : achievement.kind === "secret" ? null : (
                  <div className="mt-auto w-full pt-3">
                    <div className="mb-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
                      <span>{current} / {threshold}</span>
                      <span>{achievement.kind === "words" || achievement.kind === "daily" ? t("achievements.words") : ""}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
