"use client";

import type { ReactNode } from "react";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DailyWordCounterProvider } from "@/context/DailyWordCounterContext";
import { TrainingStatsProvider } from "@/context/TrainingStatsContext";
import type { LanguageSettings } from "@/types/game";
import AchievementToast from "@/components/AchievementToast";
import PostHogProvider from "@/components/PostHogProvider";

export default function Providers({ children, initialSettings }: { children: ReactNode; initialSettings: LanguageSettings }) {
  return (
    <AuthProvider>
      <PostHogProvider />
      <LanguageProvider initialSettings={initialSettings}>
        <DailyWordCounterProvider>
          <TrainingStatsProvider>
            {children}
            <AchievementToast />
          </TrainingStatsProvider>
        </DailyWordCounterProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}
