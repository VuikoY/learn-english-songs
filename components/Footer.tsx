"use client";

import Link from "next/link";
import { MessageCircle, Music2, Play, Send } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

const socialLinks = [
  {
    label: "Telegram",
    href: "https://t.me/+M1gkES4suSo5NmE6",
    icon: Send,
    iconClassName: "text-[#229ED9]",
    hoverClassName: "hover:bg-[#229ED9]/10",
  },
  {
    label: "YouTube",
    href: "https://www.youtube.com/@LingoMix-k5p",
    icon: Play,
    iconClassName: "text-[#FF0033]",
    hoverClassName: "hover:bg-[#FF0033]/10",
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/lingomix/",
    icon: MessageCircle,
    iconClassName: "text-[#1877F2]",
    hoverClassName: "hover:bg-[#1877F2]/10",
  },
  {
    label: "TikTok",
    href: "https://www.tiktok.com/@lingomix.app",
    icon: Music2,
    iconClassName: "text-[#111111] dark:text-[#E8ECEF]",
    hoverClassName: "hover:bg-[#111111]/10 dark:hover:bg-white/10",
  },
] as const;

export default function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="mt-auto w-full border-t border-border/70 bg-[#e9edf1] text-muted-foreground dark:bg-[#12171c]">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center justify-between gap-3 px-4 py-4 text-sm sm:flex-row sm:px-6">
        <nav aria-label="Social media" className="flex flex-wrap items-center justify-center gap-1 sm:justify-start">
          {socialLinks.map(({ label, href, icon: Icon, iconClassName, hoverClassName }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${hoverClassName}`}
            >
              <Icon className={`size-4 ${iconClassName}`} aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:justify-end">
          <Link href="/privacy" className="transition-colors hover:text-foreground">
            {t("footer.privacy")}
          </Link>
          <Link href="/terms" className="transition-colors hover:text-foreground">
            {t("footer.terms")}
          </Link>
          <Link href="/support" className="transition-colors hover:text-foreground">
            {t("footer.support")}
          </Link>
          <span>© 2027 LingoMix</span>
        </div>
      </div>
    </footer>
  );
}
