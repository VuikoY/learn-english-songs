"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";

export default function FavoritesNavLink({ count, menuItem = false }: { count: number; menuItem?: boolean }) {
  const { t } = useLanguage();
  const className = menuItem
    ? "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted"
    : buttonVariants({ variant: "ghost", size: "sm", className: "hidden shrink-0 gap-0.5 p-1 xs:gap-1 sm:flex sm:gap-1.5 sm:px-3 sm:py-0" });

  return <Link href="/favorites" className={className}>
    <span className={`inline-flex items-center ${menuItem ? "gap-2" : ""}`}>
      <Heart className="size-4" aria-hidden="true" />
      <span className={menuItem ? "" : "hidden sm:inline"}>{t("nav.favorites")}</span>
    </span>
    {count > 0 && <span className="rounded bg-primary px-1 text-[10px] text-primary-foreground sm:px-1.5 sm:text-xs">{count}</span>}
  </Link>;
}
