"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import CollectionLearningSession, { type CollectionLearningItem } from "@/components/CollectionLearningSession";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { LyricLine } from "@/lib/types";
import LearningPageSidebar from "@/components/LearningPageSidebar";
import DailyPlanLauncher from "@/components/DailyPlanLauncher";

type Collection = { id: string; title: string; isPublic: boolean; isOwner: boolean };

function isCollectionList(value: unknown): value is { collections: Collection[] } {
  return typeof value === "object" && value !== null &&
    "collections" in value && Array.isArray(value.collections) &&
    value.collections.every((item) =>
      typeof item === "object" && item !== null &&
      "id" in item && typeof item.id === "string" &&
      "title" in item && typeof item.title === "string" &&
      "isPublic" in item && typeof item.isPublic === "boolean" &&
      "isOwner" in item && typeof item.isOwner === "boolean",
    );
}

export default function WordCollectionPage() {
  return (
    <Suspense fallback={<main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-8 pt-1 sm:px-4 sm:pt-6 xl:gap-4" aria-busy="true" />}>
      <WordCollectionContent />
    </Suspense>
  );
}

function WordCollectionContent() {
  const params = useParams<{ collectionId: string }>();
  const collectionId = params.collectionId;
  const { loading: authLoading } = useAuthState();
  const { t } = useLanguage();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [items, setItems] = useState<CollectionLearningItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadCollection = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const response = await fetch("/api/word-collections");
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !isCollectionList(payload)) throw new Error("COLLECTIONS_FAILED");
      const selected = payload.collections.find((item) => item.id === collectionId);
      if (!selected) throw new Error("COLLECTION_NOT_FOUND");
      const db = getSupabaseBrowserClient();
      if (!db) throw new Error("SERVICE_UNAVAILABLE");
      const { data: itemRows, error: itemError } = await db
        .from("collection_items")
        .select("id,song_id,video_id,video_title,line_text,start_time,end_time")
        .eq("collection_id", collectionId)

        .order("created_at", { ascending: true });
      if (itemError) throw itemError;

      const songIds = [...new Set((itemRows ?? []).flatMap((item) => item.song_id ? [item.song_id] : []))];
      const { data: songRows, error: songError } = songIds.length > 0
        ? await db.from("songs").select("id,youtube_id,title,created_by,broken_at,has_hardcoded_subs,transcripts(lines_json)").in("id", songIds)
        : { data: [], error: null };
      if (songError) throw songError;
      const songsById = new Map((songRows ?? []).map((song) => [song.id, song]));
      const subtitleStateEntries = await Promise.all((itemRows ?? []).map(async (item) => {
        const youtubeId = (item.song_id ? songsById.get(item.song_id)?.youtube_id : undefined) ?? item.video_id;
        if (!youtubeId) return [item.id, undefined] as const;
        const params = new URLSearchParams({ videoId: youtubeId, collectionId, itemId: item.id });
        try {
          const response = await fetch(`/api/video-subtitles?${params.toString()}`, { cache: "no-store" });
          const payload: unknown = await response.json().catch(() => null);
          const hasHardcodedSubs = typeof payload === "object" && payload !== null &&
            "hasHardcodedSubs" in payload && typeof payload.hasHardcodedSubs === "boolean"
            ? payload.hasHardcodedSubs
            : false;
          return [item.id, response.ok ? hasHardcodedSubs : undefined] as const;
        } catch {
          return [item.id, undefined] as const;
        }
      }));
      const hardcodedSubsByItemId = new Map(subtitleStateEntries);
      const loadedItems = (itemRows ?? []).flatMap((item): CollectionLearningItem[] => {
        const song = item.song_id ? songsById.get(item.song_id) : undefined;

        const youtubeId = song?.youtube_id ?? item.video_id;
        const songTitle = song?.title ?? item.video_title;
        if (!youtubeId || !songTitle) return [];
        const transcript = song ? (Array.isArray(song.transcripts) ? song.transcripts[0] : song.transcripts) : null;
        const sourceLines = Array.isArray(transcript?.lines_json)
          ? transcript.lines_json as unknown as LyricLine[]
          : [];
        const startTime = Number(item.start_time);
        const endTime = Number(item.end_time);
        const sourceLineIndex = sourceLines.findIndex((line) =>
          line.text.trim() === item.line_text.trim() && Math.abs(line.start - startTime) < 0.25,
        );
        return [{
          id: item.id,
          youtubeId,
          songTitle,
          lineText: item.line_text,
          startTime,
          endTime,
          songId: song?.id ?? "",
          hasHardcodedSubs: hardcodedSubsByItemId.get(item.id) ?? song?.has_hardcoded_subs ?? false,
          authorId: song?.created_by ?? null,
          sourceLineIndex: sourceLineIndex < 0 ? null : sourceLineIndex,
          sourceLines,
          collectionId,
          collectionOwner: selected.isOwner,
        }];
      });
      setCollection(selected);
      setItems(loadedItems);
    } catch (loadError) {
      console.error("[collections] Could not load collection.", {
        errorType: loadError instanceof Error ? loadError.name : "UnknownError",
      });
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [collectionId]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    void Promise.resolve().then(() => active ? loadCollection() : undefined);
    return () => { active = false; };
  }, [authLoading, loadCollection]);

  return (
    <main className="home-course-layout mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-1 pb-3 pt-1 sm:px-4 sm:pb-5 sm:pt-6 xl:gap-4">
      <LearningPageSidebar side="left" />
      <section className="min-w-0 space-y-6 px-3 xl:col-start-2 xl:row-start-1 sm:px-0">
      <DailyPlanLauncher />
      {authLoading || loading ? null : error ? (
        <p role="alert" className="text-destructive">{t("collections.loadError")}</p>
      ) : collection ? (
        <>
          <div className="w-full">
            <h1 title={collection.title} className="truncate text-xl font-bold tracking-tight sm:text-2xl">{collection.title}</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{t("collections.instruction")}</p>
          </div>

          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">{t("collections.noItems")}</p>
          ) : (
            <CollectionLearningSession
              key={items.map((item) => item.id).join(":")}
              items={items}
            />
          )}
        </>
      ) : null}
      </section>
      <LearningPageSidebar side="right" />
    </main>
  );
}
