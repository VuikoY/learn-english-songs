"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import SongCard from "@/components/SongCard";
import { useLanguage } from "@/context/LanguageContext";
import { PAGE_TEXT } from "@/lib/i18n/pages";
import { SONG_DIFFICULTIES, SONG_GENRES, songMetadataLabels, type SongDifficulty, type SongGenre } from "@/lib/songMetadata";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuthState } from "@/context/AuthContext";
import { fetchMediaCompletion } from "@/lib/mediaProgress";
import { fetchSongTranscriptStats } from "@/lib/songTranscriptStats";

export type ContentType = "music_video" | "movie_clip" | "interview" | "podcast" | "shorts" | "other";
export const CONTENT_TYPES: ContentType[] = ["music_video", "movie_clip", "interview", "podcast", "shorts", "other"];
export type CatalogSong = { id: string; youtube_id: string; title: string; thumbnail_url: string | null; language: string; genre: SongGenre; difficulty: SongDifficulty; content_type: ContentType; isCompleted?: boolean; completedDifficulty?: "Easy" | "Medium" | "Hard" | null; averageAccuracy?: number | null; lineCount?: number; wordCount?: number };

export default function SongCatalog({ songs }: { songs: CatalogSong[] }) {
  const { userId } = useAuthState();
  const { sourceLanguage, uiLanguage, t } = useLanguage();
  const [genre, setGenre] = useState<SongGenre | "all">("all");
  const [difficulty, setDifficulty] = useState<SongDifficulty | "all">("all");
  const [contentType, setContentType] = useState<ContentType | "all">("all");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [categorySongs, setCategorySongs] = useState(songs);
  const text = PAGE_TEXT[uiLanguage];
  const labels = songMetadataLabels(uiLanguage);
  useEffect(() => {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    let active = true;
    let query = db.from("songs").select("id,youtube_id,title,thumbnail_url,language,genre,difficulty,content_type").eq("is_public", true).is("broken_at", null);
    if (contentType !== "all") query = query.eq("content_type", contentType);
    void query.order("created_at", { ascending: false }).then(async ({ data, error }) => {
      if (!active) return;
      const catalogSongs = !error && data
        ? data as unknown as CatalogSong[]
        : songs.filter(song => contentType === "all" || song.content_type === contentType);
      if (error) console.error("[catalog] Could not refresh songs.", error.code);

      let songsWithStats = catalogSongs;
      try {
        const transcriptStats = await fetchSongTranscriptStats(db, catalogSongs.map((song) => song.id));
        if (!active) return;
        songsWithStats = catalogSongs.map((song) => ({
          ...song,
          ...transcriptStats[song.id],
        }));
      } catch (statsError) {
        console.error("[catalog] Could not load transcript counts.", statsError);
      }

      try {
        const completion = await fetchMediaCompletion(db, userId, catalogSongs.map((song) => song.id));
        if (active) setCategorySongs(songsWithStats.map((song) => ({
          ...song,
          isCompleted: completion[song.id]?.isCompleted ?? false,
          completedDifficulty: completion[song.id]?.completedDifficulty ?? null,
          averageAccuracy: completion[song.id]?.averageAccuracy ?? null,
        })));
      } catch (progressError) {
        console.error("[catalog] Could not load completion badges.", progressError);
        if (active) setCategorySongs(songsWithStats);
      }
    });
    return () => { active = false; };
  }, [contentType, songs, userId]);
  const translatedContentLabels: Record<ContentType | "all", string> = { all: t("favorites.all"), music_video: t("favorites.music"), movie_clip: t("favorites.movieClips"), interview: t("favorites.interviews"), podcast: t("favorites.podcasts"), shorts: t("favorites.shorts"), other: t("favorites.other") };
  const filteredSongs = categorySongs.filter((song) => song.language === sourceLanguage && (genre === "all" || song.genre === genre) && (difficulty === "all" || song.difficulty === difficulty));
  const activeFilterCount = Number(contentType !== "all") + Number(genre !== "all") + Number(difficulty !== "all");
  return <main className="mx-auto w-full max-w-6xl px-4 pb-10 pt-3 sm:pb-10 sm:pt-6">
    <div className="mb-4 flex items-center justify-between gap-2 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t("catalog.title")}</h1>
        <p className="mt-2 hidden text-muted-foreground sm:block">{t("catalog.subtitle")}</p>
      </div>
      <button
        type="button"
        aria-expanded={mobileFiltersOpen}
        aria-controls="media-catalog-filters"
        onClick={() => setMobileFiltersOpen((open) => !open)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-2 text-sm sm:hidden"
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        <span>{t("catalog.filters")}</span>
        {activeFilterCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeFilterCount}</span>}
      </button>
    </div>
    <div id="media-catalog-filters" className={`${mobileFiltersOpen ? "grid" : "hidden"} mb-6 gap-3 sm:flex sm:flex-wrap`}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("favorites.category")}>{(["all", ...CONTENT_TYPES] as const).map(item=><button key={item} type="button" aria-pressed={contentType===item} onClick={()=>{setContentType(item);if(item!=="all"&&item!=="music_video")setGenre("all");}} className="rounded-full border px-3 py-1.5 text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">{translatedContentLabels[item]}</button>)}</div>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        {(contentType === "all" || contentType === "music_video") && <label className="grid min-w-0 gap-1 text-sm"><span>{labels.genre}</span><select value={genre} onChange={(event) => setGenre(event.target.value as SongGenre | "all")} className="h-10 w-full min-w-0 rounded-md border bg-background px-2 sm:w-auto sm:min-w-48 sm:px-3"><option value="all">{labels.all} · {labels.genre.toLowerCase()}</option>{SONG_GENRES.map((item) => <option key={item} value={item}>{labels.genres[item]}</option>)}</select></label>}
        <label className={`${contentType === "all" || contentType === "music_video" ? "" : "col-span-2"} grid min-w-0 gap-1 text-sm`}><span>{labels.difficulty}</span><select value={difficulty} onChange={(event) => setDifficulty(event.target.value as SongDifficulty | "all")} className="h-10 w-full min-w-0 rounded-md border bg-background px-2 sm:w-auto sm:min-w-48 sm:px-3"><option value="all">{labels.all} · {labels.difficulty.toLowerCase()}</option>{SONG_DIFFICULTIES.map((item) => <option key={item} value={item}>{labels.difficulties[item]}</option>)}</select></label>
      </div>
    </div>
    {filteredSongs.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{filteredSongs.map(song => <SongCard key={song.id} song={song} labels={labels} />)}</div> : <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">{text.emptyCatalog}</div>}
  </main>;
}
