import type { DetectedTextRegion } from '../ai/types';

export interface ImageTile {
  index: number;
  /** Origem em pixels absolutos da imagem original */
  offsetX: number;
  offsetY: number;
  /** Dimensões do recorte na imagem original */
  width: number;
  height: number;
  /** Imagem codificada em base64 (sem prefixo data:) */
  base64: string;
  mimeType: 'image/jpeg';
  /** Distância mínima normalizada até borda interna do tile (para desempate de sobreposição) */
  isEdgeXStart: boolean;
  isEdgeXEnd: boolean;
  isEdgeYStart: boolean;
  isEdgeYEnd: boolean;
}

export interface RawModelTextDetection {
  texto?: string;
  categoria?: string;
  x?: number;
  y?: number;
  largura?: number;
  altura?: number;
  angulo?: number;
  tamanho?: number;
  cor?: string;
  curvatura?: number;
  maiusculas?: boolean;
}

interface CandidateDetection extends DetectedTextRegion {
  edgePenalty: number;
}

/**
 * Divide mapas grandes em blocos (tiles) com sobreposição de ~20% para que
 * nenhum rótulo seja cortado na fronteira entre recortes.
 * Mapas pequenos/médios (<= 1450 px) são enviados em bloco único.
 */
export async function sliceImageIntoTiles(
  blob: Blob,
  imgWidth: number,
  imgHeight: number,
  options?: {
    singlePassLimit?: number;
    maxTileSize?: number;
    overlapRatio?: number;
  }
): Promise<ImageTile[]> {
  const singlePassLimit = options?.singlePassLimit ?? 1450;
  const maxTileSize = options?.maxTileSize ?? 1350;
  const overlapRatio = options?.overlapRatio ?? 0.2;

  const bitmap = await createImageBitmap(blob);
  try {
    const regions: Array<{
      x: number;
      y: number;
      w: number;
      h: number;
      edgeXStart: boolean;
      edgeXEnd: boolean;
      edgeYStart: boolean;
      edgeYEnd: boolean;
    }> = [];

    if (Math.max(imgWidth, imgHeight) <= singlePassLimit) {
      regions.push({
        x: 0,
        y: 0,
        w: imgWidth,
        h: imgHeight,
        edgeXStart: true,
        edgeXEnd: true,
        edgeYStart: true,
        edgeYEnd: true,
      });
    } else {
      const tileW = Math.min(maxTileSize, imgWidth);
      const tileH = Math.min(maxTileSize, imgHeight);
      const stepX = Math.max(256, Math.round(tileW * (1 - overlapRatio)));
      const stepY = Math.max(256, Math.round(tileH * (1 - overlapRatio)));

      const xs: number[] = [];
      for (let x = 0; x < imgWidth; x += stepX) {
        const clampedX = Math.min(x, Math.max(0, imgWidth - tileW));
        if (xs.length === 0 || xs[xs.length - 1] !== clampedX) xs.push(clampedX);
        if (clampedX + tileW >= imgWidth) break;
      }

      const ys: number[] = [];
      for (let y = 0; y < imgHeight; y += stepY) {
        const clampedY = Math.min(y, Math.max(0, imgHeight - tileH));
        if (ys.length === 0 || ys[ys.length - 1] !== clampedY) ys.push(clampedY);
        if (clampedY + tileH >= imgHeight) break;
      }

      for (const y of ys) {
        for (const x of xs) {
          regions.push({
            x,
            y,
            w: Math.min(tileW, imgWidth - x),
            h: Math.min(tileH, imgHeight - y),
            edgeXStart: x === 0,
            edgeXEnd: x + tileW >= imgWidth,
            edgeYStart: y === 0,
            edgeYEnd: y + tileH >= imgHeight,
          });
        }
      }
    }

    const tiles: ImageTile[] = [];
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      // Redimensiona apenas se o tile exceder 1400 px para envio leve ao servidor
      const maxDim = 1400;
      const scale = Math.max(r.w, r.h) > maxDim ? maxDim / Math.max(r.w, r.h) : 1;
      const outW = Math.max(1, Math.round(r.w * scale));
      const outH = Math.max(1, Math.round(r.h * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Falha ao criar canvas para recorte de bloco.');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, r.x, r.y, r.w, r.h, 0, 0, outW, outH);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

      tiles.push({
        index: i,
        offsetX: r.x,
        offsetY: r.y,
        width: r.w,
        height: r.h,
        base64,
        mimeType: 'image/jpeg',
        isEdgeXStart: r.edgeXStart,
        isEdgeXEnd: r.edgeXEnd,
        isEdgeYStart: r.edgeYStart,
        isEdgeYEnd: r.edgeYEnd,
      });
    }

    return tiles;
  } finally {
    bitmap.close();
  }
}

function normalizeColorHex(color: string | undefined): string {
  if (!color) return '#1c1712';
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return '#1c1712';
}

function normalizeTextForCompare(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function textSimilarity(a: string, b: string): number {
  const na = normalizeTextForCompare(a);
  const nb = normalizeTextForCompare(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    return shorter / longer;
  }

  // Distância de Levenshtein simples para detectar erros mínimos entre blocos
  const m = na.length;
  const n = nb.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = na[i - 1] === nb[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return 1 - dp[n] / Math.max(m, n);
}

function computeIoU(
  a: { x: number; y: number; largura: number; altura: number },
  b: { x: number; y: number; largura: number; altura: number }
): { iou: number; minContain: number } {
  const ax2 = a.x + a.largura;
  const ay2 = a.y + a.altura;
  const bx2 = b.x + b.largura;
  const by2 = b.y + b.altura;

  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  if (ix2 <= ix1 || iy2 <= iy1) return { iou: 0, minContain: 0 };
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const areaA = Math.max(1, a.largura * a.altura);
  const areaB = Math.max(1, b.largura * b.altura);
  return {
    iou: inter / (areaA + areaB - inter),
    minContain: inter / Math.min(areaA, areaB),
  };
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `txt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Converte detecções normalizadas de um bloco para pixels absolutos da imagem.
 */
export function mapTileDetectionsToGlobal(
  tile: ImageTile,
  rawList: RawModelTextDetection[],
  imgWidth: number,
  imgHeight: number
): CandidateDetection[] {
  const candidates: CandidateDetection[] = [];

  for (const raw of rawList) {
    const texto = typeof raw.texto === 'string' ? raw.texto.trim() : '';
    if (!texto) continue;

    const nx = Math.max(0, Math.min(1000, Number(raw.x) || 0));
    const ny = Math.max(0, Math.min(1000, Number(raw.y) || 0));
    const nw = Math.max(4, Math.min(1000 - nx, Number(raw.largura) || 40));
    const nh = Math.max(4, Math.min(1000 - ny, Number(raw.altura) || 20));

    const absX = Math.max(0, Math.min(imgWidth - 4, tile.offsetX + (nx / 1000) * tile.width));
    const absY = Math.max(0, Math.min(imgHeight - 4, tile.offsetY + (ny / 1000) * tile.height));
    const absW = Math.max(8, Math.min(imgWidth - absX, (nw / 1000) * tile.width));
    const absH = Math.max(8, Math.min(imgHeight - absY, (nh / 1000) * tile.height));

    const rawSize = Number(raw.tamanho);
    const absSize =
      Number.isFinite(rawSize) && rawSize > 0
        ? Math.max(8, Math.min(absH * 1.4, (rawSize / 1000) * tile.height))
        : Math.max(10, absH * 0.72);

    const angulo = Math.max(-180, Math.min(180, Number(raw.angulo) || 0));
    const curvatura = Math.max(-100, Math.min(100, Number(raw.curvatura) || 0));
    const maiusculas =
      typeof raw.maiusculas === 'boolean'
        ? raw.maiusculas
        : texto.length >= 2 && texto === texto.toUpperCase() && /[A-Z]/.test(texto);

    // Penaliza caixas muito próximas a uma borda interna de corte de tile
    const edgeMargin = 22; // em escala 0..1000
    let edgePenalty = 0;
    if (!tile.isEdgeXStart && nx < edgeMargin) edgePenalty += 1;
    if (!tile.isEdgeXEnd && nx + nw > 1000 - edgeMargin) edgePenalty += 1;
    if (!tile.isEdgeYStart && ny < edgeMargin) edgePenalty += 1;
    if (!tile.isEdgeYEnd && ny + nh > 1000 - edgeMargin) edgePenalty += 1;

    const rawCat = typeof raw.categoria === 'string' ? raw.categoria.trim().toLowerCase() : '';
    const validCategories = new Set([
      'oceano', 'mar', 'baia', 'rio', 'lago', 'montanha', 'floresta', 'deserto',
      'pantano', 'regiao', 'reino', 'cidade', 'estrada', 'legenda', 'bussola', 'numero', 'outro',
    ]);
    const categoria = validCategories.has(rawCat)
      ? (rawCat as DetectedTextRegion['categoria'])
      : undefined;

    candidates.push({
      id: createId(),
      textoOriginal: texto,
      categoria,
      x: Math.round(absX),
      y: Math.round(absY),
      largura: Math.round(absW),
      altura: Math.round(absH),
      angulo: Math.round(angulo * 10) / 10,
      tamanho: Math.round(absSize),
      cor: normalizeColorHex(raw.cor),
      curvatura: Math.round(curvatura),
      maiusculas,
      edgePenalty,
    });
  }

  return candidates;
}

/**
 * Remove detecções duplicadas provenientes de blocos com sobreposição.
 * Mantém sempre a caixa mais completa e menos próxima de bordas de recorte.
 */
export function deduplicateDetections(
  allCandidates: CandidateDetection[]
): DetectedTextRegion[] {
  const sorted = [...allCandidates].sort((a, b) => {
    if (a.edgePenalty !== b.edgePenalty) return a.edgePenalty - b.edgePenalty;
    const lenDiff = b.textoOriginal.length - a.textoOriginal.length;
    if (lenDiff !== 0) return lenDiff;
    return b.largura * b.altura - a.largura * a.altura;
  });

  const kept: CandidateDetection[] = [];

  for (const cand of sorted) {
    let isDuplicate = false;
    for (const existing of kept) {
      const { iou, minContain } = computeIoU(cand, existing);
      if (iou < 0.08 && minContain < 0.2) continue;

      const sim = textSimilarity(cand.textoOriginal, existing.textoOriginal);
      // Mesmo local com texto igual ou quase igual -> duplicata de sobreposição
      if (iou >= 0.42 && sim >= 0.45) {
        isDuplicate = true;
        break;
      }
      if (minContain >= 0.65 && sim >= 0.55) {
        isDuplicate = true;
        break;
      }
      if (iou >= 0.28 && sim >= 0.85) {
        isDuplicate = true;
        break;
      }
    }

    if (!isDuplicate) {
      kept.push(cand);
    }
  }

  // Ordena de cima para baixo, esquerda para direita (leitura natural)
  kept.sort((a, b) => {
    const rowBand = Math.max(24, Math.min(a.altura, b.altura) * 0.9);
    if (Math.abs(a.y - b.y) > rowBand) return a.y - b.y;
    return a.x - b.x;
  });

  return kept.map(({ edgePenalty: _p, ...region }) => region);
}
