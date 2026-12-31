import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Grid,
  Move,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_GRID_SETTINGS,
  GRID_COLOR_PRESETS,
  suggestCellSize,
} from '../image/gridRenderer';
import type { GridLineStyle, GridSettings, GridType } from '../types/app';

interface GridPanelProps {
  grid: GridSettings;
  mapWidth: number;
  mapHeight: number;
  alignMode: boolean;
  onChange: (next: GridSettings) => void;
  onToggleAlignMode: (enabled: boolean) => void;
}

const GRID_TYPES: Array<{ id: GridType; label: string; desc: string }> = [
  { id: 'quadrado', label: 'Quadrados', desc: 'Dungeons e combate' },
  { id: 'hex-plano', label: 'Hex plano', desc: 'Topo horizontal' },
  { id: 'hex-pontudo', label: 'Hex pontudo', desc: 'Topo em vértice' },
];

const LINE_STYLES: Array<{ id: GridLineStyle; label: string }> = [
  { id: 'solida', label: 'Sólida' },
  { id: 'tracejada', label: 'Tracejada' },
  { id: 'pontilhada', label: 'Pontilhada' },
];

export const GridPanel: React.FC<GridPanelProps> = ({
  grid,
  mapWidth,
  mapHeight,
  alignMode,
  onChange,
  onToggleAlignMode,
}) => {
  const [colsDraft, setColsDraft] = useState(() =>
    String(Math.max(1, Math.round(mapWidth / Math.max(10, grid.tamanhoCelula))))
  );
  const [nudgeStep, setNudgeStep] = useState<1 | 5 | 20>(1);

  const update = <K extends keyof GridSettings>(key: K, value: GridSettings[K]) => {
    onChange({ ...grid, [key]: value });
  };

  const handleApplyColumns = () => {
    const cols = parseFloat(colsDraft.replace(',', '.'));
    if (!Number.isFinite(cols) || cols < 1 || cols > 200) return;

    let newSize: number;
    if (grid.tipo === 'quadrado' || grid.tipo === 'hex-pontudo') {
      newSize = mapWidth / cols;
    } else {
      // Para hex-plano, o passo horizontal por coluna é 1.5 * R = (1.5 / sqrt(3)) * d
      newSize = (mapWidth / cols) * (Math.sqrt(3) / 1.5);
    }
    const clamped = Math.max(12, Math.min(400, Math.round(newSize * 10) / 10));
    onChange({ ...grid, ativa: true, tamanhoCelula: clamped });
  };

  const handleResetAll = () => {
    onToggleAlignMode(false);
    onChange({
      ...DEFAULT_GRID_SETTINGS,
      ativa: grid.ativa,
      tamanhoCelula: suggestCellSize(mapWidth, mapHeight),
    });
  };

  const handleResetAlignment = () => {
    onChange({ ...grid, offsetX: 0, offsetY: 0, rotacao: 0 });
  };

  const nudge = (dx: number, dy: number) => {
    onChange({
      ...grid,
      ativa: true,
      offsetX: Math.round(grid.offsetX + dx * nudgeStep),
      offsetY: Math.round(grid.offsetY + dy * nudgeStep),
    });
  };

  const approxCols =
    grid.tipo === 'hex-plano'
      ? mapWidth / ((grid.tamanhoCelula * 1.5) / Math.sqrt(3))
      : mapWidth / grid.tamanhoCelula;
  const approxRows =
    grid.tipo === 'hex-pontudo'
      ? mapHeight / ((grid.tamanhoCelula * 1.5) / Math.sqrt(3))
      : mapHeight / grid.tamanhoCelula;

  return (
    <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
      {/* Cabeçalho e ativação */}
      <section className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <Grid className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Grade tática
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
              Camada vetorial não destrutiva sobre o mapa. A imagem original permanece intacta.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={grid.ativa}
            aria-label="Ativar ou ocultar grade tática"
            onClick={() => {
              const nextActive = !grid.ativa;
              if (!nextActive && alignMode) onToggleAlignMode(false);
              update('ativa', nextActive);
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-[#D4A14A] ${
              grid.ativa
                ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#131720] transition-transform ${
                grid.ativa ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Formato da grade */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
            Formato
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {GRID_TYPES.map((item) => {
              const active = grid.tipo === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...grid, ativa: true, tipo: item.id })}
                  className={`px-2 py-2.5 rounded-md border text-center transition-colors ${
                    active
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                  }`}
                >
                  <span className="text-xs font-semibold block leading-tight">
                    {item.label}
                  </span>
                  <span className="text-[10px] opacity-75 block mt-0.5 leading-tight">
                    {item.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-[11px] font-mono-tabular text-[#59606E] dark:text-[#8D96A8]">
          Cobertura aproximada: {approxCols.toFixed(1).replace('.', ',')} ×{' '}
          {approxRows.toFixed(1).replace('.', ',')} células
        </p>
      </section>

      {/* Dimensão e aparência */}
      <section className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Dimensão e aparência
          </h3>
          <button
            type="button"
            onClick={handleResetAll}
            className="text-[11px] font-medium text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Padrão
          </button>
        </div>

        {/* Tamanho da célula */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="grid-cell-size"
              className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
            >
              Tamanho da célula
            </label>
            <span className="font-mono-tabular text-xs text-[#9F7222] dark:text-[#D4A14A] font-medium">
              {grid.tamanhoCelula.toFixed(grid.tamanhoCelula % 1 === 0 ? 0 : 1).replace('.', ',')} px
            </span>
          </div>
          <input
            id="grid-cell-size"
            type="range"
            min={16}
            max={360}
            step={1}
            value={Math.min(360, Math.max(16, Math.round(grid.tamanhoCelula)))}
            onChange={(e) =>
              onChange({ ...grid, ativa: true, tamanhoCelula: Number(e.target.value) })
            }
            className="studio-slider"
          />
          {/* Ajuste rápido por número de colunas */}
          <div className="flex items-center gap-2 pt-1">
            <label
              htmlFor="grid-cols-count"
              className="text-[11px] text-[#59606E] dark:text-[#8D96A8] shrink-0"
            >
              Ajustar por colunas:
            </label>
            <input
              id="grid-cols-count"
              type="number"
              min={1}
              max={200}
              step={1}
              value={colsDraft}
              onChange={(e) => setColsDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyColumns();
              }}
              className="w-16 px-2 py-1 rounded text-xs font-mono-tabular bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
            />
            <button
              type="button"
              onClick={handleApplyColumns}
              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#222938] dark:hover:bg-[#2D3649] text-[#FAF9F6] dark:text-[#ECEFF4] transition-colors"
            >
              Aplicar
            </button>
          </div>
        </div>

        {/* Opacidade */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="grid-opacity"
              className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
            >
              Opacidade
            </label>
            <span className="font-mono-tabular text-xs text-[#9F7222] dark:text-[#D4A14A] font-medium">
              {grid.opacidade}%
            </span>
          </div>
          <input
            id="grid-opacity"
            type="range"
            min={5}
            max={100}
            step={1}
            value={grid.opacidade}
            onChange={(e) =>
              onChange({ ...grid, ativa: true, opacidade: Number(e.target.value) })
            }
            className="studio-slider"
          />
        </div>

        {/* Espessura da linha */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="grid-stroke"
              className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
            >
              Espessura do traço
            </label>
            <span className="font-mono-tabular text-xs text-[#9F7222] dark:text-[#D4A14A] font-medium">
              {grid.espessuraLinha.toFixed(1).replace('.', ',')} px
            </span>
          </div>
          <input
            id="grid-stroke"
            type="range"
            min={0.5}
            max={8}
            step={0.5}
            value={grid.espessuraLinha}
            onChange={(e) =>
              onChange({ ...grid, ativa: true, espessuraLinha: Number(e.target.value) })
            }
            className="studio-slider"
          />
        </div>

        {/* Cor da grade */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7]">
              Cor da linha
            </span>
            <span className="font-mono text-[11px] uppercase text-[#59606E] dark:text-[#8D96A8]">
              {grid.cor}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {GRID_COLOR_PRESETS.map((preset) => {
              const selected = grid.cor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  aria-label={`Cor ${preset.label}`}
                  aria-pressed={selected}
                  onClick={() => onChange({ ...grid, ativa: true, cor: preset.hex })}
                  className={`w-7 h-7 rounded-md border transition-transform ${
                    selected
                      ? 'border-[#B8862D] dark:border-[#D4A14A] ring-2 ring-[#B8862D]/40 dark:ring-[#D4A14A]/40 scale-105'
                      : 'border-black/20 dark:border-white/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                />
              );
            })}
            <label
              title="Escolher outra cor"
              className="w-7 h-7 rounded-md border border-[#D4D0C5] dark:border-[#2C3444] overflow-hidden cursor-pointer flex items-center justify-center bg-[#F3F2EE] dark:bg-[#0E1116]"
            >
              <input
                type="color"
                value={grid.cor}
                onChange={(e) => onChange({ ...grid, ativa: true, cor: e.target.value })}
                aria-label="Cor personalizada da grade"
                className="w-9 h-9 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>

        {/* Estilo do traço */}
        <div className="space-y-2">
          <span className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
            Estilo da linha
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {LINE_STYLES.map((st) => {
              const active = grid.estiloLinha === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...grid, ativa: true, estiloLinha: st.id })}
                  className={`py-1.5 rounded-md text-xs font-medium border transition-colors ${
                    active
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15 text-[#1C1F26] dark:text-[#ECEFF4]'
                      : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Opções extras: coordenadas e subdivisões */}
        <div className="pt-2 border-t border-[#E8E5DD] dark:border-[#1E2430] space-y-2.5">
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-xs text-[#2A2F3A] dark:text-[#D5DBE7]">
              Mostrar coordenadas ({grid.tipo === 'quadrado' ? 'A1, B2…' : '0101, 0102…'})
            </span>
            <input
              type="checkbox"
              checked={grid.coordenadas}
              onChange={(e) =>
                onChange({ ...grid, ativa: true, coordenadas: e.target.checked })
              }
              className="accent-[#B8862D] dark:accent-[#D4A14A]"
            />
          </label>
          {grid.tipo === 'quadrado' && (
            <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
              <span className="text-xs text-[#2A2F3A] dark:text-[#D5DBE7]">
                Subdivisão interna (meio-quadrado)
              </span>
              <input
                type="checkbox"
                checked={grid.subdivisoes}
                onChange={(e) =>
                  onChange({ ...grid, ativa: true, subdivisoes: e.target.checked })
                }
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
            </label>
          )}
        </div>
      </section>

      {/* Alinhamento sobre o mapa */}
      <section className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Alinhamento sobre o mapa
          </h3>
          {(grid.offsetX !== 0 || grid.offsetY !== 0 || grid.rotacao !== 0) && (
            <button
              type="button"
              onClick={handleResetAlignment}
              className="text-[11px] font-medium text-[#9F7222] dark:text-[#D4A14A] hover:underline"
            >
              Centralizar
            </button>
          )}
        </div>

        <button
          type="button"
          aria-pressed={alignMode}
          onClick={() => {
            if (!grid.ativa) update('ativa', true);
            onToggleAlignMode(!alignMode);
          }}
          className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-md text-xs font-semibold border transition-colors ${
            alignMode
              ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
              : 'border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]'
          }`}
        >
          <Move className="w-3.5 h-3.5" aria-hidden="true" />
          {alignMode ? 'Concluir alinhamento (arrastando grade)' : 'Arrastar grade para alinhar'}
        </button>

        {/* Offset X e Y */}
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="grid-offset-x"
                className="text-[#2A2F3A] dark:text-[#D5DBE7] font-medium"
              >
                Deslocamento X
              </label>
              <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A]">
                {grid.offsetX > 0 ? `+${grid.offsetX}` : grid.offsetX} px
              </span>
            </div>
            <input
              id="grid-offset-x"
              type="range"
              min={-Math.round(grid.tamanhoCelula * 2)}
              max={Math.round(grid.tamanhoCelula * 2)}
              step={1}
              value={grid.offsetX}
              onChange={(e) =>
                onChange({ ...grid, ativa: true, offsetX: Number(e.target.value) })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="grid-offset-y"
                className="text-[#2A2F3A] dark:text-[#D5DBE7] font-medium"
              >
                Deslocamento Y
              </label>
              <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A]">
                {grid.offsetY > 0 ? `+${grid.offsetY}` : grid.offsetY} px
              </span>
            </div>
            <input
              id="grid-offset-y"
              type="range"
              min={-Math.round(grid.tamanhoCelula * 2)}
              max={Math.round(grid.tamanhoCelula * 2)}
              step={1}
              value={grid.offsetY}
              onChange={(e) =>
                onChange({ ...grid, ativa: true, offsetY: Number(e.target.value) })
              }
              className="studio-slider"
            />
          </div>
        </div>

        {/* Ajuste fino em passos */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            {([1, 5, 20] as const).map((step) => (
              <button
                key={step}
                type="button"
                aria-pressed={nudgeStep === step}
                onClick={() => setNudgeStep(step)}
                className={`px-2 py-1 rounded text-[11px] font-mono-tabular border ${
                  nudgeStep === step
                    ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#8F651A] dark:text-[#E2B45E] font-semibold'
                    : 'border-[#DCD9D0] dark:border-[#262C38] text-[#59606E] dark:text-[#8D96A8]'
                }`}
              >
                {step}px
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => nudge(-1, 0)}
              title="Mover grade para esquerda"
              aria-label="Mover grade para esquerda"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-[#D4D0C5] dark:border-[#262C38] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => nudge(0, -1)}
              title="Mover grade para cima"
              aria-label="Mover grade para cima"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-[#D4D0C5] dark:border-[#262C38] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
            >
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => nudge(0, 1)}
              title="Mover grade para baixo"
              aria-label="Mover grade para baixo"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-[#D4D0C5] dark:border-[#262C38] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
            >
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => nudge(1, 0)}
              title="Mover grade para direita"
              aria-label="Mover grade para direita"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-[#D4D0C5] dark:border-[#262C38] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Rotação fina para mapas escaneados */}
        <div className="space-y-1 pt-1">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="grid-rotation"
              className="text-[#2A2F3A] dark:text-[#D5DBE7] font-medium"
            >
              Rotação fina
            </label>
            <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A]">
              {grid.rotacao.toFixed(2).replace('.', ',')}°
            </span>
          </div>
          <input
            id="grid-rotation"
            type="range"
            min={-15}
            max={15}
            step={0.25}
            value={grid.rotacao}
            onChange={(e) =>
              onChange({ ...grid, ativa: true, rotacao: Number(e.target.value) })
            }
            className="studio-slider"
          />
          <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
            Útil para alinhar a grade com mapas escaneados levemente inclinados.
          </p>
        </div>
      </section>
    </div>
  );
};
