import type { ActiveDocument, ImageAdjustments } from '../types/app';
import {
  DEFAULT_ADJUSTMENTS,
  MAX_PREVIEW_DIMENSION,
  MAX_RECOMMENDED_DIMENSION,
  cloneAdjustments,
} from './defaults';

const SUPPORTED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const SUPPORTED_EXT_RE = /\.(png|jpe?g|webp)$/i;

export function isSupportedImageFile(file: File): boolean {
  if (SUPPORTED_MIMES.has(file.type.toLowerCase())) return true;
  if (!file.type && SUPPORTED_EXT_RE.test(file.name)) return true;
  return false;
}

export function stripFileExtension(filename: string): string {
  return filename.replace(/\.(png|jpe?g|webp)$/i, '').trim() || 'Mapa sem título';
}

export function normalizeMimeType(blob: Blob, filename: string): string {
  if (SUPPORTED_MIMES.has(blob.type.toLowerCase())) return blob.type.toLowerCase();
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export async function decodeBlobToActiveDocument(options: {
  blob: Blob;
  nome: string;
  id?: string | null;
  ajustes?: ImageAdjustments;
  traducao?: ActiveDocument['traducaoSalva'];
  grade?: ActiveDocument['gradeSalva'];
  pois?: ActiveDocument['poisSalvos'];
  nevoa?: ActiveDocument['nevoaSalva'];
  nevoaImpressao?: ActiveDocument['nevoaImpressaoSalva'];
  colorizacao?: ActiveDocument['colorizacaoSalva'];
  melhoria?: ActiveDocument['melhoriaSalva'];
  criadoEm?: number;
  atualizadoEm?: number;
  ehExemplo?: boolean;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<{ doc: ActiveDocument; aviso?: string }> {
  const { blob, nome, id = null, ehExemplo = false, onProgress } = options;
  const now = Date.now();
  const mimeType = normalizeMimeType(blob, nome);

  onProgress?.(15, 'Lendo dimensões e decodificando imagem...');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error(
      'Não foi possível decodificar o arquivo. Verifique se é uma imagem PNG, JPG ou WEBP válida.'
    );
  }

  const largura = bitmap.width;
  const altura = bitmap.height;
  const maxSide = Math.max(largura, altura);

  let aviso: string | undefined;
  if (maxSide > MAX_RECOMMENDED_DIMENSION) {
    aviso = `Imagem muito grande (${largura}×${altura} px). A visualização usa prévia otimizada para manter fluidez; a exportação pode exigir bastante memória.`;
  }

  // Calcula dimensões de prévia mantendo proporção exata para resposta instantânea em imagens de até 8000 px
  let previewLargura = largura;
  let previewAltura = altura;
  if (maxSide > MAX_PREVIEW_DIMENSION) {
    const ratio = MAX_PREVIEW_DIMENSION / maxSide;
    previewLargura = Math.max(1, Math.round(largura * ratio));
    previewAltura = Math.max(1, Math.round(altura * ratio));
  }

  onProgress?.(55, 'Gerando buffer de prévia em memória...');
  const canvas = document.createElement('canvas');
  canvas.width = previewLargura;
  canvas.height = previewAltura;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error('Não foi possível inicializar o canvas 2D para exibir o mapa.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, previewLargura, previewAltura);
  bitmap.close();

  const previewOriginalBuffer = ctx.getImageData(0, 0, previewLargura, previewAltura);
  onProgress?.(100, 'Mapa pronto no editor.');

  const doc: ActiveDocument = {
    id,
    nome,
    mimeType,
    largura,
    altura,
    tamanhoBytes: blob.size,
    imagemOriginal: blob,
    previewLargura,
    previewAltura,
    previewOriginalBuffer,
    ajustesSalvos: options.ajustes ? cloneAdjustments(options.ajustes) : null,
    traducaoSalva: options.traducao ?? null,
    gradeSalva: options.grade ?? null,
    poisSalvos: options.pois ?? null,
    nevoaSalva: options.nevoa ?? null,
    nevoaImpressaoSalva: options.nevoaImpressao ?? null,
    colorizacaoSalva: options.colorizacao ?? null,
    melhoriaSalva: options.melhoria ?? null,
    criadoEm: options.criadoEm ?? now,
    atualizadoEm: options.atualizadoEm ?? now,
    ehExemplo,
  };

  return { doc, aviso };
}

export async function generateThumbnailBlob(
  sourceBuffer: ImageData,
  maxSize = 480
): Promise<Blob | null> {
  const maxSide = Math.max(sourceBuffer.width, sourceBuffer.height);
  const ratio = maxSide > maxSize ? maxSize / maxSide : 1;
  const w = Math.max(1, Math.round(sourceBuffer.width * ratio));
  const h = Math.max(1, Math.round(sourceBuffer.height * ratio));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sourceBuffer.width;
  srcCanvas.height = sourceBuffer.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;
  srcCtx.putImageData(sourceBuffer, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = w;
  dstCanvas.height = h;
  const dstCtx = dstCanvas.getContext('2d');
  if (!dstCtx) return null;
  dstCtx.fillStyle = '#FFFFFF';
  dstCtx.fillRect(0, 0, w, h);
  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';
  dstCtx.drawImage(srcCanvas, 0, 0, w, h);

  return new Promise<Blob | null>((resolve) => {
    dstCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.82);
  });
}

export function createInitialAdjustments(): ImageAdjustments {
  return cloneAdjustments(DEFAULT_ADJUSTMENTS);
}
