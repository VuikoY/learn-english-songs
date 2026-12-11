export type AchievementEvent = {
  sniper?: boolean;
  sapper?: boolean;
  nightOwl?: boolean;
  earlyBird?: boolean;
  weekendEnglish?: boolean;
};

export async function syncAchievementEvent(event: AchievementEvent): Promise<string[]> {
  try {
    const response = await fetch("/api/achievements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    const result = await response.json().catch(() => null) as {
      achievements?: Array<{ achievement_id: string; newly_unlocked: boolean }>;
    } | null;
    if (!response.ok || !result?.achievements) return [];
    return result.achievements
      .filter((achievement) => achievement.newly_unlocked)
      .map((achievement) => achievement.achievement_id);
  } catch {
    return [];
  }
}
