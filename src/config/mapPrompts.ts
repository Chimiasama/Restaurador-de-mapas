import promptsData from '../../shared/mapPrompts.json';
import type { ColorizeStyleId, FantasyFontId, LabelCategory, MapTypeId } from '../types/app';

export interface MapTypeMeta {
  id: MapTypeId;
  rotulo: string;
  descricao: string;
  ocrRules: string;
  translationRules: string;
  preservationRules: string;
}

export interface LabelCategoryMeta {
  id: LabelCategory;
  rotulo: string;
  fonte: FantasyFontId;
  espacamento: number;
  maiusculas: boolean;
  negrito: boolean;
}

export const DEFAULT_MAP_TYPE: MapTypeId = promptsData.defaultMapType as MapTypeId;

export const MAP_TYPES: MapTypeMeta[] = (
  Object.entries(promptsData.mapTypes) as Array<
    [MapTypeId, Omit<MapTypeMeta, 'id'>]
  >
).map(([id, meta]) => ({ id, ...meta }));

export const LABEL_CATEGORIES: Record<LabelCategory, LabelCategoryMeta> = Object.fromEntries(
  (
    Object.entries(promptsData.labelCategories) as Array<
      [LabelCategory, Omit<LabelCategoryMeta, 'id'>]
    >
  ).map(([id, meta]) => [id, { id, ...meta }])
) as Record<LabelCategory, LabelCategoryMeta>;

export const LABEL_CATEGORY_LIST: LabelCategoryMeta[] = Object.values(LABEL_CATEGORIES);

export const STYLE_PROMPTS: Record<ColorizeStyleId, string> =
  promptsData.stylePrompts as Record<ColorizeStyleId, string>;

export function getMapTypeMeta(mapType: MapTypeId | undefined): MapTypeMeta {
  const key = mapType && mapType in promptsData.mapTypes ? mapType : DEFAULT_MAP_TYPE;
  return {
    id: key,
    ...(promptsData.mapTypes[key] as Omit<MapTypeMeta, 'id'>),
  };
}

export function getLabelCategoryMeta(category: LabelCategory | undefined): LabelCategoryMeta {
  if (category && category in LABEL_CATEGORIES) {
    return LABEL_CATEGORIES[category];
  }
  return LABEL_CATEGORIES.outro;
}

export function isValidLabelCategory(value: unknown): value is LabelCategory {
  return typeof value === 'string' && value in LABEL_CATEGORIES;
}

export function getCategoryStylePatch(category: LabelCategory | undefined): {
  fonte: FantasyFontId;
  espacamento: number;
  maiusculas: boolean;
  negrito: boolean;
  cor?: string;
} {
  const meta = getLabelCategoryMeta(category);
  const colorByCat: Partial<Record<LabelCategory, string>> = {
    oceano: '#2c4a63',
    mar: '#2c4a63',
    baia: '#2c4a63',
    rio: '#254f73',
    lago: '#254f73',
    floresta: '#2b4228',
    montanha: '#3a2f26',
  };
  return {
    fonte: meta.fonte,
    espacamento: meta.espacamento,
    maiusculas: meta.maiusculas,
    negrito: meta.negrito,
    ...(colorByCat[meta.id] ? { cor: colorByCat[meta.id] } : {}),
  };
}
