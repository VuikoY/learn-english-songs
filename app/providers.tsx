"use client";

import type { ReactNode } from "react";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DailyWordCounterProvider } from "@/context/DailyWordCounterContext";
import { TrainingStatsProvider } from "@/context/TrainingStatsContext";
import type { LanguageSettings } from "@/types/game";
import AchievementToast from "@/components/AchievementToast";
import PostHogProvider from "@/components/PostHogProvider";
import { MistakeTrackingProvider } from "@/context/MistakeTrackingContext";
import CookieConsentBanner from "@/components/CookieConsentBanner";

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
          <TrainingStatsProvider>
            <MistakeTrackingProvider>
              {children}
              <AchievementToast />
              <CookieConsentBanner />
            </MistakeTrackingProvider>
          </TrainingStatsProvider>
        </DailyWordCounterProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}
