"use client";

import Link from "next/link";
import { Copy, Mail, Send } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";

const SUPPORT_EMAIL = "lingomix.support@gmail.com";
const TELEGRAM_URL = "https://t.me/+M1gkES4suSo5NmE6";

export default function SupportPage() {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = SUPPORT_EMAIL;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pt-8">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">{t("support.title")}</h1>
        <p className="mt-2 hidden text-sm text-muted-foreground sm:block">{t("support.intro")}</p>
      </header>

      <section className="rounded-lg border border-border/70 bg-card p-4 sm:p-5" aria-labelledby="support-contact-title">
        <h2 id="support-contact-title" className="text-lg font-semibold">{t("support.contactsTitle")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <article className="rounded-lg border border-border/70 bg-background p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Mail className="size-4 text-primary" aria-hidden="true" />
              {t("support.emailTitle")}
            </div>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-2 block break-all text-sm text-primary underline-offset-4 hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
            <button
              type="button"
              onClick={() => void copyEmail()}
              className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Copy className="size-4" aria-hidden="true" />
              {copied ? t("support.copied") : t("support.copyEmail")}
            </button>
            <p className="sr-only" role="status" aria-live="polite">{copied ? t("support.copied") : ""}</p>
          </article>

          <article className="rounded-lg border border-border/70 bg-background p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Send className="size-4 text-[#229ED9]" aria-hidden="true" />
              {t("support.telegramTitle")}
            </div>
            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-9 items-center rounded-md border border-border bg-secondary px-3 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("support.telegramLink")}
            </a>
          </article>
        </div>
      </section>

      <section className="mt-5" aria-labelledby="support-faq-title">
        <h2 id="support-faq-title" className="text-lg font-semibold">{t("support.faqTitle")}</h2>
        <div className="mt-3 space-y-2">
          {([
            ["support.faqReviewQuestion", "support.faqReviewAnswer"],
            ["support.faqYoutubeQuestion", "support.faqYoutubeAnswer"],
            ["support.faqYoutubeRemovalQuestion", "support.faqYoutubeRemovalAnswer"],
            ["support.faqFeatureQuestion", "support.faqFeatureAnswer"],
            ["support.faqDeleteQuestion", "support.faqDeleteAnswer"],
          ] as const).map(([questionKey, answerKey]) => (
            <details key={questionKey} className="group rounded-lg border border-border/70 bg-card px-4 py-3">
              <summary className="cursor-pointer list-none pr-6 text-sm font-semibold marker:hidden">
                <h3 className="inline text-sm font-semibold">{t(questionKey)}</h3>
              </summary>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{t(answerKey)}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("support.backHome")}
        </Link>
      </div>
    </main>
  );
}
