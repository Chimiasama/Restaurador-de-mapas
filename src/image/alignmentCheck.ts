export interface AlignmentReport {
  /** Correlação de bordas entre 0 e 1 */
  correlacao: number;
  /** Diferença relativa de proporção entre original e resultado */
  diferencaProporcao: number;
  /** Dimensões originais recebidas do modelo */
  larguraRecebida: number;
  alturaRecebida: number;
  /** Verdadeiro se houver possível desalinhamento geométrico */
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

/**
 * Alinha a imagem retornada pelo Gemini ao tamanho exato do original e verifica
 * desalinhamento geométrico comparando proporção e correlação estrutural das bordas.
 */
export async function alignAndCheckImage(
  originalBlob: Blob,
  generatedBlob: Blob,
  targetWidth: number,
  targetHeight: number
): Promise<{ alignedBlob: Blob; report: AlignmentReport }> {
  const [origBmp, genBmp] = await Promise.all([
    createImageBitmap(originalBlob),
    createImageBitmap(generatedBlob),
  ]);

  try {
    const origRatio = targetWidth / Math.max(1, targetHeight);
    const genRatio = genBmp.width / Math.max(1, genBmp.height);
    const diferencaProporcao = Math.abs(origRatio - genRatio) / Math.max(0.001, origRatio);

    // Redimensiona resultado para o tamanho exato do original
    const alignedCanvas = document.createElement('canvas');
    alignedCanvas.width = targetWidth;
    alignedCanvas.height = targetHeight;
    const alignedCtx = alignedCanvas.getContext('2d');
    if (!alignedCtx) {
      throw new Error('Falha ao criar canvas de alinhamento.');
    }
    alignedCtx.imageSmoothingEnabled = true;
    alignedCtx.imageSmoothingQuality = 'high';
    alignedCtx.drawImage(genBmp, 0, 0, targetWidth, targetHeight);

    const alignedBlob = await new Promise<Blob>((resolve, reject) => {
      alignedCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao alinhar imagem retornada.'))),
        'image/png'
      );
    });

    // Calcula correlação de bordas em grade reduzida (160 px máx) para ser instantâneo
    const checkMax = 160;
    const scale = checkMax / Math.max(targetWidth, targetHeight);
    const cw = Math.max(24, Math.round(targetWidth * scale));
    const ch = Math.max(24, Math.round(targetHeight * scale));

    const cOrig = document.createElement('canvas');
    cOrig.width = cw;
    cOrig.height = ch;
    const ctxOrig = cOrig.getContext('2d', { willReadFrequently: true });

    const cGen = document.createElement('canvas');
    cGen.width = cw;
    cGen.height = ch;
    const ctxGen = cGen.getContext('2d', { willReadFrequently: true });

    let correlacao = 1;
    if (ctxOrig && ctxGen) {
      ctxOrig.drawImage(origBmp, 0, 0, cw, ch);
      ctxGen.drawImage(genBmp, 0, 0, cw, ch);

      const e1 = computeGrayscaleEdgeMap(ctxOrig.getImageData(0, 0, cw, ch).data, cw, ch);
      const e2 = computeGrayscaleEdgeMap(ctxGen.getImageData(0, 0, cw, ch).data, cw, ch);

      let mean1 = 0;
      let mean2 = 0;
      for (let i = 0; i < e1.length; i++) {
        mean1 += e1[i];
        mean2 += e2[i];
      }
      mean1 /= e1.length;
      mean2 /= e2.length;

      let num = 0;
      let den1 = 0;
      let den2 = 0;
      for (let i = 0; i < e1.length; i++) {
        const d1 = e1[i] - mean1;
        const d2 = e2[i] - mean2;
        num += d1 * d2;
        den1 += d1 * d1;
        den2 += d2 * d2;
      }
      const den = Math.sqrt(den1 * den2);
      correlacao = den > 0 ? Math.max(0, Math.min(1, num / den)) : 0;
    }

    const desalinhado = diferencaProporcao > 0.04 || correlacao < 0.42;
    let mensagemAviso: string | null = null;
    if (desalinhado) {
      const pct = Math.round(correlacao * 100);
      if (diferencaProporcao > 0.04) {
        mensagemAviso = `Possível desalinhamento: o modelo retornou proporção diferente (${genBmp.width}×${genBmp.height} px para um original de ${targetWidth}×${targetHeight} px) e foi reescalonado. Aderência dos traços: ${pct}%.`;
      } else {
        mensagemAviso = `Possível desalinhamento nos traços (aderência estrutural de ${pct}%). Compare com o original e ajuste a intensidade da cor se necessário.`;
      }
    }

    return {
      alignedBlob,
      report: {
        correlacao,
        diferencaProporcao,
        larguraRecebida: genBmp.width,
        alturaRecebida: genBmp.height,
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
  maxSide = 1600,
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
    const dataUrl = canvas.toDataURL(format, format === 'image/jpeg' ? 0.9 : undefined);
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
