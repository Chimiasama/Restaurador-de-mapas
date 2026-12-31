import type { FantasyFontId, TranslationItem } from '../types/app';

export interface FantasyFontOption {
  id: FantasyFontId;
  nome: string;
  estilo: string;
  cssFamily: string;
}

export interface CurvePoint {
  x: number;
  y: number;
}

export const FANTASY_FONTS: FantasyFontOption[] = [
  {
    id: 'cinzel',
    nome: 'Cinzel',
    estilo: 'Clássica / Títulos de reinos',
    cssFamily: '"Cinzel", Georgia, serif',
  },
  {
    id: 'im-fell',
    nome: 'IM Fell English',
    estilo: 'Atlas antigo / Gravura',
    cssFamily: '"IM Fell English", Georgia, serif',
  },
  {
    id: 'uncial',
    nome: 'Uncial Antiqua',
    estilo: 'Manuscrito / Masmorras',
    cssFamily: '"Uncial Antiqua", Georgia, serif',
  },
  {
    id: 'medieval',
    nome: 'MedievalSharp',
    estilo: 'Escrita manual / Vilas',
    cssFamily: '"MedievalSharp", Georgia, serif',
  },
  {
    id: 'garamond',
    nome: 'EB Garamond',
    estilo: 'Serifa refinada / Rios e matas',
    cssFamily: '"EB Garamond", Georgia, serif',
  },
  {
    id: 'fraunces',
    nome: 'Fraunces',
    estilo: 'Editorial / Regiões',
    cssFamily: '"Fraunces", Georgia, serif',
  },
  {
    id: 'dm-sans',
    nome: 'DM Sans',
    estilo: 'Limpa / Números e legendas',
    cssFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
  },
];

export function getFontCssFamily(fontId: FantasyFontId): string {
  return (
    FANTASY_FONTS.find((f) => f.id === fontId)?.cssFamily ??
    FANTASY_FONTS[0].cssFamily
  );
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

export function getRenderedTextString(item: TranslationItem): string {
  const raw = (item.textoTraduzido || item.textoOriginal || '').trim();
  return item.maiusculas ? raw.toUpperCase() : raw;
}

/**
 * Gera 3 pontos iniciais ao longo da linha central de um rótulo (útil para ativar
 * rapidamente curva livre em nomes de rios, costas e cordilheiras).
 */
export function createDefaultCurvePoints(item: Pick<TranslationItem, 'x' | 'y' | 'largura' | 'altura' | 'angulo'>): CurvePoint[] {
  const cx = item.x + item.largura / 2;
  const cy = item.y + item.altura / 2;
  const half = Math.max(40, item.largura * 0.55);
  const rad = (item.angulo * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    { x: Math.round(cx - half * cos), y: Math.round(cy - half * sin) },
    { x: Math.round(cx), y: Math.round(cy - Math.max(18, item.altura * 0.4)) },
    { x: Math.round(cx + half * cos), y: Math.round(cy + half * sin) },
  ];
}

/**
 * Amostra uma spline Catmull-Rom suave passando por todos os pontos de controle.
 */
export function sampleCatmullRomCurve(
  points: CurvePoint[],
  samplesPerSegment = 24
): Array<{ x: number; y: number; dx: number; dy: number; dist: number }> {
  if (points.length < 2) return [];
  const pts = points;
  const result: Array<{ x: number; y: number; dx: number; dy: number; dist: number }> = [];
  let totalDist = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const steps = i === pts.length - 2 ? samplesPerSegment : samplesPerSegment;
    for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const dx =
        0.5 *
        (-p0.x +
          p2.x +
          2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t +
          3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t2);
      const dy =
        0.5 *
        (-p0.y +
          p2.y +
          2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t +
          3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t2);

      if (result.length > 0) {
        const prev = result[result.length - 1];
        totalDist += Math.hypot(x - prev.x, y - prev.y);
      }
      result.push({ x, y, dx, dy, dist: totalDist });
    }
  }

  return result;
}

/**
 * Converte pontos de controle em caminho SVG cúbico suave (Catmull-Rom -> Bézier).
 */
export function buildSvgMultiPointCurvePath(points: CurvePoint[]): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Calcula automaticamente o tamanho ideal da fonte (em pixels da imagem original)
 * para caber com folga confortável dentro da caixa delimitadora do rótulo.
 */
export function computeFittedFontSize(item: TranslationItem): number {
  const text = getRenderedTextString(item);
  if (!text) return Math.max(10, item.tamanho);

  if (!item.ajusteAutomatico) {
    return Math.max(8, Math.round(item.tamanho * item.escalaManual));
  }

  const lines = text.split('\n');
  const maxByHeight = (item.altura / Math.max(1, lines.length)) * 0.88;
  let size = Math.max(8, Math.min(maxByHeight, Math.max(item.tamanho * 1.15, maxByHeight * 0.85)));

  const ctx = getMeasureCtx();
  if (!ctx) return Math.round(size);

  const family = getFontCssFamily(item.fonte);
  const weight = item.negrito ? 700 : 500;
  ctx.font = `${weight} ${size}px ${family}`;

  let maxLineWidth = 0;
  for (const line of lines) {
    const baseW = ctx.measureText(line).width;
    const trackingExtra = Math.max(0, line.length - 1) * item.espacamento * size;
    maxLineWidth = Math.max(maxLineWidth, baseW + trackingExtra);
  }

  let targetWidth = item.largura * 0.96;
  if (item.curvaPontos && item.curvaPontos.length >= 2) {
    const sampled = sampleCatmullRomCurve(item.curvaPontos, 12);
    const curveLen = sampled.length > 0 ? sampled[sampled.length - 1].dist : 0;
    if (curveLen > 24) targetWidth = curveLen * 0.94;
  }

  if (maxLineWidth > 0 && targetWidth > 8) {
    const fitRatio = targetWidth / maxLineWidth;
    if (fitRatio < 1 || fitRatio < 1.35) {
      size = size * Math.min(fitRatio, 1.25);
    }
  }

  return Math.max(8, Math.min(maxByHeight * 1.15, size * item.escalaManual));
}

/**
 * Constrói o caminho quadrático SVG (para <textPath>) de um arco de curvatura
 * centralizado na caixa de texto.
 */
export function buildSvgCurvePath(
  cx: number,
  cy: number,
  boxWidth: number,
  curvatura: number
): string {
  const span = Math.max(boxWidth * 1.5, 160);
  const x1 = cx - span / 2;
  const x2 = cx + span / 2;
  // curvatura positiva -> arco para cima (valor Y menor no controle)
  const sag = -(curvatura / 100) * Math.min(boxWidth * 0.55, 220);
  return `M ${x1} ${cy + sag * 0.25} Q ${cx} ${cy + sag} ${x2} ${cy + sag * 0.25}`;
}

function drawTextAlongSampledCurve(
  ctx: CanvasRenderingContext2D,
  text: string,
  sampled: Array<{ x: number; y: number; dx: number; dy: number; dist: number }>,
  fontSize: number,
  item: TranslationItem
): void {
  if (sampled.length < 2) return;
  const strokeWidth = (item.contornoEspessura / 100) * fontSize * 2;
  const letterSpacingPx = item.espacamento * fontSize;
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalTextW =
    widths.reduce((a, b) => a + b, 0) + letterSpacingPx * Math.max(0, chars.length - 1);
  const totalArc = sampled[sampled.length - 1].dist;
  const startDist = (totalArc - totalTextW) / 2;

  const sampleAt = (dist: number) => {
    if (dist <= 0) return sampled[0];
    if (dist >= totalArc) return sampled[sampled.length - 1];
    let lo = 0;
    let hi = sampled.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sampled[mid].dist < dist) lo = mid + 1;
      else hi = mid;
    }
    const prev = sampled[Math.max(0, lo - 1)];
    const curr = sampled[lo];
    const seg = Math.max(0.0001, curr.dist - prev.dist);
    const f = Math.max(0, Math.min(1, (dist - prev.dist) / seg));
    return {
      x: prev.x + (curr.x - prev.x) * f,
      y: prev.y + (curr.y - prev.y) * f,
      dx: prev.dx + (curr.dx - prev.dx) * f,
      dy: prev.dy + (curr.dy - prev.dy) * f,
      dist,
    };
  };

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 0 && strokeWidth <= 0.2) continue;
    let cursorDist = startDist;
    for (let i = 0; i < chars.length; i++) {
      const pt = sampleAt(cursorDist + widths[i] / 2);
      const tangentAngle = Math.atan2(pt.dy, pt.dx);

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(tangentAngle);
      if (pass === 0) {
        ctx.strokeStyle = item.contornoCor;
        ctx.lineWidth = strokeWidth;
        ctx.strokeText(chars[i], 0, 0);
      } else {
        ctx.fillStyle = item.cor;
        ctx.fillText(chars[i], 0, 0);
      }
      ctx.restore();

      cursorDist += widths[i] + letterSpacingPx;
    }
  }
}

/**
 * Desenha uma única linha de texto reto ou curvado (com contorno/halo opcional)
 * diretamente em um Canvas 2D na resolução final de exportação.
 */
function drawStyledLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  boxWidth: number,
  fontSize: number,
  item: TranslationItem
): void {
  const strokeWidth = (item.contornoEspessura / 100) * fontSize * 2;
  const letterSpacingPx = item.espacamento * fontSize;
  const hasCurve = Math.abs(item.curvatura) >= 2 && text.length > 1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  if (!hasCurve) {
    if (Math.abs(letterSpacingPx) < 0.2) {
      if (strokeWidth > 0.2) {
        ctx.strokeStyle = item.contornoCor;
        ctx.lineWidth = strokeWidth;
        ctx.strokeText(text, cx, cy);
      }
      ctx.fillStyle = item.cor;
      ctx.fillText(text, cx, cy);
      return;
    }

    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW =
      widths.reduce((a, b) => a + b, 0) + letterSpacingPx * Math.max(0, chars.length - 1);
    let cursorX = cx - totalW / 2;

    for (let pass = 0; pass < 2; pass++) {
      if (pass === 0 && strokeWidth <= 0.2) continue;
      cursorX = cx - totalW / 2;
      for (let i = 0; i < chars.length; i++) {
        const chCx = cursorX + widths[i] / 2;
        if (pass === 0) {
          ctx.strokeStyle = item.contornoCor;
          ctx.lineWidth = strokeWidth;
          ctx.strokeText(chars[i], chCx, cy);
        } else {
          ctx.fillStyle = item.cor;
          ctx.fillText(chars[i], chCx, cy);
        }
        cursorX += widths[i] + letterSpacingPx;
      }
    }
    return;
  }

  // Texto curvado sobre curva quadrática (glifo por glifo, preservando nitidez vetorial)
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalTextW =
    widths.reduce((a, b) => a + b, 0) + letterSpacingPx * Math.max(0, chars.length - 1);
  const span = Math.max(boxWidth * 1.35, totalTextW * 1.25);
  const p0x = cx - span / 2;
  const p2x = cx + span / 2;
  const sag = -(item.curvatura / 100) * Math.min(boxWidth * 0.55, 220);
  const p0y = cy + sag * 0.25;
  const p1x = cx;
  const p1y = cy + sag;
  const p2y = p0y;

  const sampled: Array<{ x: number; y: number; dx: number; dy: number; dist: number }> = [];
  const steps = 80;
  let totalDist = 0;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const mt = 1 - t;
    const x = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x;
    const y = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y;
    const dx = 2 * mt * (p1x - p0x) + 2 * t * (p2x - p1x);
    const dy = 2 * mt * (p1y - p0y) + 2 * t * (p2y - p1y);
    if (s > 0) totalDist += Math.hypot(x - sampled[s - 1].x, y - sampled[s - 1].y);
    sampled.push({ x, y, dx, dy, dist: totalDist });
  }

  drawTextAlongSampledCurve(ctx, text, sampled, fontSize, item);
}

/**
 * Renderiza toda a camada de texto real aprovada diretamente em um Canvas 2D
 * na escala exata da exportação (1x, 2x ou upscale 4x), nunca gerando letras com IA.
 */
export async function drawTextLayerOnCanvas(
  ctx: CanvasRenderingContext2D,
  items: TranslationItem[],
  scale: number
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // prossegue com as fontes já disponíveis
    }
  }

  for (const item of items) {
    if (item.status !== 'aprovado') continue;
    const text = getRenderedTextString(item);
    if (!text) continue;

    const fontSize = computeFittedFontSize(item);
    const weight = item.negrito ? 700 : 500;
    const family = getFontCssFamily(item.fonte);

    // Curva livre multi-ponto (coordenadas absolutas do mapa)
    if (item.curvaPontos && item.curvaPontos.length >= 2) {
      const sampled = sampleCatmullRomCurve(item.curvaPontos, 24);
      if (sampled.length >= 2) {
        ctx.save();
        ctx.scale(scale, scale);
        ctx.font = `${weight} ${fontSize}px ${family}`;
        drawTextAlongSampledCurve(ctx, text.replace(/\n+/g, ' '), sampled, fontSize, item);
        ctx.restore();
        continue;
      }
    }

    const lines = text.split('\n');
    const lineHeight = fontSize * 1.15;
    const cx = item.x + item.largura / 2;
    const cy = item.y + item.altura / 2;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(cx, cy);
    ctx.rotate((item.angulo * Math.PI) / 180);
    ctx.font = `${weight} ${fontSize}px ${family}`;

    const startY = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      drawStyledLine(ctx, line, 0, startY + idx * lineHeight, item.largura, fontSize, item);
    });

    ctx.restore();
  }
}
