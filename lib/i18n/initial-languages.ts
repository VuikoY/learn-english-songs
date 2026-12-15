import { isLanguage, isLearningLanguage, type Language, type LanguageSettings } from "@/types/game";

type InitialLanguageOptions = {
  settingsCookie?: string;
  uiLanguageCookie?: string;
  acceptLanguage?: string;
  browserLanguage?: string;
  countryCode?: string;
  savedSettings?: Partial<LanguageSettings> | null;
};

const FALLBACK_LANGUAGE: Language = "uk";

function parseSettingsCookie(value?: string): Partial<LanguageSettings> | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as Partial<LanguageSettings>;
  } catch {
    try {
      return JSON.parse(decodeURIComponent(value)) as Partial<LanguageSettings>;
    } catch {
      return null;
    }
  }
}

function languageFromTag(value?: string): Language | null {
  const language = value?.trim().split(/[-_,;]/u)[0]?.toLowerCase();
  return isLanguage(language) ? language : null;
}

function languageFromCountry(countryCode?: string): Language | null {
  switch (countryCode?.trim().toUpperCase()) {
    case "UA": return "uk";
    case "PL": return "pl";
    case "RU": return "ru";
    case "ES": return "es";
    default: return null;
  }
}

function preferredNativeLanguage(options: InitialLanguageOptions): Language {
  const browserLanguage = languageFromTag(options.browserLanguage ?? options.acceptLanguage);
  if (browserLanguage && browserLanguage !== "en") return browserLanguage;
  return languageFromCountry(options.countryCode) ?? FALLBACK_LANGUAGE;
}

/** Resolves a single initial language tuple for both SSR and client initialization. */
export function getInitialLanguages(options: InitialLanguageOptions = {}): LanguageSettings {
  const saved = options.savedSettings ?? parseSettingsCookie(options.settingsCookie) ?? {};
  const nativeLanguage = isLanguage(saved.targetLanguage)
    ? saved.targetLanguage
    : preferredNativeLanguage(options);
  const defaultLearningLanguage = nativeLanguage === "en" ? "pl" : "en";
  const learningLanguage = isLearningLanguage(saved.sourceLanguage) && saved.sourceLanguage !== nativeLanguage
    ? saved.sourceLanguage
    : defaultLearningLanguage;

  return {
    uiLanguage: isLanguage(saved.uiLanguage)
      ? saved.uiLanguage
      : isLanguage(options.uiLanguageCookie)
        ? options.uiLanguageCookie
        : nativeLanguage,
    targetLanguage: nativeLanguage,
    sourceLanguage: learningLanguage,
  };
}
