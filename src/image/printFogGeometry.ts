import type {
  GridSettings,
  PrintFogArea,
  PrintFogConfig,
  PrintFogState,
  PrintOrientation,
  PrintPaperSettings,
  PrintPaperSize,
  PrintPoint,
} from '../types/app';

export const PAPER_DIMENSIONS_MM: Record<PrintPaperSize, { w: number; h: number; label: string }> = {
  a4: { w: 210, h: 297, label: 'A4 (210×297 mm)' },
  a3: { w: 297, h: 420, label: 'A3 (297×420 mm)' },
  carta: { w: 215.9, h: 279.4, label: 'Carta (215,9×279,4 mm)' },
};

export const DEFAULT_PRINT_PAPER: PrintPaperSettings = {
  tamanho: 'a4',
  orientacao: 'paisagem',
  margemMm: 10,
  sobreposicaoMm: 10,
  marcasCorte: true,
  identificacaoFolha: true,
};

export const DEFAULT_PRINT_FOG_CONFIG: PrintFogConfig = {
  encaixeGrid: false,
  pxPorQuadrado: 70,
  cmPorQuadrado: 2.54,
  folgaTampaMm: 2,
  estiloTampa: 'preto',
  papel: { ...DEFAULT_PRINT_PAPER },
};

export const DEFAULT_PRINT_FOG_STATE: PrintFogState = {
  ativa: false,
  areas: [],
  config: {
    ...DEFAULT_PRINT_FOG_CONFIG,
    papel: { ...DEFAULT_PRINT_PAPER },
  },
};

export function createPrintAreaId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pfa_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `pfa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function clonePrintFogArea(area: PrintFogArea): PrintFogArea {
  return {
    ...area,
    pontos: area.pontos.map((p) => ({ x: p.x, y: p.y })),
  };
}

export function clonePrintFogState(state: PrintFogState): PrintFogState {
  return {
    ativa: state.ativa,
    areas: state.areas.map(clonePrintFogArea),
    config: {
      ...state.config,
      papel: { ...state.config.papel },
    },
  };
}

export function getPaperSizeMm(
  tamanho: PrintPaperSize,
  orientacao: PrintOrientation
): { widthMm: number; heightMm: number } {
  const base = PAPER_DIMENSIONS_MM[tamanho];
  return orientacao === 'paisagem'
    ? { widthMm: base.h, heightMm: base.w }
    : { widthMm: base.w, heightMm: base.h };
}

export interface PrintSheetSlice {
  index: number; // 1-based
  total: number;
  row: number; // 0-based
  col: number; // 0-based
  rows: number;
  cols: number;
  label: string; // ex.: "L1C2"
  paperWMm: number;
  paperHMm: number;
  margemMm: number;
  sobreposicaoMm: number;
  /** Origem deste recorte no espaço total do mapa em mm */
  originXMm: number;
  originYMm: number;
  /** Dimensão real do trecho de mapa desenhado nesta folha (mm) */
  sliceWMm: number;
  sliceHMm: number;
  /** Recorte correspondente em pixels da imagem original */
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  /** Faixas de sobreposição visíveis em mm (para guiar colagem) */
  overlapLeftMm: number;
  overlapTopMm: number;
  overlapRightMm: number;
  overlapBottomMm: number;
}

export interface PrintLayoutPlan {
  mmPorPx: number;
  mapWMm: number;
  mapHMm: number;
  mapWCm: number;
  mapHCm: number;
  paperWMm: number;
  paperHMm: number;
  usableWMm: number;
  usableHMm: number;
  cols: number;
  rows: number;
  sheets: PrintSheetSlice[];
}

/**
 * Calcula a grade exata de folhas para impressão.
 * Tanto o PDF do mapa quanto o PDF das tampas consomem exatamente este mesmo plano,
 * garantindo escala e posição relativa idênticas em qualquer quantidade de folhas.
 */
export function computePrintLayout(
  docWidthPx: number,
  docHeightPx: number,
  config: PrintFogConfig
): PrintLayoutPlan {
  const safePxPerSquare = Math.max(1, config.pxPorQuadrado);
  const safeCmPerSquare = Math.max(0.1, config.cmPorQuadrado);
  const mmPorPx = (safeCmPerSquare * 10) / safePxPerSquare;

  const mapWMm = Math.max(1, docWidthPx * mmPorPx);
  const mapHMm = Math.max(1, docHeightPx * mmPorPx);

  const { widthMm: paperWMm, heightMm: paperHMm } = getPaperSizeMm(
    config.papel.tamanho,
    config.papel.orientacao
  );

  const margemMm = Math.max(2, Math.min(40, config.papel.margemMm));
  const usableWMm = Math.max(20, paperWMm - 2 * margemMm);
  const usableHMm = Math.max(20, paperHMm - 2 * margemMm);

  const maxOverlap = Math.max(0, Math.min(usableWMm * 0.35, usableHMm * 0.35, 50));
  const sobreposicaoMm = Math.max(0, Math.min(maxOverlap, config.papel.sobreposicaoMm));

  const stepX = Math.max(10, usableWMm - sobreposicaoMm);
  const stepY = Math.max(10, usableHMm - sobreposicaoMm);

  const cols =
    mapWMm <= usableWMm + 0.01 ? 1 : 1 + Math.ceil((mapWMm - usableWMm - 0.01) / stepX);
  const rows =
    mapHMm <= usableHMm + 0.01 ? 1 : 1 + Math.ceil((mapHMm - usableHMm - 0.01) / stepY);

  const total = cols * rows;
  const sheets: PrintSheetSlice[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const originXMm = c * stepX;
      const originYMm = r * stepY;
      const sliceWMm = Math.min(usableWMm, Math.max(0.1, mapWMm - originXMm));
      const sliceHMm = Math.min(usableHMm, Math.max(0.1, mapHMm - originYMm));

      const srcX = originXMm / mmPorPx;
      const srcY = originYMm / mmPorPx;
      const srcW = Math.min(docWidthPx - srcX, sliceWMm / mmPorPx);
      const srcH = Math.min(docHeightPx - srcY, sliceHMm / mmPorPx);

      const index = r * cols + c + 1;
      sheets.push({
        index,
        total,
        row: r,
        col: c,
        rows,
        cols,
        label: `L${r + 1}C${c + 1}`,
        paperWMm,
        paperHMm,
        margemMm,
        sobreposicaoMm,
        originXMm,
        originYMm,
        sliceWMm,
        sliceHMm,
        srcX,
        srcY,
        srcW,
        srcH,
        overlapLeftMm: c > 0 ? Math.min(sobreposicaoMm, sliceWMm) : 0,
        overlapTopMm: r > 0 ? Math.min(sobreposicaoMm, sliceHMm) : 0,
        overlapRightMm: c < cols - 1 ? Math.min(sobreposicaoMm, sliceWMm) : 0,
        overlapBottomMm: r < rows - 1 ? Math.min(sobreposicaoMm, sliceHMm) : 0,
      });
    }
  }

  return {
    mmPorPx,
    mapWMm,
    mapHMm,
    mapWCm: mapWMm / 10,
    mapHCm: mapHMm / 10,
    paperWMm,
    paperHMm,
    usableWMm,
    usableHMm,
    cols,
    rows,
    sheets,
  };
}

export interface RectBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export function getAreaBounds(area: PrintFogArea): RectBounds {
  if (area.pontos.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of area.pontos) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = area.tipo === 'pincel' ? area.raio ?? 40 : 0;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function makeRectPoints(x1: number, y1: number, x2: number, y2: number): PrintPoint[] {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  return [
    { x: Math.round(minX), y: Math.round(minY) },
    { x: Math.round(maxX), y: Math.round(minY) },
    { x: Math.round(maxX), y: Math.round(maxY) },
    { x: Math.round(minX), y: Math.round(maxY) },
  ];
}

export function moveAreaPoints(
  area: PrintFogArea,
  dx: number,
  dy: number,
  docW: number,
  docH: number
): PrintPoint[] {
  return area.pontos.map((p) => ({
    x: Math.max(0, Math.min(docW, Math.round(p.x + dx))),
    y: Math.max(0, Math.min(docH, Math.round(p.y + dy))),
  }));
}

export function resizeRectHandle(
  bounds: RectBounds,
  handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
  pt: PrintPoint,
  docW: number,
  docH: number
): PrintPoint[] {
  let { minX, minY, maxX, maxY } = bounds;
  const cx = Math.max(0, Math.min(docW, pt.x));
  const cy = Math.max(0, Math.min(docH, pt.y));
  const minSize = 12;

  if (handle.includes('w')) minX = Math.min(maxX - minSize, cx);
  if (handle.includes('e')) maxX = Math.max(minX + minSize, cx);
  if (handle.includes('n')) minY = Math.min(maxY - minSize, cy);
  if (handle.includes('s')) maxY = Math.max(minY + minSize, cy);

  return makeRectPoints(minX, minY, maxX, maxY);
}

export function snapPointToGrid(
  pt: PrintPoint,
  enabled: boolean,
  pxPorQuadrado: number,
  grid?: GridSettings | null
): PrintPoint {
  if (!enabled) return pt;
  const step = Math.max(
    8,
    grid && grid.ativa && grid.tamanhoCelula >= 8 ? grid.tamanhoCelula : pxPorQuadrado
  );
  const ox = grid && grid.ativa ? grid.offsetX : 0;
  const oy = grid && grid.ativa ? grid.offsetY : 0;
  return {
    x: Math.round((pt.x - ox) / step) * step + ox,
    y: Math.round((pt.y - oy) / step) * step + oy,
  };
}

export function isPointInPolygon(pt: PrintPoint, polygon: PrintPoint[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(pt: PrintPoint, a: PrintPoint, b: PrintPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(pt.x - a.x, pt.y - a.y);
  let t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

export function hitTestPrintArea(pt: PrintPoint, area: PrintFogArea): boolean {
  if (area.pontos.length === 0) return false;
  if (area.tipo === 'pincel') {
    const r = Math.max(8, area.raio ?? 40);
    if (area.pontos.length === 1) {
      return Math.hypot(pt.x - area.pontos[0].x, pt.y - area.pontos[0].y) <= r;
    }
    for (let i = 1; i < area.pontos.length; i++) {
      if (distToSegment(pt, area.pontos[i - 1], area.pontos[i]) <= r) return true;
    }
    return false;
  }
  return isPointInPolygon(pt, area.pontos);
}

export function findNearestEdgeIndex(
  pt: PrintPoint,
  polygon: PrintPoint[],
  maxDistPx: number
): number {
  if (polygon.length < 2) return -1;
  let bestIdx = -1;
  let bestDist = maxDistPx;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const d = distToSegment(pt, a, b);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Representa uma tampa física real que será impressa/recortada.
 * Áreas secretas agrupadas a uma tampa vizinha compartilham uma única tampa lógica.
 */
export interface LogicalPrintCover {
  id: string;
  numero: number;
  label: string; // ex.: "1" ou "1 + 3" (somente para folha do mestre)
  nomeMestre: string;
  members: PrintFogArea[];
  hasSecret: boolean;
  isDisguisedBlock: boolean;
  bounds: RectBounds; // já inclui folga de disfarce se isDisguisedBlock
  center: PrintPoint;
}

/**
 * Agrupa áreas em tampas físicas reais.
 * Se uma área tem `grupoTampaId` apontando para outra área existente, ela se funde
 * à raiz daquele grupo (evita cadeias quebradas).
 */
export function buildLogicalCovers(areas: PrintFogArea[]): LogicalPrintCover[] {
  const byId = new Map(areas.map((a) => [a.id, a]));

  const resolveRootId = (area: PrintFogArea): string => {
    const visited = new Set<string>([area.id]);
    let current = area;
    while (current.grupoTampaId && byId.has(current.grupoTampaId)) {
      if (visited.has(current.grupoTampaId)) break;
      visited.add(current.grupoTampaId);
      current = byId.get(current.grupoTampaId)!;
    }
    return current.id;
  };

  const groups = new Map<string, PrintFogArea[]>();
  const sorted = [...areas].sort((a, b) => a.ordem - b.ordem || a.numero - b.numero);

  for (const area of sorted) {
    const rootId = resolveRootId(area);
    const list = groups.get(rootId) ?? [];
    list.push(area);
    groups.set(rootId, list);
  }

  const covers: LogicalPrintCover[] = [];
  for (const [rootId, members] of groups.entries()) {
    const nonSecret = members.filter((m) => !m.secreta);
    const primary = nonSecret[0] ?? members[0];
    const hasSecret = members.some((m) => m.secreta);
    const isDisguisedBlock = members.some((m) => m.disfarcarComoBloco);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxDisguisePad = 0;

    for (const m of members) {
      const b = getAreaBounds(m);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
      if (m.disfarcarComoBloco && m.folgaDisfarcePx > maxDisguisePad) {
        maxDisguisePad = m.folgaDisfarcePx;
      }
    }

    if (isDisguisedBlock && maxDisguisePad > 0) {
      minX -= maxDisguisePad;
      minY -= maxDisguisePad;
      maxX += maxDisguisePad;
      maxY += maxDisguisePad;
    }

    const bounds: RectBounds = {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };

    const nums = members.map((m) => m.numero).sort((a, b) => a - b);
    const label = nums.length > 1 ? nums.join(' + ') : String(primary.numero);
    const nomeMestre =
      primary.nome.trim() ||
      (members.length > 1 ? `Grupo ${label}` : `Área #${primary.numero}`);

    covers.push({
      id: rootId,
      numero: primary.numero,
      label,
      nomeMestre,
      members,
      hasSecret,
      isDisguisedBlock,
      bounds,
      center: { x: bounds.cx, y: bounds.cy },
    });
  }

  return covers.sort((a, b) => a.numero - b.numero);
}

/**
 * Desenha uma área individual (sem bleed) em um Canvas 2D na escala desejada.
 */
export function drawSingleAreaPath(
  ctx: CanvasRenderingContext2D,
  area: PrintFogArea,
  scaleX: number,
  scaleY: number,
  offsetX = 0,
  offsetY = 0
): void {
  if (area.pontos.length === 0) return;

  if (area.tipo === 'pincel') {
    const avgScale = (scaleX + scaleY) / 2;
    const r = Math.max(1, (area.raio ?? 40) * avgScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = r * 2;
    if (area.pontos.length === 1) {
      ctx.beginPath();
      ctx.arc(
        area.pontos[0].x * scaleX + offsetX,
        area.pontos[0].y * scaleY + offsetY,
        r,
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(area.pontos[0].x * scaleX + offsetX, area.pontos[0].y * scaleY + offsetY);
      for (let i = 1; i < area.pontos.length; i++) {
        ctx.lineTo(area.pontos[i].x * scaleX + offsetX, area.pontos[i].y * scaleY + offsetY);
      }
      ctx.stroke();
    }
    return;
  }

  ctx.beginPath();
  ctx.moveTo(area.pontos[0].x * scaleX + offsetX, area.pontos[0].y * scaleY + offsetY);
  for (let i = 1; i < area.pontos.length; i++) {
    ctx.lineTo(area.pontos[i].x * scaleX + offsetX, area.pontos[i].y * scaleY + offsetY);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Desenha a silhueta física de uma tampa lógica (incluindo disfarce retangular e folga extra)
 * em um Canvas 2D.
 */
export function drawLogicalCoverMask(
  ctx: CanvasRenderingContext2D,
  cover: LogicalPrintCover,
  scaleX: number,
  scaleY: number,
  bleedPx: number,
  color: string,
  offsetX = 0,
  offsetY = 0
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  if (cover.isDisguisedBlock) {
    const bx = (cover.bounds.minX - bleedPx) * scaleX + offsetX;
    const by = (cover.bounds.minY - bleedPx) * scaleY + offsetY;
    const bw = (cover.bounds.width + bleedPx * 2) * scaleX;
    const bh = (cover.bounds.height + bleedPx * 2) * scaleY;
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    return;
  }

  // Primeiro desenha preenchimento exato
  for (const m of cover.members) {
    drawSingleAreaPath(ctx, m, scaleX, scaleY, offsetX, offsetY);
  }

  // Aplica folga (bleed) uniforme ao redor de todas as bordas da tampa
  if (bleedPx > 0.05) {
    const avgScale = (scaleX + scaleY) / 2;
    const bleedScaled = bleedPx * avgScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const m of cover.members) {
      if (m.tipo === 'pincel') {
        const r = Math.max(1, ((m.raio ?? 40) + bleedPx) * avgScale);
        ctx.lineWidth = r * 2;
        if (m.pontos.length === 1) {
          ctx.beginPath();
          ctx.arc(
            m.pontos[0].x * scaleX + offsetX,
            m.pontos[0].y * scaleY + offsetY,
            r,
            0,
            Math.PI * 2
          );
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(m.pontos[0].x * scaleX + offsetX, m.pontos[0].y * scaleY + offsetY);
          for (let i = 1; i < m.pontos.length; i++) {
            ctx.lineTo(m.pontos[i].x * scaleX + offsetX, m.pontos[i].y * scaleY + offsetY);
          }
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = bleedScaled * 2;
        ctx.beginPath();
        ctx.moveTo(m.pontos[0].x * scaleX + offsetX, m.pontos[0].y * scaleY + offsetY);
        for (let i = 1; i < m.pontos.length; i++) {
          ctx.lineTo(m.pontos[i].x * scaleX + offsetX, m.pontos[i].y * scaleY + offsetY);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

export interface UncoveredReport {
  percentualCoberto: number;
  percentualDescoberto: number;
  temDescobertas: boolean;
  /** Canvas leve (mesma proporção do mapa) marcando regiões descobertas em vermelho translúcido */
  highlightCanvas: HTMLCanvasElement;
}

/**
 * Analisa quais regiões do mapa ficaram sem cobertura de nenhuma tampa física
 * (considerando fusões de portas secretas, blocos de disfarce e a folga em mm).
 */
export function computeUncoveredStats(
  docWidthPx: number,
  docHeightPx: number,
  areas: PrintFogArea[],
  config: PrintFogConfig,
  maxDim = 320
): UncoveredReport {
  const ratio = Math.min(1, maxDim / Math.max(docWidthPx, docHeightPx, 1));
  const w = Math.max(16, Math.round(docWidthPx * ratio));
  const h = Math.max(16, Math.round(docHeightPx * ratio));

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mctx = maskCanvas.getContext('2d');

  const highlightCanvas = document.createElement('canvas');
  highlightCanvas.width = w;
  highlightCanvas.height = h;
  const hctx = highlightCanvas.getContext('2d');

  if (!mctx || !hctx) {
    return {
      percentualCoberto: 0,
      percentualDescoberto: 100,
      temDescobertas: true,
      highlightCanvas,
    };
  }

  const mmPorPx = (Math.max(0.1, config.cmPorQuadrado) * 10) / Math.max(1, config.pxPorQuadrado);
  const bleedPx = config.folgaTampaMm / mmPorPx;
  const covers = buildLogicalCovers(areas);

  for (const cover of covers) {
    drawLogicalCoverMask(mctx, cover, ratio, ratio, bleedPx, '#000000');
  }

  const data = mctx.getImageData(0, 0, w, h).data;
  const outImg = hctx.createImageData(w, h);
  const out = outImg.data;
  let uncoveredCount = 0;
  const total = w * h;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    if (data[idx + 3] < 128) {
      uncoveredCount += 1;
      out[idx] = 220;
      out[idx + 1] = 38;
      out[idx + 2] = 38;
      out[idx + 3] = 105;
    }
  }

  hctx.putImageData(outImg, 0, 0);

  const pctUncovered = (uncoveredCount / total) * 100;
  return {
    percentualCoberto: Math.max(0, Math.min(100, 100 - pctUncovered)),
    percentualDescoberto: Math.max(0, Math.min(100, pctUncovered)),
    temDescobertas: pctUncovered > 0.3,
    highlightCanvas,
  };
}

/**
 * Calcula um ponto interno seguro (próximo ao centroide) para imprimir o número da tampa.
 */
export function findCoverLabelPoint(cover: LogicalPrintCover): PrintPoint {
  if (cover.isDisguisedBlock) {
    return cover.center;
  }
  const primary = cover.members.find((m) => !m.secreta) ?? cover.members[0];
  if (!primary) return cover.center;
  if (primary.tipo === 'pincel' && primary.pontos.length > 0) {
    return primary.pontos[Math.floor(primary.pontos.length / 2)];
  }
  if (hitTestPrintArea(cover.center, primary)) {
    return cover.center;
  }
  const b = getAreaBounds(primary);
  return { x: b.cx, y: b.cy };
}

/**
 * Traça os contornos vetoriais externos de uma máscara binária (0 ou 1)
 * para recortar tampas agrupadas ou pincéis com contornos limpos no PDF (modo economizar tinta).
 * Usa Marching Squares + encadeamento de segmentos + simplificação radial leve.
 */
export function traceBinaryMaskContours(
  mask: Uint8Array,
  width: number,
  height: number
): PrintPoint[][] {
  const segments: Array<[number, number, number, number]> = [];

  const at = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    return mask[y * width + x] ? 1 : 0;
  };

  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      const tl = at(x, y);
      const tr = at(x + 1, y);
      const br = at(x + 1, y + 1);
      const bl = at(x, y + 1);
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      const topX = x + 0.5;
      const topY = y;
      const rightX = x + 1;
      const rightY = y + 0.5;
      const bottomX = x + 0.5;
      const bottomY = y + 1;
      const leftX = x;
      const leftY = y + 0.5;

      switch (code) {
        case 1:
        case 14:
          segments.push([leftX, leftY, bottomX, bottomY]);
          break;
        case 2:
        case 13:
          segments.push([bottomX, bottomY, rightX, rightY]);
          break;
        case 3:
        case 12:
          segments.push([leftX, leftY, rightX, rightY]);
          break;
        case 4:
        case 11:
          segments.push([topX, topY, rightX, rightY]);
          break;
        case 5:
          segments.push([leftX, leftY, topX, topY]);
          segments.push([bottomX, bottomY, rightX, rightY]);
          break;
        case 6:
        case 9:
          segments.push([topX, topY, bottomX, bottomY]);
          break;
        case 7:
        case 8:
          segments.push([leftX, leftY, topX, topY]);
          break;
        case 10:
          segments.push([leftX, leftY, bottomX, bottomY]);
          segments.push([topX, topY, rightX, rightY]);
          break;
      }
    }
  }

  if (segments.length === 0) return [];

  const key = (x: number, y: number) => `${Math.round(x * 2)},${Math.round(y * 2)}`;
  const adj = new Map<string, number[]>();
  for (let i = 0; i < segments.length; i++) {
    const [x1, y1, x2, y2] = segments[i];
    const k1 = key(x1, y1);
    const k2 = key(x2, y2);
    const a1 = adj.get(k1) ?? [];
    a1.push(i);
    adj.set(k1, a1);
    const a2 = adj.get(k2) ?? [];
    a2.push(i);
    adj.set(k2, a2);
  }

  const used = new Uint8Array(segments.length);
  const contours: PrintPoint[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const [sx, sy, ex, ey] = segments[i];
    const pts: PrintPoint[] = [
      { x: sx, y: sy },
      { x: ex, y: ey },
    ];
    let curX = ex;
    let curY = ey;

    for (let guard = 0; guard < segments.length; guard++) {
      const k = key(curX, curY);
      const list = adj.get(k);
      if (!list) break;
      let nextIdx = -1;
      for (const cand of list) {
        if (!used[cand]) {
          nextIdx = cand;
          break;
        }
      }
      if (nextIdx === -1) break;
      used[nextIdx] = 1;
      const [ax, ay, bx, by] = segments[nextIdx];
      if (key(ax, ay) === k) {
        curX = bx;
        curY = by;
      } else {
        curX = ax;
        curY = ay;
      }
      pts.push({ x: curX, y: curY });
      if (key(curX, curY) === key(sx, sy)) break;
    }

    if (pts.length >= 4) {
      contours.push(simplifyContour(pts, 0.7));
    }
  }

  return contours;
}

function simplifyContour(points: PrintPoint[], tolerance: number): PrintPoint[] {
  if (points.length <= 4) return points;
  const out: PrintPoint[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const next = points[i + 1];
    // Remove pontos praticamente colineares ou muito próximos
    const dPrev = Math.hypot(p.x - last.x, p.y - last.y);
    if (dPrev < tolerance) continue;
    const dLine = distToSegment(p, last, next);
    if (dLine < 0.25 && dPrev < 6) continue;
    out.push(p);
    last = p;
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Extrai contornos vetoriais em coordenadas de pixels originais para uma tampa lógica
 * já incluindo a folga (`bleedPx`).
 */
export function buildCoverVectorOutlines(
  cover: LogicalPrintCover,
  bleedPx: number
): PrintPoint[][] {
  // Atalho exato para retângulo simples ou bloco de disfarce: 4 cantos perfeitos!
  if (cover.isDisguisedBlock) {
    const b = cover.bounds;
    return [
      makeRectPoints(
        b.minX - bleedPx,
        b.minY - bleedPx,
        b.maxX + bleedPx,
        b.maxY + bleedPx
      ),
    ];
  }

  if (cover.members.length === 1 && cover.members[0].tipo === 'retangulo') {
    const b = getAreaBounds(cover.members[0]);
    return [
      makeRectPoints(
        b.minX - bleedPx,
        b.minY - bleedPx,
        b.maxX + bleedPx,
        b.maxY + bleedPx
      ),
    ];
  }

  // Para polígonos, pincéis ou grupos fundidos: rasteriza localmente em alta precisão e traça contorno
  const b = cover.bounds;
  const pad = Math.max(8, bleedPx + 8);
  const worldW = Math.max(10, b.width + pad * 2);
  const worldH = Math.max(10, b.height + pad * 2);
  const maxMaskSide = 260;
  const scale = Math.min(1, maxMaskSide / Math.max(worldW, worldH));
  const maskW = Math.max(12, Math.ceil(worldW * scale));
  const maskH = Math.max(12, Math.ceil(worldH * scale));
  const originX = b.minX - pad;
  const originY = b.minY - pad;

  const canvas = document.createElement('canvas');
  canvas.width = maskW;
  canvas.height = maskH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  drawLogicalCoverMask(
    ctx,
    cover,
    scale,
    scale,
    bleedPx,
    '#000000',
    -originX * scale,
    -originY * scale
  );

  const imgData = ctx.getImageData(0, 0, maskW, maskH).data;
  const bin = new Uint8Array(maskW * maskH);
  for (let i = 0; i < maskW * maskH; i++) {
    bin[i] = imgData[i * 4 + 3] >= 128 ? 1 : 0;
  }

  const rawContours = traceBinaryMaskContours(bin, maskW, maskH);
  return rawContours.map((contour) =>
    contour.map((pt) => ({
      x: originX + pt.x / scale,
      y: originY + pt.y / scale,
    }))
  );
}
