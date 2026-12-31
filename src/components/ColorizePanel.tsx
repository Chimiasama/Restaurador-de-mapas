import React from 'react';
import { AlertTriangle, Check, Palette, Sparkles, Trash2 } from 'lucide-react';
import type { AlignmentReport } from '../image/alignmentCheck';
import type { ColorizeStyleId } from '../types/app';

export const COLORIZE_STYLES: Array<{
  id: ColorizeStyleId;
  nome: string;
  desc: string;
  swatch: string[];
}> = [
  {
    id: 'pergaminho',
    nome: 'Pergaminho',
    desc: 'Tons clássicos de papel envelhecido',
    swatch: ['#E5D2AD', '#8B9A73', '#6E899E'],
  },
  {
    id: 'aquarela',
    nome: 'Aquarela',
    desc: 'Lavagens suaves e translúcidas',
    swatch: ['#F0E8D8', '#98B498', '#77A7C9'],
  },
  {
    id: 'realista',
    nome: 'Realista',
    desc: 'Cores naturais de relevo e vegetação',
    swatch: ['#59734B', '#7B7468', '#3F6C8D'],
  },
  {
    id: 'masmorra',
    nome: 'Masmorra',
    desc: 'Pedra fria com leve luz de tocha',
    swatch: ['#343942', '#525B6B', '#C9893C'],
  },
  {
    id: 'neve',
    nome: 'Neve',
    desc: 'Gelo pálido, rocha fria e pinheiros',
    swatch: ['#E7EEF4', '#94A3B3', '#496882'],
  },
  {
    id: 'deserto',
    nome: 'Deserto',
    desc: 'Dunas douradas, arenito e oásis',
    swatch: ['#DFBD82', '#B5744B', '#3E7B7F'],
  },
  {
    id: 'vulcao',
    nome: 'Vulcão',
    desc: 'Basalto escuro e brasas contidas',
    swatch: ['#2F2D2E', '#594D47', '#C8522E'],
  },
];

interface ColorizePanelProps {
  selectedStyle: ColorizeStyleId;
  colorizeIntensity: number;
  colorizeEnabled: boolean;
  colorizeCreativeMode?: boolean;
  hasColorizeResult: boolean;
  colorizeAlignment: AlignmentReport | null;
  colorizeModel: string;
  isColorizing: boolean;
  colorizeIsLocal?: boolean;

  hasEnhanceResult: boolean;
  enhanceAccepted: boolean;
  enhanceAlignment: AlignmentReport | null;
  enhanceModel: string;
  isEnhancing: boolean;
  enhanceIsLocal?: boolean;

  onSelectStyle: (style: ColorizeStyleId) => void;
  onChangeIntensity: (value: number) => void;
  onToggleColorizeEnabled: (enabled: boolean) => void;
  onToggleCreativeMode?: (creative: boolean) => void;
  onRequestColorize: () => void;
  onClearColorize: () => void;

  onRequestEnhance: () => void;
  onSetEnhanceAccepted: (accepted: boolean) => void;
  onCompareEnhance: () => void;
  onClearEnhance: () => void;
}

export const ColorizePanel: React.FC<ColorizePanelProps> = ({
  selectedStyle,
  colorizeIntensity,
  colorizeEnabled,
  colorizeCreativeMode = false,
  hasColorizeResult,
  colorizeAlignment,
  colorizeModel,
  isColorizing,
  colorizeIsLocal = false,
  hasEnhanceResult,
  enhanceAccepted,
  enhanceAlignment,
  enhanceModel,
  isEnhancing,
  enhanceIsLocal = false,
  onSelectStyle,
  onChangeIntensity,
  onToggleColorizeEnabled,
  onToggleCreativeMode,
  onRequestColorize,
  onClearColorize,
  onRequestEnhance,
  onSetEnhanceAccepted,
  onCompareEnhance,
  onClearEnhance,
}) => {
  return (
    <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
      {/* Seção Colorir */}
      <section className="p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <Palette className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Colorir mapa
            </h2>
            {hasColorizeResult && (
              <button
                type="button"
                onClick={onClearColorize}
                title="Remover camada de cor"
                aria-label="Remover camada de cor"
                className="text-[11px] inline-flex items-center gap-1 text-[#59606E] dark:text-[#8D96A8] hover:text-red-600 dark:hover:text-red-400"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                Remover
              </button>
            )}
          </div>
          <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
            Envia o mapa sem a camada de texto e aplica somente a cor do resultado (modo de mesclagem de cor) sobre o original.
          </p>
        </div>

        {/* 7 estilos */}
        <div className="grid grid-cols-1 gap-1.5">
          {COLORIZE_STYLES.map((style) => {
            const active = selectedStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => onSelectStyle(style.id)}
                className={`w-full px-3 py-2 rounded-md border flex items-center justify-between gap-3 text-left transition-colors ${
                  active
                    ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15'
                    : 'border-[#DCD9D0] dark:border-[#232936] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                }`}
              >
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-[#1C1F26] dark:text-[#ECEFF4] block">
                    {style.nome}
                  </span>
                  <span className="text-[11px] text-[#59606E] dark:text-[#8D96A8] block truncate">
                    {style.desc}
                  </span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                  {style.swatch.map((hex) => (
                    <span
                      key={hex}
                      className="w-3.5 h-3.5 rounded-sm border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={isColorizing || isEnhancing}
          onClick={onRequestColorize}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50 transition-colors"
        >
          <Palette className="w-3.5 h-3.5" aria-hidden="true" />
          {isColorizing
            ? 'Gerando colorização...'
            : colorizeIsLocal
              ? 'Gerar colorização (local)'
              : 'Gerar colorização (pode ter custo)'}
        </button>

        <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
          {colorizeIsLocal ? (
            <>Provedor: <span className="font-medium">Local (ComfyUI)</span> · Sem custo de nuvem.</>
          ) : (
            <>Modelo: <span className="font-mono">{colorizeModel}</span> · Confirmação exigida antes de enviar.</>
          )}
        </p>

        {/* Controles do resultado colorido */}
        {hasColorizeResult && (
          <div className="pt-3 border-t border-[#E4E1D9] dark:border-[#202633] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#2A2F3A] dark:text-[#D5DBE7]">
                Aplicar camada de cor
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={colorizeEnabled}
                onClick={() => onToggleColorizeEnabled(!colorizeEnabled)}
                className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
                  colorizeEnabled
                    ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                    : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-[#131720] transition-transform ${
                    colorizeEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="colorize-intensity"
                  className="text-[#424854] dark:text-[#AEB7C7]"
                >
                  Intensidade da cor
                </label>
                <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                  {colorizeIntensity}%
                </span>
              </div>
              <input
                id="colorize-intensity"
                type="range"
                min={0}
                max={100}
                value={colorizeIntensity}
                onChange={(e) => onChangeIntensity(Number(e.target.value))}
                className="studio-slider"
              />
            </div>

            {onToggleCreativeMode && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
                  <button
                    type="button"
                    onClick={() => onToggleCreativeMode(false)}
                    className={`py-1 rounded text-[11px] font-semibold transition-colors ${
                      !colorizeCreativeMode
                        ? 'bg-[#FAF9F6] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4] shadow-xs'
                        : 'text-[#59606E] dark:text-[#96A0B2]'
                    }`}
                  >
                    Somente cor (fiel)
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCreativeMode(true)}
                    className={`py-1 rounded text-[11px] font-semibold transition-colors ${
                      colorizeCreativeMode
                        ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] shadow-xs'
                        : 'text-[#59606E] dark:text-[#96A0B2]'
                    }`}
                  >
                    Reestilizar
                  </button>
                </div>
                {colorizeCreativeMode && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                    Modo criativo: mistura o estilo inteiro (pode suavizar ou alterar detalhes do traço original).
                  </p>
                )}
              </div>
            )}

            {colorizeAlignment && (
              <div
                className={`p-3 rounded-md border text-[11px] leading-relaxed space-y-2 ${
                  colorizeAlignment.desalinhado
                    ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                    : 'border-[#DCD9D0] dark:border-[#232936] bg-[#F3F2EE] dark:bg-[#0E1116] text-[#59606E] dark:text-[#96A0B2]'
                }`}
              >
                {colorizeAlignment.desalinhado ? (
                  <>
                    <p className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{colorizeAlignment.mensagemAviso}</span>
                    </p>
                    {colorizeAlignment.piorCelula && (colorizeAlignment.quadrantesDivergentes ?? 0) > 0 && (
                      <div className="flex items-center gap-3 pt-1">
                        <div className="grid grid-cols-4 gap-0.5 w-16 h-12 shrink-0" aria-label="Mapa de quadrantes 4x4">
                          {Array.from({ length: 16 }, (_, idx) => {
                            const r = Math.floor(idx / 4) + 1;
                            const c = (idx % 4) + 1;
                            const isWorst =
                              r === colorizeAlignment.piorCelula?.linha &&
                              c === colorizeAlignment.piorCelula?.coluna;
                            return (
                              <span
                                key={idx}
                                className={`rounded-[2px] border ${
                                  isWorst
                                    ? 'bg-red-500/80 border-red-700'
                                    : 'bg-emerald-500/35 border-emerald-700/30'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <span className="text-[10px] opacity-90">
                          Quadrante mais divergente: <strong>L{colorizeAlignment.piorCelula.linha}·C{colorizeAlignment.piorCelula.coluna}</strong> ({Math.round(colorizeAlignment.piorCelula.correlacao * 100)}%).
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <p>
                    Alinhamento verificado ({Math.round(colorizeAlignment.correlacao * 100)}% de aderência nos traços). Mesclado {colorizeCreativeMode ? 'em modo reestilizar' : 'somente em modo cor'}.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Seção opcional: Melhorar com IA */}
      <section className="p-5 space-y-3.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#59606E] dark:text-[#96A0B2]" aria-hidden="true" />
              Melhorar com IA (opcional)
            </h2>
            {hasEnhanceResult && (
              <button
                type="button"
                onClick={onClearEnhance}
                className="text-[11px] text-[#59606E] dark:text-[#8D96A8] hover:text-red-600 dark:hover:text-red-400"
              >
                Descartar
              </button>
            )}
          </div>
          <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
            Opcional. O resultado é sempre aberto no comparador Antes / Depois contra o original para você decidir se mantém.
          </p>
        </div>

        <button
          type="button"
          disabled={isEnhancing || isColorizing}
          onClick={onRequestEnhance}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-50 transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          {isEnhancing ? 'Melhorando...' : 'Testar melhoria com IA'}
        </button>

        <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
          {enhanceIsLocal ? (
            <>Provedor: <span className="font-medium">Local (ComfyUI)</span> · Sem custo de nuvem.</>
          ) : (
            <>Modelo: <span className="font-mono">{enhanceModel}</span> · Pode gerar custo.</>
          )}
        </p>

        {hasEnhanceResult && (
          <div className="p-3 rounded-md border border-[#DCD9D0] dark:border-[#232936] bg-[#F3F2EE] dark:bg-[#0E1116] space-y-2.5">
            {enhanceAlignment?.desalinhado && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{enhanceAlignment.mensagemAviso}</span>
              </p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSetEnhanceAccepted(!enhanceAccepted)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold transition-colors ${
                  enhanceAccepted
                    ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                    : 'bg-[#1C1F26] dark:bg-[#222938] text-[#FAF9F6] dark:text-[#ECEFF4]'
                }`}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {enhanceAccepted ? 'Aplicado ao mapa' : 'Usar melhoria'}
              </button>
              <button
                type="button"
                onClick={onCompareEnhance}
                className="px-2.5 py-1.5 rounded text-xs font-medium border border-[#D4D0C5] dark:border-[#2C3444] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
              >
                Comparar
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
