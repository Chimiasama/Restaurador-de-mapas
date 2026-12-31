import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { COLORIZE_STYLES } from './ColorizePanel';
import { MAP_TYPES } from '../config/mapPrompts';
import type { ColorizeStyleId, GeminiImageSize, MapTypeId } from '../types/app';

interface CreateMapModalProps {
  defaultMapType: MapTypeId;
  defaultImageSize: GeminiImageSize;
  imageModel: string;
  isCreating: boolean;
  onClose: () => void;
  onCreate: (opts: {
    nome: string;
    descricao: string;
    tipoMapa: MapTypeId;
    estilo: ColorizeStyleId;
    aspectRatio: string;
    imageSize: GeminiImageSize;
  }) => void;
}

const ASPECT_OPTIONS = [
  { id: '16:9', label: '16:9', desc: 'Paisagem larga' },
  { id: '3:2', label: '3:2', desc: 'Atlas clássico' },
  { id: '4:3', label: '4:3', desc: 'Clássico' },
  { id: '1:1', label: '1:1', desc: 'Quadrado' },
  { id: '3:4', label: '3:4', desc: 'Retrato' },
];

export const CreateMapModal: React.FC<CreateMapModalProps> = ({
  defaultMapType,
  defaultImageSize,
  imageModel,
  isCreating,
  onClose,
  onCreate,
}) => {
  const [nome, setNome] = useState('Novo Mapa de Mundo');
  const [tipoMapa, setTipoMapa] = useState<MapTypeId>(defaultMapType);
  const [estilo, setEstilo] = useState<ColorizeStyleId>('pergaminho');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [imageSize, setImageSize] = useState<GeminiImageSize>(defaultImageSize);
  const [descricao, setDescricao] = useState(
    'Um continente medieval cercado por oceano com uma cordilheira alta a oeste, um grande rio sinuoso cortando para o leste, floresta densa ao norte e ilhas costeiras ao sul.'
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) return;
    onCreate({
      nome: nome.trim() || 'Mapa Criado',
      descricao: descricao.trim(),
      tipoMapa,
      estilo,
      aspectRatio,
      imageSize,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D12]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-map-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-xl border border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#151921] shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 px-5 py-4 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-4">
          <div>
            <h2
              id="create-map-modal-title"
              className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
              Criar mapa mudo (sem texto)
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
              A IA gera apenas a cartografia limpa — depois você adiciona os nomes em português com fontes reais.
            </p>
          </div>
          <button
            type="button"
            disabled={isCreating}
            onClick={onClose}
            aria-label="Fechar criador de mapas"
            className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-40"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="create-map-name" className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
              Nome do projeto
            </label>
            <input
              id="create-map-name"
              type="text"
              value={nome}
              disabled={isCreating}
              onChange={(e) => setNome(e.target.value)}
              className="w-full px-3 py-2 rounded-md text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="create-map-type" className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
                Tipo de mapa
              </label>
              <select
                id="create-map-type"
                value={tipoMapa}
                disabled={isCreating}
                onChange={(e) => setTipoMapa(e.target.value as MapTypeId)}
                className="w-full px-2.5 py-2 rounded-md text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
              >
                {MAP_TYPES.map((mt) => (
                  <option key={mt.id} value={mt.id}>
                    {mt.rotulo}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="create-map-style" className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7]">
                Estilo visual
              </label>
              <select
                id="create-map-style"
                value={estilo}
                disabled={isCreating}
                onChange={(e) => setEstilo(e.target.value as ColorizeStyleId)}
                className="w-full px-2.5 py-2 rounded-md text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
              >
                {COLORIZE_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.nome} — {st.desc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Proporção
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {ASPECT_OPTIONS.map((ar) => (
                <button
                  key={ar.id}
                  type="button"
                  disabled={isCreating}
                  onClick={() => setAspectRatio(ar.id)}
                  className={`py-1.5 rounded text-[11px] font-semibold border transition-colors ${
                    aspectRatio === ar.id
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 text-[#8F651A] dark:text-[#E2B45E]'
                      : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2]'
                  }`}
                >
                  {ar.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Resolução de geração
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['1K', '2K', '4K'] as GeminiImageSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  disabled={isCreating}
                  onClick={() => setImageSize(sz)}
                  className={`py-1.5 rounded text-xs font-semibold border transition-colors ${
                    imageSize === sz
                      ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 text-[#8F651A] dark:text-[#E2B45E]'
                      : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-map-desc" className="text-xs font-semibold text-[#424854] dark:text-[#AEB7C7] block">
              Elementos do mapa (não inclua nomes/textos)
            </label>
            <textarea
              id="create-map-desc"
              rows={4}
              value={descricao}
              disabled={isCreating}
              onChange={(e) => setDescricao(e.target.value)}
              className="w-full px-3 py-2 rounded-md text-xs leading-relaxed bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] resize-y"
            />
          </div>

          <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
            Modelo: <span className="font-mono">{imageModel}</span> · Esta chamada usa sua chave Gemini e pode gerar custo conforme o plano.
          </p>
        </div>

        <div className="shrink-0 px-5 py-3.5 border-t border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isCreating}
            onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isCreating || !descricao.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {isCreating ? 'Criando mapa...' : 'Gerar mapa mudo'}
          </button>
        </div>
      </form>
    </div>
  );
};
