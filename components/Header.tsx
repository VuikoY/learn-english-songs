"use client";

// components/Header.tsx
// Site header with the logo, language selector, and vocabulary link.

import Link from "next/link";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import FavoritesNavLink from "@/components/FavoritesNavLink";
import useFavoritesCount from "@/components/useFavoritesCount";
import AuthLink from "@/components/AuthLink";
import GlobalSearch from "@/components/GlobalSearch";
import { buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { BookMarked, Clapperboard, Search, Shuffle } from "lucide-react";
import { useState } from "react";

export default function Header() {
  const { t } = useLanguage();
  const favoriteCount = useFavoritesCount();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  return (
    <header className="relative z-50 w-full overflow-x-clip border-b border-border bg-card/85 shadow-sm backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-7xl flex-nowrap items-center justify-between gap-x-1 px-2 py-2 sm:h-14 sm:gap-x-2 sm:px-4 sm:py-0">
        <Link href="/" className="inline-flex shrink-0 items-center gap-1 font-semibold tracking-tight text-sm sm:gap-1.5 sm:text-base">
          <Shuffle className="size-4" aria-hidden="true" />
          LingoMix
        </Link>

        <nav className="flex shrink-0 items-center justify-between gap-1.5 xs:gap-2 sm:order-2 sm:ml-auto sm:gap-4">
          <LanguageSwitcher />
          <Link href="/media" aria-label={t("nav.media")} title={t("nav.media")} className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5 p-1 sm:px-3 sm:py-0" })}>
            <Clapperboard className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t("nav.media")}</span>
          </Link>
          <Link href="/collections" aria-label={t("nav.collections")} title={t("nav.collections")} className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5 p-1 sm:px-3 sm:py-0" })}>
            <BookMarked className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t("nav.collections")}</span>
          </Link>
          <FavoritesNavLink count={favoriteCount} />
          <button type="button" aria-label={t("globalSearch.placeholder")} aria-expanded={mobileSearchOpen} onClick={() => setMobileSearchOpen((open) => !open)} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-muted sm:hidden">
            <Search className="size-4" aria-hidden="true" />
          </button>
          <AuthLink favoriteCount={favoriteCount} />
        </nav>
        <div className={`${mobileSearchOpen ? "flex" : "hidden"} absolute left-2 right-2 top-full z-[60] min-w-0 sm:static sm:order-1 sm:mx-4 sm:flex sm:w-auto sm:flex-1 sm:justify-center`}>
          <GlobalSearch />
        </div>
      </div>
    </header>
  );
}
