import React from 'react';
import {
  Eraser,
  Eye,
  EyeOff,
  Paintbrush,
  Square,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import { FOG_COLOR_PRESETS } from '../image/fogRenderer';
import type { FogSettings, FogToolMode } from '../types/app';

interface PlayersPanelProps {
  fog: FogSettings;
  tool: FogToolMode;
  brushRadius: number;
  dmPoisCount: number;
  onChangeFog: (next: FogSettings, recordHistory?: boolean) => void;
  onSetTool: (tool: FogToolMode) => void;
  onSetBrushRadius: (radius: number) => void;
  onCoverWholeMap: () => void;
  onUndoLastShape: () => void;
  onClearAllFog: () => void;
}

const FOG_TOOLS: Array<{
  id: FogToolMode;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'rect-ocultar', label: 'Retâng. ocultar', desc: 'Cobre uma sala inteira', icon: Square },
  { id: 'rect-revelar', label: 'Retâng. revelar', desc: 'Abre uma sala descoberta', icon: Eraser },
  { id: 'pincel-ocultar', label: 'Pincel ocultar', desc: 'Pinta névoa livremente', icon: Paintbrush },
  { id: 'pincel-revelar', label: 'Pincel revelar', desc: 'Apaga névoa livremente', icon: Eraser },
];

export const PlayersPanel: React.FC<PlayersPanelProps> = ({
  fog,
  tool,
  brushRadius,
  dmPoisCount,
  onChangeFog,
  onSetTool,
  onSetBrushRadius,
  onCoverWholeMap,
  onUndoLastShape,
  onClearAllFog,
}) => {
  const isBrushTool = tool === 'pincel-ocultar' || tool === 'pincel-revelar';

  return (
    <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
      {/* Cabeçalho e alternância principal */}
      <section className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Versão dos jogadores
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
              Oculte salas secretas com névoa de guerra não destrutiva e esconda marcadores exclusivos do mestre.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={fog.ativa}
            aria-label="Ativar camada de névoa de guerra"
            onClick={() => {
              const nextActive = !fog.ativa;
              if (!nextActive && tool !== 'off') onSetTool('off');
              onChangeFog({ ...fog, ativa: nextActive }, true);
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-[#D4A14A] ${
              fog.ativa
                ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#131720] transition-transform ${
                fog.ativa ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Alternância Mestre vs Jogadores */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
            Pré-visualização
          </span>
          <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
            <button
              type="button"
              aria-pressed={fog.modoVisualizacao === 'mestre'}
              onClick={() =>
                onChangeFog({ ...fog, modoVisualizacao: 'mestre' }, false)
              }
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold transition-colors ${
                fog.modoVisualizacao === 'mestre'
                  ? 'bg-[#FAF9F6] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4] shadow-sm'
                  : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              Visão Mestre
            </button>
            <button
              type="button"
              aria-pressed={fog.modoVisualizacao === 'jogadores'}
              onClick={() =>
                onChangeFog({ ...fog, ativa: true, modoVisualizacao: 'jogadores' }, false)
              }
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded text-xs font-semibold transition-colors ${
                fog.modoVisualizacao === 'jogadores'
                  ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] shadow-sm'
                  : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              Jogadores
            </button>
          </div>
          <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
            {fog.modoVisualizacao === 'mestre'
              ? 'Na visão do mestre a névoa fica semitransparente para você editar com facilidade.'
              : 'Na visão dos jogadores a névoa fica 100% opaca.'}
          </p>
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none pt-1">
          <span>
            Ocultar POIs &ldquo;Somente mestre&rdquo; na versão jogadores
            {dmPoisCount > 0 ? ` (${dmPoisCount})` : ''}
          </span>
          <input
            type="checkbox"
            checked={fog.ocultarPoisMestre}
            onChange={(e) =>
              onChangeFog({ ...fog, ocultarPoisMestre: e.target.checked }, true)
            }
            className="accent-[#B8862D] dark:accent-[#D4A14A]"
          />
        </label>
      </section>

      {/* Ferramentas de máscara */}
      <section className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Ferramentas de névoa
          </h3>
          {tool !== 'off' && (
            <button
              type="button"
              onClick={() => onSetTool('off')}
              className="text-[11px] font-medium text-[#9F7222] dark:text-[#D4A14A] hover:underline"
            >
              Mover mapa
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {FOG_TOOLS.map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (!fog.ativa) onChangeFog({ ...fog, ativa: true }, false);
                  onSetTool(active ? 'off' : item.id);
                }}
                className={`p-2.5 rounded-md border text-left transition-colors ${
                  active
                    ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#1C1F26] dark:text-[#ECEFF4]'
                    : 'border-[#DCD9D0] dark:border-[#232936] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {item.label}
                </span>
                <span className="text-[10px] opacity-75 block mt-0.5 leading-tight">
                  {item.desc}
                </span>
              </button>
            );
          })}
        </div>

        {isBrushTool && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="fog-brush-radius"
                className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
              >
                Raio do pincel
              </label>
              <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                {brushRadius} px
              </span>
            </div>
            <input
              id="fog-brush-radius"
              type="range"
              min={16}
              max={240}
              step={4}
              value={brushRadius}
              onChange={(e) => onSetBrushRadius(Number(e.target.value))}
              className="studio-slider"
            />
          </div>
        )}

        {/* Ações rápidas */}
        <div className="space-y-2 pt-2 border-t border-[#E8E5DD] dark:border-[#1E2430]">
          <button
            type="button"
            onClick={onCoverWholeMap}
            className="w-full px-3 py-2 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#222938] dark:hover:bg-[#2D3649] text-[#FAF9F6] dark:text-[#ECEFF4] transition-colors"
          >
            Cobrir mapa inteiro (revelar aos poucos)
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={fog.formas.length === 0}
              onClick={onUndoLastShape}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#D4D0C5] dark:border-[#2C3444] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Desfazer
            </button>
            <button
              type="button"
              disabled={fog.formas.length === 0}
              onClick={onClearAllFog}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-red-300 dark:border-red-900/70 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Limpar ({fog.formas.length})
            </button>
          </div>
        </div>
      </section>

      {/* Aparência da névoa */}
      <section className="p-5 space-y-4">
        <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
          Aparência da névoa
        </h3>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="fog-dm-opacity"
              className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
            >
              Opacidade na visão do mestre
            </label>
            <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
              {fog.opacidadeMestre}%
            </span>
          </div>
          <input
            id="fog-dm-opacity"
            type="range"
            min={20}
            max={85}
            step={1}
            value={fog.opacidadeMestre}
            onChange={(e) =>
              onChangeFog({ ...fog, opacidadeMestre: Number(e.target.value) }, false)
            }
            className="studio-slider"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]">
              Cor da névoa
            </span>
            <span className="font-mono text-[11px] uppercase text-[#59606E] dark:text-[#8D96A8]">
              {fog.cor}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {FOG_COLOR_PRESETS.map((preset) => {
              const selected = fog.cor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.label}
                  aria-label={`Cor ${preset.label}`}
                  aria-pressed={selected}
                  onClick={() => onChangeFog({ ...fog, cor: preset.hex }, true)}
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
              title="Cor personalizada"
              className="w-7 h-7 rounded-md border border-[#D4D0C5] dark:border-[#2C3444] overflow-hidden cursor-pointer flex items-center justify-center"
            >
              <input
                type="color"
                value={fog.cor}
                onChange={(e) => onChangeFog({ ...fog, cor: e.target.value }, true)}
                aria-label="Cor personalizada da névoa"
                className="w-9 h-9 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
