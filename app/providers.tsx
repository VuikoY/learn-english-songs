"use client";

import { useEffect, type ReactNode } from "react";
import { LanguageProvider, useLanguage } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DailyWordCounterProvider } from "@/context/DailyWordCounterContext";
import { TrainingStatsProvider } from "@/context/TrainingStatsContext";
import type { LanguageSettings } from "@/types/game";
import AchievementToast from "@/components/AchievementToast";
import PostHogProvider from "@/components/PostHogProvider";
import { MistakeTrackingProvider } from "@/context/MistakeTrackingContext";
import CookieConsentBanner from "@/components/CookieConsentBanner";

function LocalizedMetadata() {
  const { t, uiLanguage } = useLanguage();

  useEffect(() => {
    document.title = t("seo.metaTitle");
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t("seo.metaDescription");
  }, [t, uiLanguage]);

  return null;
}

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
              <LocalizedMetadata />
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
