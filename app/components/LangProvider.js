'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DICT, formatDateTimeLocale, formatNumberLocale, getFieldLabel, translateProblem } from '@/lib/i18n';

const STORAGE_KEY = 'nbtc_lang';
const LangContext = createContext(null);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState('th');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'th') {
        setLangState(saved);
      }
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = DICT[lang].appTitle;
  }, [lang]);

  const setLang = useCallback((next) => {
    const valid = next === 'en' ? 'en' : 'th';
    setLangState(valid);
    try {
      window.localStorage.setItem(STORAGE_KEY, valid);
    } catch {}
  }, []);

  const t = useCallback(
    (key, vars) => {
      const template = DICT[lang]?.[key] ?? DICT.th[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
    },
    [lang]
  );

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t,
      fmtNum: (n) => formatNumberLocale(n, lang),
      fmtDT: (iso) => formatDateTimeLocale(iso, lang),
      trProblem: (text) => translateProblem(text, lang),
      fieldLabel: (key) => getFieldLabel(key, lang),
    }),
    [lang, setLang, t]
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) {
    throw new Error('useLang must be used within LangProvider');
  }
  return ctx;
}
