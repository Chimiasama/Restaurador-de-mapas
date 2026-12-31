import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, FileText, X } from 'lucide-react';
import { renderFogMaskToCanvas } from '../image/fogRenderer';
import { drawGridOnCanvas } from '../image/gridRenderer';
import { drawPoiLayerOnCanvas } from '../image/poiRenderer';
import { buildNonDestructivePatchCanvas } from '../image/textEraser';
import { drawTextLayerOnCanvas } from '../image/textRenderer';
import { imageProcessor } from '../image/workerClient';
import { formatBytes } from '../image/fileImport';
import type {
  ActiveDocument,
  ExportFormat,
  ExportScale,
  ExportVttPreset,
  FogSettings,
  GridSettings,
  ImageAdjustments,
  ManualBrushStroke,
  SavedPoiState,
  TranslationItem,
} from '../types/app';

interface ExportModalProps {
  doc: ActiveDocument;
  adjustments: ImageAdjustments;
  translationItems: TranslationItem[];
  brushStrokes: ManualBrushStroke[];
  cleanBgBlob?: Blob | null;
  colorizeBlob: Blob | null;
  colorizeEnabled: boolean;
  colorizeIntensity: number;
  colorizeCreativeMode?: boolean;
  enhanceBlob: Blob | null;
  enhanceAccepted: boolean;
  gridSettings: GridSettings;
  poiState: SavedPoiState;
  fogSettings: FogSettings;
  onClose: () => void;
}

const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_PIXELS = 220_000_000;

const VTT_PRESETS: Array<{
  id: ExportVttPreset;
  label: string;
  desc: string;
  pxPerCell?: number;
  defaultFormat?: ExportFormat;
}> = [
  { id: 'personalizado', label: 'Padrão', desc: '1x / 2x' },
  { id: 'tecido', label: 'Tecido', desc: 'cm · DPI', defaultFormat: 'png' },
  { id: 'roll20', label: 'Roll20', desc: '70 px/q.', pxPerCell: 70, defaultFormat: 'jpeg' },
  { id: 'foundry', label: 'Foundry', desc: '100 px/q.', pxPerCell: 100, defaultFormat: 'webp' },
  { id: 'owlbear', label: 'Owlbear', desc: '70 px · WebP', pxPerCell: 70, defaultFormat: 'webp' },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  doc,
  adjustments,
  translationItems,
  brushStrokes,
  cleanBgBlob = null,
  colorizeBlob,
  colorizeEnabled,
  colorizeIntensity,
  colorizeCreativeMode = false,
  enhanceBlob,
  enhanceAccepted,
  gridSettings,
  poiState,
  fogSettings,
  onClose,
}) => {
  const approvedCount = translationItems.filter((i) => i.status === 'aprovado').length;
  const hasTranslationLayer =
    approvedCount > 0 || brushStrokes.length > 0 || Boolean(cleanBgBlob);
  const hasColorLayer = Boolean(colorizeBlob && colorizeEnabled && colorizeIntensity > 0);
  const hasEnhanceLayer = Boolean(enhanceBlob && enhanceAccepted);
  const hasGridLayer = Boolean(gridSettings.ativa && gridSettings.opacidade > 0);
  const hasPoiLayer = Boolean(poiState.exibirMarcadores && poiState.itens.length > 0);
  const hasFogLayer = Boolean(fogSettings.ativa && fogSettings.formas.length > 0);

  const [enhanceDims, setEnhanceDims] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!hasEnhanceLayer || !enhanceBlob) {
      setEnhanceDims(null);
      return;
    }
    let cancelled = false;
    createImageBitmap(enhanceBlob)
      .then((bmp) => {
        if (!cancelled) setEnhanceDims({ w: bmp.width, h: bmp.height });
        bmp.close();
      })
      .catch(() => {
        if (!cancelled) setEnhanceDims(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enhanceBlob, hasEnhanceLayer]);

  // Quando há upscale real aceito, usa as dimensões ampliadas como base 1x da exportação
  const baseW =
    hasEnhanceLayer && enhanceDims && enhanceDims.w > doc.largura
      ? enhanceDims.w
      : doc.largura;
  const baseH =
    hasEnhanceLayer && enhanceDims && enhanceDims.h > doc.altura
      ? enhanceDims.h
      : doc.altura;

  const [vttPreset, setVttPreset] = useState<ExportVttPreset>('personalizado');
  const [formato, setFormato] = useState<ExportFormat>('png');
  const [escala, setEscala] = useState<ExportScale>(1);
  const [qualidade, setQualidade] = useState(0.92);
  const [fileName, setFileName] = useState(() => `${doc.nome}_restaurado`);
  const [exportAudience, setExportAudience] = useState<'mestre' | 'jogadores'>(
    fogSettings.modoVisualizacao
  );

  // Opções específicas de impressão em tecido
  const [fabricWidthCm, setFabricWidthCm] = useState(100);
  const [fabricBoost, setFabricBoost] = useState(false);

  const [includeTranslation, setIncludeTranslation] = useState(hasTranslationLayer);
  const [includeColorize, setIncludeColorize] = useState(hasColorLayer);
  const [includeGrid, setIncludeGrid] = useState(hasGridLayer);
  const [includePois, setIncludePois] = useState(hasPoiLayer);
  const [includeFog, setIncludeFog] = useState(hasFogLayer);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [doneInfo, setDoneInfo] = useState<string | null>(null);

  const cellSizeRef = Math.max(10, gridSettings.tamanhoCelula);
  const presetMeta = VTT_PRESETS.find((p) => p.id === vttPreset) ?? VTT_PRESETS[0];

  const outputDims = useMemo(() => {
    if (presetMeta.pxPerCell) {
      const ratio = presetMeta.pxPerCell / cellSizeRef;
      const w = Math.max(100, Math.min(MAX_CANVAS_SIDE, Math.round(doc.largura * ratio)));
      const h = Math.max(100, Math.min(MAX_CANVAS_SIDE, Math.round(doc.altura * ratio)));
      const cols = Math.max(1, Math.round(w / presetMeta.pxPerCell));
      const rows = Math.max(1, Math.round(h / presetMeta.pxPerCell));
      return { w, h, scaleX: w / doc.largura, cols, rows };
    }
    const mult = vttPreset === 'tecido' ? 1 : escala;
    const w = Math.min(MAX_CANVAS_SIDE, baseW * mult);
    const h = Math.min(MAX_CANVAS_SIDE, baseH * mult);
    return { w, h, scaleX: w / doc.largura, cols: null, rows: null };
  }, [baseH, baseW, cellSizeRef, doc.altura, doc.largura, escala, presetMeta.pxPerCell, vttPreset]);

  const fabricStats = useMemo(() => {
    const safeW = Math.max(10, fabricWidthCm);
    const heightCm = safeW * (outputDims.h / Math.max(1, outputDims.w));
    const dpiX = outputDims.w / (safeW / 2.54);
    const dpi = Math.round(dpiX);
    const nivel: 'otimo' | 'aceitavel' | 'baixo' =
      dpi >= 200 ? 'otimo' : dpi >= 150 ? 'aceitavel' : 'baixo';
    return { widthCm: safeW, heightCm, dpi, nivel };
  }, [fabricWidthCm, outputDims.h, outputDims.w]);

  const exceeds2xLimit =
    baseW * 2 > MAX_CANVAS_SIDE ||
    baseH * 2 > MAX_CANVAS_SIDE ||
    baseW * 2 * (baseH * 2) > MAX_CANVAS_PIXELS;

  const handleSelectPreset = (id: ExportVttPreset) => {
    setVttPreset(id);
    const found = VTT_PRESETS.find((p) => p.id === id);
    if (found?.defaultFormat) {
      setFormato(found.defaultFormat);
    }
    if (id === 'tecido') {
      setEscala(1);
    }
  };

  const handleExport = async (asPdf = false) => {
    setError(null);
    setDoneInfo(null);
    setIsExporting(true);
    setProgress(2);
    setStage(asPdf ? 'Preparando PDF em escala real...' : 'Preparando exportação...');

    try {
      const isPlayerVersion = exportAudience === 'jogadores';
      const needsComposite =
        asPdf ||
        vttPreset !== 'personalizado' ||
        formato === 'webp' ||
        (includeTranslation && hasTranslationLayer) ||
        (includeColorize && hasColorLayer) ||
        (includeGrid && hasGridLayer) ||
        (includePois && hasPoiLayer) ||
        (includeFog && hasFogLayer) ||
        hasEnhanceLayer;

      const baseResult = await imageProcessor.exportImage(
        hasEnhanceLayer && enhanceBlob ? enhanceBlob : doc.imagemOriginal,
        adjustments,
        needsComposite ? 'png' : formato === 'jpeg' ? 'jpeg' : 'png',
        needsComposite ? 1 : escala,
        qualidade,
        (percent, stageText) => {
          setProgress(needsComposite ? Math.round(percent * 0.45) : percent);
          setStage(stageText);
        }
      );

      let finalBlob = baseResult.blob;
      let finalW = baseResult.width;
      let finalH = baseResult.height;

      if (needsComposite) {
        const outW = outputDims.w;
        const outH = outputDims.h;
        const scaleFactor = outputDims.scaleX;

        setProgress(52);
        setStage('Preparando canvas final...');

        const baseBitmap = await createImageBitmap(baseResult.blob);
        const composite = document.createElement('canvas');
        composite.width = outW;
        composite.height = outH;
        const ctx = composite.getContext('2d');
        if (!ctx) {
          baseBitmap.close();
          throw new Error('Falha ao criar canvas final de composição.');
        }

        if (formato === 'jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, outW, outH);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (vttPreset === 'tecido' && fabricBoost) {
          ctx.filter = 'contrast(1.08) saturate(1.12)';
        }
        ctx.drawImage(baseBitmap, 0, 0, outW, outH);
        ctx.filter = 'none';
        baseBitmap.close();

        // 1. Camada de cor (modo 'color' fiel por padrão ou 'source-over' em modo Reestilizar)
        if (includeColorize && colorizeBlob && colorizeEnabled && colorizeIntensity > 0) {
          setProgress(62);
          setStage(colorizeCreativeMode ? 'Mesclando reestilização...' : 'Mesclando camada de cor...');
          const colorBmp = await createImageBitmap(colorizeBlob);
          ctx.save();
          ctx.globalCompositeOperation = colorizeCreativeMode ? 'source-over' : 'color';
          ctx.globalAlpha = Math.max(0, Math.min(1, colorizeIntensity / 100));
          ctx.drawImage(colorBmp, 0, 0, outW, outH);
          ctx.restore();
          colorBmp.close();
        }

        // 2. Fundo limpo (LaMa) ou apagamento procedural + texto real vetorial
        if (includeTranslation && hasTranslationLayer) {
          setProgress(70);
          setStage('Aplicando tradução e limpeza...');
          if (cleanBgBlob) {
            const cleanBmp = await createImageBitmap(cleanBgBlob);
            ctx.drawImage(cleanBmp, 0, 0, outW, outH);
            cleanBmp.close();
            if (includeColorize && colorizeBlob && colorizeEnabled && colorizeIntensity > 0) {
              const colorBmp = await createImageBitmap(colorizeBlob);
              ctx.save();
              ctx.globalCompositeOperation = colorizeCreativeMode ? 'source-over' : 'color';
              ctx.globalAlpha = Math.max(0, Math.min(1, colorizeIntensity / 100));
              ctx.drawImage(colorBmp, 0, 0, outW, outH);
              ctx.restore();
              colorBmp.close();
            }
            const manualOnly = buildNonDestructivePatchCanvas(
              composite,
              translationItems,
              brushStrokes,
              scaleFactor,
              scaleFactor,
              false
            );
            ctx.drawImage(manualOnly, 0, 0);
          } else {
            const patchCanvas = buildNonDestructivePatchCanvas(
              composite,
              translationItems,
              brushStrokes,
              scaleFactor,
              scaleFactor,
              true
            );
            ctx.drawImage(patchCanvas, 0, 0);
          }
          await drawTextLayerOnCanvas(ctx, translationItems, scaleFactor);
        }

        // 3. Grade tática vetorial
        if (includeGrid && hasGridLayer) {
          setProgress(78);
          setStage('Desenhando grade tática...');
          drawGridOnCanvas(ctx, outW, outH, gridSettings, scaleFactor);
        }

        // 4. Pontos de interesse (oculta segredos na versão Jogadores)
        if (includePois && hasPoiLayer) {
          setProgress(84);
          setStage('Desenhando marcadores de POI...');
          drawPoiLayerOnCanvas(
            ctx,
            poiState,
            !(isPlayerVersion && fogSettings.ocultarPoisMestre),
            scaleFactor
          );
        }

        // 5. Névoa de guerra (opaca na versão Jogadores, semitransparente para Mestre)
        if (includeFog && hasFogLayer) {
          setProgress(89);
          setStage('Aplicando máscara de névoa...');
          renderFogMaskToCanvas(
            ctx,
            outW,
            outH,
            fogSettings,
            isPlayerVersion ? 'jogadores' : 'mestre',
            scaleFactor,
            scaleFactor
          );
        }

        setProgress(93);
        const safeNamePdf =
          fileName
            .trim()
            .replace(/[<>:"/\\|?*]+/g, '_')
            .replace(/\.(png|jpe?g|webp|pdf)$/i, '') || 'mapa_restaurado';

        if (asPdf) {
          setStage('Montando PDF em escala física real...');
          const widthMm = fabricStats.widthCm * 10;
          const heightMm = fabricStats.heightCm * 10;
          const pdf = new jsPDF({
            orientation: widthMm >= heightMm ? 'landscape' : 'portrait',
            unit: 'mm',
            format: [widthMm, heightMm],
            compress: true,
          });
          const dataUrl = composite.toDataURL('image/png');
          pdf.addImage(dataUrl, 'PNG', 0, 0, widthMm, heightMm, undefined, 'FAST');
          const outPdfName = `${safeNamePdf}_tecido_${Math.round(fabricStats.widthCm)}x${Math.round(fabricStats.heightCm)}cm_${fabricStats.dpi}dpi.pdf`;
          pdf.save(outPdfName);
          setProgress(100);
          setStage('PDF em escala real concluído.');
          setDoneInfo(
            `PDF gerado em escala real (${Math.round(fabricStats.widthCm)}×${Math.round(fabricStats.heightCm)} cm, ${fabricStats.dpi} DPI efetivo).`
          );
          return;
        }

        const mime =
          formato === 'png'
            ? 'image/png'
            : formato === 'webp'
              ? 'image/webp'
              : 'image/jpeg';
        setStage(`Codificando arquivo ${formato.toUpperCase()}...`);
        finalBlob = await new Promise<Blob>((resolve, reject) => {
          composite.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Falha ao codificar arquivo final.'))),
            mime,
            formato === 'png' ? undefined : qualidade
          );
        });
        finalW = outW;
        finalH = outH;
      }

      const ext = formato === 'png' ? 'png' : formato === 'webp' ? 'webp' : 'jpg';
      const safeName =
        fileName
          .trim()
          .replace(/[<>:"/\\|?*]+/g, '_')
          .replace(/\.(png|jpe?g|webp)$/i, '') || 'mapa_restaurado';
      const audienceTag = exportAudience === 'jogadores' ? '_jogadores' : '';
      const vttTag =
        outputDims.cols && outputDims.rows
          ? `_${vttPreset}_${outputDims.cols}x${outputDims.rows}`
          : '';

      const url = URL.createObjectURL(finalBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeName}${audienceTag}${vttTag}_${finalW}x${finalH}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);

      setProgress(100);
      setStage('Exportação concluída.');
      setDoneInfo(
        `Arquivo ${ext.toUpperCase()} gerado em ${finalW}×${finalH} px (${formatBytes(finalBlob.size)}).`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível exportar a imagem. Tente uma escala menor.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D12]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-xl border border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#151921] shadow-2xl overflow-hidden">
        <div className="shrink-0 px-5 py-4 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-4">
          <h2
            id="export-modal-title"
            className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]"
          >
            Exportar mapa
          </h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Fechar janela de exportação"
            className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-4">
          {/* Versão Mestre vs Jogadores */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Versão de saída
            </span>
            <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
              <button
                type="button"
                disabled={isExporting}
                aria-pressed={exportAudience === 'mestre'}
                onClick={() => setExportAudience('mestre')}
                className={`py-1.5 rounded text-xs font-semibold transition-colors ${
                  exportAudience === 'mestre'
                    ? 'bg-[#FAF9F6] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4] shadow-sm'
                    : 'text-[#59606E] dark:text-[#96A0B2]'
                }`}
              >
                Mestre (completa)
              </button>
              <button
                type="button"
                disabled={isExporting}
                aria-pressed={exportAudience === 'jogadores'}
                onClick={() => setExportAudience('jogadores')}
                className={`py-1.5 rounded text-xs font-semibold transition-colors ${
                  exportAudience === 'jogadores'
                    ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] shadow-sm'
                    : 'text-[#59606E] dark:text-[#96A0B2]'
                }`}
              >
                Jogadores (sem segredos)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="export-filename"
              className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]"
            >
              Nome do arquivo
            </label>
            <input
              id="export-filename"
              type="text"
              value={fileName}
              disabled={isExporting}
              onChange={(e) => setFileName(e.target.value)}
              className="w-full px-3 py-2 rounded-md text-sm bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
            />
          </div>

          {/* Presets VTT / Impressão */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Preset de saída
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {VTT_PRESETS.map((preset) => {
                const active = vttPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`px-2 py-2 rounded-md text-center border transition-colors ${
                      active
                        ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                        : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1C212C]'
                    }`}
                  >
                    <span className="text-[11px] font-semibold block leading-tight">
                      {preset.label}
                    </span>
                    <span className="text-[10px] opacity-80 block mt-0.5 leading-tight">
                      {preset.desc}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] font-mono-tabular text-[#59606E] dark:text-[#8D96A8]">
              Saída: {outputDims.w}×{outputDims.h} px
              {hasEnhanceLayer && enhanceDims && enhanceDims.w > doc.largura
                ? ` (upscale real sobre original ${doc.largura}×${doc.altura})`
                : ''}
              {outputDims.cols && outputDims.rows
                ? ` (${outputDims.cols}×${outputDims.rows} quadrados na grade atual)`
                : ''}
            </p>
          </div>

          {vttPreset === 'tecido' && (
            <div className="p-3.5 rounded-lg border border-[#DCD9D0] dark:border-[#262C38] bg-[#F3F2EE] dark:bg-[#0E1116] space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="fabric-width-cm"
                  className="text-xs font-semibold text-[#2A2F3A] dark:text-[#D5DBE7]"
                >
                  Largura física desejada (cm)
                </label>
                <input
                  id="fabric-width-cm"
                  type="number"
                  min={20}
                  max={400}
                  step={5}
                  value={fabricWidthCm}
                  disabled={isExporting}
                  onChange={(e) => setFabricWidthCm(Number(e.target.value) || 100)}
                  className="w-24 px-2.5 py-1 rounded text-xs font-mono-tabular text-right bg-[#FAF9F6] dark:bg-[#151921] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                />
              </div>

              <div
                className={`p-2.5 rounded border text-[11px] leading-relaxed ${
                  fabricStats.nivel === 'otimo'
                    ? 'border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : fabricStats.nivel === 'aceitavel'
                      ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                      : 'border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-200'
                }`}
              >
                <strong>
                  {fabricStats.widthCm} × {Math.round(fabricStats.heightCm)} cm → {fabricStats.dpi} DPI efetivo
                </strong>
                <span className="block mt-0.5">
                  {fabricStats.nivel === 'otimo'
                    ? 'Excelente nitidez para tecido e texto fino.'
                    : fabricStats.nivel === 'aceitavel'
                      ? 'Aceitável para tecido de trama aberta; para letras bem pequenas, considere upscale 2x.'
                      : 'Abaixo de 150 DPI: rode upscale 2x/4x no ComfyUI antes de imprimir para evitar serrilhado.'}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fabricBoost}
                  disabled={isExporting}
                  onChange={(e) => setFabricBoost(e.target.checked)}
                  className="accent-[#B8862D] dark:accent-[#D4A14A]"
                />
                Compensação leve para tecido (+contraste / +saturação)
              </label>
            </div>
          )}

          {/* Formato */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Formato
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['png', 'PNG', 'Sem perdas'],
                  ['webp', 'WebP', 'Ideal p/ VTT'],
                  ['jpeg', 'JPG', 'Menor tamanho'],
                ] as Array<[ExportFormat, string, string]>
              ).map(([fmt, title, desc]) => {
                const active = formato === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setFormato(fmt)}
                    className={`px-2.5 py-2 rounded-md text-left border transition-colors ${
                      active
                        ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                        : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1C212C]'
                    }`}
                  >
                    <span className="text-xs font-semibold block">{title}</span>
                    <span className="text-[10px] opacity-80">{desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {(formato === 'jpeg' || formato === 'webp') && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="export-quality"
                  className="font-semibold text-[#424854] dark:text-[#AEB7C7]"
                >
                  Qualidade {formato.toUpperCase()}
                </label>
                <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                  {Math.round(qualidade * 100)}%
                </span>
              </div>
              <input
                id="export-quality"
                type="range"
                min={0.5}
                max={1}
                step={0.01}
                disabled={isExporting}
                value={qualidade}
                onChange={(e) => setQualidade(parseFloat(e.target.value))}
                className="studio-slider"
              />
            </div>
          )}

          {vttPreset === 'personalizado' && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
                Resolução de saída
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setEscala(1)}
                  className={`px-3 py-2 rounded-md text-left border transition-colors ${
                    escala === 1
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1C212C]'
                  }`}
                >
                  <span className="text-sm font-semibold block">Original (1x)</span>
                  <span className="text-[11px] font-mono-tabular opacity-80">
                    {doc.largura}×{doc.altura} px
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isExporting || exceeds2xLimit}
                  onClick={() => setEscala(2)}
                  className={`px-3 py-2 rounded-md text-left border transition-colors disabled:opacity-45 ${
                    escala === 2
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1C212C]'
                  }`}
                >
                  <span className="text-sm font-semibold block">2x (comum)</span>
                  <span className="text-[11px] font-mono-tabular opacity-80">
                    {doc.largura * 2}×{doc.altura * 2} px
                  </span>
                </button>
              </div>
            </div>
          )}

          {(hasTranslationLayer || hasColorLayer || hasGridLayer || hasPoiLayer || hasFogLayer) && (
            <div className="pt-2 border-t border-[#E4E1D9] dark:border-[#202633] space-y-2">
              <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
                Camadas incluídas
              </span>
              {hasTranslationLayer && (
                <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeTranslation}
                    disabled={isExporting}
                    onChange={(e) => setIncludeTranslation(e.target.checked)}
                    className="accent-[#B8862D] dark:accent-[#D4A14A]"
                  />
                  Limpeza de fundo e {approvedCount} texto(s) aprovado(s)
                </label>
              )}
              {hasColorLayer && (
                <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeColorize}
                    disabled={isExporting}
                    onChange={(e) => setIncludeColorize(e.target.checked)}
                    className="accent-[#B8862D] dark:accent-[#D4A14A]"
                  />
                  Colorização em modo cor ({colorizeIntensity}%)
                </label>
              )}
              {hasGridLayer && (
                <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeGrid}
                    disabled={isExporting}
                    onChange={(e) => setIncludeGrid(e.target.checked)}
                    className="accent-[#B8862D] dark:accent-[#D4A14A]"
                  />
                  Grade tática (
                  {gridSettings.tipo === 'quadrado'
                    ? 'quadrados'
                    : gridSettings.tipo === 'hex-plano'
                      ? 'hexágono plano'
                      : 'hexágono pontudo'}
                  )
                </label>
              )}
              {hasPoiLayer && (
                <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePois}
                    disabled={isExporting}
                    onChange={(e) => setIncludePois(e.target.checked)}
                    className="accent-[#B8862D] dark:accent-[#D4A14A]"
                  />
                  Marcadores de POI ({poiState.itens.length}
                  {exportAudience === 'jogadores' && fogSettings.ocultarPoisMestre
                    ? ', sem segredos'
                    : ''}
                  )
                </label>
              )}
              {hasFogLayer && (
                <label className="flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeFog}
                    disabled={isExporting}
                    onChange={(e) => setIncludeFog(e.target.checked)}
                    className="accent-[#B8862D] dark:accent-[#D4A14A]"
                  />
                  Máscara de névoa de guerra (
                  {exportAudience === 'jogadores' ? 'opaca' : `${fogSettings.opacidadeMestre}%`})
                </label>
              )}
            </div>
          )}

          {isExporting && (
            <div className="space-y-2 pt-1" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#2A2F3A] dark:text-[#D5DBE7] truncate">
                  {stage}
                </span>
                <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium shrink-0">
                  {progress}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#E6E3DA] dark:bg-[#232936] overflow-hidden">
                <div
                  className="h-full bg-[#B8862D] dark:bg-[#D4A14A] transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          {doneInfo && !error && (
            <div
              role="status"
              className="p-3 rounded-md border border-[#B8862D]/40 dark:border-[#D4A14A]/40 bg-[#B8862D]/10 dark:bg-[#D4A14A]/10 text-xs text-[#1C1F26] dark:text-[#ECEFF4]"
            >
              {doneInfo}
            </div>
          )}
        </div>

        <div className="shrink-0 px-5 py-3.5 border-t border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
          >
            Fechar
          </button>
          {vttPreset === 'tecido' && (
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExport(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold border border-[#B8862D]/60 dark:border-[#D4A14A]/60 text-[#8F651A] dark:text-[#E2B45E] hover:bg-[#B8862D]/10 disabled:opacity-50 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              PDF ({Math.round(fabricStats.widthCm)}×{Math.round(fabricStats.heightCm)} cm)
            </button>
          )}
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExport(false)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {isExporting ? 'Exportando...' : 'Baixar arquivo'}
          </button>
        </div>
      </div>
    </div>
  );
};
