import { DEFAULT_GEMINI_MODELS } from '../config/geminiConfig';
import type { AppSettings } from '../types/app';

const STORAGE_KEY = 'restaurador_mapas_settings_v1';

export function getDefaultSettings(): AppSettings {
  return {
    theme: 'dark',
    geminiApiKey: '',
    geminiModels: { ...DEFAULT_GEMINI_MODELS },
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (typeof localStorage === 'undefined') return defaults;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;

    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
      geminiModels: {
        detectarTexto:
          typeof parsed.geminiModels?.detectarTexto === 'string'
            ? parsed.geminiModels.detectarTexto
            : defaults.geminiModels.detectarTexto,
        traduzir:
          typeof parsed.geminiModels?.traduzir === 'string'
            ? parsed.geminiModels.traduzir
            : defaults.geminiModels.traduzir,
        apagarTexto:
          typeof parsed.geminiModels?.apagarTexto === 'string'
            ? parsed.geminiModels.apagarTexto
            : defaults.geminiModels.apagarTexto,
        ampliar:
          typeof parsed.geminiModels?.ampliar === 'string'
            ? parsed.geminiModels.ampliar
            : defaults.geminiModels.ampliar,
        colorir:
          typeof parsed.geminiModels?.colorir === 'string'
            ? parsed.geminiModels.colorir
            : defaults.geminiModels.colorir,
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function applyThemeToDocument(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}
