import { jsPDF } from 'jspdf';
import { drawGridOnCanvas } from './gridRenderer';
import { drawPoiLayerOnCanvas } from './poiRenderer';
import {
  buildCoverVectorOutlines,
  buildLogicalCovers,
  computePrintLayout,
  drawLogicalCoverMask,
  drawSingleAreaPath,
  findCoverLabelPoint,
  getAreaBounds,
  type LogicalPrintCover,
  type PrintLayoutPlan,
  type PrintSheetSlice,
} from './printFogGeometry';
import { buildNonDestructivePatchCanvas } from './textEraser';
import { drawTextLayerOnCanvas } from './textRenderer';
import { imageProcessor } from './workerClient';
import type {
  ActiveDocument,
  GridSettings,
  ImageAdjustments,
  ManualBrushStroke,
  PrintFogArea,
  PrintFogConfig,
  PrintPoint,
  SavedPoiState,
  TranslationItem,
} from '../types/app';

export interface PrintExportSource {
  doc: ActiveDocument;
  adjustments: ImageAdjustments;
  translationItems: TranslationItem[];
  brushStrokes: ManualBrushStroke[];
  colorizeBlob: Blob | null;
  colorizeEnabled: boolean;
  colorizeIntensity: number;
  enhanceBlob: Blob | null;
  enhanceAccepted: boolean;
  gridSettings: GridSettings;
  poiState: SavedPoiState;
  areas: PrintFogArea[];
  config: PrintFogConfig;
  incluirTraducao?: boolean;
  incluirColorizacao?: boolean;
  incluirGrade?: boolean;
  incluirPoisPublicos?: boolean;
  onProgress?: (percent: number, stage: string) => void;
}

function sanitizeFileBase(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'mapa_rpg'
  );
}

function formatCm(val: number): string {
  return val.toFixed(1).replace('.', ',');
}

function createJsPdfFormat(plan: PrintLayoutPlan, config: PrintFogConfig): jsPDF {
  const format =
    config.papel.tamanho === 'carta'
      ? 'letter'
      : config.papel.tamanho === 'a3'
        ? 'a3'
        : 'a4';
  return new jsPDF({
    orientation: config.papel.orientacao === 'paisagem' ? 'landscape' : 'portrait',
    unit: 'mm',
    format,
    compress: true,
  });
}

function clipToSlice(pdf: jsPDF, sheet: PrintSheetSlice): void {
  pdf.saveGraphicsState();
  pdf.rect(sheet.margemMm, sheet.margemMm, sheet.sliceWMm, sheet.sliceHMm, null);
  pdf.clip();
  pdf.discardPath();
}

function unclip(pdf: jsPDF): void {
  pdf.restoreGraphicsState();
}

/**
 * Desenha marcas de corte nos 4 cantos da fatia útil e linhas tracejadas
 * sutis indicando a faixa de sobreposição para colar folhas vizinhas.
 */
function drawCropMarksAndOverlap(
  pdf: jsPDF,
  sheet: PrintSheetSlice,
  showCropMarks: boolean
): void {
  const x0 = sheet.margemMm;
  const y0 = sheet.margemMm;
  const x1 = x0 + sheet.sliceWMm;
  const y1 = y0 + sheet.sliceHMm;

  // Linhas tracejadas de sobreposição (quando houver folhas vizinhas)
  if (showCropMarks && sheet.sobreposicaoMm > 0.5) {
    pdf.setDrawColor(165, 172, 184);
    pdf.setLineWidth(0.18);
    pdf.setLineDashPattern([1.5, 1.5], 0);
    if (sheet.overlapLeftMm > 0.5) {
      pdf.line(x0 + sheet.overlapLeftMm, y0, x0 + sheet.overlapLeftMm, y1);
    }
    if (sheet.overlapRightMm > 0.5) {
      pdf.line(x1 - sheet.overlapRightMm, y0, x1 - sheet.overlapRightMm, y1);
    }
    if (sheet.overlapTopMm > 0.5) {
      pdf.line(x0, y0 + sheet.overlapTopMm, x1, y0 + sheet.overlapTopMm);
    }
    if (sheet.overlapBottomMm > 0.5) {
      pdf.line(x0, y1 - sheet.overlapBottomMm, x1, y1 - sheet.overlapBottomMm);
    }
    pdf.setLineDashPattern([], 0);
  }

  if (!showCropMarks) return;

  const markLen = Math.min(5, Math.max(2.5, sheet.margemMm * 0.55));
  const gap = 0.8;
  pdf.setDrawColor(35, 40, 48);
  pdf.setLineWidth(0.25);

  // Canto superior esquerdo
  pdf.line(x0 - gap - markLen, y0, x0 - gap, y0);
  pdf.line(x0, y0 - gap - markLen, x0, y0 - gap);
  // Canto superior direito
  pdf.line(x1 + gap, y0, x1 + gap + markLen, y0);
  pdf.line(x1, y0 - gap - markLen, x1, y0 - gap);
  // Canto inferior esquerdo
  pdf.line(x0 - gap - markLen, y1, x0 - gap, y1);
  pdf.line(x0, y1 + gap, x0, y1 + gap + markLen);
  // Canto inferior direito
  pdf.line(x1 + gap, y1, x1 + gap + markLen, y1);
  pdf.line(x1, y1 + gap, x1, y1 + gap + markLen);
}

/**
 * Desenha uma régua exata de 5 cm (50 mm) na margem inferior da página
 * para o usuário conferir com uma régua física se a impressora respeitou 100% da escala.
 */
function drawFiveCmRuler(
  pdf: jsPDF,
  paperWMm: number,
  paperHMm: number,
  margemMm: number,
  onDarkHint = false
): void {
  const rulerW = 50; // 5 cm exatos!
  const y = Math.max(paperHMm - Math.max(3.6, margemMm * 0.45), paperHMm - 6.2);
  const xStart = Math.max(margemMm, paperWMm - margemMm - rulerW);
  if (xStart < 8 || y < 10) return;

  pdf.setDrawColor(onDarkHint ? 70 : 30, onDarkHint ? 76 : 34, onDarkHint ? 88 : 42);
  pdf.setTextColor(70, 76, 88);
  pdf.setLineWidth(0.25);

  // Linha base
  pdf.line(xStart, y, xStart + rulerW, y);
  // Marcações de 0 a 5 cm (e meias de 5 mm)
  for (let mm = 0; mm <= 50; mm += 5) {
    const tickH = mm % 10 === 0 ? 2.1 : 1.1;
    pdf.line(xStart + mm, y - tickH, xStart + mm, y);
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.8);
  pdf.text('0', xStart, y + 2.2);
  pdf.text('5 cm (escala 100%)', xStart + rulerW, y + 2.2, { align: 'right' });
}

function drawSheetHeader(
  pdf: jsPDF,
  prefix: string,
  sheet: PrintSheetSlice,
  config: PrintFogConfig,
  plan: PrintLayoutPlan
): void {
  const topY = Math.max(3.8, sheet.margemMm - 2.3);
  const bottomY = Math.min(sheet.paperHMm - 2.2, sheet.paperHMm - Math.max(2.2, sheet.margemMm * 0.35));
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(80, 86, 98);

  if (config.papel.identificacaoFolha) {
    const info = `${prefix} · Folha ${sheet.index}/${sheet.total} (${sheet.label}) · ${formatCm(plan.mapWCm)}×${formatCm(plan.mapHCm)} cm · 1 quad. = ${formatCm(config.cmPorQuadrado)} cm`;
    pdf.text(info, sheet.margemMm, topY);
  }

  // Nota discreta no canto inferior esquerdo sobre impressão sem redimensionamento
  pdf.setFontSize(5.8);
  pdf.setTextColor(100, 108, 120);
  const overlapNote =
    sheet.total > 1 && sheet.sobreposicaoMm > 0
      ? `Sobrep.: ${sheet.sobreposicaoMm} mm · `
      : '';
  pdf.text(
    `${overlapNote}Imprimir em 100% (tamanho real, sem ajustar à página)`,
    sheet.margemMm,
    bottomY
  );
}

async function buildRestoredMapCanvas(
  source: PrintExportSource,
  maxRenderSide = 4096
): Promise<HTMLCanvasElement> {
  const { doc, adjustments, onProgress } = source;
  const maxSide = Math.max(doc.largura, doc.altura);
  const renderScale = maxSide > maxRenderSide ? maxRenderSide / maxSide : 1;
  const outW = Math.max(1, Math.round(doc.largura * renderScale));
  const outH = Math.max(1, Math.round(doc.altura * renderScale));

  onProgress?.(12, 'Decodificando mapa original...');
  const bitmap = await createImageBitmap(doc.imagemOriginal);
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = outW;
  baseCanvas.height = outH;
  const ctx = baseCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error('Não foi possível criar o canvas de impressão.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, outW, outH);
  bitmap.close();

  // Ajustes não destrutivos via Web Worker
  onProgress?.(32, 'Aplicando ajustes não destrutivos...');
  const rawBuffer = ctx.getImageData(0, 0, outW, outH);
  const processed = await imageProcessor.processPreview(rawBuffer, adjustments);
  ctx.putImageData(processed, 0, 0);

  // Melhoria opcional (se aceita)
  if (source.enhanceBlob && source.enhanceAccepted) {
    const enhBmp = await createImageBitmap(source.enhanceBlob);
    ctx.drawImage(enhBmp, 0, 0, outW, outH);
    enhBmp.close();
  }

  // Colorização (modo mesclagem color)
  if (
    (source.incluirColorizacao ?? true) &&
    source.colorizeBlob &&
    source.colorizeEnabled &&
    source.colorizeIntensity > 0
  ) {
    const colorBmp = await createImageBitmap(source.colorizeBlob);
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = Math.max(0, Math.min(1, source.colorizeIntensity / 100));
    ctx.drawImage(colorBmp, 0, 0, outW, outH);
    ctx.restore();
    colorBmp.close();
  }

  // Apagamento de texto antigo + camada vetorial de tradução
  if (source.incluirTraducao ?? true) {
    const hasErase =
      source.translationItems.some((i) => i.status === 'aprovado' && i.apagarOriginal) ||
      source.brushStrokes.length > 0;
    if (hasErase) {
      const patch = buildNonDestructivePatchCanvas(
        baseCanvas,
        source.translationItems,
        source.brushStrokes,
        renderScale,
        renderScale,
        true
      );
      ctx.drawImage(patch, 0, 0);
    }
    if (source.translationItems.some((i) => i.status === 'aprovado')) {
      await drawTextLayerOnCanvas(ctx, source.translationItems, renderScale);
    }
  }

  // Grade tática
  if ((source.incluirGrade ?? true) && source.gridSettings.ativa && source.gridSettings.opacidade > 0) {
    drawGridOnCanvas(ctx, outW, outH, source.gridSettings, renderScale);
  }

  // POIs públicos (nunca imprime POIs exclusivos do mestre no mapa dos jogadores!)
  if (
    (source.incluirPoisPublicos ?? true) &&
    source.poiState.exibirMarcadores &&
    source.poiState.itens.length > 0
  ) {
    const publicPois = source.poiState.itens.filter((m) => !m.somenteMestre);
    if (publicPois.length > 0) {
      drawPoiLayerOnCanvas(
        ctx,
        { ...source.poiState, itens: publicPois, ocultarSomenteMestre: true },
        false,
        renderScale
      );
    }
  }

  return baseCanvas;
}

/**
 * Gera um padrão diagonal escuro discreto (CanvasPattern) para o estilo "textura".
 */
function createDarkTexturePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 24;
  tile.height = 24;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#1D222B';
  tctx.fillRect(0, 0, 24, 24);
  tctx.strokeStyle = '#2B3240';
  tctx.lineWidth = 2;
  tctx.beginPath();
  tctx.moveTo(-4, 24);
  tctx.lineTo(24, -4);
  tctx.moveTo(8, 28);
  tctx.lineTo(28, 8);
  tctx.stroke();
  return ctx.createPattern(tile, 'repeat');
}

function drawPolygonOutlineOnPdf(
  pdf: jsPDF,
  contourPx: PrintPoint[],
  sheet: PrintSheetSlice,
  mmPorPx: number
): void {
  if (contourPx.length < 3) return;
  const pts = contourPx.map((p) => ({
    x: sheet.margemMm + p.x * mmPorPx - sheet.originXMm,
    y: sheet.margemMm + p.y * mmPorPx - sheet.originYMm,
  }));
  const deltas: Array<[number, number]> = [];
  for (let i = 1; i < pts.length; i++) {
    deltas.push([pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y]);
  }
  pdf.lines(deltas, pts[0].x, pts[0].y, [1, 1], 'S', true);
}

/**
 * 1) PDF do mapa na escala real definida, dividido em folhas com sobreposição e marcas de corte.
 */
export async function exportMapPdf(source: PrintExportSource): Promise<{
  filename: string;
  sheets: number;
  cols: number;
  rows: number;
}> {
  const { doc, config, onProgress } = source;
  const plan = computePrintLayout(doc.largura, doc.altura, config);
  const mapCanvas = await buildRestoredMapCanvas(source);
  const scaleCanvas = mapCanvas.width / doc.largura;

  const pdf = createJsPdfFormat(plan, config);
  const sliceCanvas = document.createElement('canvas');
  const sctx = sliceCanvas.getContext('2d');
  if (!sctx) throw new Error('Falha ao fatiar imagem para o PDF.');

  for (let i = 0; i < plan.sheets.length; i++) {
    const sheet = plan.sheets[i];
    if (i > 0) pdf.addPage();

    onProgress?.(
      45 + Math.round(((i + 1) / plan.sheets.length) * 48),
      `Gerando folha ${sheet.index}/${sheet.total} do mapa...`
    );

    const sx = Math.max(0, Math.round(sheet.srcX * scaleCanvas));
    const sy = Math.max(0, Math.round(sheet.srcY * scaleCanvas));
    const sw = Math.max(1, Math.min(mapCanvas.width - sx, Math.round(sheet.srcW * scaleCanvas)));
    const sh = Math.max(1, Math.min(mapCanvas.height - sy, Math.round(sheet.srcH * scaleCanvas)));

    sliceCanvas.width = sw;
    sliceCanvas.height = sh;
    sctx.fillStyle = '#FFFFFF';
    sctx.fillRect(0, 0, sw, sh);
    sctx.drawImage(mapCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const dataUrl = sliceCanvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(
      dataUrl,
      'JPEG',
      sheet.margemMm,
      sheet.margemMm,
      sheet.sliceWMm,
      sheet.sliceHMm,
      undefined,
      'FAST'
    );

    drawCropMarksAndOverlap(pdf, sheet, config.papel.marcasCorte);
    drawSheetHeader(pdf, 'MAPA', sheet, config, plan);
    drawFiveCmRuler(pdf, sheet.paperWMm, sheet.paperHMm, sheet.margemMm);
  }

  onProgress?.(96, 'Finalizando arquivo PDF do mapa...');
  const base = sanitizeFileBase(doc.nome);
  const filename = `${base}_mapa_${plan.cols}x${plan.rows}_${config.papel.tamanho}.pdf`;
  pdf.save(filename);
  onProgress?.(100, 'PDF do mapa exportado.');
  return { filename, sheets: plan.sheets.length, cols: plan.cols, rows: plan.rows };
}

/**
 * 2) PDF das tampas de névoa na EXATA mesma escala, paginação e posição relativa do mapa.
 */
export async function exportCoversPdf(source: PrintExportSource): Promise<{
  filename: string;
  sheets: number;
  covers: number;
}> {
  const { doc, areas, config, onProgress } = source;
  const plan = computePrintLayout(doc.largura, doc.altura, config);
  const covers = buildLogicalCovers(areas);
  const bleedPx = config.folgaTampaMm / plan.mmPorPx;
  const pdf = createJsPdfFormat(plan, config);
  const isInkSaver = config.estiloTampa === 'economizar';
  const isTextured = config.estiloTampa === 'textura';

  // Pré-calcula os contornos vetoriais de cada tampa (para corte nítido e modo economizar tinta)
  const coverOutlines = new Map<string, PrintPoint[][]>();
  for (let idx = 0; idx < covers.length; idx++) {
    onProgress?.(
      10 + Math.round(((idx + 1) / Math.max(1, covers.length)) * 30),
      `Calculando contorno da tampa ${idx + 1}/${covers.length}...`
    );
    coverOutlines.set(covers[idx].id, buildCoverVectorOutlines(covers[idx], bleedPx));
  }

  // Resolução moderada porém bem nítida para o preenchimento preto/textura das tampas (~150 DPI)
  const pxPerMmFill = 6;
  const sliceCanvas = document.createElement('canvas');
  const sctx = sliceCanvas.getContext('2d');

  for (let i = 0; i < plan.sheets.length; i++) {
    const sheet = plan.sheets[i];
    if (i > 0) pdf.addPage();

    onProgress?.(
      42 + Math.round(((i + 1) / plan.sheets.length) * 50),
      `Gerando folha ${sheet.index}/${sheet.total} das tampas...`
    );

    const visibleCovers: LogicalPrintCover[] = covers.filter((cover) => {
      const bx0 = (cover.bounds.minX - bleedPx) * plan.mmPorPx;
      const by0 = (cover.bounds.minY - bleedPx) * plan.mmPorPx;
      const bx1 = (cover.bounds.maxX + bleedPx) * plan.mmPorPx;
      const by1 = (cover.bounds.maxY + bleedPx) * plan.mmPorPx;
      return (
        bx1 >= sheet.originXMm &&
        bx0 <= sheet.originXMm + sheet.sliceWMm &&
        by1 >= sheet.originYMm &&
        by0 <= sheet.originYMm + sheet.sliceHMm
      );
    });

    // Borda bem leve indicando o limite da área útil da folha
    pdf.setDrawColor(215, 219, 226);
    pdf.setLineWidth(0.15);
    pdf.rect(sheet.margemMm, sheet.margemMm, sheet.sliceWMm, sheet.sliceHMm, 'S');

    if (visibleCovers.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8);
      pdf.setTextColor(135, 142, 155);
      pdf.text(
        'Nenhuma tampa de névoa nesta folha.',
        sheet.margemMm + sheet.sliceWMm / 2,
        sheet.margemMm + sheet.sliceHMm / 2,
        { align: 'center' }
      );
    } else {
      // 1. Preenchimento (exceto no modo economizar tinta!)
      if (!isInkSaver && sctx) {
        sliceCanvas.width = Math.max(16, Math.round(sheet.sliceWMm * pxPerMmFill));
        sliceCanvas.height = Math.max(16, Math.round(sheet.sliceHMm * pxPerMmFill));
        sctx.fillStyle = '#FFFFFF';
        sctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);

        const scaleX = plan.mmPorPx * pxPerMmFill;
        const scaleY = plan.mmPorPx * pxPerMmFill;
        const offX = -sheet.originXMm * pxPerMmFill;
        const offY = -sheet.originYMm * pxPerMmFill;

        const pattern = isTextured ? createDarkTexturePattern(sctx) : null;
        for (const cover of visibleCovers) {
          drawLogicalCoverMask(
            sctx,
            cover,
            scaleX,
            scaleY,
            bleedPx,
            isTextured && pattern ? '#1D222B' : '#111318',
            offX,
            offY
          );
        }

        if (isTextured && pattern) {
          // Aplica textura diagonal exclusivamente sobre os pixels escuros preenchidos
          const texCanvas = document.createElement('canvas');
          texCanvas.width = sliceCanvas.width;
          texCanvas.height = sliceCanvas.height;
          const tctx = texCanvas.getContext('2d');
          if (tctx) {
            tctx.fillStyle = pattern;
            tctx.fillRect(0, 0, texCanvas.width, texCanvas.height);
            tctx.globalCompositeOperation = 'destination-in';
            // Máscara binária das tampas
            const maskCanvas = document.createElement('canvas');
            maskCanvas.width = sliceCanvas.width;
            maskCanvas.height = sliceCanvas.height;
            const mctx = maskCanvas.getContext('2d');
            if (mctx) {
              for (const cover of visibleCovers) {
                drawLogicalCoverMask(mctx, cover, scaleX, scaleY, bleedPx, '#000', offX, offY);
              }
              tctx.drawImage(maskCanvas, 0, 0);
              sctx.drawImage(texCanvas, 0, 0);
            }
          }
        }

        const fillUrl = sliceCanvas.toDataURL('image/png');
        pdf.addImage(
          fillUrl,
          'PNG',
          sheet.margemMm,
          sheet.margemMm,
          sheet.sliceWMm,
          sheet.sliceHMm,
          undefined,
          'FAST'
        );
      }

      // 2. Contornos vetoriais de corte (sempre visíveis!) e números pequenos em cinza
      clipToSlice(pdf, sheet);

      if (isInkSaver) {
        pdf.setDrawColor(24, 28, 36);
        pdf.setLineWidth(0.45);
      } else {
        // Contorno de corte claro visível sobre o preenchimento preto/escuro
        pdf.setDrawColor(168, 175, 188);
        pdf.setLineWidth(0.35);
      }

      for (const cover of visibleCovers) {
        const outlines = coverOutlines.get(cover.id) ?? [];
        for (const contour of outlines) {
          drawPolygonOutlineOnPdf(pdf, contour, sheet, plan.mmPorPx);
        }
      }

      // Número pequeno em cinza dentro de cada tampa (somente número da tampa física — sem revelar segredos!)
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(isInkSaver ? 110 : 122, isInkSaver ? 116 : 128, isInkSaver ? 128 : 140);
      for (const cover of visibleCovers) {
        const lp = findCoverLabelPoint(cover);
        const lx = sheet.margemMm + lp.x * plan.mmPorPx - sheet.originXMm;
        const ly = sheet.margemMm + lp.y * plan.mmPorPx - sheet.originYMm;
        if (
          lx >= sheet.margemMm &&
          lx <= sheet.margemMm + sheet.sliceWMm &&
          ly >= sheet.margemMm &&
          ly <= sheet.margemMm + sheet.sliceHMm
        ) {
          pdf.text(String(cover.numero), lx, ly + 1, { align: 'center' });
        }
      }

      unclip(pdf);
    }

    drawCropMarksAndOverlap(pdf, sheet, config.papel.marcasCorte);
    const styleLabel = isInkSaver
      ? 'TAMPAS (ECONOMIZAR TINTA)'
      : isTextured
        ? 'TAMPAS (TEXTURA)'
        : 'TAMPAS';
    drawSheetHeader(pdf, styleLabel, sheet, config, plan);
    drawFiveCmRuler(pdf, sheet.paperWMm, sheet.paperHMm, sheet.margemMm, !isInkSaver);
  }

  onProgress?.(96, 'Finalizando arquivo PDF das tampas...');
  const base = sanitizeFileBase(doc.nome);
  const filename = `${base}_tampas_${plan.cols}x${plan.rows}_${config.papel.tamanho}.pdf`;
  pdf.save(filename);
  onProgress?.(100, 'PDF das tampas exportado.');
  return { filename, sheets: plan.sheets.length, covers: covers.length };
}

/**
 * 3) Folha do Mestre: mapa inteiro reduzido com a posição e número de cada tampa
 *    e indicação destacada de portas/salas secretas e grupos (NÃO mostrar aos jogadores!).
 */
export async function exportDmSheetPdf(source: PrintExportSource): Promise<{
  filename: string;
}> {
  const { doc, areas, config, onProgress } = source;
  const plan = computePrintLayout(doc.largura, doc.altura, config);
  const covers = buildLogicalCovers(areas);
  const bleedPx = config.folgaTampaMm / plan.mmPorPx;

  onProgress?.(20, 'Preparando mapa reduzido da folha do mestre...');
  const mapCanvas = await buildRestoredMapCanvas(source, 2000);

  const orient: 'landscape' | 'portrait' = doc.largura >= doc.altura ? 'landscape' : 'portrait';
  const format =
    config.papel.tamanho === 'carta'
      ? 'letter'
      : config.papel.tamanho === 'a3'
        ? 'a3'
        : 'a4';
  const pdf = new jsPDF({ orientation: orient, unit: 'mm', format, compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;

  // Cabeçalho de alerta vermelho
  pdf.setFillColor(153, 27, 27);
  pdf.rect(margin, margin, pageW - margin * 2, 10, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text(
    'FOLHA DO MESTRE — NÃO MOSTRAR AOS JOGADORES',
    pageW / 2,
    margin + 6.4,
    { align: 'center' }
  );

  // Subtítulo com metadados do mapa
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(60, 66, 78);
  pdf.text(
    `${doc.nome} · Mapa físico: ${formatCm(plan.mapWCm)}×${formatCm(plan.mapHCm)} cm (${plan.cols}×${plan.rows} folhas ${config.papel.tamanho.toUpperCase()}) · ${covers.length} tampa(s) física(s) · Folga: ${formatCm(config.folgaTampaMm)} mm`,
    margin,
    margin + 15
  );

  // Espaço reservado para o mapa reduzido + sobreposição de números
  const legendMinH = Math.min(72, Math.max(36, 16 + Math.min(areas.length, 10) * 5));
  const mapBoxX = margin;
  const mapBoxY = margin + 18;
  const mapBoxW = pageW - margin * 2;
  const mapBoxH = pageH - mapBoxY - margin - legendMinH;

  const fitScale = Math.min(mapBoxW / doc.largura, mapBoxH / doc.altura);
  const drawW = doc.largura * fitScale;
  const drawH = doc.altura * fitScale;
  const drawX = mapBoxX + (mapBoxW - drawW) / 2;
  const drawY = mapBoxY + (mapBoxH - drawH) / 2;

  // Desenha mapa + overlay translúcido das áreas sobre um canvas para máxima nitidez
  const dmCanvas = document.createElement('canvas');
  dmCanvas.width = mapCanvas.width;
  dmCanvas.height = mapCanvas.height;
  const dctx = dmCanvas.getContext('2d');
  if (dctx) {
    dctx.drawImage(mapCanvas, 0, 0);
    const sc = dmCanvas.width / doc.largura;

    // 1. Áreas individuais com cor suave (âmbar tracejado para secretas)
    for (const area of [...areas].sort((a, b) => a.ordem - b.ordem)) {
      dctx.save();
      if (area.secreta) {
        dctx.fillStyle = 'rgba(217, 119, 6, 0.28)';
        dctx.strokeStyle = '#D97706';
        dctx.setLineDash([10 * sc, 6 * sc]);
      } else {
        dctx.fillStyle = 'rgba(30, 41, 59, 0.26)';
        dctx.strokeStyle = '#1E293B';
      }
      dctx.lineWidth = Math.max(2, 3 * sc);
      drawSingleAreaPath(dctx, area, sc, sc);
      if (area.tipo !== 'pincel') dctx.stroke();
      dctx.restore();
    }

    // 2. Silhuetas das tampas físicas agrupadas ou disfarçadas
    for (const cover of covers) {
      if (cover.isDisguisedBlock || cover.members.length > 1) {
        dctx.save();
        dctx.strokeStyle = '#B91C1C';
        dctx.lineWidth = Math.max(2.5, 4 * sc);
        dctx.setLineDash([14 * sc, 8 * sc]);
        dctx.strokeRect(
          (cover.bounds.minX - bleedPx) * sc,
          (cover.bounds.minY - bleedPx) * sc,
          (cover.bounds.width + bleedPx * 2) * sc,
          (cover.bounds.height + bleedPx * 2) * sc
        );
        dctx.restore();
      }
    }

    // 3. Emblemas numerados de cada área
    for (const area of areas) {
      const b = getAreaBounds(area);
      const cx = b.cx * sc;
      const cy = b.cy * sc;
      const r = Math.max(14, Math.min(34, Math.min(dmCanvas.width, dmCanvas.height) * 0.025));
      dctx.save();
      dctx.beginPath();
      dctx.arc(cx, cy, r, 0, Math.PI * 2);
      dctx.fillStyle = area.secreta ? '#B45309' : '#0F172A';
      dctx.fill();
      dctx.lineWidth = Math.max(2, r * 0.14);
      dctx.strokeStyle = '#FFFFFF';
      dctx.stroke();
      dctx.fillStyle = '#FFFFFF';
      dctx.font = `bold ${Math.round(r * 1.05)}px sans-serif`;
      dctx.textAlign = 'center';
      dctx.textBaseline = 'middle';
      dctx.fillText(String(area.numero), cx, cy + 1);
      dctx.restore();
    }

    const dmUrl = dmCanvas.toDataURL('image/jpeg', 0.9);
    pdf.addImage(dmUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST');
  }

  pdf.setDrawColor(120, 126, 138);
  pdf.setLineWidth(0.25);
  pdf.rect(drawX, drawY, drawW, drawH, 'S');

  // Tabela de legenda das tampas
  onProgress?.(78, 'Montando tabela de referência do mestre...');
  const tableY = pageH - margin - legendMinH + 4;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(28, 31, 38);
  pdf.text('Guia das Áreas e Tampas Físicas', margin, tableY);

  const sortedAreas = [...areas].sort((a, b) => a.ordem - b.ordem || a.numero - b.numero);
  const coverByMember = new Map<string, LogicalPrintCover>();
  for (const c of covers) {
    for (const m of c.members) coverByMember.set(m.id, c);
  }

  const colCount = pageW >= 250 ? 2 : 1;
  const colW = (pageW - margin * 2 - (colCount === 2 ? 6 : 0)) / colCount;
  let curY = tableY + 4.5;
  const rowH = 4.6;
  const maxRowsPerCol = Math.max(4, Math.floor((pageH - margin - 6 - curY) / rowH));

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);

  const itemsOnFirstPage = sortedAreas.slice(0, maxRowsPerCol * colCount);
  itemsOnFirstPage.forEach((area, idx) => {
    const colIdx = Math.floor(idx / maxRowsPerCol);
    const rowIdx = idx % maxRowsPerCol;
    const tx = margin + colIdx * (colW + 6);
    const ty = curY + rowIdx * rowH;

    const physical = coverByMember.get(area.id);
    const flags: string[] = [];
    if (area.secreta) flags.push('SECRETA');
    if (physical && physical.members.length > 1) flags.push(`Tampa #${physical.numero}`);
    if (physical?.isDisguisedBlock) flags.push('Bloco disfarçado');

    const title = area.nome.trim() ? area.nome.trim() : `Área ${area.tipo}`;
    const line = `#${area.numero} — ${title}${flags.length > 0 ? ` [${flags.join(' · ')}]` : ''}`;

    pdf.setTextColor(area.secreta ? 161 : 42, area.secreta ? 78 : 47, area.secreta ? 12 : 58);
    pdf.text(line.slice(0, 74), tx, ty);
  });

  if (sortedAreas.length > maxRowsPerCol * colCount) {
    pdf.setTextColor(120, 126, 138);
    pdf.text(
      `(+${sortedAreas.length - maxRowsPerCol * colCount} área(s) adicional(is) — veja lista no aplicativo)`,
      margin,
      pageH - margin - 4
    );
  }

  // Régua de 5 cm também na folha do mestre
  drawFiveCmRuler(pdf, pageW, pageH, margin);

  const base = sanitizeFileBase(doc.nome);
  const filename = `${base}_folha_mestre.pdf`;
  pdf.save(filename);
  onProgress?.(100, 'Folha do mestre exportada.');
  return { filename };
}
