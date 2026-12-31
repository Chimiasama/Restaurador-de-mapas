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
  { id: 'gl-bay', original: 'Bay', traducao: 'Baía', manterOriginal: false },
  { id: 'gl-lake', original: 'Lake', traducao: 'Lago', manterOriginal: false },
  { id: 'gl-mountains', original: 'Mountains', traducao: 'Montanhas', manterOriginal: false },
  { id: 'gl-desert', original: 'Desert', traducao: 'Deserto', manterOriginal: false },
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

export function sanitizeGlossaryEntries(raw: unknown): GlossaryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && typeof (item as Record<string, unknown>).original === 'string'
    )
    .map((item) => {
      const original = String(item.original).trim();
      const manterOriginal = Boolean(item.manterOriginal);
      const traducao = manterOriginal
        ? original
        : typeof item.traducao === 'string'
          ? item.traducao.trim()
          : original;
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id : createGlossaryId(),
        original,
        traducao,
        manterOriginal,
      };
    })
    .filter((entry) => entry.original.length > 0);
}

/**
 * Mescla glossário global com glossário específico do projeto/campanha.
 * Entradas do projeto têm prioridade sobre entradas globais com o mesmo termo original.
 */
export function mergeGlossaries(
  globalEntries: GlossaryEntry[],
  projectEntries: GlossaryEntry[] | undefined
): GlossaryEntry[] {
  if (!projectEntries || projectEntries.length === 0) return globalEntries;
  const projectKeys = new Set(
    projectEntries.map((e) => e.original.trim().toLowerCase())
  );
  const filteredGlobal = globalEntries.filter(
    (e) => !projectKeys.has(e.original.trim().toLowerCase())
  );
  return [...projectEntries, ...filteredGlobal];
}

export function serializeGlossaryToJson(entries: GlossaryEntry[]): string {
  return JSON.stringify(
    {
      formato: 'restaurador-mapas-glossario',
      versao: 1,
      termos: entries.map(({ original, traducao, manterOriginal }) => ({
        original,
        traducao,
        manterOriginal,
      })),
    },
    null,
    2
  );
}

export function parseGlossaryFromJson(rawJson: string): GlossaryEntry[] {
  const parsed = JSON.parse(rawJson) as unknown;
  if (Array.isArray(parsed)) {
    return sanitizeGlossaryEntries(parsed);
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { termos?: unknown }).termos)
  ) {
    return sanitizeGlossaryEntries((parsed as { termos: unknown }).termos);
  }
  throw new Error('Arquivo JSON inválido: esperado uma lista de termos ou objeto com "termos".');
}

export function loadGlossary(): GlossaryEntry[] {
  if (typeof localStorage === 'undefined') return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
  try {
    const raw = localStorage.getItem(GLOSSARY_KEY);
    if (!raw) return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
    return sanitizeGlossaryEntries(parsed);
  } catch {
    return DEFAULT_GLOSSARY.map((e) => ({ ...e }));
  }
}

export function saveGlossary(entries: GlossaryEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(GLOSSARY_KEY, JSON.stringify(entries));
}
