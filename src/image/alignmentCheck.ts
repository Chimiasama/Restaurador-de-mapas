export interface AlignmentGridCell {
  linha: number;
  coluna: number;
  correlacao: number;
}

export interface AlignmentReport {
  /** Correlação global de bordas entre 0 e 1 */
  correlacao: number;
  /** Diferença relativa de proporção entre original e resultado */
  diferencaProporcao: number;
  /** Dimensões originais recebidas do modelo */
  larguraRecebida: number;
  alturaRecebida: number;
  /** Pior quadrante na grade regional 4x4 */
  piorCelula?: AlignmentGridCell;
  /** Quantidade de quadrantes com aderência abaixo do limiar de alerta */
  quadrantesDivergentes?: number;
  /** Verdadeiro se houver possível desalinhamento geométrico global ou localizado */
  desalinhado: boolean;
  mensagemAviso: string | null;
}

function computeGrayscaleEdgeMap(
  data: Uint8ClampedArray,
  w: number,
  h: number
): Float32Array {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    lum[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  const edges = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        -lum[i - w - 1] +
        lum[i - w + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + w - 1] +
        lum[i + w + 1];
      const gy =
        -lum[i - w - 1] -
        2 * lum[i - w] -
        lum[i - w + 1] +
        lum[i + w - 1] +
        2 * lum[i + w] +
        lum[i + w + 1];
      edges[i] = Math.hypot(gx, gy);
    }
  }
  return edges;
}

function pearsonCorrelation(
  e1: Float32Array,
  e2: Float32Array,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number | null {
  let count = 0;
  let mean1 = 0;
  let mean2 = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) {
      const i = row + x;
      mean1 += e1[i];
      mean2 += e2[i];
      count++;
    }
  }
  if (count < 16) return null;
  mean1 /= count;
  mean2 /= count;

  let num = 0;
  let den1 = 0;
  let den2 = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = x0; x < x1; x++) {
      const i = row + x;
      const d1 = e1[i] - mean1;
      const d2 = e2[i] - mean2;
      num += d1 * d2;
      den1 += d1 * d1;
      den2 += d2 * d2;
    }
  }
  const den = Math.sqrt(den1 * den2);
  // Região completamente lisa nos dois mapas (ex.: oceano vazio) não deve disparar falso positivo
  if (den < 1e-3) return null;
  return Math.max(0, Math.min(1, num / den));
}

/**
 * Avalia aderência estrutural global e por grade 4x4 entre dois mapas de bordas.
 * Detecta tanto desalinhamento global quanto alterações localizadas (ex.: montanha
 * removida ou lago inventado em um canto).
 */
export function evaluateEdgeAlignment(
  e1: Float32Array,
  e2: Float32Array,
  cw: number,
  ch: number,
  gridSize = 4
): {
  correlacao: number;
  piorCelula?: AlignmentGridCell;
  quadrantesDivergentes: number;
} {
  const globalCorr = pearsonCorrelation(e1, e2, cw, 0, 0, cw, ch) ?? 1;
  const cells: AlignmentGridCell[] = [];
  const divergentThreshold = Math.min(0.36, Math.max(0.24, globalCorr - 0.3));
  let quadrantesDivergentes = 0;

  for (let r = 0; r < gridSize; r++) {
    const y0 = Math.floor((r * ch) / gridSize);
    const y1 = Math.floor(((r + 1) * ch) / gridSize);
    for (let c = 0; c < gridSize; c++) {
      const x0 = Math.floor((c * cw) / gridSize);
      const x1 = Math.floor(((c + 1) * cw) / gridSize);
      const corr = pearsonCorrelation(e1, e2, cw, x0, y0, x1, y1);
      if (corr === null) continue;
      cells.push({ linha: r + 1, coluna: c + 1, correlacao: corr });
      if (corr < divergentThreshold) {
        quadrantesDivergentes++;
      }
    }
  }

  let piorCelula: AlignmentGridCell | undefined;
  for (const cell of cells) {
    if (!piorCelula || cell.correlacao < piorCelula.correlacao) {
      piorCelula = cell;
    }
  }

  return { correlacao: globalCorr, piorCelula, quadrantesDivergentes };
}

/**
 * Alinha a imagem retornada pelo modelo ao tamanho alvo informado (preservando
 * alta resolução quando `targetWidth/targetHeight` for >= tamanho do original!)
 * e verifica desalinhamento global + por quadrantes (4x4).
 */
export async function alignAndCheckImage(
  originalBlob: Blob,
  generatedBlob: Blob,
  targetWidth: number,
  targetHeight: number,
  options?: { preserveGeneratedResolution?: boolean }
): Promise<{ alignedBlob: Blob; report: AlignmentReport }> {
  const [origBmp, genBmp] = await Promise.all([
    createImageBitmap(originalBlob),
    createImageBitmap(generatedBlob),
  ]);

  try {
    const origRatio = targetWidth / Math.max(1, targetHeight);
    const genRatio = genBmp.width / Math.max(1, genBmp.height);
    const diferencaProporcao = Math.abs(origRatio - genRatio) / Math.max(0.001, origRatio);

    // Quando `preserveGeneratedResolution` é verdadeiro (ex.: upscale 2x/4x),
    // nunca rebaixa a imagem gerada de volta para o tamanho original/preview.
    const keepGenDims =
      Boolean(options?.preserveGeneratedResolution) &&
      (genBmp.width >= targetWidth || genBmp.height >= targetHeight);
    const outW = keepGenDims ? genBmp.width : targetWidth;
    const outH = keepGenDims ? genBmp.height : targetHeight;

    let alignedBlob: Blob;
    if (keepGenDims && genBmp.width === outW && genBmp.height === outH) {
      alignedBlob = generatedBlob;
    } else {
      const alignedCanvas = document.createElement('canvas');
      alignedCanvas.width = outW;
      alignedCanvas.height = outH;
      const alignedCtx = alignedCanvas.getContext('2d');
      if (!alignedCtx) {
        throw new Error('Falha ao criar canvas de alinhamento.');
      }
      alignedCtx.imageSmoothingEnabled = true;
      alignedCtx.imageSmoothingQuality = 'high';
      alignedCtx.drawImage(genBmp, 0, 0, outW, outH);

      alignedBlob = await new Promise<Blob>((resolve, reject) => {
        alignedCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Falha ao alinhar imagem retornada.'))),
          'image/png'
        );
      });
    }

    // Calcula correlação de bordas em grade reduzida (224 px máx) para ser rápido e detectar locais
    const checkMax = 224;
    const scale = checkMax / Math.max(targetWidth, targetHeight);
    const cw = Math.max(32, Math.round(targetWidth * scale));
    const ch = Math.max(32, Math.round(targetHeight * scale));

    const cOrig = document.createElement('canvas');
    cOrig.width = cw;
    cOrig.height = ch;
    const ctxOrig = cOrig.getContext('2d', { willReadFrequently: true });

    const cGen = document.createElement('canvas');
    cGen.width = cw;
    cGen.height = ch;
    const ctxGen = cGen.getContext('2d', { willReadFrequently: true });

    let correlacao = 1;
    let piorCelula: AlignmentGridCell | undefined;
    let quadrantesDivergentes = 0;

    if (ctxOrig && ctxGen) {
      ctxOrig.drawImage(origBmp, 0, 0, cw, ch);
      ctxGen.drawImage(genBmp, 0, 0, cw, ch);

      const e1 = computeGrayscaleEdgeMap(ctxOrig.getImageData(0, 0, cw, ch).data, cw, ch);
      const e2 = computeGrayscaleEdgeMap(ctxGen.getImageData(0, 0, cw, ch).data, cw, ch);
      const evaluated = evaluateEdgeAlignment(e1, e2, cw, ch, 4);
      correlacao = evaluated.correlacao;
      piorCelula = evaluated.piorCelula;
      quadrantesDivergentes = evaluated.quadrantesDivergentes;
    }

    const desalinhado =
      diferencaProporcao > 0.04 || correlacao < 0.42 || quadrantesDivergentes > 0;
    let mensagemAviso: string | null = null;
    if (desalinhado) {
      const pct = Math.round(correlacao * 100);
      if (diferencaProporcao > 0.04) {
        mensagemAviso = `Possível desalinhamento: o modelo retornou proporção diferente (${genBmp.width}×${genBmp.height} px para um original de ${targetWidth}×${targetHeight} px). Aderência dos traços: ${pct}%.`;
      } else if (correlacao < 0.42) {
        mensagemAviso = `Possível desalinhamento nos traços (aderência estrutural de ${pct}%). Compare com o original e ajuste a intensidade da cor se necessário.`;
      } else if (piorCelula && quadrantesDivergentes > 0) {
        mensagemAviso = `Alteração localizada detectada em ${quadrantesDivergentes} quadrante(s) (pior: L${piorCelula.linha}·C${piorCelula.coluna} com ${Math.round(piorCelula.correlacao * 100)}% de aderência; média geral ${pct}%). Confira se montanhas, costas ou rios foram preservados.`;
      }
    }

    return {
      alignedBlob,
      report: {
        correlacao,
        diferencaProporcao,
        larguraRecebida: genBmp.width,
        alturaRecebida: genBmp.height,
        piorCelula,
        quadrantesDivergentes,
        desalinhado,
        mensagemAviso,
      },
    };
  } finally {
    origBmp.close();
    genBmp.close();
  }
}

/**
 * Converte um Blob para base64 (limitado opcionalmente em resolução para envio ao servidor).
 */
export async function blobToScaledBase64(
  blob: Blob,
  maxSide = 2048,
  format: 'image/jpeg' | 'image/png' = 'image/jpeg'
): Promise<{ base64: string; mimeType: string; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  try {
    const scale = Math.max(bmp.width, bmp.height) > maxSide ? maxSide / Math.max(bmp.width, bmp.height) : 1;
    const width = Math.max(1, Math.round(bmp.width * scale));
    const height = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Falha ao preparar imagem para envio.');
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, width, height);
    const dataUrl = canvas.toDataURL(format, format === 'image/jpeg' ? 0.92 : undefined);
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    return { base64, mimeType: format, width, height };
  } finally {
    bmp.close();
  }
}

export function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
