import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface FallbackCloudModalProps {
  operacaoRotulo: string;
  erroLocal: string;
  onCancel: () => void;
  onConfirmCloud: () => void;
}

/**
 * Exibido sempre que uma operação configurada como "Local" falha no Desktop.
 * Garante que nenhum dado seja enviado para a nuvem (Gemini) sem confirmação explícita.
 */
export const FallbackCloudModal: React.FC<FallbackCloudModalProps> = ({
  operacaoRotulo,
  erroLocal,
  onCancel,
  onConfirmCloud,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D12]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fallback-cloud-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#DCD9D0] dark:border-[#262C38] bg-[#FAF9F6] dark:bg-[#151921] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E1D9] dark:border-[#202633] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2
              id="fallback-cloud-title"
              className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]"
            >
              Falha no processamento local
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancelar"
            className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <p className="text-[#2A2F3A] dark:text-[#D5DBE7]">
            A operação <strong>{operacaoRotulo}</strong> falhou no provedor local:
          </p>
          <div className="p-3 rounded-md border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-xs text-red-800 dark:text-red-200">
            {erroLocal}
          </div>
          <p className="text-xs text-[#59606E] dark:text-[#96A0B2] leading-relaxed">
            Por segurança e privacidade, o aplicativo <strong>não</strong> envia seu mapa à nuvem automaticamente. Deseja tentar esta operação usando o provedor <strong>Gemini (nuvem)</strong>?
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/70 dark:bg-[#11151C] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-md text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
          >
            Manter offline
          </button>
          <button
            type="button"
            onClick={onConfirmCloud}
            className="px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C]"
          >
            Enviar ao Gemini
          </button>
        </div>
      </div>
    </div>
  );
};
