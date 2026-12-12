export type AchievementEvent = {
  sniper?: boolean;
  sapper?: boolean;
  nightOwl?: boolean;
  earlyBird?: boolean;
  weekendEnglish?: boolean;
  firstSprint?: boolean;
  targetWords?: 100 | 200 | 500 | 1000;
  durationSeconds?: number;
  accuracy?: number;
};

export const ACHIEVEMENT_TOTAL = 23;

export type AchievementSyncResult = {
  newlyUnlocked: string[];
  isNewSprintRecord: boolean;
};

export async function syncAchievementEvent(event: AchievementEvent): Promise<AchievementSyncResult> {
  try {
    const response = await fetch("/api/achievements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    const result = await response.json().catch(() => null) as {
      achievements?: Array<{ achievement_id: string; newly_unlocked: boolean }>;
      isNewSprintRecord?: boolean;
    } | null;
    if (!response.ok || !result?.achievements) {
      return { newlyUnlocked: [], isNewSprintRecord: false };
    }
    return {
      newlyUnlocked: result.achievements
        .filter((achievement) => achievement.newly_unlocked)
        .map((achievement) => achievement.achievement_id),
      isNewSprintRecord: result.isNewSprintRecord === true,
    };
  } catch {
    return { newlyUnlocked: [], isNewSprintRecord: false };
  }
}
