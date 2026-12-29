"use client";

import type { ReactNode } from "react";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DailyWordCounterProvider } from "@/context/DailyWordCounterContext";
import { TrainingStatsProvider } from "@/context/TrainingStatsContext";
import type { LanguageSettings } from "@/types/game";
import AchievementToast from "@/components/AchievementToast";
import PostHogProvider from "@/components/PostHogProvider";
import { VideoVisibilityProvider } from "@/context/VideoVisibilityContext";
import { MistakeTrackingProvider } from "@/context/MistakeTrackingContext";

export default function Providers({
  children,
  initialSettings,
  hasSavedSettings,
  hasSavedUiLanguage,
  countryCode,
}: {
  children: ReactNode;
  initialSettings: LanguageSettings;
  hasSavedSettings: boolean;
  hasSavedUiLanguage: boolean;
  countryCode?: string;
}) {
  return (
    <AuthProvider>
      <PostHogProvider />
      <LanguageProvider
        initialSettings={initialSettings}
        hasSavedSettings={hasSavedSettings}
        hasSavedUiLanguage={hasSavedUiLanguage}
        countryCode={countryCode}
      >
        <DailyWordCounterProvider>
          <VideoVisibilityProvider>
            <TrainingStatsProvider>
              <MistakeTrackingProvider>
                {children}
                <AchievementToast />
              </MistakeTrackingProvider>
            </TrainingStatsProvider>
          </VideoVisibilityProvider>
        </DailyWordCounterProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}
