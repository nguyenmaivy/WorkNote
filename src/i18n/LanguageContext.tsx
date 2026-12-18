import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type UiLanguage = "vi" | "en";

const STORAGE_KEY = "worknote_ui_lang";

interface LanguageContextValue {
  lang: UiLanguage;
  setLang: (lang: UiLanguage) => void;
  toggleLang: () => void;
  t: (vi: string, en: string) => string;
}

function getInitialLanguage(): UiLanguage {
  if (typeof window === "undefined") return "vi";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "vi" || saved === "en") return saved;
  } catch {
    // Ignore storage access errors
  }
  return "vi";
}

const defaultValue: LanguageContextValue = {
  lang: "vi",
  setLang: () => {},
  toggleLang: () => {},
  t: (vi) => vi,
};

const LanguageContext = createContext<LanguageContextValue>(defaultValue);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<UiLanguage>(getInitialLanguage);

  const setLang = useCallback((next: UiLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "vi" ? "en" : "vi");
  }, [lang, setLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === "vi" ? "WorkNote — VietLearn AI Lab" : "WorkNote — VietLearn AI Lab";
  }, [lang]);

  const t = useCallback((vi: string, en: string) => (lang === "vi" ? vi : en), [lang]);

  const value = useMemo(
    () => ({ lang, setLang, toggleLang, t }),
    [lang, setLang, toggleLang, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
