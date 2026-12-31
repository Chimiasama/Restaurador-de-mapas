import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Eraser,
  Eye,
  EyeOff,
  Languages,
  Paintbrush,
  Plus,
  ScanText,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  LABEL_CATEGORY_LIST,
  MAP_TYPES,
  getCategoryStylePatch,
  getLabelCategoryMeta,
} from '../config/mapPrompts';
import { validateTranslations } from '../image/translationValidator';
import { FANTASY_FONTS, createDefaultCurvePoints } from '../image/textRenderer';
import type {
  FantasyFontId,
  GlossaryEntry,
  LabelCategory,
  ManualBrushStroke,
  MapTypeId,
  TranslationItem,
  TranslationItemStatus,
} from '../types/app';

interface TranslationPanelProps {
  items: TranslationItem[];
  selectedId: string | null;
  glossaryCount: number;
  glossary?: GlossaryEntry[];
  mapType: MapTypeId;
  onChangeMapType: (tipo: MapTypeId) => void;
  isDetecting: boolean;
  isTranslating: boolean;
  isRunningLaMa?: boolean;
  hasCleanBg?: boolean;
  lamaAvailable?: boolean;
  onRunLaMa?: () => void;
  onClearCleanBg?: () => void;
  onApplyAllCategoryStyles?: () => void;
  showTranslatedText: boolean;
  showEraseLayer: boolean;
  brushMode: 'off' | 'limpar' | 'restaurar';
  brushRadius: number;
  brushStrokesCount: number;
  onSelectItem: (id: string | null) => void;
  onDetectTexts: () => void;
  onTranslateAll: () => void;
  onOpenGlossary: () => void;
  onAddManualItem: () => void;
  onUpdateItem: (id: string, patch: Partial<TranslationItem>) => void;
  onDeleteItem: (id: string) => void;
  onApproveAll: () => void;
  onToggleShowTranslated: () => void;
  onToggleShowErase: () => void;
  onSetBrushMode: (mode: 'off' | 'limpar' | 'restaurar') => void;
  onSetBrushRadius: (r: number) => void;
  onUndoBrushStroke: () => void;
  onClearBrushStrokes: () => void;
  brushStrokes: ManualBrushStroke[];
}

type FilterTab = 'todos' | TranslationItemStatus;

export const TranslationPanel: React.FC<TranslationPanelProps> = ({
  items,
  selectedId,
  glossaryCount,
  glossary = [],
  mapType,
  onChangeMapType,
  isDetecting,
  isTranslating,
  isRunningLaMa = false,
  hasCleanBg = false,
  lamaAvailable = false,
  onRunLaMa,
  onClearCleanBg,
  onApplyAllCategoryStyles,
  showTranslatedText,
  showEraseLayer,
  brushMode,
  brushRadius,
  brushStrokesCount,
  onSelectItem,
  onDetectTexts,
  onTranslateAll,
  onOpenGlossary,
  onAddManualItem,
  onUpdateItem,
  onDeleteItem,
  onApproveAll,
  onToggleShowTranslated,
  onToggleShowErase,
  onSetBrushMode,
  onSetBrushRadius,
  onUndoBrushStroke,
  onClearBrushStrokes,
}) => {
  const [filter, setFilter] = useState<FilterTab>('todos');

  const counts = useMemo(() => {
    let aprovado = 0;
    let pendente = 0;
    let ignorado = 0;
    for (const item of items) {
      if (item.status === 'aprovado') aprovado++;
      else if (item.status === 'ignorado') ignorado++;
      else pendente++;
    }
    return { todos: items.length, aprovado, pendente, ignorado };
  }, [items]);

  const warningsById = useMemo(
    () => validateTranslations(items, glossary),
    [items, glossary]
  );

  const filteredItems = useMemo(() => {
    if (filter === 'todos') return items;
    return items.filter((item) => item.status === filter);
  }, [items, filter]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId]
  );

  const busy = isDetecting || isTranslating || isRunningLaMa;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Ações principais de detecção, glossário e tradução */}
      <div className="p-4 border-b border-[#E4E1D9] dark:border-[#202633] space-y-3 shrink-0">
        <div className="space-y-1">
          <label
            htmlFor="editor-map-type"
            className="text-[11px] font-semibold text-[#59606E] dark:text-[#8D96A8] block"
          >
            Tipo de mapa (regras de IA)
          </label>
          <select
            id="editor-map-type"
            value={mapType}
            onChange={(e) => onChangeMapType(e.target.value as MapTypeId)}
            className="w-full px-2.5 py-1.5 rounded-md text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
          >
            {MAP_TYPES.map((mt) => (
              <option key={mt.id} value={mt.id}>
                {mt.rotulo}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onDetectTexts}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <ScanText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {isDetecting ? 'Detectando...' : 'Detectar textos'}
          </button>

          <button
            type="button"
            disabled={busy || items.length === 0}
            onClick={onTranslateAll}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#ECEFF4] dark:hover:bg-[#DCE2EC] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {isTranslating ? 'Traduzindo...' : 'Traduzir tudo'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenGlossary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#D4D0C5] dark:border-[#262C38] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Glossário ({glossaryCount})
          </button>

          <button
            type="button"
            onClick={onAddManualItem}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#D4D0C5] dark:border-[#262C38] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Adicionar manual
          </button>
        </div>

        {(onApplyAllCategoryStyles || (lamaAvailable && onRunLaMa)) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onApplyAllCategoryStyles && items.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={onApplyAllCategoryStyles}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border border-[#D4D0C5] dark:border-[#262C38] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-45 whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
                Estilos por categoria
              </button>
            )}
            {lamaAvailable && onRunLaMa && (
              <button
                type="button"
                disabled={busy || counts.aprovado === 0}
                onClick={onRunLaMa}
                title="Apaga textos aprovados em recortes com contexto via LaMa local (preserva traços de floresta/montanha)"
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold border border-[#B8862D]/60 dark:border-[#D4A14A]/60 text-[#8F651A] dark:text-[#E2B45E] hover:bg-[#B8862D]/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Eraser className="w-3 h-3" aria-hidden="true" />
                {isRunningLaMa ? 'Limpando...' : hasCleanBg ? 'Atualizar LaMa' : 'Limpar (LaMa)'}
              </button>
            )}
            {hasCleanBg && onClearCleanBg && (
              <button
                type="button"
                onClick={onClearCleanBg}
                title="Remover camada de fundo limpo LaMa"
                className="px-2 py-1.5 rounded text-[11px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Camadas e aprovação explícita */}
        <div className="pt-2 border-t border-[#EAE7DF] dark:border-[#1E2430] space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleShowErase}
              aria-pressed={showEraseLayer}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                showEraseLayer
                  ? 'border-[#B8862D]/50 dark:border-[#D4A14A]/50 bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#8F651A] dark:text-[#E2B45E]'
                  : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#8D96A8]'
              }`}
            >
              {showEraseLayer ? (
                <Eye className="w-3 h-3" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3" aria-hidden="true" />
              )}
              Apagamento ({counts.aprovado})
            </button>

            <button
              type="button"
              onClick={onToggleShowTranslated}
              aria-pressed={showTranslatedText}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                showTranslatedText
                  ? 'border-[#B8862D]/50 dark:border-[#D4A14A]/50 bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#8F651A] dark:text-[#E2B45E]'
                  : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#8D96A8]'
              }`}
            >
              {showTranslatedText ? (
                <Eye className="w-3 h-3" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3" aria-hidden="true" />
              )}
              Texto novo
            </button>
          </div>

          <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
            Nada é aplicado sem aprovação. Camada de texto usa fontes reais (sem gerar letras com IA).
          </p>
        </div>

        {/* Pincel de correção manual */}
        <div className="pt-2 border-t border-[#EAE7DF] dark:border-[#1E2430] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
              Pincel de correção manual
            </span>
            {brushStrokesCount > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onUndoBrushStroke}
                  title="Desfazer último traço"
                  className="text-[11px] inline-flex items-center gap-1 text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]"
                >
                  <Undo2 className="w-3 h-3" aria-hidden="true" />
                  Desfazer
                </button>
                <button
                  type="button"
                  onClick={onClearBrushStrokes}
                  className="text-[11px] text-red-600 dark:text-red-400 hover:underline"
                >
                  Limpar
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onSetBrushMode('off')}
              className={`px-2 py-1.5 rounded text-[11px] font-medium border transition-colors ${
                brushMode === 'off'
                  ? 'border-[#1C1F26] dark:border-[#D4A14A] bg-[#1C1F26] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                  : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2]'
              }`}
            >
              Mover
            </button>
            <button
              type="button"
              onClick={() => onSetBrushMode('limpar')}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border transition-colors ${
                brushMode === 'limpar'
                  ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                  : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2]'
              }`}
            >
              <Paintbrush className="w-3 h-3" aria-hidden="true" />
              Limpar
            </button>
            <button
              type="button"
              onClick={() => onSetBrushMode('restaurar')}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border transition-colors ${
                brushMode === 'restaurar'
                  ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                  : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2]'
              }`}
            >
              <Eraser className="w-3 h-3" aria-hidden="true" />
              Restaurar
            </button>
          </div>

          {brushMode !== 'off' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                <span>Raio do pincel</span>
                <span className="font-mono-tabular">{brushRadius} px</span>
              </div>
              <input
                type="range"
                min={6}
                max={120}
                value={brushRadius}
                onChange={(e) => onSetBrushRadius(Number(e.target.value))}
                className="studio-slider"
              />
            </div>
          )}
        </div>
      </div>

      {/* Filtros e botão Aprovar todos */}
      {items.length > 0 && (
        <div className="px-4 py-2.5 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-2 shrink-0 bg-[#F3F2EE]/60 dark:bg-[#11151C]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['todos', `Todos (${counts.todos})`],
                ['pendente', `Pend. (${counts.pendente})`],
                ['aprovado', `Aprov. (${counts.aprovado})`],
                ['ignorado', `Ign. (${counts.ignorado})`],
              ] as Array<[FilterTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  filter === key
                    ? 'bg-[#FAF9F6] dark:bg-[#1F2633] text-[#1C1F26] dark:text-[#ECEFF4] shadow-xs'
                    : 'text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {counts.pendente > 0 && (
            <button
              type="button"
              onClick={onApproveAll}
              className="text-[11px] font-semibold text-[#9F7222] dark:text-[#D4A14A] hover:underline whitespace-nowrap shrink-0"
            >
              Aprovar todos
            </button>
          )}
        </div>
      )}

      {/* Lista de revisão sincronizada + Inspetor do item selecionado */}
      <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
        {items.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#2A2F3A] dark:text-[#C5CDDC]">
              Nenhum texto detectado ainda
            </p>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
              Clique em &ldquo;Detectar textos&rdquo; para varrer o mapa com o Gemini em blocos com sobreposição, ou adicione um rótulo manualmente.
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#59606E] dark:text-[#8D96A8]">
            Nenhum item nesta aba.
          </p>
        ) : (
          filteredItems.map((item) => {
            const isSelected = item.id === selectedId;
            const itemWarnings = warningsById.get(item.id) ?? [];
            const catMeta = item.categoria ? getLabelCategoryMeta(item.categoria) : null;
            return (
              <div
                key={item.id}
                onClick={() => onSelectItem(item.id)}
                className={`p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#B8862D]/8 dark:bg-[#D4A14A]/10'
                    : 'hover:bg-[#F3F2EE]/80 dark:hover:bg-[#171C26]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-[#59606E] dark:text-[#8D96A8] font-mono truncate">
                        {item.manual ? 'Manual' : 'Detectado'} · {Math.round(item.angulo)}°
                      </span>
                      {catMeta && catMeta.id !== 'outro' && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#E6E3DA] dark:bg-[#1E2430] text-[#424854] dark:text-[#AEB7C7]">
                          {catMeta.rotulo}
                        </span>
                      )}
                      {itemWarnings.length > 0 && (
                        <span
                          title={itemWarnings.map((w) => w.mensagem).join('\n')}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                        >
                          <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                          {itemWarnings.length}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={item.textoOriginal}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateItem(item.id, { textoOriginal: e.target.value })
                      }
                      aria-label="Texto original"
                      className="w-full mt-0.5 px-2 py-1 rounded text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#DCD9D0] dark:border-[#232936] text-[#424854] dark:text-[#AEB7C7] focus:outline-none focus:border-[#B8862D]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteItem(item.id);
                    }}
                    title="Excluir item"
                    aria-label={`Excluir ${item.textoOriginal}`}
                    className="p-1 rounded text-[#59606E] dark:text-[#8D96A8] hover:text-red-600 dark:hover:text-red-400 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <textarea
                    rows={1}
                    value={item.textoTraduzido}
                    placeholder="Tradução em português..."
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onUpdateItem(item.id, { textoTraduzido: e.target.value })
                    }
                    aria-label="Texto traduzido"
                    className="w-full px-2.5 py-1.5 rounded text-xs font-medium bg-[#FAF9F6] dark:bg-[#0B0D12] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A] resize-y"
                  />
                </div>

                {itemWarnings.length > 0 && (
                  <div className="p-2 rounded border border-amber-300/70 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 space-y-1">
                    {itemWarnings.map((w, idx) => (
                      <p
                        key={`${w.codigo}-${idx}`}
                        className="text-[11px] leading-snug text-amber-900 dark:text-amber-200 flex items-start gap-1.5"
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{w.mensagem}</span>
                      </p>
                    ))}
                  </div>
                )}

                {/* Controles de aprovação explícita */}
                <div
                  className="flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateItem(item.id, { status: 'aprovado' })}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                        item.status === 'aprovado'
                          ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                          : 'bg-[#ECEAE3] dark:bg-[#1E2430] text-[#424854] dark:text-[#AEB7C7] hover:bg-[#DFDCD2]'
                      }`}
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateItem(item.id, { status: 'ignorado' })}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                        item.status === 'ignorado'
                          ? 'bg-[#424854] dark:bg-[#495367] text-white'
                          : 'bg-[#ECEAE3] dark:bg-[#1E2430] text-[#424854] dark:text-[#AEB7C7] hover:bg-[#DFDCD2]'
                      }`}
                    >
                      Ignorar
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-1 text-[11px] text-[#59606E] dark:text-[#96A0B2] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={item.apagarOriginal}
                      onChange={(e) =>
                        onUpdateItem(item.id, { apagarOriginal: e.target.checked })
                      }
                      className="accent-[#B8862D] dark:accent-[#D4A14A]"
                    />
                    Apagar antigo
                  </label>
                </div>

                {/* Controles detalhados de tipografia quando selecionado */}
                {isSelected && selectedItem && (
                  <div
                    className="pt-3 mt-2 border-t border-[#DCD9D0] dark:border-[#262C38] space-y-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`cat-${item.id}`}
                          className="text-[11px] font-semibold text-[#424854] dark:text-[#AEB7C7]"
                        >
                          Categoria cartográfica
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(
                              item.id,
                              getCategoryStylePatch(item.categoria ?? 'outro')
                            )
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#9F7222] dark:text-[#D4A14A] hover:underline"
                        >
                          <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                          Aplicar estilo
                        </button>
                      </div>
                      <select
                        id={`cat-${item.id}`}
                        value={item.categoria ?? 'outro'}
                        onChange={(e) =>
                          onUpdateItem(item.id, {
                            categoria: e.target.value as LabelCategory,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded text-xs bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                      >
                        {LABEL_CATEGORY_LIST.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.rotulo}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`font-${item.id}`}
                        className="text-[11px] font-semibold text-[#424854] dark:text-[#AEB7C7] block"
                      >
                        Fonte de fantasia
                      </label>
                      <select
                        id={`font-${item.id}`}
                        value={item.fonte}
                        onChange={(e) =>
                          onUpdateItem(item.id, {
                            fonte: e.target.value as FantasyFontId,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded text-xs bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                      >
                        {FANTASY_FONTS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nome} — {f.estilo}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1 text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                        <span className="flex justify-between">
                          <span>Ângulo</span>
                          <span className="font-mono-tabular">{Math.round(item.angulo)}°</span>
                        </span>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          value={item.angulo}
                          onChange={(e) =>
                            onUpdateItem(item.id, { angulo: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>

                      <label className="space-y-1 text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                        <span className="flex justify-between">
                          <span>Curvatura</span>
                          <span className="font-mono-tabular">{item.curvatura}</span>
                        </span>
                        <input
                          type="range"
                          min={-100}
                          max={100}
                          value={item.curvatura}
                          onChange={(e) =>
                            onUpdateItem(item.id, { curvatura: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </label>
                    </div>

                    {/* Curva livre multi-ponto (rios sinuosos, costas e cordilheiras) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!item.curvaPontos || item.curvaPontos.length < 2 ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.id, {
                              curvaPontos: createDefaultCurvePoints(item),
                            })
                          }
                          className="px-2 py-1 rounded text-[10px] font-medium border border-[#DCD9D0] dark:border-[#262C38] text-[#424854] dark:text-[#AEB7C7] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
                        >
                          Ativar curva livre (3 pts p/ rio)
                        </button>
                      ) : (
                        <>
                          <span className="text-[10px] text-[#8F651A] dark:text-[#E2B45E] font-medium">
                            Curva ativa ({item.curvaPontos.length} pts)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const pts = item.curvaPontos ?? [];
                              if (pts.length >= 2) {
                                const last = pts[pts.length - 1];
                                const prev = pts[pts.length - 2];
                                onUpdateItem(item.id, {
                                  curvaPontos: [
                                    ...pts,
                                    {
                                      x: Math.round(last.x + (last.x - prev.x) * 0.5),
                                      y: Math.round(last.y + (last.y - prev.y) * 0.5),
                                    },
                                  ],
                                });
                              }
                            }}
                            className="px-1.5 py-0.5 rounded text-[10px] border border-[#DCD9D0] dark:border-[#262C38] text-[#424854] dark:text-[#AEB7C7]"
                          >
                            + Ponto
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItem(item.id, { curvaPontos: undefined })}
                            className="px-1.5 py-0.5 rounded text-[10px] text-red-600 dark:text-red-400 hover:underline"
                          >
                            Desativar
                          </button>
                        </>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label className="inline-flex items-center gap-1.5 text-[#424854] dark:text-[#AEB7C7] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={item.ajusteAutomatico}
                            onChange={(e) =>
                              onUpdateItem(item.id, {
                                ajusteAutomatico: e.target.checked,
                              })
                            }
                            className="accent-[#B8862D] dark:accent-[#D4A14A]"
                          />
                          Ajuste automático de tamanho
                        </label>
                        <span className="font-mono-tabular text-[#59606E] dark:text-[#8D96A8]">
                          {Math.round(item.escalaManual * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.4}
                        step={0.05}
                        value={item.escalaManual}
                        onChange={(e) =>
                          onUpdateItem(item.id, {
                            escalaManual: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1 text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                        <span className="flex justify-between">
                          <span>Espaçamento</span>
                          <span className="font-mono-tabular">
                            {item.espacamento.toFixed(2)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={-0.04}
                          max={0.28}
                          step={0.01}
                          value={item.espacamento}
                          onChange={(e) =>
                            onUpdateItem(item.id, {
                              espacamento: parseFloat(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </label>

                      <label className="space-y-1 text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                        <span className="flex justify-between">
                          <span>Contorno</span>
                          <span className="font-mono-tabular">
                            {item.contornoEspessura}%
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          step={1}
                          value={item.contornoEspessura}
                          onChange={(e) =>
                            onUpdateItem(item.id, {
                              contornoEspessura: Number(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#59606E] dark:text-[#96A0B2]">
                          Cor
                          <input
                            type="color"
                            value={item.cor}
                            onChange={(e) =>
                              onUpdateItem(item.id, { cor: e.target.value })
                            }
                            className="w-6 h-6 rounded border border-[#D4D0C5] dark:border-[#262C38] bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#59606E] dark:text-[#96A0B2]">
                          Contorno
                          <input
                            type="color"
                            value={item.contornoCor}
                            onChange={(e) =>
                              onUpdateItem(item.id, { contornoCor: e.target.value })
                            }
                            className="w-6 h-6 rounded border border-[#D4D0C5] dark:border-[#262C38] bg-transparent cursor-pointer"
                          />
                        </label>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.id, { negrito: !item.negrito })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-bold border ${
                            item.negrito
                              ? 'border-[#B8862D] bg-[#B8862D]/15 text-[#8F651A] dark:text-[#E2B45E]'
                              : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2]'
                          }`}
                          title="Negrito"
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.id, { maiusculas: !item.maiusculas })
                          }
                          className={`px-2 py-1 rounded text-[11px] font-semibold border ${
                            item.maiusculas
                              ? 'border-[#B8862D] bg-[#B8862D]/15 text-[#8F651A] dark:text-[#E2B45E]'
                              : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2]'
                          }`}
                          title="Maiúsculas"
                        >
                          AA
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
