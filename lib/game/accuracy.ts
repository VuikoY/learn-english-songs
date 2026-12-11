export function calculateGameAccuracy(correct: number, mistakes: number): number {
  const attempts = Math.max(0, correct) + Math.max(0, mistakes);
  return attempts > 0
    ? Math.round(Math.max(0, correct) / attempts * 100)
    : 0;
}
