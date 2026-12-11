"use client";

import type { ReactNode } from "react";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DailyWordCounterProvider } from "@/context/DailyWordCounterContext";
import { TrainingStatsProvider } from "@/context/TrainingStatsContext";
import type { LanguageSettings } from "@/types/game";
import AchievementToast from "@/components/AchievementToast";

export default function Providers({ children, initialSettings }: { children: ReactNode; initialSettings: LanguageSettings }) {
  return (
    <AuthProvider>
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
