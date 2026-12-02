export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14] as const;

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export type CollectionCompletionRecord = {
  collectionId: string;
  isCompleted: boolean;
  completedAt: string | null;
};

export function getCollectionsCompletedAt(
  collectionIds: readonly string[],
  records: readonly CollectionCompletionRecord[],
): string | null {
  if (!collectionIds.length) return null;

  const completedAtByCollection = new Map<string, number>();
  for (const record of records) {
    if (!record.isCompleted || !record.completedAt) continue;
    const timestamp = Date.parse(record.completedAt);
    if (!Number.isFinite(timestamp)) continue;
    const previous = completedAtByCollection.get(record.collectionId);
    if (previous === undefined || timestamp < previous) {
      completedAtByCollection.set(record.collectionId, timestamp);
    }
  }

  let latestCompletion = 0;
  for (const collectionId of collectionIds) {
    const completedAt = completedAtByCollection.get(collectionId);
    if (completedAt === undefined) return null;
    latestCompletion = Math.max(latestCompletion, completedAt);
  }
  return new Date(latestCompletion).toISOString();
}

export function getNextReviewAt(
  completedRounds: number,
  totalRounds: number,
  collectionsCompletedAt: string | null,
  lastMixCompletedAt: string | null,
): string | null {
  if (
    !Number.isInteger(completedRounds) ||
    !Number.isInteger(totalRounds) ||
    completedRounds < 0 ||
    completedRounds >= totalRounds ||
    totalRounds < 1 ||
    totalRounds > REVIEW_INTERVALS_DAYS.length
  ) return null;

  const anchor = completedRounds === 0 ? collectionsCompletedAt : lastMixCompletedAt;
  const intervalDays = REVIEW_INTERVALS_DAYS[completedRounds];
  if (!anchor || intervalDays === undefined) return null;
  const anchorTimestamp = Date.parse(anchor);
  if (!Number.isFinite(anchorTimestamp)) return null;
  return new Date(anchorTimestamp + intervalDays * DAY_IN_MILLISECONDS).toISOString();
}
