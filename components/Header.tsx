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
import { BookMarked, ChevronDown, Clapperboard, Search, Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function Header() {
  const { t } = useLanguage();
  const favoriteCount = useFavoritesCount();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const studyMenuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !studyMenuRef.current?.contains(event.target)) {
        studyMenuRef.current?.removeAttribute("open");
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") studyMenuRef.current?.removeAttribute("open");
    }

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <header className="relative z-50 w-full overflow-x-clip border-b border-border bg-card/85 shadow-sm backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-[1440px] flex-nowrap items-center justify-between gap-x-1 px-2 py-2 sm:h-14 sm:gap-x-2 sm:px-4 sm:py-0">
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
          <details ref={studyMenuRef} className="relative shrink-0">
            <summary aria-label={t("nav.study")} title={t("nav.study")} className={buttonVariants({ variant: "ghost", size: "sm", className: "list-none gap-1.5 p-1 sm:px-3 sm:py-0 [&::-webkit-details-marker]:hidden" })}>
              <BookMarked className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t("nav.study")}</span>
              <ChevronDown className="hidden size-3 sm:block" aria-hidden="true" />
            </summary>
            <div className="absolute right-0 z-[70] mt-2 w-48 max-w-[calc(100vw-1rem)] rounded-xl border bg-background p-1.5 shadow-lg sm:right-auto sm:left-0">
              <Link href="/courses" className="block rounded-md px-3 py-2 text-sm hover:bg-muted">{t("nav.courses")}</Link>
              <Link href="/collections" className="block rounded-md px-3 py-2 text-sm hover:bg-muted">{t("nav.collections")}</Link>
            </div>
          </details>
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
