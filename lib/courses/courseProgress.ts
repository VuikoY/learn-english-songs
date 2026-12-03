export type CourseProgressInput = {
  phraseCount: number;
  completedPhraseCount: number;
  requiredReviewRounds: number;
  completedReviewRounds: number;
  currentReviewPhrase?: number;
};

export function normalizeCoursePhrase(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
}

export function calculateCourseProgress({
  phraseCount,
  completedPhraseCount,
  requiredReviewRounds,
  completedReviewRounds,
  currentReviewPhrase = 0,
}: CourseProgressInput): number {
  if (phraseCount <= 0 || requiredReviewRounds < 1) return 0;

  const totalPhrases = phraseCount * (requiredReviewRounds + 1);
  const completed = Math.min(
    totalPhrases,
    Math.max(0, completedPhraseCount)
      + Math.min(requiredReviewRounds, Math.max(0, completedReviewRounds)) * phraseCount
      + Math.min(Math.max(0, currentReviewPhrase), phraseCount),
  );

  return Math.round(completed / totalPhrases * 100);
}
