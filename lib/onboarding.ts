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
    .select("id,title,user_id")
    .eq("id", collectionId)
    .eq("source_language", sourceLanguage)
    .eq("is_public", true)
    .maybeSingle();
  if (collectionError) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");
  if (!collection) return null;

  const { data: itemRows, error: itemError } = await db
    .from("collection_items")
    .select("id,song_id,video_id,video_title,line_text,start_time,end_time")
    .eq("collection_id", collectionId)

    .order("created_at", { ascending: true });
  if (itemError) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");

  const songIds = [...new Set((itemRows ?? []).flatMap((item) => item.song_id ? [item.song_id] : []))];
  const { data: songRows, error: songError } = songIds.length > 0
    ? await db.from("songs").select("id,youtube_id,title,created_by,broken_at,has_hardcoded_subs,transcripts(lines_json)").in("id", songIds)
    : { data: [], error: null };
  if (songError) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");

  const songsById = new Map((songRows ?? []).map((song) => [song.id, song]));
  const videoIds = [...new Set((itemRows ?? []).flatMap((item) => item.video_id ? [item.video_id] : []))];
  const { data: videoSongs, error: videoSongsError } = videoIds.length
    ? await db.from("songs").select("youtube_id,has_hardcoded_subs").in("youtube_id", videoIds)
    : { data: [], error: null };
  if (videoSongsError) throw new Error("ONBOARDING_COLLECTION_LOAD_FAILED");
  const hardcodedSubsByVideoId = new Map((videoSongs ?? []).map((song) => [song.youtube_id, song.has_hardcoded_subs]));
  const items = (itemRows ?? []).flatMap((item): CollectionLearningItem[] => {
    const song = item.song_id ? songsById.get(item.song_id) : undefined;

    const youtubeId = song?.youtube_id ?? item.video_id;
    const songTitle = song?.title ?? item.video_title;
    if (!youtubeId || !songTitle || !item.line_text.trim()) return [];
    const transcript = song ? (Array.isArray(song.transcripts) ? song.transcripts[0] : song.transcripts) : null;
    const sourceLines = Array.isArray(transcript?.lines_json)
      ? transcript.lines_json as unknown as LyricLine[]
      : [];
    const startTime = Number(item.start_time);
    const endTime = Number(item.end_time);
    if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return [];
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
      hasHardcodedSubs: hardcodedSubsByVideoId.get(youtubeId) ?? song?.has_hardcoded_subs ?? false,
      authorId: song?.created_by ?? null,
      sourceLineIndex: sourceLineIndex < 0 ? null : sourceLineIndex,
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
