import React from 'react';
import { Download, Sparkles, Upload } from 'lucide-react';
import type { AppView } from '../types/app';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  hasDocument: boolean;
  projectsCount: number;
  onTriggerImport: () => void;
  onOpenExport: () => void;
  onOpenCreateMap?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onChangeView,
  hasDocument,
  projectsCount,
  onTriggerImport,
  onOpenExport,
  onOpenCreateMap,
}) => {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'editor', label: 'Editor' },
    {
      id: 'projetos',
      label: projectsCount > 0 ? `Projetos (${projectsCount})` : 'Projetos',
    },
    { id: 'configuracoes', label: 'Configurações' },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#131720] px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zona 1: Marca (uma linha) */}
      <button
        type="button"
        onClick={() => onChangeView('editor')}
        className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-[#D4A14A] rounded-md"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-[#B8862D] dark:text-[#D4A14A] shrink-0"
        >
          <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M12 3.5L14.2 9.8L20.5 12L14.2 14.2L12 20.5L9.8 14.2L3.5 12L9.8 9.8L12 3.5Z"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
        <span className="font-display text-[17px] font-semibold tracking-tight text-[#1C1F26] dark:text-[#ECEFF4] whitespace-nowrap shrink-0">
          Restaurador de Mapas de RPG
        </span>
      </button>

      {/* Zona 2: Navegação limpa */}
      <nav aria-label="Navegação principal" className="flex items-center gap-5 sm:gap-7">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:text-[#B8862D] dark:focus-visible:text-[#D4A14A] ${
                active
                  ? 'text-[#1C1F26] dark:text-[#ECEFF4]'
                  : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#B8862D] dark:bg-[#D4A14A]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zona 3: Ação principal */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenCreateMap && (
          <button
            type="button"
            onClick={onOpenCreateMap}
            title="Criar mapa mudo (sem texto) com IA"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
            Criar
          </button>
        )}
        {hasDocument && activeView === 'editor' ? (
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-offset-[#131720]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar
          </button>
        ) : (
          <button
            type="button"
            onClick={onTriggerImport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B8862D] dark:focus-visible:ring-offset-[#131720]"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Importar mapa
          </button>
        )}
      </div>
    </header>
  );
};
