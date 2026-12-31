import type { GlossaryEntry, TranslationItem } from '../types/app';

export interface TranslationWarning {
  codigo: 'glossario' | 'numero' | 'inconsistencia' | 'comprimento';
  mensagem: string;
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(haystackNorm: string, needleNorm: string): boolean {
  if (!needleNorm) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(needleNorm)}(?:$|[^a-z0-9])`, 'i');
  return re.test(haystackNorm);
}

function extractNumbers(text: string): string[] {
  const matches = text.match(/\d+/g);
  return matches ? matches : [];
}

/**
 * Valida determinísticamente todas as traduções preenchidas contra:
 * 1) Regras do glossário (traduções fixas e termos marcados como MANTER ORIGINAL)
 * 2) Preservação de números e códigos
 * 3) Consistência interna (mesmo texto original traduzido diferente no mesmo mapa)
 * 4) Expansão de tamanho que pode prejudicar o encaixe visual na caixa
 */
export function validateTranslations(
  items: TranslationItem[],
  glossary: GlossaryEntry[]
): Map<string, TranslationWarning[]> {
  const warningsById = new Map<string, TranslationWarning[]>();
  const normalizedGlossary = glossary
    .map((g) => ({
      original: g.original.trim(),
      originalNorm: normalizeForMatch(g.original),
      traducao: g.traducao.trim(),
      traducaoNorm: normalizeForMatch(g.traducao),
      manterOriginal: Boolean(g.manterOriginal),
    }))
    .filter((g) => g.originalNorm.length > 0);

  // Mapa de consistência: textoOriginal normalizado -> conjunto de traduções normalizadas
  const seenTranslations = new Map<string, Map<string, string>>();
  for (const item of items) {
    if (item.status === 'ignorado') continue;
    const origNorm = normalizeForMatch(item.textoOriginal);
    const transTrim = item.textoTraduzido.trim();
    if (!origNorm || !transTrim) continue;
    const transNorm = normalizeForMatch(transTrim);
    let bucket = seenTranslations.get(origNorm);
    if (!bucket) {
      bucket = new Map<string, string>();
      seenTranslations.set(origNorm, bucket);
    }
    if (!bucket.has(transNorm)) {
      bucket.set(transNorm, transTrim);
    }
  }

  for (const item of items) {
    if (item.status === 'ignorado') continue;
    const transTrim = item.textoTraduzido.trim();
    if (!transTrim) continue;

    const list: TranslationWarning[] = [];
    const origNorm = normalizeForMatch(item.textoOriginal);
    const transNorm = normalizeForMatch(transTrim);

    // 1. Regras de glossário
    for (const g of normalizedGlossary) {
      if (!containsWholeTerm(origNorm, g.originalNorm)) continue;
      if (g.manterOriginal) {
        if (!containsWholeTerm(transNorm, g.originalNorm)) {
          list.push({
            codigo: 'glossario',
            mensagem: `Glossário exige manter "${g.original}" intacto.`,
          });
        }
      } else if (g.traducaoNorm && !containsWholeTerm(transNorm, g.traducaoNorm)) {
        list.push({
          codigo: 'glossario',
          mensagem: `Glossário espera "${g.traducao}" para "${g.original}".`,
        });
      }
    }

    // 2. Preservação de números
    const origNums = extractNumbers(item.textoOriginal);
    if (origNums.length > 0) {
      const transNums = extractNumbers(transTrim);
      const transCounts = new Map<string, number>();
      for (const n of transNums) transCounts.set(n, (transCounts.get(n) ?? 0) + 1);
      const missing: string[] = [];
      for (const n of origNums) {
        const left = transCounts.get(n) ?? 0;
        if (left > 0) {
          transCounts.set(n, left - 1);
        } else {
          missing.push(n);
        }
      }
      if (missing.length > 0) {
        list.push({
          codigo: 'numero',
          mensagem: `Número(s) ausente(s) na tradução: ${missing.join(', ')}.`,
        });
      }
    }

    // 3. Inconsistência no mesmo mapa
    const variants = seenTranslations.get(origNorm);
    if (variants && variants.size > 1) {
      const sampleList = Array.from(variants.values())
        .slice(0, 3)
        .map((v) => `"${v}"`)
        .join(', ');
      list.push({
        codigo: 'inconsistencia',
        mensagem: `Mesmo rótulo traduzido diferente no mapa: ${sampleList}.`,
      });
    }

    // 4. Comprimento excessivo (alerta visual p/ encaixe na caixa)
    const origLen = item.textoOriginal.trim().length;
    if (origLen >= 5 && transTrim.length > origLen * 2.1 + 4) {
      list.push({
        codigo: 'comprimento',
        mensagem: `Tradução muito mais longa que o original (${transTrim.length} vs ${origLen} caracteres) — confira o encaixe.`,
      });
    }

    if (list.length > 0) {
      warningsById.set(item.id, list);
    }
  }

  return warningsById;
}
