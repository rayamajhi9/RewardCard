"use client";

import { createContext, useContext, useMemo } from "react";
import { translator, type Lang, type T } from "./index";

const LangContext = createContext<Lang>("en");

// Pages pick the language on the server and hand it down; client components
// read it with useT().
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useT(): T {
  const lang = useContext(LangContext);
  return useMemo(() => translator(lang), [lang]);
}

export function useLang(): Lang {
  return useContext(LangContext);
}
