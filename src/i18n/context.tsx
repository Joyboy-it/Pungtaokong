"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { Language } from "./index";

const LanguageContext = createContext<Language>("th");

export function LanguageProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): Language {
  return useContext(LanguageContext);
}
