import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import PrivacyPage from "./PrivacyPage";
import { DICTIONARY } from "@/lib/i18n/dictionary";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const countryCode =
    requestHeaders.get("x-vercel-ip-country")
    ?? requestHeaders.get("cf-ipcountry")
    ?? requestHeaders.get("x-country-code")
    ?? undefined;
  const settings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
    countryCode,
  });
  const dictionary = DICTIONARY[settings.uiLanguage];
  return {
    title: `${dictionary["privacy.title"]} — LingoMix`,
    description: dictionary["privacy.intro"],
  };
}

export default function PrivacyRoute() {
  return <PrivacyPage />;
}
