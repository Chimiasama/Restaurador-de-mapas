import type { FantasyFontId, TranslationItem } from '../types/app';

export interface FantasyFontOption {
  id: FantasyFontId;
  nome: string;
  estilo: string;
  cssFamily: string;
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

  const targetWidth = item.largura * 0.96;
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
    // Texto reto com suporte a tracking manual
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

  const evalPoint = (t: number) => {
    const mt = 1 - t;
    return {
      x: mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x,
      y: mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y,
      dx: 2 * mt * (p1x - p0x) + 2 * t * (p2x - p1x),
      dy: 2 * mt * (p1y - p0y) + 2 * t * (p2y - p1y),
    };
  };

  // Mapeia comprimento de arco aproximado para o parâmetro t
  const samples = 80;
  const arcLengths: number[] = [0];
  let prev = evalPoint(0);
  for (let s = 1; s <= samples; s++) {
    const curr = evalPoint(s / samples);
    arcLengths.push(arcLengths[s - 1] + Math.hypot(curr.x - prev.x, curr.y - prev.y));
    prev = curr;
  }
  const totalArc = arcLengths[samples];

  const tAtDistance = (dist: number): number => {
    if (dist <= 0) return 0;
    if (dist >= totalArc) return 1;
    let lo = 0;
    let hi = samples;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arcLengths[mid] < dist) lo = mid + 1;
      else hi = mid;
    }
    const segLen = Math.max(0.0001, arcLengths[lo] - arcLengths[lo - 1]);
    const frac = (dist - arcLengths[lo - 1]) / segLen;
    return (lo - 1 + frac) / samples;
  };

  const startDist = (totalArc - totalTextW) / 2;

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 0 && strokeWidth <= 0.2) continue;
    let cursorDist = startDist;

    for (let i = 0; i < chars.length; i++) {
      const centerDist = cursorDist + widths[i] / 2;
      const t = tAtDistance(centerDist);
      const pt = evalPoint(t);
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
 * Renderiza toda a camada de texto real aprovada diretamente em um Canvas 2D
 * na escala exata da exportação (1x ou 2x), nunca gerando letras com modelo de imagem.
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
    const lines = text.split('\n');
    const lineHeight = fontSize * 1.15;
    const cx = item.x + item.largura / 2;
    const cy = item.y + item.altura / 2;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(cx, cy);
    ctx.rotate((item.angulo * Math.PI) / 180);

    const weight = item.negrito ? 700 : 500;
    const family = getFontCssFamily(item.fonte);
    ctx.font = `${weight} ${fontSize}px ${family}`;

    const startY = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      drawStyledLine(ctx, line, 0, startY + idx * lineHeight, item.largura, fontSize, item);
    });

    ctx.restore();
  }
}
