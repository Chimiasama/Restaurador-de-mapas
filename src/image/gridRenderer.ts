import type { GridLineStyle, GridSettings } from '../types/app';

const SQRT3 = Math.sqrt(3);

export const DEFAULT_GRID_SETTINGS: GridSettings = {
  ativa: false,
  tipo: 'quadrado',
  tamanhoCelula: 64,
  espessuraLinha: 1.5,
  cor: '#1C1F26',
  opacidade: 45,
  estiloLinha: 'solida',
  offsetX: 0,
  offsetY: 0,
  rotacao: 0,
  coordenadas: false,
  subdivisoes: false,
};

export const GRID_COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Nanquim', hex: '#1C1F26' },
  { label: 'Branco giz', hex: '#FAF9F6' },
  { label: 'Sépia', hex: '#5C4028' },
  { label: 'Ouro antigo', hex: '#B8862D' },
  { label: 'Ardósia', hex: '#3E5B78' },
  { label: 'Carmesim', hex: '#8E2A2A' },
];

export function cloneGridSettings(g: GridSettings): GridSettings {
  return { ...g };
}

export function suggestCellSize(largura: number, altura: number): number {
  const ref = Math.min(largura, altura);
  const raw = Math.round(ref / 16);
  return Math.max(24, Math.min(180, raw));
}

export function getStrokeDashArray(
  style: GridLineStyle,
  strokeWidth: number
): number[] {
  const w = Math.max(1, strokeWidth);
  if (style === 'tracejada') return [w * 5, w * 3.5];
  if (style === 'pontilhada') return [w * 1.1, w * 3];
  return [];
}

export interface GridTileGeometry {
  tileW: number;
  tileH: number;
  /** Caminho SVG sem arestas sobrepostas para opacidade uniforme */
  pathD: string;
  /** Caminho opcional de subdivisão 2x2 (apenas quadrado) */
  subPathD?: string;
}

/**
 * Calcula a geometria periódica exata da grade com zero sobreposição de traços,
 * garantindo que linhas semitransparentes não fiquem com dobro de opacidade nas bordas.
 */
export function computeGridTileGeometry(settings: GridSettings): GridTileGeometry {
  const d = Math.max(10, settings.tamanhoCelula);

  if (settings.tipo === 'quadrado') {
    const half = d / 2;
    return {
      tileW: d,
      tileH: d,
      pathD: `M 0 ${d} L 0 0 L ${d} 0`,
      subPathD: settings.subdivisoes
        ? `M ${half} 0 L ${half} ${d} M 0 ${half} L ${d} ${half}`
        : undefined,
    };
  }

  const R = d / SQRT3;
  const h = d / 2;

  if (settings.tipo === 'hex-plano') {
    const tileW = 3 * R;
    const tileH = d;
    const pathD = [
      `M ${0.5 * R} 0 L ${1.5 * R} 0`,
      `M ${1.5 * R} 0 L ${2 * R} ${h}`,
      `M ${2 * R} ${h} L ${1.5 * R} ${tileH}`,
      `M ${2 * R} ${h} L ${tileW} ${h}`,
      `M ${0.5 * R} 0 L 0 ${h}`,
      `M 0 ${h} L ${0.5 * R} ${tileH}`,
    ].join(' ');
    return { tileW, tileH, pathD };
  }

  // Hexágono pontudo (pointy-top) — transposto exato do plano
  const tileW = d;
  const tileH = 3 * R;
  const pathD = [
    `M 0 ${0.5 * R} L 0 ${1.5 * R}`,
    `M 0 ${1.5 * R} L ${h} ${2 * R}`,
    `M ${h} ${2 * R} L ${tileW} ${1.5 * R}`,
    `M ${h} ${2 * R} L ${h} ${tileH}`,
    `M 0 ${0.5 * R} L ${h} 0`,
    `M ${h} 0 L ${tileW} ${0.5 * R}`,
  ].join(' ');
  return { tileW, tileH, pathD };
}

function columnIndexToLetters(col: number): string {
  let n = col;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export interface GridLabelItem {
  key: string;
  x: number;
  y: number;
  text: string;
}

/**
 * Gera lista de coordenadas táticas visíveis dentro da área do mapa.
 * Limitada automaticamente a um máximo seguro para evitar lentidão com células minúsculas.
 */
export function computeGridLabels(
  largura: number,
  altura: number,
  settings: GridSettings,
  maxLabels = 1200
): GridLabelItem[] {
  if (!settings.coordenadas) return [];
  const d = Math.max(10, settings.tamanhoCelula);
  const ox = settings.offsetX;
  const oy = settings.offsetY;
  const items: GridLabelItem[] = [];
  const pad = d * 0.6;

  if (settings.tipo === 'quadrado') {
    const startCol = Math.floor((-pad - ox) / d);
    const endCol = Math.ceil((largura + pad - ox) / d);
    const startRow = Math.floor((-pad - oy) / d);
    const endRow = Math.ceil((altura + pad - oy) / d);

    for (let r = startRow; r <= endRow; r++) {
      const cy = oy + (r + 0.5) * d;
      if (cy < -pad || cy > altura + pad) continue;
      for (let c = startCol; c <= endCol; c++) {
        const cx = ox + (c + 0.5) * d;
        if (cx < -pad || cx > largura + pad) continue;
        if (items.length >= maxLabels) return items;
        const colText = c >= 0 ? columnIndexToLetters(c) : String(c + 1);
        const rowText = String(r + 1);
        items.push({
          key: `sq_${c}_${r}`,
          x: cx,
          y: oy + r * d + Math.max(10, d * 0.16),
          text: `${colText}${rowText}`,
        });
      }
    }
    return items;
  }

  const R = d / SQRT3;

  if (settings.tipo === 'hex-plano') {
    const colStep = 1.5 * R;
    const startCol = Math.floor((-pad - ox - R) / colStep);
    const endCol = Math.ceil((largura + pad - ox) / colStep);
    const startRow = Math.floor((-pad - oy - d) / d);
    const endRow = Math.ceil((altura + pad - oy) / d);

    for (let c = startCol; c <= endCol; c++) {
      const cx = ox + R + c * colStep;
      const yShift = (Math.abs(c) % 2) * (d / 2);
      for (let r = startRow; r <= endRow; r++) {
        const cy = oy + d / 2 + r * d + yShift;
        if (cx < -pad || cx > largura + pad || cy < -pad || cy > altura + pad) continue;
        if (items.length >= maxLabels) return items;
        const cc = String(Math.max(0, c + 1)).padStart(2, '0');
        const rr = String(Math.max(0, r + 1)).padStart(2, '0');
        items.push({
          key: `hf_${c}_${r}`,
          x: cx,
          y: cy - d * 0.32,
          text: `${cc}${rr}`,
        });
      }
    }
    return items;
  }

  // hex-pontudo
  const rowStep = 1.5 * R;
  const startRow = Math.floor((-pad - oy - R) / rowStep);
  const endRow = Math.ceil((altura + pad - oy) / rowStep);
  const startCol = Math.floor((-pad - ox - d) / d);
  const endCol = Math.ceil((largura + pad - ox) / d);

  for (let r = startRow; r <= endRow; r++) {
    const cy = oy + R + r * rowStep;
    const xShift = (Math.abs(r) % 2) * (d / 2);
    for (let c = startCol; c <= endCol; c++) {
      const cx = ox + d / 2 + c * d + xShift;
      if (cx < -pad || cx > largura + pad || cy < -pad || cy > altura + pad) continue;
      if (items.length >= maxLabels) return items;
      const cc = String(Math.max(0, c + 1)).padStart(2, '0');
      const rr = String(Math.max(0, r + 1)).padStart(2, '0');
      items.push({
        key: `hp_${c}_${r}`,
        x: cx,
        y: cy - R * 0.52,
        text: `${cc}${rr}`,
      });
    }
  }
  return items;
}

/**
 * Desenha a grade tática com precisão vetorial em um canvas (usado na exportação PNG/JPG 1x e 2x).
 */
export function drawGridOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: GridSettings,
  scale: number
): void {
  if (!settings.ativa || settings.opacidade <= 0) return;

  const baseW = width / scale;
  const baseH = height / scale;
  const geom = computeGridTileGeometry(settings);
  const alpha = Math.max(0, Math.min(1, settings.opacidade / 100));
  const strokeW = Math.max(0.5, settings.espessuraLinha);
  const dash = getStrokeDashArray(settings.estiloLinha, strokeW);

  // Cria tile periódico para preenchimento rápido via CanvasPattern sem sobreposição de arestas
  const tileCanvas = document.createElement('canvas');
  const tileScale = Math.max(1, Math.min(4, scale));
  tileCanvas.width = Math.max(1, Math.round(geom.tileW * tileScale));
  tileCanvas.height = Math.max(1, Math.round(geom.tileH * tileScale));
  const tctx = tileCanvas.getContext('2d');
  if (!tctx) return;

  tctx.scale(tileScale, tileScale);
  tctx.lineCap = settings.estiloLinha === 'pontilhada' ? 'round' : 'square';
  tctx.lineJoin = 'miter';

  // Subdivisão (se ativa em quadrados)
  if (geom.subPathD) {
    tctx.save();
    tctx.strokeStyle = settings.cor;
    tctx.globalAlpha = 0.42;
    tctx.lineWidth = Math.max(0.4, strokeW * 0.65);
    tctx.setLineDash([strokeW * 2, strokeW * 2.5]);
    const subPath = new Path2D(geom.subPathD);
    tctx.stroke(subPath);
    tctx.restore();
  }

  tctx.strokeStyle = settings.cor;
  tctx.lineWidth = strokeW;
  tctx.setLineDash(dash);
  const path = new Path2D(geom.pathD);
  tctx.stroke(path);

  const pattern = ctx.createPattern(tileCanvas, 'repeat');
  if (!pattern) return;

  ctx.save();
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  // Recorta exatamente no limite do mapa
  ctx.beginPath();
  ctx.rect(0, 0, baseW, baseH);
  ctx.clip();

  // Aplica rotação em torno do centro do mapa
  const cx = baseW / 2;
  const cy = baseH / 2;
  if (Math.abs(settings.rotacao) > 0.001) {
    ctx.translate(cx, cy);
    ctx.rotate((settings.rotacao * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  const diag = Math.hypot(baseW, baseH);
  const pad = Math.ceil((diag - Math.min(baseW, baseH)) / 2) + geom.tileW + geom.tileH;

  ctx.save();
  ctx.translate(settings.offsetX, settings.offsetY);
  // Ajusta a escala do pattern para compensar tileScale
  const matrix = new DOMMatrix();
  matrix.scaleSelf(1 / tileScale, 1 / tileScale);
  pattern.setTransform(matrix);
  ctx.fillStyle = pattern;
  ctx.fillRect(
    -pad - settings.offsetX,
    -pad - settings.offsetY,
    baseW + pad * 2,
    baseH + pad * 2
  );
  ctx.restore();

  // Coordenadas táticas opcionais
  if (settings.coordenadas) {
    const labels = computeGridLabels(baseW, baseH, settings);
    const fontSize = Math.max(8, Math.min(26, settings.tamanhoCelula * 0.2));
    ctx.font = `600 ${fontSize}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.fillStyle = settings.cor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    for (const lbl of labels) {
      ctx.fillText(lbl.text, lbl.x, lbl.y);
    }
  }

  ctx.restore();
}
