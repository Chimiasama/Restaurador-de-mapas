import React, { useMemo, useState } from 'react';
import { FolderOpen, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { formatBytes } from '../image/fileImport';
import { hasActiveAdjustments } from '../image/defaults';
import { isDesktop } from '../platform/detectPlatform';
import type { ProjectSummary } from '../types/app';

interface ProjectsViewProps {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  isLoading: boolean;
  error: string | null;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, novoNome: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onTriggerImport: () => void;
}

function formatDatePtBr(timestamp: number): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  isLoading,
  error,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  onTriggerImport,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.nome.toLowerCase().includes(q));
  }, [projects, search]);

  const startRename = (project: ProjectSummary) => {
    setConfirmDeleteId(null);
    setEditingId(project.id);
    setDraftName(project.nome);
  };

  const commitRename = async (id: string) => {
    const trimmed = draftName.trim();
    setEditingId(null);
    if (!trimmed) return;
    setBusyId(id);
    try {
      await onRenameProject(id, trimmed);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteProject(id);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto studio-scroll bg-[#F3F2EE] dark:bg-[#0E1116]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-6">
        {/* Cabeçalho da biblioteca */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DCD9D0] dark:border-[#232936]">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1C1F26] dark:text-[#ECEFF4]">
              Projetos salvos
            </h1>
            <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
              {isDesktop
                ? 'Armazenados na pasta local escolhida nas Configurações, com a imagem original intacta e os ajustes aplicados.'
                : 'Armazenados localmente no IndexedDB deste navegador com a imagem original intacta e os ajustes aplicados.'}
            </p>
          </div>

          {projects.length > 0 && (
            <div className="relative w-full sm:w-64 shrink-0">
              <Search
                className="w-4 h-4 text-[#59606E] dark:text-[#8D96A8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar projeto..."
                aria-label="Buscar projetos salvos"
                className="w-full pl-9 pr-3 py-2 rounded-md text-sm bg-[#FAF9F6] dark:bg-[#151921] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] placeholder:text-[#7A8190] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
              />
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="p-4 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#E6E3DA] dark:bg-[#1D222D]" />
                <div className="p-4 space-y-2.5">
                  <div className="h-4 w-2/3 rounded bg-[#E6E3DA] dark:bg-[#1D222D]" />
                  <div className="h-3 w-1/2 rounded bg-[#E6E3DA] dark:bg-[#1D222D]" />
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#C9C4B7] dark:border-[#2C3444] bg-[#FAF9F6]/70 dark:bg-[#131720]/70 px-6 py-16 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-lg bg-[#ECEAE3] dark:bg-[#1C212C] flex items-center justify-center text-[#59606E] dark:text-[#8D96A8]">
              <FolderOpen className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                Nenhum projeto salvo ainda
              </h2>
              <p className="text-sm text-[#59606E] dark:text-[#96A0B2] max-w-md mx-auto">
                Importe um mapa de RPG no editor e clique em &ldquo;Salvar projeto&rdquo; para guardar a imagem original e seus ajustes aqui.
              </p>
            </div>
            <button
              type="button"
              onClick={onTriggerImport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Importar primeiro mapa
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-[#59606E] dark:text-[#96A0B2] py-10 text-center">
            Nenhum projeto corresponde a &ldquo;{search}&rdquo;.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((project) => {
              const isCurrent = activeProjectId === project.id;
              const isEditing = editingId === project.id;
              const isConfirmingDelete = confirmDeleteId === project.id;
              const isBusy = busyId === project.id;
              const adjusted = hasActiveAdjustments(project.ajustes);
              const fmt =
                project.mimeType === 'image/jpeg'
                  ? 'JPG'
                  : project.mimeType === 'image/webp'
                    ? 'WEBP'
                    : 'PNG';

              return (
                <article
                  key={project.id}
                  className={`rounded-lg border overflow-hidden flex flex-col bg-[#FAF9F6] dark:bg-[#151921] transition-colors ${
                    isCurrent
                      ? 'border-[#B8862D] dark:border-[#D4A14A]'
                      : 'border-[#DCD9D0] dark:border-[#232936]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="aspect-[4/3] w-full overflow-hidden bg-[#ECEAE3] dark:bg-[#0E1116] block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B8862D]"
                    aria-label={`Abrir projeto ${project.nome}`}
                  >
                    {project.miniaturaUrl ? (
                      <img
                        src={project.miniaturaUrl}
                        alt={`Miniatura do mapa ${project.nome}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[#59606E] dark:text-[#8D96A8]">
                        Sem prévia
                      </div>
                    )}
                  </button>

                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <div className="space-y-1 min-w-0">
                      {isEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => commitRename(project.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(project.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          aria-label="Novo nome do projeto"
                          className="w-full px-2 py-1 rounded text-sm font-semibold bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#B8862D] dark:border-[#D4A14A] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none"
                        />
                      ) : (
                        <h3 className="text-[15px] font-semibold text-[#1C1F26] dark:text-[#ECEFF4] truncate">
                          {project.nome}
                        </h3>
                      )}

                      <p className="text-xs text-[#59606E] dark:text-[#8D96A8] font-mono-tabular flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{fmt}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {project.largura}×{project.altura} px
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(project.tamanhoBytes)}</span>
                      </p>

                      <p className="text-xs text-[#59606E] dark:text-[#8D96A8] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono-tabular">
                          {formatDatePtBr(project.atualizadoEm)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{adjusted ? 'Com ajustes' : 'Sem ajustes'}</span>
                        {(project.qtdTraducoes ?? 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{project.qtdTraducoes} trad.</span>
                          </>
                        )}
                        {isCurrent && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#9F7222] dark:text-[#D4A14A] font-medium">
                              Aberto
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="mt-auto pt-2 border-t border-[#EAE7DF] dark:border-[#202633] flex items-center justify-between gap-2">
                      {isConfirmingDelete ? (
                        <div className="flex items-center justify-between w-full gap-2">
                          <span className="text-xs text-red-700 dark:text-red-300 font-medium">
                            Excluir projeto?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(project.id)}
                              className="px-2.5 py-1 rounded text-xs font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenProject(project.id)}
                            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#222938] dark:hover:bg-[#2D3649] text-[#FAF9F6] dark:text-[#ECEFF4] transition-colors whitespace-nowrap"
                          >
                            Abrir no editor
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startRename(project)}
                              title="Renomear projeto"
                              aria-label={`Renomear ${project.nome}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(project.id)}
                              title="Excluir projeto"
                              aria-label={`Excluir ${project.nome}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#59606E] dark:text-[#96A0B2] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
};
