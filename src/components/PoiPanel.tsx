import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, MapPin, Plus, Trash2 } from 'lucide-react';
import {
  POI_COLOR_PRESETS,
  POI_ICONS,
  getPoiIconMeta,
} from '../image/poiRenderer';
import type { PoiIconId, PoiMarker, SavedPoiState } from '../types/app';

interface PoiPanelProps {
  poiState: SavedPoiState;
  selectedId: string | null;
  placementIcon: PoiIconId | null;
  onSelectPoi: (id: string | null) => void;
  onSetPlacementIcon: (icon: PoiIconId | null) => void;
  onUpdateState: (next: SavedPoiState) => void;
  onUpdateMarker: (id: string, patch: Partial<PoiMarker>) => void;
  onDeleteMarker: (id: string) => void;
  onAddAtCenter: (icon: PoiIconId) => void;
}

const PoiSvgIcon: React.FC<{ iconId: PoiIconId; className?: string }> = ({
  iconId,
  className = 'w-4 h-4',
}) => {
  const meta = getPoiIconMeta(iconId);
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {meta.paths.map((seg, idx) =>
        seg.fill ? (
          <path key={idx} d={seg.d} fill="currentColor" stroke="none" />
        ) : (
          <path key={idx} d={seg.d} strokeWidth={seg.strokeWidth ?? 1.8} />
        )
      )}
    </svg>
  );
};

export const PoiPanel: React.FC<PoiPanelProps> = ({
  poiState,
  selectedId,
  placementIcon,
  onSelectPoi,
  onSetPlacementIcon,
  onUpdateState,
  onUpdateMarker,
  onDeleteMarker,
  onAddAtCenter,
}) => {
  const [filterIcon, setFilterIcon] = useState<'todos' | PoiIconId>('todos');

  const selectedMarker = useMemo(
    () => poiState.itens.find((m) => m.id === selectedId) ?? null,
    [poiState.itens, selectedId]
  );

  const filteredMarkers = useMemo(() => {
    if (filterIcon === 'todos') return poiState.itens;
    return poiState.itens.filter((m) => m.icone === filterIcon);
  }, [poiState.itens, filterIcon]);

  const dmOnlyCount = poiState.itens.filter((m) => m.somenteMestre).length;

  return (
    <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
      {/* Cabeçalho e visibilidade */}
      <section className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Pontos de interesse
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
              Adicione marcadores interativos de tavernas, armadilhas, tesouros e calabouços sem alterar o mapa original.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={poiState.exibirMarcadores}
            aria-label="Mostrar ou ocultar marcadores"
            onClick={() =>
              onUpdateState({
                ...poiState,
                exibirMarcadores: !poiState.exibirMarcadores,
              })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-[#D4A14A] ${
              poiState.exibirMarcadores
                ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#131720] transition-transform ${
                poiState.exibirMarcadores ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Botão rápido para esconder marcadores somente do mestre */}
        <label className="flex items-center justify-between gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none pt-1">
          <span className="flex items-center gap-1.5">
            {poiState.ocultarSomenteMestre ? (
              <EyeOff className="w-3.5 h-3.5 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#59606E] dark:text-[#8D96A8]" aria-hidden="true" />
            )}
            <span>
              Ocultar segredos do mestre
              {dmOnlyCount > 0 ? ` (${dmOnlyCount})` : ''}
            </span>
          </span>
          <input
            type="checkbox"
            checked={poiState.ocultarSomenteMestre}
            onChange={(e) =>
              onUpdateState({
                ...poiState,
                ocultarSomenteMestre: e.target.checked,
              })
            }
            className="accent-[#B8862D] dark:accent-[#D4A14A]"
          />
        </label>
      </section>

      {/* Escolher ícone e posicionar no mapa */}
      <section className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Adicionar marcador
          </h3>
          {placementIcon && (
            <button
              type="button"
              onClick={() => onSetPlacementIcon(null)}
              className="text-[11px] font-medium text-[#9F7222] dark:text-[#D4A14A] hover:underline"
            >
              Cancelar clique
            </button>
          )}
        </div>

        <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
          {placementIcon
            ? `Clique no mapa para posicionar "${getPoiIconMeta(placementIcon).nome}".`
            : 'Escolha um ícone abaixo e clique em qualquer lugar do mapa.'}
        </p>

        <div className="grid grid-cols-4 gap-1.5">
          {POI_ICONS.map((icon) => {
            const active = placementIcon === icon.id;
            return (
              <button
                key={icon.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSetPlacementIcon(active ? null : icon.id)}
                className={`p-2 rounded-md border flex flex-col items-center gap-1 text-center transition-colors ${
                  active
                    ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#1C1F26] dark:text-[#ECEFF4]'
                    : 'border-[#DCD9D0] dark:border-[#232936] text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#FAF9F6] shadow-sm"
                  style={{ backgroundColor: icon.corPadrao }}
                >
                  <PoiSvgIcon iconId={icon.id} className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-medium leading-tight truncate w-full">
                  {icon.nome}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onAddAtCenter(placementIcon ?? 'taverna')}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Inserir {getPoiIconMeta(placementIcon ?? 'taverna').nome} no centro
        </button>
      </section>

      {/* Editor do marcador selecionado */}
      {selectedMarker && (
        <section className="p-5 space-y-4 bg-[#F3F2EE]/55 dark:bg-[#10141C]/65">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              Editar marcador selecionado
            </h3>
            <button
              type="button"
              onClick={() => onDeleteMarker(selectedMarker.id)}
              title="Excluir marcador"
              aria-label="Excluir marcador"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400 hover:underline"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              Remover
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="poi-title"
              className="text-xs font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block"
            >
              Título
            </label>
            <input
              id="poi-title"
              type="text"
              value={selectedMarker.titulo}
              onChange={(e) =>
                onUpdateMarker(selectedMarker.id, { titulo: e.target.value })
              }
              placeholder="Ex.: Taverna do Javali Caolho"
              className="w-full px-3 py-1.5 rounded-md text-xs bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="poi-note"
              className="text-xs font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block"
            >
              Anotações (exibidas ao clicar/passar o mouse)
            </label>
            <textarea
              id="poi-note"
              rows={2}
              value={selectedMarker.nota}
              onChange={(e) =>
                onUpdateMarker(selectedMarker.id, { nota: e.target.value })
              }
              placeholder="Ex.: Armadilha de dardos (CD 14) ou baú com 150 po"
              className="w-full px-3 py-1.5 rounded-md text-xs bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A] resize-y"
            />
          </div>

          {/* Trocar ícone */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
              Ícone
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {POI_ICONS.map((icon) => {
                const active = selectedMarker.icone === icon.id;
                return (
                  <button
                    key={icon.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onUpdateMarker(selectedMarker.id, {
                        icone: icon.id,
                        cor: icon.corPadrao,
                      })
                    }
                    className={`py-1.5 px-1 rounded border flex flex-col items-center gap-0.5 text-[10px] transition-colors ${
                      active
                        ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#1C1F26] dark:text-[#ECEFF4] font-semibold'
                        : 'border-[#DCD9D0] dark:border-[#232936] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#FAF9F6] dark:hover:bg-[#191E29]'
                    }`}
                  >
                    <PoiSvgIcon iconId={icon.id} className="w-3.5 h-3.5" />
                    <span className="truncate w-full text-center">{icon.nome}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cor */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]">Cor</span>
              <span className="font-mono text-[11px] uppercase text-[#59606E] dark:text-[#8D96A8]">
                {selectedMarker.cor}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {POI_COLOR_PRESETS.map((preset) => {
                const active =
                  selectedMarker.cor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    aria-pressed={active}
                    onClick={() =>
                      onUpdateMarker(selectedMarker.id, { cor: preset.hex })
                    }
                    className={`w-6 h-6 rounded-full border transition-transform ${
                      active
                        ? 'border-[#1C1F26] dark:border-[#ECEFF4] ring-2 ring-[#B8862D]/50 dark:ring-[#D4A14A]/50 scale-110'
                        : 'border-black/20 dark:border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  />
                );
              })}
              <label
                title="Escolher cor personalizada"
                className="w-6 h-6 rounded-full border border-[#D4D0C5] dark:border-[#2C3444] overflow-hidden cursor-pointer flex items-center justify-center"
              >
                <input
                  type="color"
                  value={selectedMarker.cor}
                  onChange={(e) =>
                    onUpdateMarker(selectedMarker.id, { cor: e.target.value })
                  }
                  aria-label="Cor personalizada do marcador"
                  className="w-8 h-8 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </div>

          {/* Tamanho */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="poi-size"
                className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7]"
              >
                Tamanho
              </label>
              <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                {selectedMarker.tamanho} px
              </span>
            </div>
            <input
              id="poi-size"
              type="range"
              min={20}
              max={120}
              step={2}
              value={selectedMarker.tamanho}
              onChange={(e) =>
                onUpdateMarker(selectedMarker.id, { tamanho: Number(e.target.value) })
              }
              className="studio-slider"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
              <span>Mostrar título abaixo do ícone</span>
              <input
                type="checkbox"
                checked={selectedMarker.exibirRotulo}
                onChange={(e) =>
                  onUpdateMarker(selectedMarker.id, {
                    exibirRotulo: e.target.checked,
                  })
                }
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-[#2A2F3A] dark:text-[#D5DBE7] cursor-pointer select-none">
              <span>Somente mestre (segredo / armadilha)</span>
              <input
                type="checkbox"
                checked={selectedMarker.somenteMestre}
                onChange={(e) =>
                  onUpdateMarker(selectedMarker.id, {
                    somenteMestre: e.target.checked,
                  })
                }
                className="accent-[#B8862D] dark:accent-[#D4A14A]"
              />
            </label>
          </div>

          <p className="text-[11px] font-mono-tabular text-[#59606E] dark:text-[#8D96A8]">
            Posição: X {Math.round(selectedMarker.x)} px · Y {Math.round(selectedMarker.y)} px
            {' · '}Arraste o ícone no mapa para reposicionar.
          </p>
        </section>
      )}

      {/* Lista de marcadores */}
      <section className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
            Marcadores no mapa ({poiState.itens.length})
          </h3>
          {poiState.itens.length > 0 && (
            <select
              value={filterIcon}
              onChange={(e) => setFilterIcon(e.target.value as 'todos' | PoiIconId)}
              aria-label="Filtrar marcadores por tipo"
              className="px-2 py-1 rounded text-[11px] bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
            >
              <option value="todos">Todos</option>
              {POI_ICONS.map((ic) => (
                <option key={ic.id} value={ic.id}>
                  {ic.nome}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredMarkers.length === 0 ? (
          <p className="text-xs text-[#59606E] dark:text-[#8D96A8] py-4 text-center">
            {poiState.itens.length === 0
              ? 'Nenhum ponto de interesse adicionado ainda.'
              : 'Nenhum marcador deste tipo.'}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {filteredMarkers.map((marker) => {
              const isSelected = marker.id === selectedId;
              const meta = getPoiIconMeta(marker.icone);
              const hiddenByFilter =
                poiState.ocultarSomenteMestre && marker.somenteMestre;
              return (
                <li key={marker.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSetPlacementIcon(null);
                      onSelectPoi(marker.id);
                    }}
                    className={`w-full px-2.5 py-2 rounded-md border flex items-center gap-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/10 dark:bg-[#D4A14A]/15'
                        : 'border-[#E4E1D9] dark:border-[#202633] hover:bg-[#F3F2EE] dark:hover:bg-[#191E29]'
                    } ${hiddenByFilter ? 'opacity-55' : ''}`}
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[#FAF9F6] shrink-0"
                      style={{ backgroundColor: marker.cor }}
                    >
                      <PoiSvgIcon iconId={marker.icone} className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-semibold text-[#1C1F26] dark:text-[#ECEFF4] block truncate">
                        {marker.titulo || meta.nome}
                      </span>
                      <span className="text-[10px] text-[#59606E] dark:text-[#8D96A8] block truncate">
                        {meta.nome}
                        {marker.somenteMestre ? ' · Somente mestre' : ''}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
