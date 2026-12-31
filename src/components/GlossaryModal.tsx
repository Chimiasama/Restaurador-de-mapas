import React, { useState } from 'react';
import { Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { DEFAULT_GLOSSARY, createGlossaryId } from '../storage/glossaryStorage';
import type { GlossaryEntry } from '../types/app';

interface GlossaryModalProps {
  entries: GlossaryEntry[];
  onChange: (next: GlossaryEntry[]) => void;
  onClose: () => void;
}

export const GlossaryModal: React.FC<GlossaryModalProps> = ({
  entries,
  onChange,
  onClose,
}) => {
  const [newOriginal, setNewOriginal] = useState('');
  const [newTraducao, setNewTraducao] = useState('');
  const [newKeep, setNewKeep] = useState(false);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const orig = newOriginal.trim();
    if (!orig) return;
    const entry: GlossaryEntry = {
      id: createGlossaryId(),
      original: orig,
      traducao: newKeep ? orig : newTraducao.trim() || orig,
      manterOriginal: newKeep,
    };
    onChange([entry, ...entries]);
    setNewOriginal('');
    setNewTraducao('');
    setNewKeep(false);
  };

  const updateEntry = (id: string, patch: Partial<GlossaryEntry>) => {
    onChange(
      entries.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (patch.manterOriginal === true) {
          next.traducao = next.original;
        }
        return next;
      })
    );
  };

  const removeEntry = (id: string) => {
    onChange(entries.filter((item) => item.id !== id));
  };

  const resetStarter = () => {
    onChange(DEFAULT_GLOSSARY.map((e) => ({ ...e })));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D12]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="glossary-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[85vh] rounded-xl border border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#151921] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="glossary-modal-title"
              className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]"
            >
              Glossário de tradução
            </h2>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
              Defina traduções fixas ou marque nomes próprios para manter o original em inglês.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar glossário"
            className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Adicionar novo termo */}
        <form
          onSubmit={handleAdd}
          className="p-4 border-b border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] space-y-3 shrink-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={newOriginal}
              onChange={(e) => setNewOriginal(e.target.value)}
              placeholder="Termo original (ex: Ironhold)"
              aria-label="Termo original"
              className="px-3 py-2 rounded-md text-sm bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] placeholder:text-[#7A8190] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
            />
            <input
              type="text"
              value={newKeep ? newOriginal : newTraducao}
              disabled={newKeep}
              onChange={(e) => setNewTraducao(e.target.value)}
              placeholder="Tradução em PT-BR (ex: Fortaleza de Ferro)"
              aria-label="Tradução em português"
              className="px-3 py-2 rounded-md text-sm bg-[#FAF9F6] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] placeholder:text-[#7A8190] disabled:opacity-55 focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#2A2F3A] dark:text-[#C5CDDC] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newKeep}
                onChange={(e) => setNewKeep(e.target.checked)}
                className="accent-[#B8862D] dark:accent-[#D4A14A] w-3.5 h-3.5"
              />
              Manter nome original (não traduzir)
            </label>

            <button
              type="submit"
              disabled={!newOriginal.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-40 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Adicionar termo
            </button>
          </div>
        </form>

        {/* Lista editável */}
        <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E4E1D9] dark:divide-[#202633]">
          {entries.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#59606E] dark:text-[#8D96A8]">
              Nenhum termo no glossário. Adicione termos acima para orientar a tradução.
            </p>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <input
                  type="text"
                  value={entry.original}
                  onChange={(e) => updateEntry(entry.id, { original: e.target.value })}
                  aria-label={`Termo original ${entry.original}`}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#DCD9D0] dark:border-[#232936] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D]"
                />
                <span aria-hidden="true" className="hidden sm:inline text-xs text-[#7A8190]">
                  →
                </span>
                <input
                  type="text"
                  value={entry.manterOriginal ? entry.original : entry.traducao}
                  disabled={entry.manterOriginal}
                  onChange={(e) => updateEntry(entry.id, { traducao: e.target.value })}
                  aria-label={`Tradução de ${entry.original}`}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#DCD9D0] dark:border-[#232936] text-[#1C1F26] dark:text-[#ECEFF4] disabled:opacity-55 focus:outline-none focus:border-[#B8862D]"
                />
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#59606E] dark:text-[#96A0B2] whitespace-nowrap cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={entry.manterOriginal}
                      onChange={(e) =>
                        updateEntry(entry.id, { manterOriginal: e.target.checked })
                      }
                      className="accent-[#B8862D] dark:accent-[#D4A14A]"
                    />
                    Manter
                  </label>
                  <button
                    type="button"
                    onClick={() => removeEntry(entry.id)}
                    aria-label={`Remover ${entry.original}`}
                    className="p-1.5 rounded text-[#59606E] dark:text-[#8D96A8] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={resetStarter}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Restaurar termos iniciais
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#ECEFF4] dark:hover:bg-[#DCE2EC] text-[#FAF9F6] dark:text-[#12151C]"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
