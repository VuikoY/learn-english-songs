"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import CollectionLearningSession, { type CollectionLearningItem } from "@/components/CollectionLearningSession";
import { useAuthState } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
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
      const collectionsResponse = await fetch("/api/word-collections");
      const collectionsPayload: unknown = await collectionsResponse.json().catch(() => null);
      if (!collectionsResponse.ok || !isCollectionList(collectionsPayload)) throw new Error("COLLECTIONS_FAILED");
      const selected = collectionsPayload.collections.find((item) => item.id === collectionId);
      if (!selected) throw new Error("COLLECTION_NOT_FOUND");
      const itemsResponse = await fetch(`/api/word-collections/${encodeURIComponent(collectionId)}/items`, { cache: "no-store" });
      const itemsPayload = await itemsResponse.json().catch(() => null) as { items?: Array<{ id: string; line_id: string; video_id: string; video_title: string; created_by: string | null; line_text: string; start_time: number; end_time: number; has_hardcoded_subs: boolean; lines_json: unknown }> } | null;
      if (!itemsResponse.ok || !Array.isArray(itemsPayload?.items)) throw new Error("COLLECTIONS_FAILED");
      const loadedItems = itemsPayload.items.map((item): CollectionLearningItem => {
        const sourceLines = Array.isArray(item.lines_json) ? item.lines_json as unknown as LyricLine[] : [];
        const sourceLineIndex = sourceLines.findIndex((line) => line.id === item.line_id);
        return { id: item.id, youtubeId: item.video_id, songTitle: item.video_title, lineText: item.line_text, startTime: item.start_time, endTime: item.end_time, songId: "", hasHardcodedSubs: item.has_hardcoded_subs, authorId: item.created_by, sourceLineIndex: sourceLineIndex < 0 ? null : sourceLineIndex, sourceLines, collectionId, collectionOwner: selected.isOwner };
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
