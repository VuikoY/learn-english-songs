"use client";

import LegalPage from "@/components/LegalPage";

export default function TermsPage() {
  return (
    <LegalPage
      titleKey="terms.title"
      introKey="terms.intro"
      updatedKey="terms.updated"
      sections={[
        { titleKey: "terms.serviceTitle", textKey: "terms.serviceText" },
        { titleKey: "terms.accountTitle", textKey: "terms.accountText" },
        { titleKey: "terms.contentTitle", textKey: "terms.contentText" },
        { titleKey: "terms.youtubeTitle", textKey: "terms.youtubeText" },
        { titleKey: "terms.acceptableTitle", textKey: "terms.acceptableText" },
        { titleKey: "terms.liabilityTitle", textKey: "terms.liabilityText" },
        { titleKey: "terms.changesTitle", textKey: "terms.changesText" },
        { titleKey: "terms.contactTitle", textKey: "terms.contactText" },
      ]}
    />
  );
}
