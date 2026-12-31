import React, { useState } from 'react';
import {
  Check,
  Grid,
  Languages,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Users,
} from 'lucide-react';
import { DEFAULT_ADJUSTMENTS, hasActiveAdjustments } from '../image/defaults';
import { formatBytes } from '../image/fileImport';
import type { ActiveDocument, ImageAdjustments } from '../types/app';

interface InspectorPanelProps {
  doc: ActiveDocument;
  adjustments: ImageAdjustments;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  isProcessing: boolean;
  onChangeTransient: (next: ImageAdjustments) => void;
  onCommitBatch: () => void;
  onChangeAndCommit: (next: ImageAdjustments) => void;
  onResetAll: () => void;
  onSaveProject: () => void;
  onRenameDocument: (novoNome: string) => void;
  onOpenTranslation?: () => void;
  onOpenColorize?: () => void;
  onOpenGrid?: () => void;
  onOpenPlayers?: () => void;
}

interface SliderControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  formatValue?: (v: number) => string;
  onChange: (v: number) => void;
  onCommit: () => void;
  onReset: () => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  formatValue,
  onChange,
  onCommit,
  onReset,
}) => {
  const isModified = Math.abs(value - defaultValue) > 0.001;
  const displayValue = formatValue ? formatValue(value) : String(value);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] select-none"
        >
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          {isModified && (
            <button
              type="button"
              onClick={onReset}
              title={`Restaurar ${label.toLowerCase()}`}
              aria-label={`Restaurar ${label.toLowerCase()}`}
              className="p-0.5 rounded text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <span
            className={`font-mono-tabular text-xs min-w-[3.25rem] text-right ${
              isModified
                ? 'text-[#9F7222] dark:text-[#D4A14A] font-medium'
                : 'text-[#59606E] dark:text-[#8D96A8]'
            }`}
          >
            {displayValue}
          </span>
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
        onDoubleClick={onReset}
        className="studio-slider"
      />
    </div>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  doc,
  adjustments,
  hasUnsavedChanges,
  isSaving,
  isProcessing,
  onChangeTransient,
  onCommitBatch,
  onChangeAndCommit,
  onResetAll,
  onSaveProject,
  onRenameDocument,
  onOpenTranslation,
  onOpenColorize,
  onOpenGrid,
  onOpenPlayers,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(doc.nome);

  const modified = hasActiveAdjustments(adjustments);

  const updateField = <K extends keyof ImageAdjustments>(
    key: K,
    value: ImageAdjustments[K],
    immediateCommit = false
  ) => {
    const next: ImageAdjustments = { ...adjustments, [key]: value };
    // Garante separação mínima entre ponto preto e branco nos níveis
    if (key === 'nivelPreto' && typeof value === 'number') {
      next.nivelBranco = Math.max(value + 5, next.nivelBranco);
    } else if (key === 'nivelBranco' && typeof value === 'number') {
      next.nivelPreto = Math.min(value - 5, next.nivelPreto);
    }
    if (immediateCommit) {
      onChangeAndCommit(next);
    } else {
      onChangeTransient(next);
    }
  };

  const resetField = <K extends keyof ImageAdjustments>(key: K) => {
    updateField(key, DEFAULT_ADJUSTMENTS[key], true);
  };

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== doc.nome) {
      onRenameDocument(trimmed);
    } else {
      setDraftName(doc.nome);
    }
  };

  const mimeShort =
    doc.mimeType === 'image/jpeg' ? 'JPG' : doc.mimeType === 'image/webp' ? 'WEBP' : 'PNG';

  const futureTools = [
    {
      label: 'Traduzir',
      desc: 'Detectar textos, glossário e camada real PT-BR',
      icon: Languages,
      onClick: onOpenTranslation,
    },
    {
      label: 'Colorir',
      desc: '7 estilos em modo de mesclagem de cor',
      icon: Palette,
      onClick: onOpenColorize,
    },
    {
      label: 'Melhorar com IA',
      desc: 'Opcional, sempre comparado com o original',
      icon: Sparkles,
      onClick: onOpenColorize,
    },
    {
      label: 'Versão dos jogadores',
      desc: 'Névoa de guerra e ocultação de segredos',
      icon: Users,
      onClick: onOpenPlayers,
    },
    {
      label: 'Grid',
      desc: 'Grade tática de quadrados e hexágonos',
      icon: Grid,
      onClick: onOpenGrid,
    },
  ];

  return (
    <div
      aria-label="Painel de ajustes e ferramentas"
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
        {/* Seção 1: Identificação do projeto e salvamento em IndexedDB */}
        <section className="p-5 space-y-3">
          {editingName ? (
            <input
              type="text"
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitName();
                if (e.key === 'Escape') {
                  setDraftName(doc.nome);
                  setEditingName(false);
                }
              }}
              aria-label="Nome do projeto"
              className="w-full px-2.5 py-1.5 rounded-md text-sm font-semibold bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#B8862D] dark:border-[#D4A14A] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftName(doc.nome);
                setEditingName(true);
              }}
              title="Clique para renomear o projeto"
              className="w-full text-left text-[15px] font-semibold text-[#1C1F26] dark:text-[#ECEFF4] hover:text-[#9F7222] dark:hover:text-[#D4A14A] transition-colors truncate"
            >
              {doc.nome}
            </button>
          )}

          <p className="text-xs text-[#59606E] dark:text-[#8D96A8] font-mono-tabular flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>{mimeShort}</span>
            <span aria-hidden="true">·</span>
            <span>
              {doc.largura}×{doc.altura} px
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(doc.tamanhoBytes)}</span>
          </p>

          <button
            type="button"
            onClick={onSaveProject}
            disabled={isSaving || (doc.id !== null && !hasUnsavedChanges)}
            className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-semibold transition-colors ${
              doc.id !== null && !hasUnsavedChanges
                ? 'bg-[#ECEAE3] dark:bg-[#1C212C] text-[#59606E] dark:text-[#8D96A8]'
                : 'bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#ECEFF4] dark:hover:bg-[#DCE2EC] text-[#FAF9F6] dark:text-[#12151C]'
            }`}
          >
            {doc.id !== null && !hasUnsavedChanges ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Salvo nos projetos locais
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {isSaving
                  ? 'Salvando no IndexedDB...'
                  : doc.id === null
                    ? 'Salvar projeto'
                    : 'Salvar alterações'}
              </>
            )}
          </button>

          <p className="text-[11px] leading-relaxed text-[#59606E] dark:text-[#8D96A8]">
            A imagem original nunca é sobrescrita. Os ajustes abaixo são aplicados de forma não destrutiva.
          </p>
        </section>

        {/* Seção 2: Ajustes não destrutivos em canvas */}
        <section className="p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              Ajustes de imagem
            </h2>
            <button
              type="button"
              onClick={onResetAll}
              disabled={!modified}
              className={`text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                modified
                  ? 'text-[#9F7222] dark:text-[#D4A14A] hover:underline'
                  : 'text-[#8B919E] dark:text-[#586173]'
              }`}
            >
              Restaurar tudo
            </button>
          </div>

          <div className="space-y-4">
            <SliderControl
              id="adj-limpeza-amarelado"
              label="Limpeza de fundo amarelado"
              value={adjustments.limpezaAmarelado}
              min={0}
              max={100}
              defaultValue={DEFAULT_ADJUSTMENTS.limpezaAmarelado}
              formatValue={(v) => `${v}%`}
              onChange={(v) => updateField('limpezaAmarelado', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('limpezaAmarelado')}
            />

            <SliderControl
              id="adj-brilho"
              label="Brilho"
              value={adjustments.brilho}
              min={-100}
              max={100}
              defaultValue={DEFAULT_ADJUSTMENTS.brilho}
              formatValue={(v) => (v > 0 ? `+${v}` : String(v))}
              onChange={(v) => updateField('brilho', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('brilho')}
            />

            <SliderControl
              id="adj-contraste"
              label="Contraste"
              value={adjustments.contraste}
              min={-100}
              max={100}
              defaultValue={DEFAULT_ADJUSTMENTS.contraste}
              formatValue={(v) => (v > 0 ? `+${v}` : String(v))}
              onChange={(v) => updateField('contraste', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('contraste')}
            />
          </div>

          {/* Subgrupo: Níveis */}
          <div className="pt-3 border-t border-[#E8E5DD] dark:border-[#1E2430] space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
                Níveis
              </span>
              {(adjustments.nivelPreto !== 0 ||
                adjustments.nivelBranco !== 255 ||
                Math.abs(adjustments.nivelGamma - 1) > 0.001) && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeAndCommit({
                      ...adjustments,
                      nivelPreto: 0,
                      nivelGamma: 1,
                      nivelBranco: 255,
                    })
                  }
                  className="text-[11px] text-[#9F7222] dark:text-[#D4A14A] hover:underline"
                >
                  Zerar níveis
                </button>
              )}
            </div>

            <SliderControl
              id="adj-nivel-preto"
              label="Ponto preto"
              value={adjustments.nivelPreto}
              min={0}
              max={240}
              defaultValue={DEFAULT_ADJUSTMENTS.nivelPreto}
              onChange={(v) => updateField('nivelPreto', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('nivelPreto')}
            />

            <SliderControl
              id="adj-nivel-gamma"
              label="Meios-tons (gamma)"
              value={adjustments.nivelGamma}
              min={0.25}
              max={3.0}
              step={0.05}
              defaultValue={DEFAULT_ADJUSTMENTS.nivelGamma}
              formatValue={(v) => v.toFixed(2).replace('.', ',')}
              onChange={(v) => updateField('nivelGamma', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('nivelGamma')}
            />

            <SliderControl
              id="adj-nivel-branco"
              label="Ponto branco"
              value={adjustments.nivelBranco}
              min={15}
              max={255}
              defaultValue={DEFAULT_ADJUSTMENTS.nivelBranco}
              onChange={(v) => updateField('nivelBranco', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('nivelBranco')}
            />
          </div>

          {/* Subgrupo: Detalhe */}
          <div className="pt-3 border-t border-[#E8E5DD] dark:border-[#1E2430] space-y-3.5">
            <span className="block text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
              Detalhe e traço
            </span>

            <SliderControl
              id="adj-nitidez"
              label="Nitidez"
              value={adjustments.nitidez}
              min={0}
              max={100}
              defaultValue={DEFAULT_ADJUSTMENTS.nitidez}
              formatValue={(v) => `${v}%`}
              onChange={(v) => updateField('nitidez', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('nitidez')}
            />

            <SliderControl
              id="adj-ruido"
              label="Redução de ruído"
              value={adjustments.reducaoRuido}
              min={0}
              max={100}
              defaultValue={DEFAULT_ADJUSTMENTS.reducaoRuido}
              formatValue={(v) => `${v}%`}
              onChange={(v) => updateField('reducaoRuido', v)}
              onCommit={onCommitBatch}
              onReset={() => resetField('reducaoRuido')}
            />
          </div>

          {/* Preto e branco */}
          <div className="pt-3 border-t border-[#E8E5DD] dark:border-[#1E2430] flex items-center justify-between gap-3">
            <div>
              <label
                htmlFor="adj-pb"
                className="text-[13px] font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block"
              >
                Preto e branco
              </label>
              <span className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                Converte mantendo luminância dos traços
              </span>
            </div>
            <button
              id="adj-pb"
              type="button"
              role="switch"
              aria-checked={adjustments.pretoEBranco}
              onClick={() => updateField('pretoEBranco', !adjustments.pretoEBranco, true)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-[#D4A14A] ${
                adjustments.pretoEBranco
                  ? 'bg-[#B8862D] dark:bg-[#D4A14A]'
                  : 'bg-[#CBC7BC] dark:bg-[#2E3544]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 transform rounded-full bg-white dark:bg-[#131720] transition-transform ${
                  adjustments.pretoEBranco ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {isProcessing && (
            <p className="text-[11px] text-[#9F7222] dark:text-[#D4A14A]">
              Atualizando prévia em segundo plano...
            </p>
          )}
        </section>

        {/* Seção 3: Ferramentas de IA e próximas etapas */}
        <section className="p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              Ferramentas avançadas
            </h2>
            <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
              Todas as ferramentas estão disponíveis nas abas de ícones acima.
            </p>
          </div>

          <div className="space-y-1.5">
            {futureTools.map((tool) => {
              const Icon = tool.icon;
              const enabled = Boolean(tool.onClick);
              return (
                <button
                  key={tool.label}
                  type="button"
                  disabled={!enabled}
                  onClick={tool.onClick}
                  title={enabled ? tool.desc : `${tool.desc} — em breve`}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md border text-left transition-colors ${
                    enabled
                      ? 'border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#161B25] hover:border-[#B8862D] dark:hover:border-[#D4A14A]'
                      : 'border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#0E1116]/60 opacity-65'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        enabled
                          ? 'text-[#B8862D] dark:text-[#D4A14A]'
                          : 'text-[#59606E] dark:text-[#8D96A8]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium text-[#2A2F3A] dark:text-[#C5CDDC] truncate">
                      {tool.label}
                    </span>
                  </span>
                  <span
                    className={`text-[11px] whitespace-nowrap shrink-0 ${
                      enabled
                        ? 'text-[#9F7222] dark:text-[#D4A14A] font-medium'
                        : 'text-[#59606E] dark:text-[#8D96A8]'
                    }`}
                  >
                    {enabled ? 'Abrir' : 'em breve'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
