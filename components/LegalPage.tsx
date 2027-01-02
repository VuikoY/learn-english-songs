"use client";

import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/dictionary";

const SUPPORT_EMAIL = "lingomix.support@gmail.com";

function renderText(text: string) {
  const parts = text.split(SUPPORT_EMAIL);
  if (parts.length === 1) return text;

  return parts.flatMap((part, index) => (
    index === parts.length - 1
      ? [part]
      : [part, (
          <strong key={`email-${index}`}>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-primary underline underline-offset-4"
            >
              {SUPPORT_EMAIL}
            </a>
          </strong>
        )]
  ));
}

type LegalSection = {
  titleKey: TranslationKey;
  textKey: TranslationKey;
};

export default function LegalPage({
  titleKey,
  introKey,
  updatedKey,
  sections,
}: {
  titleKey: TranslationKey;
  introKey: TranslationKey;
  updatedKey: TranslationKey;
  sections: LegalSection[];
}) {
  const { t } = useLanguage();

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">{t(titleKey)}</h1>
        <p className="mt-2 hidden text-sm text-muted-foreground sm:block">{t(introKey)}</p>
      </header>

      <p className="mb-5 text-xs text-muted-foreground">{t(updatedKey)}</p>

      <div className="space-y-3">
        {sections.map((section) => (
          <section
            key={section.titleKey}
            className="rounded-lg border border-border/70 bg-card p-4 sm:p-5"
          >
            <h2 className="text-lg font-semibold">{t(section.titleKey)}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {renderText(t(section.textKey))}
            </p>
          </section>
        ))}
      </div>

      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("legal.backHome")}
        </Link>
      </div>
    </main>
  );
}
