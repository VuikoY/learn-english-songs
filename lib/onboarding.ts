import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ONBOARDING_COLLECTION_IDS } from "@/lib/onboarding-config";
import type { CollectionLearningItem } from "@/components/CollectionLearningSession";
import type { LyricLine } from "@/lib/types";
import type { LearningLanguage } from "@/types/game";

export { ONBOARDING_COLLECTION_IDS } from "@/lib/onboarding-config";

const ONBOARDING_PROGRESS_PREFIX = "lingo-clips:onboarding:v1:";

export type OnboardingProgress = {
  completedItemIds: string[];
  isCompleted: boolean;
};

export type OnboardingCollection = {
  id: string;
  title: string;
  isOwner: boolean;
  items: CollectionLearningItem[];
};

const EMPTY_PROGRESS: OnboardingProgress = { completedItemIds: [], isCompleted: false };

function getProgressKey(sourceLanguage: LearningLanguage): string {
  return `${ONBOARDING_PROGRESS_PREFIX}${sourceLanguage}`;
}

export function readOnboardingProgress(sourceLanguage: LearningLanguage): OnboardingProgress {
  try {
    const raw = localStorage.getItem(getProgressKey(sourceLanguage));
    if (raw === null) return { ...EMPTY_PROGRESS };
    const value: unknown = JSON.parse(raw);
    if (
      typeof value !== "object" || value === null ||
      !("completedItemIds" in value) || !Array.isArray(value.completedItemIds) ||
      !value.completedItemIds.every((id) => typeof id === "string") ||
      !("isCompleted" in value) || typeof value.isCompleted !== "boolean"
    ) {
      throw new Error("INVALID_ONBOARDING_PROGRESS");
    }
    return {
      completedItemIds: [...new Set(value.completedItemIds)],
      isCompleted: value.isCompleted,
    };
  } catch {
    throw new Error("ONBOARDING_STORAGE_FAILED");
  }
}

export function writeOnboardingProgress(sourceLanguage: LearningLanguage, progress: OnboardingProgress): void {
  try {
    localStorage.setItem(getProgressKey(sourceLanguage), JSON.stringify(progress));
  } catch {
    throw new Error("ONBOARDING_STORAGE_FAILED");
  }
}

export async function loadOnboardingCollection(
  sourceLanguage: LearningLanguage,
  userId: string | null,
): Promise<OnboardingCollection | null> {
  const collectionId = ONBOARDING_COLLECTION_IDS[sourceLanguage];
  if (!collectionId) return null;
  const db = getSupabaseBrowserClient();
  if (!db) throw new Error("SUPABASE_UNAVAILABLE");

  const { data: collection, error: collectionError } = await db
    .from("word_collections")
    .select("id,title,user_id,items_jsonb")
    .eq("id", collectionId)
    .eq("source_language", sourceLanguage)
    .eq("is_public", true)
    .maybeSingle();
  if (collectionError) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");
  if (!collection) return null;

  const itemsResponse = await fetch(`/api/word-collections/${encodeURIComponent(collectionId)}/items`, { cache: "no-store" });
  const itemsPayload = await itemsResponse.json().catch(() => null) as { items?: unknown } | null;
  if (!itemsResponse.ok || !Array.isArray(itemsPayload?.items)) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");
  const items = itemsPayload.items.flatMap((value): CollectionLearningItem[] => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
    const item = value as Record<string, unknown>;
    if (
      typeof item.id !== "string" || typeof item.line_id !== "string" ||
      typeof item.video_id !== "string" || typeof item.video_title !== "string" ||
      typeof item.line_text !== "string" || typeof item.start_time !== "number" ||
      typeof item.end_time !== "number" || typeof item.source_line_index !== "number" ||
      !Number.isInteger(item.source_line_index) ||
      typeof item.has_hardcoded_subs !== "boolean"
    ) return [];
    const sourceLines = Array.isArray(item.lines_json) ? item.lines_json as unknown as LyricLine[] : [];
    const sourceLineIndex = item.source_line_index;
    if (sourceLineIndex < 0 || !item.line_text.trim() || item.end_time <= item.start_time) return [];
    return [{
      id: item.id,
      youtubeId: item.video_id,
      songTitle: item.video_title,
      lineText: item.line_text,
      startTime: item.start_time,
      endTime: item.end_time,
      songId: typeof item.song_id === "string" ? item.song_id : "",
      hasHardcodedSubs: item.has_hardcoded_subs,
      authorId: typeof item.created_by === "string" ? item.created_by : null,
      sourceLineIndex,
      sourceLines,
      collectionId,
      collectionOwner: userId === collection.user_id,
    }];
  });
  return { id: collection.id, title: collection.title, isOwner: userId === collection.user_id, items };
}

function wordCount(item: CollectionLearningItem): number {
  return item.lineText.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function selectOnboardingSession(
  items: CollectionLearningItem[],
  completedItemIds: string[],
): CollectionLearningItem[] {
  const completed = new Set(completedItemIds);
  const remaining = items.filter((item) => !completed.has(item.id));
  const remainingSlots = Math.min(5, items.length) - completed.size;
  if (!remaining.length || remainingSlots <= 0) return [];

  const shortItems = remaining.filter((item) => wordCount(item) <= 5);
  const shortestWordCount = Math.min(...remaining.map(wordCount));
  const firstPhraseCandidates = shortItems.length > 0
    ? shortItems
    : remaining.filter((item) => wordCount(item) === shortestWordCount);
  const firstPhrase = firstPhraseCandidates[Math.floor(Math.random() * firstPhraseCandidates.length)];
  const rest = shuffle(remaining.filter((item) => item.id !== firstPhrase.id));
  return [firstPhrase, ...rest].slice(0, remainingSlots);
}

export function recordOnboardingPhrase(
  sourceLanguage: LearningLanguage,
  itemId: string,
  collectionItemCount: number,
): OnboardingProgress {
  const progress = readOnboardingProgress(sourceLanguage);
  if (progress.isCompleted || progress.completedItemIds.includes(itemId)) return progress;
  const completedItemIds = [...progress.completedItemIds, itemId];
  const isCompleted = completedItemIds.length >= Math.min(5, collectionItemCount);
  const nextProgress = { completedItemIds, isCompleted };
  writeOnboardingProgress(sourceLanguage, nextProgress);
  return nextProgress;
}
