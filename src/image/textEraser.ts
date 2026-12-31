import type { ManualBrushStroke, TranslationItem } from '../types/app';

interface SampleStats {
  rMean: number;
  gMean: number;
  bMean: number;
  rStd: number;
  gStd: number;
  bStd: number;
  samples: Array<{ x: number; y: number; r: number; g: number; b: number; lum: number }>;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

/**
 * Amostra pixels do anel externo ao redor de uma caixa rotacionada,
 * descartando traços escuros de tinta para capturar fielmente a cor e
 * granulação natural do papel de fundo.
 */
function sampleSurroundingBackground(
  baseData: ImageData,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  cosA: number,
  sinA: number,
  ringThickness: number
): SampleStats {
  const { data, width, height } = baseData;
  const rawSamples: Array<{
    x: number;
    y: number;
    r: number;
    g: number;
    b: number;
    lum: number;
  }> = [];

  const outerW = halfW + ringThickness;
  const outerH = halfH + ringThickness;

  // Passo adaptativo para manter velocidade mesmo em caixas enormes
  const step = Math.max(1, Math.floor(Math.max(outerW, outerH) / 55));

  for (let ly = -outerH; ly <= outerH; ly += step) {
    for (let lx = -outerW; lx <= outerW; lx += step) {
      // Ignora o interior (onde está o texto antigo)
      if (Math.abs(lx) < halfW + 1 && Math.abs(ly) < halfH + 1) continue;
      // Converte de coordenadas locais rotacionadas para imagem
      const gx = Math.round(cx + lx * cosA - ly * sinA);
      const gy = Math.round(cy + lx * sinA + ly * cosA);
      if (gx < 0 || gx >= width || gy < 0 || gy >= height) continue;
      const idx = (gy * width + gx) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      rawSamples.push({ x: lx, y: ly, r, g, b, lum });
    }
  }

  if (rawSamples.length === 0) {
    return {
      rMean: 242,
      gMean: 234,
      bMean: 215,
      rStd: 3,
      gStd: 3,
      bStd: 3,
      samples: [],
    };
  }

  // Filtra os 45% mais claros (remove linhas pretas, bordas e hachuras)
  const sorted = [...rawSamples].sort((a, b) => a.lum - b.lum);
  const startIdx = Math.floor(sorted.length * 0.45);
  const keepCount = Math.max(1, sorted.length - startIdx);
  // Corta também eventuais pixels 255 de borda branca pura se houver maioria pergaminho
  const endIdx = Math.max(startIdx + 1, Math.floor(sorted.length * 0.96));
  const paper = sorted.slice(startIdx, endIdx);
  const chosen = paper.length > 0 ? paper : sorted.slice(startIdx, startIdx + keepCount);

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const s of chosen) {
    rSum += s.r;
    gSum += s.g;
    bSum += s.b;
  }
  const rMean = rSum / chosen.length;
  const gMean = gSum / chosen.length;
  const bMean = bSum / chosen.length;

  let rVar = 0;
  let gVar = 0;
  let bVar = 0;
  for (const s of chosen) {
    rVar += (s.r - rMean) ** 2;
    gVar += (s.g - gMean) ** 2;
    bVar += (s.b - bMean) ** 2;
  }

  // Reduz quantidade de amostras para interpolação IDW rápida
  const stride = Math.max(1, Math.floor(chosen.length / 40));
  const sparse = chosen.filter((_, i) => i % stride === 0);

  return {
    rMean,
    gMean,
    bMean,
    rStd: Math.min(8, Math.sqrt(rVar / chosen.length)),
    gStd: Math.min(8, Math.sqrt(gVar / chosen.length)),
    bStd: Math.min(8, Math.sqrt(bVar / chosen.length)),
    samples: sparse,
  };
}

/**
 * Gera um canvas transparente contendo exclusivamente os remendos não destrutivos
 * (apagamento automático dos textos aprovados + traços manuais do pincel).
 * A imagem original nunca é alterada.
 */
export function buildNonDestructivePatchCanvas(
  baseCanvas: HTMLCanvasElement,
  items: TranslationItem[],
  strokes: ManualBrushStroke[],
  scaleX = 1,
  scaleY = 1,
  includeAutoErase = true
): HTMLCanvasElement {
  const width = baseCanvas.width;
  const height = baseCanvas.height;

  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = width;
  patchCanvas.height = height;
  const patchCtx = patchCanvas.getContext('2d');
  if (!patchCtx) return patchCanvas;

  const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
  if (!baseCtx) return patchCanvas;

  const baseData = baseCtx.getImageData(0, 0, width, height);
  const patchImage = patchCtx.createImageData(width, height);
  const pData = patchImage.data;

  // 1. Apagamento automático das caixas de texto aprovadas
  if (includeAutoErase) {
    const padRatio = 0.08;
    const minPad = 3 * Math.max(scaleX, scaleY);

    for (const item of items) {
      if (item.status !== 'aprovado' || !item.apagarOriginal) continue;

      const x = item.x * scaleX;
      const y = item.y * scaleY;
      const w = item.largura * scaleX;
      const h = item.altura * scaleY;
      const pad = Math.max(minPad, Math.min(w, h) * padRatio);
      const halfW = w * 0.5 + pad;
      const halfH = h * 0.5 + pad;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;

      const rad = (item.angulo * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      const ringThickness = Math.max(6, Math.min(28, Math.min(w, h) * 0.45));
      const stats = sampleSurroundingBackground(
        baseData,
        cx,
        cy,
        halfW,
        halfH,
        cosA,
        sinA,
        ringThickness
      );

      // Bounding box alinhado aos eixos para iterar rápido apenas na área necessária
      const boundW = Math.abs(halfW * cosA) + Math.abs(halfH * sinA) + 2;
      const boundH = Math.abs(halfW * sinA) + Math.abs(halfH * cosA) + 2;
      const minX = Math.max(0, Math.floor(cx - boundW));
      const maxX = Math.min(width - 1, Math.ceil(cx + boundW));
      const minY = Math.max(0, Math.floor(cy - boundH));
      const maxY = Math.min(height - 1, Math.ceil(cy + boundH));

      const feather = Math.max(2, Math.min(5, pad * 0.85));

      for (let gy = minY; gy <= maxY; gy++) {
        for (let gx = minX; gx <= maxX; gx++) {
          const dx = gx - cx;
          const dy = gy - cy;
          // Transformação inversa para coordenadas locais da caixa rotacionada
          const lx = dx * cosA + dy * sinA;
          const ly = -dx * sinA + dy * cosA;
          const distEdgeX = halfW - Math.abs(lx);
          const distEdgeY = halfH - Math.abs(ly);
          const distEdge = Math.min(distEdgeX, distEdgeY);
          if (distEdge <= 0) continue;

          const alpha = Math.max(0, Math.min(1, distEdge / feather));

          // Interpolação ponderada pela distância às amostras claras do entorno
          let r = stats.rMean;
          let g = stats.gMean;
          let b = stats.bMean;

          if (stats.samples.length > 0) {
            let wSum = 0;
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            for (const s of stats.samples) {
              const sdx = s.x - lx;
              const sdy = s.y - ly;
              const weight = 1 / (sdx * sdx + sdy * sdy + 40);
              wSum += weight;
              rSum += s.r * weight;
              gSum += s.g * weight;
              bSum += s.b * weight;
            }
            if (wSum > 0) {
              r = rSum / wSum;
              g = gSum / wSum;
              b = bSum / wSum;
            }
          }

          // Granulação sutil determinística compatível com o papel ao redor
          const noise = (hash2d(gx, gy) - 0.5) * 2;
          const pr = clampByte(r + noise * stats.rStd * 0.55);
          const pg = clampByte(g + noise * stats.gStd * 0.55);
          const pb = clampByte(b + noise * stats.bStd * 0.55);

          const idx = (gy * width + gx) * 4;
          const existingA = pData[idx + 3] / 255;
          const outA = Math.min(1, alpha + existingA * (1 - alpha));
          if (outA > 0) {
            pData[idx] = clampByte(
              (pr * alpha + pData[idx] * existingA * (1 - alpha)) / outA
            );
            pData[idx + 1] = clampByte(
              (pg * alpha + pData[idx + 1] * existingA * (1 - alpha)) / outA
            );
            pData[idx + 2] = clampByte(
              (pb * alpha + pData[idx + 2] * existingA * (1 - alpha)) / outA
            );
            pData[idx + 3] = clampByte(outA * 255);
          }
        }
      }
    }
  }

  patchCtx.putImageData(patchImage, 0, 0);

  // 2. Traços manuais do pincel (modo limpar ou restaurar original)
  for (const stroke of strokes) {
    if (stroke.pontos.length === 0) continue;
    const radius = Math.max(2, stroke.raio * ((scaleX + scaleY) * 0.5));

    if (stroke.modo === 'restaurar') {
      patchCtx.save();
      patchCtx.globalCompositeOperation = 'destination-out';
      patchCtx.lineCap = 'round';
      patchCtx.lineJoin = 'round';
      patchCtx.lineWidth = radius * 2;
      patchCtx.beginPath();
      stroke.pontos.forEach((pt, idx) => {
        const px = pt.x * scaleX;
        const py = pt.y * scaleY;
        if (idx === 0) patchCtx.moveTo(px, py);
        else patchCtx.lineTo(px, py);
      });
      if (stroke.pontos.length === 1) {
        patchCtx.lineTo(stroke.pontos[0].x * scaleX + 0.1, stroke.pontos[0].y * scaleY);
      }
      patchCtx.stroke();
      patchCtx.restore();
      continue;
    }

    // Modo limpar: amostra a cor clara predominante ao redor do traço
    const avgColor = sampleBrushRingColor(baseData, stroke.pontos, radius, scaleX, scaleY);
    patchCtx.save();
    patchCtx.globalCompositeOperation = 'source-over';
    patchCtx.lineCap = 'round';
    patchCtx.lineJoin = 'round';
    patchCtx.strokeStyle = `rgb(${avgColor.r}, ${avgColor.g}, ${avgColor.b})`;
    patchCtx.fillStyle = `rgb(${avgColor.r}, ${avgColor.g}, ${avgColor.b})`;
    patchCtx.shadowColor = `rgb(${avgColor.r}, ${avgColor.g}, ${avgColor.b})`;
    patchCtx.shadowBlur = Math.max(1.5, radius * 0.25);

    if (stroke.pontos.length === 1) {
      patchCtx.beginPath();
      patchCtx.arc(
        stroke.pontos[0].x * scaleX,
        stroke.pontos[0].y * scaleY,
        radius,
        0,
        Math.PI * 2
      );
      patchCtx.fill();
    } else {
      patchCtx.lineWidth = radius * 2;
      patchCtx.beginPath();
      stroke.pontos.forEach((pt, idx) => {
        const px = pt.x * scaleX;
        const py = pt.y * scaleY;
        if (idx === 0) patchCtx.moveTo(px, py);
        else patchCtx.lineTo(px, py);
      });
      patchCtx.stroke();
    }
    patchCtx.restore();
  }

  return patchCanvas;
}

function sampleBrushRingColor(
  baseData: ImageData,
  points: Array<{ x: number; y: number }>,
  radius: number,
  scaleX: number,
  scaleY: number
): { r: number; g: number; b: number } {
  const { data, width, height } = baseData;
  const samples: Array<{ r: number; g: number; b: number; lum: number }> = [];
  const step = Math.max(1, Math.floor(points.length / 8));
  const ringR = radius * 1.45;

  for (let i = 0; i < points.length; i += step) {
    const cx = points[i].x * scaleX;
    const cy = points[i].y * scaleY;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const gx = Math.round(cx + Math.cos(ang) * ringR);
      const gy = Math.round(cy + Math.sin(ang) * ringR);
      if (gx < 0 || gx >= width || gy < 0 || gy >= height) continue;
      const idx = (gy * width + gx) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      samples.push({ r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b });
    }
  }

  if (samples.length === 0) return { r: 242, g: 234, b: 215 };
  samples.sort((a, b) => a.lum - b.lum);
  const slice = samples.slice(Math.floor(samples.length * 0.5));
  const use = slice.length > 0 ? slice : samples;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const s of use) {
    rSum += s.r;
    gSum += s.g;
    bSum += s.b;
  }
  return {
    r: clampByte(rSum / use.length),
    g: clampByte(gSum / use.length),
    b: clampByte(bSum / use.length),
  };
}
