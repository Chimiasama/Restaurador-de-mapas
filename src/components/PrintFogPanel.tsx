import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Grid,
  Hexagon,
  Link2,
  MousePointer2,
  Paintbrush,
  Printer,
  Ruler,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import {
  PAPER_DIMENSIONS_MM,
  buildLogicalCovers,
  computePrintLayout,
} from '../image/printFogGeometry';
import type {
  PrintCoverFillStyle,
  PrintFogArea,
  PrintFogConfig,
  PrintFogState,
  PrintFogToolMode,
  PrintOrientation,
  PrintPaperSize,
} from '../types/app';

interface PrintFogPanelProps {
  docWidth: number;
  docHeight: number;
  printFog: PrintFogState;
  selectedAreaId: string | null;
  tool: PrintFogToolMode;
  brushRadius: number;
  polygonDraftCount: number;
  playerPreview: boolean;
  revealedCoverIds: string[];
  showUncoveredHighlight: boolean;
  uncoveredPercent: number;
  gridActive: boolean;
  gridCellSize: number;
  isExportingPdf: boolean;
  hasTranslation: boolean;
  hasColorize: boolean;
  exportIncludeTranslation: boolean;
  exportIncludeColorize: boolean;
  exportIncludeGrid: boolean;
  exportIncludePois: boolean;
  onChangeState: (next: PrintFogState, recordHistory?: boolean, coalesceKey?: string) => void;
  onSelectArea: (id: string | null) => void;
  onSetTool: (tool: PrintFogToolMode) => void;
  onSetBrushRadius: (radius: number) => void;
  onFinishPolygonDraft: () => void;
  onCancelPolygonDraft: () => void;
  onUpdateArea: (id: string, patch: Partial<PrintFogArea>, coalesceKey?: string) => void;
  onDeleteArea: (id: string) => void;
  onMoveAreaOrder: (id: string, direction: 'up' | 'down') => void;
  onTogglePlayerPreview: (enabled: boolean) => void;
  onCoverAllPreview: () => void;
  onRevealAllPreview: () => void;
  onToggleUncoveredHighlight: (enabled: boolean) => void;
  onUseActiveGridScale: () => void;
  onToggleExportInclude: (
    field: 'traducao' | 'colorizacao' | 'grade' | 'pois',
    value: boolean
  ) => void;
  onExportPdf: (kind: 'mapa' | 'tampas' | 'mestre' | 'todos') => void;
}

const TOOL_BUTTONS: Array<{
  id: PrintFogToolMode;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'selecionar', label: 'Editar', desc: 'Mover e pontos', icon: MousePointer2 },
  { id: 'retangulo', label: 'Retângulo', desc: 'Arraste a sala', icon: Square },
  { id: 'poligono', label: 'Polígono', desc: 'Clique cantos', icon: Hexagon },
  { id: 'pincel', label: 'Pincel', desc: 'Traço livre', icon: Paintbrush },
  { id: 'calibrar', label: 'Calibrar', desc: '1 quad. do grid', icon: Ruler },
];

export const PrintFogPanel: React.FC<PrintFogPanelProps> = ({
  docWidth,
  docHeight,
  printFog,
  selectedAreaId,
  tool,
  brushRadius,
  polygonDraftCount,
  playerPreview,
  revealedCoverIds,
  showUncoveredHighlight,
  uncoveredPercent,
  gridActive,
  gridCellSize,
  isExportingPdf,
  hasTranslation,
  hasColorize,
  exportIncludeTranslation,
  exportIncludeColorize,
  exportIncludeGrid,
  exportIncludePois,
  onChangeState,
  onSelectArea,
  onSetTool,
  onSetBrushRadius,
  onFinishPolygonDraft,
  onCancelPolygonDraft,
  onUpdateArea,
  onDeleteArea,
  onMoveAreaOrder,
  onTogglePlayerPreview,
  onCoverAllPreview,
  onRevealAllPreview,
  onToggleUncoveredHighlight,
  onUseActiveGridScale,
  onToggleExportInclude,
  onExportPdf,
}) => {
  const { config, areas } = printFog;

  const sortedAreas = useMemo(
    () => [...areas].sort((a, b) => a.ordem - b.ordem || a.numero - b.numero),
    [areas]
  );

  const logicalCovers = useMemo(() => buildLogicalCovers(areas), [areas]);
  const layout = useMemo(
    () => computePrintLayout(docWidth, docHeight, config),
    [docWidth, docHeight, config]
  );

  const selectedArea = sortedAreas.find((a) => a.id === selectedAreaId) ?? null;

  const updateConfig = (
    patch: Partial<PrintFogConfig>,
    recordHistory = false,
    coalesceKey?: string
  ) => {
    onChangeState(
      { ...printFog, config: { ...config, ...patch } },
      recordHistory,
      coalesceKey
    );
  };

  const updatePaper = (
    patch: Partial<PrintFogConfig['papel']>,
    coalesceKey?: string
  ) => {
    onChangeState(
      {
        ...printFog,
        config: {
          ...config,
          papel: { ...config.papel, ...patch },
        },
      },
      true,
      coalesceKey
    );
  };

  const formatCm = (v: number) => v.toFixed(1).replace('.', ',');
  const hasGapWarning = uncoveredPercent > 0.3;

  return (
    <div className="divide-y divide-[#E4E1D9] dark:divide-[#202633]">
      {/* Cabeçalho + ativar + prévia de jogadores */}
      <section className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <Printer className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Névoa para impressão
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
              Crie tampas recortáveis na escala real do mapa, disfarce portas secretas e exporte PDFs alinhados.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={printFog.ativa}
            aria-label="Ativar camada de névoa para impressão"
            onClick={() => {
              const nextActive = !printFog.ativa;
              if (!nextActive && playerPreview) onTogglePlayerPreview(false);
              onChangeState({ ...printFog, ativa: nextActive }, true);
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              printFog.ativa
                ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#131720] transition-transform ${
                printFog.ativa ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Alternância Editar vs Pré-visualização Jogadores */}
        <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
          <button
            type="button"
            aria-pressed={!playerPreview}
            onClick={() => onTogglePlayerPreview(false)}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold transition-colors ${
              !playerPreview
                ? 'bg-[#FAF9F6] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4] shadow-sm'
                : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Editar áreas
          </button>
          <button
            type="button"
            aria-pressed={playerPreview}
            onClick={() => {
              if (!printFog.ativa) onChangeState({ ...printFog, ativa: true }, false);
              onTogglePlayerPreview(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold transition-colors ${
              playerPreview
                ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] shadow-sm'
                : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            Modo jogadores
          </button>
        </div>

        {playerPreview && (
          <div className="rounded-md border border-[#B8862D]/40 dark:border-[#D4A14A]/40 bg-[#B8862D]/10 dark:bg-[#D4A14A]/10 p-3 space-y-2">
            <p className="text-[11px] text-[#2A2F3A] dark:text-[#DCE2EC] leading-snug">
              Clique em cada tampa no mapa para revelar ou cobrir novamente ({revealedCoverIds.length}/{logicalCovers.length} revelada(s)).
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onCoverAllPreview}
                className="px-2.5 py-1.5 rounded text-[11px] font-semibold bg-[#1C1F26] dark:bg-[#222938] text-[#FAF9F6] hover:opacity-90"
              >
                Cobrir todas
              </button>
              <button
                type="button"
                onClick={onRevealAllPreview}
                className="px-2.5 py-1.5 rounded text-[11px] font-medium border border-[#C9C4B7] dark:border-[#2C3444] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
              >
                Revelar todas
              </button>
            </div>
          </div>
        )}

        {/* Aviso de partes sem tampa */}
        <div
          className={`rounded-md border px-3 py-2.5 text-[11px] space-y-2 ${
            hasGapWarning
              ? 'border-amber-400/60 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
              : 'border-emerald-400/50 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {hasGapWarning ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className="leading-snug">
              {areas.length === 0
                ? 'Nenhuma tampa marcada ainda — 100% do mapa está descoberto.'
                : hasGapWarning
                  ? `Atenção: ${formatCm(uncoveredPercent)}% do mapa está sem tampa.`
                  : 'Cobertura completa: todo o mapa está protegido por tampas.'}
            </span>
          </div>
          {hasGapWarning && (
            <label className="flex items-center justify-between gap-2 cursor-pointer select-none pt-0.5">
              <span className="font-medium">Destacar partes sem tampa</span>
              <input
                type="checkbox"
                checked={showUncoveredHighlight}
                onChange={(e) => onToggleUncoveredHighlight(e.target.checked)}
                className="accent-amber-600"
              />
            </label>
          )}
        </div>
      </section>

      {/* Ferramentas de criação e edição */}
      {!playerPreview && (
        <section className="p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
              Marcar áreas
            </h3>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2A2F3A] dark:text-[#C8D0DF] cursor-pointer select-none">
              <Grid className="w-3 h-3 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Encaixe grid
              <input
                type="checkbox"
                checked={config.encaixeGrid}
                onChange={(e) => updateConfig({ encaixeGrid: e.target.checked }, true)}
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {TOOL_BUTTONS.map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!printFog.ativa) onChangeState({ ...printFog, ativa: true }, false);
                    onSetTool(item.id);
                  }}
                  className={`p-2 rounded-md border text-center transition-colors ${
                    active
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#DCD9D0] dark:border-[#232936] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 mx-auto mb-1" aria-hidden="true" />
                  <span className="text-[11px] font-semibold block leading-none">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {tool === 'poligono' && polygonDraftCount > 0 && (
            <div className="rounded-md border border-[#B8862D]/40 bg-[#B8862D]/10 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#2A2F3A] dark:text-[#DCE2EC]">
                {polygonDraftCount} ponto(s)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={polygonDraftCount < 3}
                  onClick={onFinishPolygonDraft}
                  className="px-2.5 py-1 rounded bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-[11px] font-semibold disabled:opacity-40"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={onCancelPolygonDraft}
                  className="px-2 py-1 rounded border border-[#C9C4B7] dark:border-[#2C3444] text-[11px]"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {tool === 'pincel' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="print-fog-brush" className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]">
                  Raio do pincel
                </label>
                <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                  {brushRadius} px
                </span>
              </div>
              <input
                id="print-fog-brush"
                type="range"
                min={20}
                max={260}
                step={4}
                value={brushRadius}
                onChange={(e) => onSetBrushRadius(Number(e.target.value))}
                className="studio-slider"
              />
            </div>
          )}

          {tool === 'selecionar' && (
            <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8] leading-snug">
              Clique para selecionar, arraste para mover, puxe alças/vértices para ajustar. Duplo clique numa aresta adiciona ponto; botão direito em um ponto remove.
            </p>
          )}
        </section>
      )}

      {/* Lista de áreas e portas secretas */}
      <section className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Áreas ({areas.length}) · Tampas físicas ({logicalCovers.length})
          </h3>
        </div>

        {sortedAreas.length === 0 ? (
          <p className="text-xs text-[#59606E] dark:text-[#8D96A8] italic">
            Use Retângulo, Polígono ou Pincel para marcar as salas que ficarão cobertas.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto studio-scroll pr-1">
            {sortedAreas.map((area, idx) => {
              const selected = area.id === selectedAreaId;
              const mergedInto = area.grupoTampaId
                ? areas.find((a) => a.id === area.grupoTampaId)
                : null;
              return (
                <div
                  key={area.id}
                  onClick={() => onSelectArea(area.id)}
                  className={`rounded-md border px-2.5 py-2 cursor-pointer transition-colors ${
                    selected
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/12 dark:bg-[#D4A14A]/15'
                      : 'border-[#E0DDD4] dark:border-[#232936] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        area.secreta
                          ? 'bg-amber-600 text-white'
                          : 'bg-[#1C1F26] dark:bg-[#2A3242] text-[#FAF9F6]'
                      }`}
                    >
                      {area.numero}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate text-[#1C1F26] dark:text-[#ECEFF4]">
                        {area.nome.trim() || `Área ${area.tipo}`}
                      </p>
                      <p className="text-[10px] text-[#59606E] dark:text-[#8D96A8] truncate">
                        {area.secreta ? 'Secreta' : area.tipo}
                        {mergedInto ? ` · Junto à #${mergedInto.numero}` : ''}
                        {area.disfarcarComoBloco ? ' · Bloco disfarçado' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        title="Subir ordem"
                        aria-label="Subir ordem"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveAreaOrder(area.id, 'up');
                        }}
                        className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sortedAreas.length - 1}
                        title="Descer ordem"
                        aria-label="Descer ordem"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveAreaOrder(area.id, 'down');
                        }}
                        className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Excluir área"
                        aria-label="Excluir área"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteArea(area.id);
                        }}
                        className="p-1 rounded text-red-600 dark:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Inspector da área selecionada */}
        {selectedArea && (
          <div className="pt-3 mt-2 border-t border-[#E4E1D9] dark:border-[#202633] space-y-3">
            <div className="grid grid-cols-[72px_1fr] gap-2">
              <div>
                <label className="text-[10px] font-semibold text-[#59606E] dark:text-[#8D96A8] block mb-1">
                  Número
                </label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={selectedArea.numero}
                  onChange={(e) =>
                    onUpdateArea(
                      selectedArea.id,
                      { numero: Math.max(1, Math.round(Number(e.target.value) || 1)) },
                      `pfa_num_${selectedArea.id}`
                    )
                  }
                  className="w-full px-2 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs font-mono-tabular"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-[#59606E] dark:text-[#8D96A8] block mb-1">
                  Nome (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex.: Sala do Trono"
                  value={selectedArea.nome}
                  onChange={(e) =>
                    onUpdateArea(
                      selectedArea.id,
                      { nome: e.target.value },
                      `pfa_name_${selectedArea.id}`
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs"
                />
              </div>
            </div>

            {/* Porta / Sala Secreta */}
            <div className="rounded-md border border-amber-400/50 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2.5">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Área / porta secreta
                </span>
                <input
                  type="checkbox"
                  checked={selectedArea.secreta}
                  onChange={(e) =>
                    onUpdateArea(selectedArea.id, { secreta: e.target.checked })
                  }
                  className="accent-amber-600"
                />
              </label>

              <div className="space-y-1">
                <label className="text-[10px] font-medium text-[#59606E] dark:text-[#96A0B2] flex items-center gap-1">
                  <Link2 className="w-3 h-3" aria-hidden="true" />
                  Juntar à tampa vizinha (uma única tampa)
                </label>
                <select
                  value={selectedArea.grupoTampaId ?? ''}
                  onChange={(e) =>
                    onUpdateArea(selectedArea.id, {
                      grupoTampaId: e.target.value || null,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs"
                >
                  <option value="">Tampa própria (separada)</option>
                  {sortedAreas
                    .filter((other) => other.id !== selectedArea.id && other.grupoTampaId !== selectedArea.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        Juntar com #{other.numero}
                        {other.nome.trim() ? ` — ${other.nome.trim()}` : ''}
                      </option>
                    ))}
                </select>
              </div>

              <label className="flex items-center justify-between gap-2 text-[11px] text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer">
                <span>Disfarçar formato com bloco retangular maior</span>
                <input
                  type="checkbox"
                  checked={selectedArea.disfarcarComoBloco}
                  onChange={(e) =>
                    onUpdateArea(selectedArea.id, { disfarcarComoBloco: e.target.checked })
                  }
                  className="accent-[#B8862D] dark:accent-[#D4A14A]"
                />
              </label>

              {selectedArea.disfarcarComoBloco && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#59606E] dark:text-[#96A0B2]">
                      Folga extra do disfarce
                    </span>
                    <span className="font-mono-tabular font-medium text-[#9F7222] dark:text-[#D4A14A]">
                      {selectedArea.folgaDisfarcePx} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(200, Math.round(config.pxPorQuadrado * 3))}
                    step={4}
                    value={selectedArea.folgaDisfarcePx}
                    onChange={(e) =>
                      onUpdateArea(
                        selectedArea.id,
                        { folgaDisfarcePx: Number(e.target.value) },
                        `pfa_disg_${selectedArea.id}`
                      )
                    }
                    className="studio-slider"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Escala de impressão e paginação em folhas */}
      <section className="p-5 space-y-4">
        <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
          Escala e papel
        </h3>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block mb-1">
              1 quad. (cm)
            </label>
            <input
              type="number"
              min={0.5}
              max={20}
              step={0.01}
              value={config.cmPorQuadrado}
              onChange={(e) =>
                updateConfig(
                  { cmPorQuadrado: Math.max(0.5, Number(e.target.value) || 2.54) },
                  true,
                  'pf_cm'
                )
              }
              className="w-full px-2.5 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs font-mono-tabular"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block mb-1">
              1 quad. (px)
            </label>
            <input
              type="number"
              min={8}
              max={2000}
              step={1}
              value={Math.round(config.pxPorQuadrado)}
              onChange={(e) =>
                updateConfig(
                  { pxPorQuadrado: Math.max(8, Number(e.target.value) || 70) },
                  true,
                  'pf_px'
                )
              }
              className="w-full px-2.5 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs font-mono-tabular"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => {
              if (!printFog.ativa) onChangeState({ ...printFog, ativa: true }, false);
              onSetTool('calibrar');
            }}
            className="inline-flex items-center gap-1 font-semibold text-[#9F7222] dark:text-[#D4A14A] hover:underline"
          >
            <Ruler className="w-3 h-3" aria-hidden="true" />
            Calibrar no mapa
          </button>
          {gridActive && (
            <button
              type="button"
              onClick={onUseActiveGridScale}
              className="text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:underline"
            >
              Usar grade ({Math.round(gridCellSize)} px)
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block mb-1">
              Papel
            </label>
            <select
              value={config.papel.tamanho}
              onChange={(e) => updatePaper({ tamanho: e.target.value as PrintPaperSize })}
              className="w-full px-2 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs"
            >
              {(Object.keys(PAPER_DIMENSIONS_MM) as PrintPaperSize[]).map((k) => (
                <option key={k} value={k}>
                  {PAPER_DIMENSIONS_MM[k].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block mb-1">
              Orientação
            </label>
            <select
              value={config.papel.orientacao}
              onChange={(e) => updatePaper({ orientacao: e.target.value as PrintOrientation })}
              className="w-full px-2 py-1.5 rounded border border-[#D4D0C5] dark:border-[#2C3444] bg-[#FAF9F6] dark:bg-[#0E1116] text-xs"
            >
              <option value="paisagem">Paisagem</option>
              <option value="retrato">Retrato</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#59606E] dark:text-[#96A0B2]">Margem</span>
              <span className="font-mono-tabular font-medium">{config.papel.margemMm} mm</span>
            </div>
            <input
              type="range"
              min={5}
              max={25}
              step={1}
              value={config.papel.margemMm}
              onChange={(e) => updatePaper({ margemMm: Number(e.target.value) }, 'pf_margem')}
              className="studio-slider"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#59606E] dark:text-[#96A0B2]">Sobreposição</span>
              <span className="font-mono-tabular font-medium">
                {config.papel.sobreposicaoMm} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={30}
              step={1}
              value={config.papel.sobreposicaoMm}
              onChange={(e) =>
                updatePaper({ sobreposicaoMm: Number(e.target.value) }, 'pf_overlap')
              }
              className="studio-slider"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-[11px] text-[#2A2F3A] dark:text-[#D5DBE7]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.papel.marcasCorte}
              onChange={(e) => updatePaper({ marcasCorte: e.target.checked })}
              className="accent-[#B8862D] dark:accent-[#D4A14A]"
            />
            Marcas de corte
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={config.papel.identificacaoFolha}
              onChange={(e) => updatePaper({ identificacaoFolha: e.target.checked })}
              className="accent-[#B8862D] dark:accent-[#D4A14A]"
            />
            ID da folha
          </label>
        </div>

        {/* Resumo visual das folhas */}
        <div className="rounded-md border border-[#E0DDD4] dark:border-[#232936] bg-[#F3F2EE]/80 dark:bg-[#10141C] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              {formatCm(layout.mapWCm)} × {formatCm(layout.mapHCm)} cm
            </span>
            <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-semibold">
              {layout.cols}×{layout.rows} = {layout.sheets.length}{' '}
              {layout.sheets.length === 1 ? 'folha' : 'folhas'}
            </span>
          </div>
          <div
            className="grid gap-1"
            style={{
              gridTemplateColumns: `repeat(${Math.min(8, layout.cols)}, minmax(0, 1fr))`,
            }}
          >
            {layout.sheets.slice(0, 32).map((sh) => (
              <div
                key={sh.label}
                className="aspect-[1.35/1] rounded border border-[#B8862D]/50 dark:border-[#D4A14A]/45 bg-[#FAF9F6] dark:bg-[#181D27] flex items-center justify-center text-[9px] font-mono-tabular text-[#59606E] dark:text-[#96A0B2]"
              >
                {sh.label}
              </div>
            ))}
          </div>
          {layout.sheets.length > 32 && (
            <p className="text-[10px] text-[#59606E] dark:text-[#8D96A8]">
              Mostrando primeiras 32 de {layout.sheets.length} folhas.
            </p>
          )}
        </div>
      </section>

      {/* Tampas e exportação PDF */}
      <section className="p-5 space-y-4">
        <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
          Tampas e exportar em PDF
        </h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="print-bleed-mm" className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]">
              Folga nas bordas das tampas
            </label>
            <span className="font-mono-tabular font-medium text-[#9F7222] dark:text-[#D4A14A]">
              {config.folgaTampaMm.toFixed(1).replace('.', ',')} mm
            </span>
          </div>
          <input
            id="print-bleed-mm"
            type="range"
            min={0}
            max={6}
            step={0.5}
            value={config.folgaTampaMm}
            onChange={(e) =>
              updateConfig({ folgaTampaMm: Number(e.target.value) }, true, 'pf_bleed')
            }
            className="studio-slider"
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
            Estilo das tampas
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['preto', 'Preto sólido'],
                ['textura', 'Textura'],
                ['economizar', 'Só contorno'],
              ] as Array<[PrintCoverFillStyle, string]>
            ).map(([id, label]) => {
              const active = config.estiloTampa === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateConfig({ estiloTampa: id }, true)}
                  className={`py-2 px-1.5 rounded-md border text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {config.estiloTampa === 'economizar' && (
            <p className="text-[10px] text-[#59606E] dark:text-[#8D96A8]">
              Imprime apenas contornos de corte e números pequenos — ideal para recortar em cartolina preta.
            </p>
          )}
        </div>

        {/* Camadas incluídas no PDF do mapa */}
        <div className="space-y-1.5 text-[11px] text-[#2A2F3A] dark:text-[#D5DBE7]">
          <span className="font-medium block">Incluir no PDF do mapa:</span>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={exportIncludeGrid}
                onChange={(e) => onToggleExportInclude('grade', e.target.checked)}
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
              Grade tática
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={exportIncludePois}
                onChange={(e) => onToggleExportInclude('pois', e.target.checked)}
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
              POIs públicos
            </label>
            {hasTranslation && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportIncludeTranslation}
                  onChange={(e) => onToggleExportInclude('traducao', e.target.checked)}
                  className="accent-[#B8862D] dark:accent-[#D4A14A]"
                />
                Tradução
              </label>
            )}
            {hasColorize && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportIncludeColorize}
                  onChange={(e) => onToggleExportInclude('colorizacao', e.target.checked)}
                  className="accent-[#B8862D] dark:accent-[#D4A14A]"
                />
                Colorização
              </label>
            )}
          </div>
        </div>

        {/* Botões de exportação PDF */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={isExportingPdf || areas.length === 0}
            onClick={() => onExportPdf('todos')}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-45 transition-colors"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            Exportar os 3 PDFs (Mapa + Tampas + Mestre)
          </button>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => onExportPdf('mapa')}
              className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-md border border-[#D4D0C5] dark:border-[#2C3444] text-[11px] font-semibold text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
            >
              <FileText className="w-3 h-3" aria-hidden="true" />
              Mapa
            </button>
            <button
              type="button"
              disabled={isExportingPdf || areas.length === 0}
              onClick={() => onExportPdf('tampas')}
              className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-md border border-[#D4D0C5] dark:border-[#2C3444] text-[11px] font-semibold text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
            >
              <FileText className="w-3 h-3" aria-hidden="true" />
              Tampas
            </button>
            <button
              type="button"
              disabled={isExportingPdf || areas.length === 0}
              onClick={() => onExportPdf('mestre')}
              className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-md border border-amber-400/70 dark:border-amber-800/70 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40"
            >
              <FileText className="w-3 h-3" aria-hidden="true" />
              Mestre
            </button>
          </div>
          <p className="text-[10px] text-[#59606E] dark:text-[#8D96A8] leading-snug">
            Todos os PDFs incluem uma régua de 5 cm para conferir a escala real ao imprimir em 100%.
          </p>
        </div>
      </section>
    </div>
  );
};
