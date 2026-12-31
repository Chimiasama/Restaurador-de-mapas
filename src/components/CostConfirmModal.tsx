import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface CostConfirmModalProps {
  titulo: string;
  descricao: string;
  modelo: string;
  detalhes: string[];
  onCancel: () => void;
  onConfirm: () => void;
}

export const CostConfirmModal: React.FC<CostConfirmModalProps> = ({
  titulo,
  descricao,
  modelo,
  detalhes,
  onCancel,
  onConfirm,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D12]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cost-confirm-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#151921] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[#9F7222] dark:text-[#D4A14A]">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2
              id="cost-confirm-title"
              className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]"
            >
              {titulo}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar"
            className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#2A2F3A] dark:text-[#D5DBE7] leading-relaxed">
            {descricao}
          </p>

          <div className="p-3.5 rounded-lg border border-amber-300/70 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 space-y-1.5">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Aviso: esta chamada pode gerar custo na sua conta Gemini.
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300/90">
              O modelo de imagem configurado (<span className="font-mono">{modelo}</span>) requer chave com faturamento ativo. Nada será enviado sem sua confirmação.
            </p>
          </div>

          <ul className="space-y-1 text-xs text-[#59606E] dark:text-[#96A0B2]">
            {detalhes.map((item, idx) => (
              <li key={idx}>· {item}</li>
            ))}
          </ul>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-md text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors"
          >
            Confirmar e enviar
          </button>
        </div>
      </div>
    </div>
  );
};
