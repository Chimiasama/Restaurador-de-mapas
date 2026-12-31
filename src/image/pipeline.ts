import type { ImageAdjustments } from '../types/app';

export type ProgressCallback = (percent: number, stage: string) => void;

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v;
}

/**
 * Monta tabela de consulta (LUT 0..255) combinando níveis (preto/gamma/branco),
 * brilho e contraste para aplicação extremamente rápida em imagens grandes.
 */
function buildToneLut(adj: ImageAdjustments): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const black = Math.max(0, Math.min(245, adj.nivelPreto));
  const white = Math.max(black + 5, Math.min(255, adj.nivelBranco));
  const invRange = 255 / (white - black);
  const invGamma = 1 / Math.max(0.25, Math.min(3.0, adj.nivelGamma));

  const brightnessOffset = (adj.brilho / 100) * 110;
  // Curva de contraste suave padrão [-100..100]
  const c = adj.contraste * 2.55;
  const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));

  for (let i = 0; i < 256; i++) {
    // 1. Níveis
    let v = (i - black) * invRange;
    if (v <= 0) v = 0;
    else if (v >= 255) v = 255;
    else v = Math.pow(v / 255, invGamma) * 255;

    // 2. Brilho
    v += brightnessOffset;

    // 3. Contraste
    v = contrastFactor * (v - 128) + 128;

    lut[i] = clampByte(Math.round(v));
  }

  return lut;
}

/**
 * Redução de ruído preservando bordas (suavização seletiva baseada em diferença
 * de luminância em vizinhança 3x3). Preserva traços escuros de tinta, portas e números.
 */
function applyEdgePreservingDenoise(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number, // 0..100
  onProgress?: (fraction: number) => void
): void {
  const mix = Math.max(0, Math.min(1, strength / 100)) * 0.85;
  // Limite de diferença de cor: bordas de tinta acima deste valor são preservadas
  const edgeThreshold = 14 + (strength / 100) * 34;
  const invSigmaSq = 1 / (2 * edgeThreshold * edgeThreshold);

  const rowStride = width * 4;
  dst.set(src);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * rowStride;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x * 4;
      const r0 = src[idx];
      const g0 = src[idx + 1];
      const b0 = src[idx + 2];

      let wSum = 1;
      let rSum = r0;
      let gSum = g0;
      let bSum = b0;

      // Vizinhos 3x3 (exclui centro já somado)
      for (let ky = -1; ky <= 1; ky++) {
        const nRow = rowOff + ky * rowStride;
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          const nIdx = nRow + (x + kx) * 4;
          const rn = src[nIdx];
          const gn = src[nIdx + 1];
          const bn = src[nIdx + 2];

          const dr = rn - r0;
          const dg = gn - g0;
          const db = bn - b0;
          const distSq = (dr * dr + dg * dg + db * db) * 0.333333;
          const spatial = kx === 0 || ky === 0 ? 0.85 : 0.6;
          const weight = spatial * Math.exp(-distSq * invSigmaSq);

          rSum += rn * weight;
          gSum += gn * weight;
          bSum += bn * weight;
          wSum += weight;
        }
      }

      const invW = 1 / wSum;
      dst[idx] = clampByte(Math.round(r0 + (rSum * invW - r0) * mix));
      dst[idx + 1] = clampByte(Math.round(g0 + (gSum * invW - g0) * mix));
      dst[idx + 2] = clampByte(Math.round(b0 + (bSum * invW - b0) * mix));
      dst[idx + 3] = src[idx + 3];
    }

    if (onProgress && (y & 31) === 0) {
      onProgress(y / height);
    }
  }
}

/**
 * Nitidez (Unsharp Mask 3x3) aplicando realce apenas na luminância local
 * para não gerar franjas coloridas em mapas escaneados.
 */
function applySharpen(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number, // 0..100
  onProgress?: (fraction: number) => void
): void {
  const amount = (strength / 100) * 1.45;
  const rowStride = width * 4;
  dst.set(src);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * rowStride;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x * 4;
      const top = idx - rowStride;
      const bot = idx + rowStride;

      // Blur Gaussiano 3x3 aproximado
      const rBlur =
        (src[idx] * 4 +
          (src[idx - 4] + src[idx + 4] + src[top] + src[bot]) * 2 +
          src[top - 4] +
          src[top + 4] +
          src[bot - 4] +
          src[bot + 4]) *
        0.0625;
      const gBlur =
        (src[idx + 1] * 4 +
          (src[idx - 3] + src[idx + 5] + src[top + 1] + src[bot + 1]) * 2 +
          src[top - 3] +
          src[top + 5] +
          src[bot - 3] +
          src[bot + 5]) *
        0.0625;
      const bBlur =
        (src[idx + 2] * 4 +
          (src[idx - 2] + src[idx + 6] + src[top + 2] + src[bot + 2]) * 2 +
          src[top - 2] +
          src[top + 6] +
          src[bot - 2] +
          src[bot + 6]) *
        0.0625;

      const dr = src[idx] - rBlur;
      const dg = src[idx + 1] - gBlur;
      const db = src[idx + 2] - bBlur;

      // Pequeno coring para evitar amplificar ruído fino de papel
      const lumDiff = dr * 0.299 + dg * 0.587 + db * 0.114;
      if (Math.abs(lumDiff) < 1.2) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
      } else {
        dst[idx] = clampByte(Math.round(src[idx] + dr * amount));
        dst[idx + 1] = clampByte(Math.round(src[idx + 1] + dg * amount));
        dst[idx + 2] = clampByte(Math.round(src[idx + 2] + db * amount));
      }
      dst[idx + 3] = src[idx + 3];
    }

    if (onProgress && (y & 31) === 0) {
      onProgress(y / height);
    }
  }
}

/**
 * Executa o pipeline completo de ajustes não destrutivos sobre uma cópia dos pixels.
 * O buffer de entrada `source` nunca é modificado.
 */
export function processImagePixels(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  adj: ImageAdjustments,
  onProgress?: ProgressCallback
): Uint8ClampedArray {
  const pixelCount = width * height;
  const totalBytes = pixelCount * 4;
  let working = new Uint8ClampedArray(source);

  const hasDenoise = adj.reducaoRuido > 0;
  const hasSharpen = adj.nitidez > 0;
  const hasYellowCleanup = adj.limpezaAmarelado > 0;
  const hasGrayscale = adj.pretoEBranco;
  const lut = buildToneLut(adj);

  // Passo 1: Redução de ruído preservando bordas (melhor antes de níveis/nitidez)
  if (hasDenoise) {
    onProgress?.(5, 'Reduzindo ruído preservando traços...');
    const denoised = new Uint8ClampedArray(totalBytes);
    applyEdgePreservingDenoise(working, denoised, width, height, adj.reducaoRuido, (frac) => {
      onProgress?.(5 + Math.round(frac * 35), 'Reduzindo ruído preservando traços...');
    });
    working = denoised;
  }

  // Passo 2: Limpeza de fundo amarelado + Níveis/Brilho/Contraste + Preto e Branco
  const baseStageStart = hasDenoise ? 42 : 5;
  const baseStageSpan = hasSharpen ? 32 : 90 - baseStageStart;
  onProgress?.(baseStageStart, 'Aplicando ajustes de cor e níveis...');

  const yellowStrength = Math.max(0, Math.min(1, adj.limpezaAmarelado / 100));
  // Alvo ligeiramente mais claro conforme intensidade, preservando textura sutil
  const reportInterval = Math.max(4096, Math.floor(pixelCount / 20) * 4);

  for (let i = 0; i < totalBytes; i += 4) {
    let r = working[i];
    let g = working[i + 1];
    let b = working[i + 2];

    if (hasYellowCleanup) {
      // Detecta pixels claros/médios com predominância amarela/sépia (R >= G > B)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const warmBias = (r + g) * 0.5 - b;
      const isInk = lum < 85;

      if (!isInk && warmBias > 4) {
        // Quanto mais claro e amarelado, maior a neutralização em direção ao papel claro
        const lumMask = Math.max(0, Math.min(1, (lum - 85) / 115));
        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;

        // Evita desbotar cores fortemente saturadas (ex: rios azuis intensos, marcadores vermelhos)
        const satGuard = Math.max(0, Math.min(1, 1 - Math.max(0, sat - 0.52) / 0.38));
        const paperWeight = lumMask * satGuard * yellowStrength;

        // Remove dominante amarelada trazendo R, G e B para luminância elevada neutra
        const targetLift = Math.min(255, lum + (255 - lum) * (0.58 * paperWeight));
        r = r + (targetLift - r) * paperWeight;
        g = g + (targetLift - g) * paperWeight;
        b = b + (targetLift - b) * paperWeight;

        // Leve reforço de limpeza para manchas claras residuais de pergaminho
        if (lum > 145 && sat < 0.45) {
          const stainBoost = ((lum - 145) / 110) * yellowStrength * 0.55;
          r = r + (255 - r) * stainBoost;
          g = g + (255 - g) * stainBoost;
          b = b + (255 - b) * stainBoost;
        }
      }
    }

    // LUT de níveis + brilho + contraste
    r = lut[clampByte(Math.round(r))];
    g = lut[clampByte(Math.round(g))];
    b = lut[clampByte(Math.round(b))];

    if (hasGrayscale) {
      const gray = clampByte(Math.round(0.299 * r + 0.587 * g + 0.114 * b));
      working[i] = gray;
      working[i + 1] = gray;
      working[i + 2] = gray;
    } else {
      working[i] = r;
      working[i + 1] = g;
      working[i + 2] = b;
    }

    if (onProgress && i % reportInterval === 0) {
      onProgress(
        baseStageStart + Math.round((i / totalBytes) * baseStageSpan),
        'Aplicando ajustes de cor e níveis...'
      );
    }
  }

  // Passo 3: Nitidez (Unsharp Mask)
  if (hasSharpen) {
    const sharpenStart = baseStageStart + baseStageSpan;
    onProgress?.(sharpenStart, 'Realçando nitidez das linhas...');
    const sharpened = new Uint8ClampedArray(totalBytes);
    applySharpen(working, sharpened, width, height, adj.nitidez, (frac) => {
      onProgress?.(
        sharpenStart + Math.round(frac * (95 - sharpenStart)),
        'Realçando nitidez das linhas...'
      );
    });
    working = sharpened;
  }

  onProgress?.(100, 'Concluído');
  return working;
}
