"use client";

import LegalPage from "@/components/LegalPage";

export default function PrivacyPage() {
  return (
    <LegalPage
      titleKey="privacy.title"
      introKey="privacy.intro"
      updatedKey="privacy.updated"
      sections={[
        { titleKey: "privacy.accountTitle", textKey: "privacy.accountText" },
        { titleKey: "privacy.progressTitle", textKey: "privacy.progressText" },
        { titleKey: "privacy.youtubeTitle", textKey: "privacy.youtubeText" },
        { titleKey: "privacy.localTitle", textKey: "privacy.localText" },
        { titleKey: "privacy.analyticsTitle", textKey: "privacy.analyticsText" },
        { titleKey: "privacy.contactTitle", textKey: "privacy.contactText" },
      ]}
    />
  );
}
