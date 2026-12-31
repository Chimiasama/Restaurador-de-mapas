import type { GlossaryEntry } from '../types/app';

const GLOSSARY_KEY = 'restaurador_mapas_glossario_v1';

export const DEFAULT_GLOSSARY: GlossaryEntry[] = [
  { id: 'gl-river', original: 'River', traducao: 'Rio', manterOriginal: false },
  { id: 'gl-forest', original: 'Forest', traducao: 'Floresta', manterOriginal: false },
  { id: 'gl-pine-forest', original: 'Pine Forest', traducao: 'Floresta de Pinheiros', manterOriginal: false },
  { id: 'gl-peaks', original: 'Peaks', traducao: 'Picos', manterOriginal: false },
  { id: 'gl-hills', original: 'Hills', traducao: 'Colinas', manterOriginal: false },
  { id: 'gl-marsh', original: 'Marsh', traducao: 'Pântano', manterOriginal: false },
  { id: 'gl-sea', original: 'Sea', traducao: 'Mar', manterOriginal: false },
  { id: 'gl-keep', original: 'Keep', traducao: 'Fortaleza', manterOriginal: false },
  { id: 'gl-citadel', original: 'Citadel', traducao: 'Cidadela', manterOriginal: false },
  { id: 'gl-dungeon', original: 'Dungeon', traducao: 'Masmorra', manterOriginal: false },
  { id: 'gl-highway', original: "King's Highway", traducao: 'Estrada Real', manterOriginal: false },
  { id: 'gl-bend', original: "River's Bend", traducao: 'Curva do Rio', manterOriginal: false },
];

export function createGlossaryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `gl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadGlossary(): GlossaryEntry[] {
  if (typeof localStorage === 'undefined') return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
  try {
    const raw = localStorage.getItem(GLOSSARY_KEY);
    if (!raw) return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
    return parsed
      .filter((item) => item && typeof item.original === 'string')
      .map((item) => ({
        id: typeof item.id === 'string' ? item.id : createGlossaryId(),
        original: item.original,
        traducao: typeof item.traducao === 'string' ? item.traducao : '',
        manterOriginal: Boolean(item.manterOriginal),
      }));
  } catch {
    return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
  }
}

export function saveGlossary(entries: GlossaryEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(GLOSSARY_KEY, JSON.stringify(entries));
}
