import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  FolderOpen,
  KeyRound,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { createAvailableProviders } from '../ai/registry';
import { GeminiProvider } from '../ai/GeminiProvider';
import {
  DEFAULT_GEMINI_MODELS,
  GEMINI_IMAGE_MODEL_SUGGESTIONS,
  GEMINI_OPERATIONS_META,
  GEMINI_TEXT_MODEL_SUGGESTIONS,
} from '../config/geminiConfig';
import { MAP_TYPES } from '../config/mapPrompts';
import {
  DEFAULT_LOCAL_AI_CONFIG,
  isDesktop,
  type ComfyTestResult,
  type ComfyWorkflowMapping,
  type DesktopConfigInfo,
  type ImportedComfyWorkflow,
  type LocalAiConfig,
  type ProviderChoice,
  type PythonTestResult,
} from '../platform/detectPlatform';
import type {
  AIOperationName,
  AppSettings,
  GeminiImageSize,
  MapTypeId,
  ThemeMode,
} from '../types/app';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  localConfig?: LocalAiConfig;
  onUpdateLocalConfig?: (next: LocalAiConfig) => void;
}

type ComfyWorkflowKind = 'ampliar' | 'colorir';

function parseComfyWorkflowNodes(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>
): Array<{ id: string; classType: string; inputKeys: string[] }> {
  return Object.entries(workflow)
    .filter(([, node]) => node && typeof node === 'object')
    .map(([id, node]) => ({
      id,
      classType: typeof node.class_type === 'string' ? node.class_type : 'Node',
      inputKeys:
        node.inputs && typeof node.inputs === 'object' ? Object.keys(node.inputs) : [],
    }));
}

function autoMapWorkflow(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  kind: ComfyWorkflowKind
): ComfyWorkflowMapping {
  const nodes = parseComfyWorkflowNodes(workflow);
  const mapping: ComfyWorkflowMapping = {};

  for (const n of nodes) {
    const ct = n.classType.toLowerCase();
    if (!mapping.imagemEntrada && ct.includes('loadimage') && n.inputKeys.includes('image')) {
      mapping.imagemEntrada = { nodeId: n.id, field: 'image' };
    }
    if (!mapping.promptPositivo && ct.includes('cliptextencode') && n.inputKeys.includes('text')) {
      mapping.promptPositivo = { nodeId: n.id, field: 'text' };
    }
    if (!mapping.noSaida && ct.includes('saveimage')) {
      mapping.noSaida = { nodeId: n.id };
    }
    if (!mapping.modeloSelecionado) {
      if (kind === 'ampliar' && ct.includes('upscalemodelloader') && n.inputKeys.includes('model_name')) {
        mapping.modeloSelecionado = { nodeId: n.id, field: 'model_name' };
      } else if (kind === 'colorir' && ct.includes('checkpointloader') && n.inputKeys.includes('ckpt_name')) {
        mapping.modeloSelecionado = { nodeId: n.id, field: 'ckpt_name' };
      }
    }
  }

  return mapping;
}

const TILE_SIZE_OPTIONS = [512, 768, 1024, 1280, 1536];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  localConfig,
  onUpdateLocalConfig,
}) => {
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);

  // Estados exclusivos de Desktop (Electron)
  const [desktopInfo, setDesktopInfo] = useState<DesktopConfigInfo | null>(null);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMessage, setKeyMessage] = useState<string | null>(null);
  const [keyTesting, setKeyTesting] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [desktopError, setDesktopError] = useState<string | null>(null);

  const [comfyTesting, setComfyTesting] = useState(false);
  const [comfyResult, setComfyResult] = useState<ComfyTestResult | null>(null);

  const [pythonTesting, setPythonTesting] = useState(false);
  const [pythonResult, setPythonResult] = useState<PythonTestResult | null>(null);

  const upscaleInputRef = useRef<HTMLInputElement | null>(null);
  const colorizeInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveLocalConfig = localConfig ?? DEFAULT_LOCAL_AI_CONFIG;

  useEffect(() => {
    if (isDesktop && window.desktopApi) {
      window.desktopApi
        .obterConfig()
        .then((info) => setDesktopInfo(info))
        .catch((err) =>
          setDesktopError(
            err instanceof Error ? err.message : 'Erro ao ler configuração do desktop.'
          )
        );
      return;
    }

    fetch('/api/gemini/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configurado?: boolean } | null) => {
        if (data && typeof data.configurado === 'boolean') {
          setServerConfigured(data.configurado);
        }
      })
      .catch(() => {
        setServerConfigured(null);
      });
  }, []);

  const providers = useMemo(
    () =>
      createAvailableProviders(
        {
          getApiKey: () => settings.geminiApiKey,
          getModels: () => settings.geminiModels,
        },
        isDesktop ? { getConfig: () => effectiveLocalConfig } : undefined
      ),
    [effectiveLocalConfig, settings.geminiApiKey, settings.geminiModels]
  );

  const localProvider = providers.find((p) => p.id === 'local') ?? null;

  const flashSaved = () => {
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  const setTheme = (theme: ThemeMode) => {
    onUpdateSettings({ ...settings, theme });
  };

  const setModel = (op: AIOperationName, value: string) => {
    onUpdateSettings({
      ...settings,
      geminiModels: {
        ...settings.geminiModels,
        [op]: value,
      },
    });
    flashSaved();
  };

  const resetModels = () => {
    onUpdateSettings({
      ...settings,
      geminiModels: { ...DEFAULT_GEMINI_MODELS },
    });
    flashSaved();
  };

  const updateLocal = (next: LocalAiConfig) => {
    onUpdateLocalConfig?.(next);
    flashSaved();
  };

  const handleChooseFolder = async () => {
    if (!window.desktopApi) return;
    setDesktopError(null);
    try {
      const pasta = await window.desktopApi.escolherPastaProjetos();
      if (pasta) {
        setDesktopInfo((prev) => (prev ? { ...prev, pastaProjetos: pasta } : prev));
        flashSaved();
      }
    } catch (err) {
      setDesktopError(err instanceof Error ? err.message : 'Erro ao escolher pasta.');
    }
  };

  const handleOpenFolder = async () => {
    if (!window.desktopApi) return;
    try {
      await window.desktopApi.abrirPastaProjetos();
    } catch (err) {
      setDesktopError(err instanceof Error ? err.message : 'Erro ao abrir pasta.');
    }
  };

  const handleSaveGeminiKey = async () => {
    if (!window.desktopApi || !keyDraft.trim()) return;
    setKeyBusy(true);
    setKeyMessage(null);
    setDesktopError(null);
    try {
      await window.desktopApi.chaveGemini.salvar(keyDraft.trim());
      setKeyDraft('');
      const status = await window.desktopApi.chaveGemini.obterStatus();
      setDesktopInfo((prev) =>
        prev
          ? {
              ...prev,
              criptografiaDisponivel: status.criptografiaDisponivel,
              temChaveGemini: status.temChaveGemini,
            }
          : prev
      );
      setKeyMessage('Chave criptografada e salva com segurança no sistema.');
    } catch (err) {
      setDesktopError(err instanceof Error ? err.message : 'Falha ao salvar chave.');
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRemoveGeminiKey = async () => {
    if (!window.desktopApi) return;
    setKeyBusy(true);
    setKeyMessage(null);
    setDesktopError(null);
    try {
      await window.desktopApi.chaveGemini.remover();
      const status = await window.desktopApi.chaveGemini.obterStatus();
      setDesktopInfo((prev) =>
        prev ? { ...prev, temChaveGemini: status.temChaveGemini } : prev
      );
      setKeyMessage('Chave removida do armazenamento local.');
      setKeyTestResult(null);
    } catch (err) {
      setDesktopError(err instanceof Error ? err.message : 'Falha ao remover chave.');
    } finally {
      setKeyBusy(false);
    }
  };

  const handleTestGeminiKey = async () => {
    setKeyTesting(true);
    setKeyTestResult(null);
    setDesktopError(null);
    try {
      const tester = new GeminiProvider({
        getApiKey: () => settings.geminiApiKey,
        getModels: () => settings.geminiModels,
        getImageSize: () => settings.geminiImageSize,
      });
      const res = await tester.testarChave(settings.geminiModels.detectarTexto);
      setKeyTestResult({ ok: true, text: res.mensagem });
    } catch (err) {
      setKeyTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Não foi possível validar a chave.',
      });
    } finally {
      setKeyTesting(false);
    }
  };

  const handleTestComfy = async () => {
    if (!window.desktopApi) return;
    setComfyTesting(true);
    setComfyResult(null);
    try {
      const res = await window.desktopApi.comfy.testarConexao(effectiveLocalConfig.comfyUrl);
      setComfyResult(res);
    } catch (err) {
      setComfyResult({
        conectado: false,
        url: effectiveLocalConfig.comfyUrl,
        erro: err instanceof Error ? err.message : 'Erro ao testar conexão com ComfyUI.',
        modelos: { checkpoints: [], upscaleModels: [], controlNets: [] },
      });
    } finally {
      setComfyTesting(false);
    }
  };

  const handleTestPython = async () => {
    if (!window.desktopApi) return;
    setPythonTesting(true);
    setPythonResult(null);
    try {
      const res = await window.desktopApi.pythonLocal.testarConexao(
        effectiveLocalConfig.pythonUrl
      );
      setPythonResult(res);
    } catch (err) {
      setPythonResult({
        conectado: false,
        url: effectiveLocalConfig.pythonUrl,
        erro:
          err instanceof Error
            ? err.message
            : 'Erro ao testar serviço Python local.',
      });
    } finally {
      setPythonTesting(false);
    }
  };

  const handleImportWorkflowFile = async (kind: ComfyWorkflowKind, file: File) => {
    setDesktopError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(
          'Arquivo inválido. No ComfyUI, ative "Dev Mode" e use "Save (API Format)".'
        );
      }
      const workflowObj = parsed as Record<
        string,
        { class_type?: string; inputs?: Record<string, unknown> }
      >;
      const nodes = parseComfyWorkflowNodes(workflowObj);
      if (nodes.length === 0) {
        throw new Error('O JSON do workflow está vazio.');
      }
      const mapeamento = autoMapWorkflow(workflowObj, kind);
      const imported: ImportedComfyWorkflow = {
        nomeArquivo: file.name,
        workflow: workflowObj,
        mapeamento,
      };
      updateLocal({
        ...effectiveLocalConfig,
        workflows: {
          ...effectiveLocalConfig.workflows,
          [kind]: imported,
        },
      });
    } catch (err) {
      setDesktopError(
        err instanceof Error ? err.message : 'Erro ao importar workflow JSON.'
      );
    }
  };

  const setOperationProvider = (op: AIOperationName, choice: ProviderChoice) => {
    updateLocal({
      ...effectiveLocalConfig,
      provedoresPorOperacao: {
        ...effectiveLocalConfig.provedoresPorOperacao,
        [op]: choice,
      },
    });
  };

  const renderWorkflowEditor = (kind: ComfyWorkflowKind, titulo: string, exemplo: string) => {
    const imported = effectiveLocalConfig.workflows[kind];
    const inputRef = kind === 'ampliar' ? upscaleInputRef : colorizeInputRef;
    const nodes = imported ? parseComfyWorkflowNodes(imported.workflow) : [];
    const modelOptions =
      kind === 'ampliar'
        ? comfyResult?.modelos.upscaleModels ?? []
        : comfyResult?.modelos.checkpoints ?? [];

    const updateMapping = (patch: Partial<ComfyWorkflowMapping>) => {
      if (!imported) return;
      updateLocal({
        ...effectiveLocalConfig,
        workflows: {
          ...effectiveLocalConfig.workflows,
          [kind]: {
            ...imported,
            mapeamento: { ...imported.mapeamento, ...patch },
          },
        },
      });
    };

    return (
      <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-3">
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleImportWorkflowFile(kind, file);
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <h4 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              {titulo}
            </h4>
            <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">{exemplo}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#222938] dark:hover:bg-[#2D3649] text-[#FAF9F6] dark:text-[#ECEFF4] transition-colors"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {imported ? 'Trocar JSON' : 'Importar JSON (API)'}
            </button>
            {imported && (
              <button
                type="button"
                onClick={() =>
                  updateLocal({
                    ...effectiveLocalConfig,
                    workflows: { ...effectiveLocalConfig.workflows, [kind]: null },
                  })
                }
                title="Remover workflow"
                aria-label={`Remover workflow ${titulo}`}
                className="p-1.5 rounded-md text-[#59606E] dark:text-[#8D96A8] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {imported && (
          <div className="pt-2 border-t border-[#E4E1D9] dark:border-[#202633] space-y-3 text-xs">
            <p className="text-[#59606E] dark:text-[#96A0B2]">
              Arquivo: <span className="font-mono text-[#1C1F26] dark:text-[#ECEFF4]">{imported.nomeArquivo}</span> ({nodes.length} nós)
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Nó imagem de entrada */}
              <div className="space-y-1">
                <label className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
                  Nó de imagem de entrada
                </label>
                <select
                  value={imported.mapeamento.imagemEntrada?.nodeId ?? ''}
                  onChange={(e) => {
                    const nodeId = e.target.value;
                    if (!nodeId) {
                      updateMapping({ imagemEntrada: undefined });
                      return;
                    }
                    const node = nodes.find((n) => n.id === nodeId);
                    const field =
                      node?.inputKeys.includes('image')
                        ? 'image'
                        : node?.inputKeys[0] ?? 'image';
                    updateMapping({ imagemEntrada: { nodeId, field } });
                  }}
                  className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                >
                  <option value="">Selecionar nó...</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      #{n.id} — {n.classType}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nó saída */}
              <div className="space-y-1">
                <label className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
                  Nó de saída (SaveImage)
                </label>
                <select
                  value={imported.mapeamento.noSaida?.nodeId ?? ''}
                  onChange={(e) =>
                    updateMapping({
                      noSaida: e.target.value ? { nodeId: e.target.value } : undefined,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                >
                  <option value="">Automático (primeira imagem gerada)</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      #{n.id} — {n.classType}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nó prompt (especialmente útil para colorir) */}
              {kind === 'colorir' && (
                <div className="space-y-1">
                  <label className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
                    Nó de prompt positivo
                  </label>
                  <select
                    value={imported.mapeamento.promptPositivo?.nodeId ?? ''}
                    onChange={(e) => {
                      const nodeId = e.target.value;
                      if (!nodeId) {
                        updateMapping({ promptPositivo: undefined });
                        return;
                      }
                      const node = nodes.find((n) => n.id === nodeId);
                      const field =
                        node?.inputKeys.includes('text')
                          ? 'text'
                          : node?.inputKeys[0] ?? 'text';
                      updateMapping({ promptPositivo: { nodeId, field } });
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                  >
                    <option value="">Manter prompt do workflow</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        #{n.id} — {n.classType}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Nó modelo */}
              <div className="space-y-1">
                <label className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
                  Nó seletor de modelo
                </label>
                <select
                  value={imported.mapeamento.modeloSelecionado?.nodeId ?? ''}
                  onChange={(e) => {
                    const nodeId = e.target.value;
                    if (!nodeId) {
                      updateMapping({ modeloSelecionado: undefined });
                      return;
                    }
                    const node = nodes.find((n) => n.id === nodeId);
                    const field = node?.inputKeys.includes('model_name')
                      ? 'model_name'
                      : node?.inputKeys.includes('ckpt_name')
                        ? 'ckpt_name'
                        : node?.inputKeys[0] ?? 'model_name';
                    updateMapping({ modeloSelecionado: { nodeId, field } });
                  }}
                  className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                >
                  <option value="">Manter modelo do workflow</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      #{n.id} — {n.classType}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {imported.mapeamento.modeloSelecionado && (
              <div className="space-y-1">
                <label className="font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block">
                  Modelo instalado a utilizar ({imported.mapeamento.modeloSelecionado.field})
                </label>
                {modelOptions.length > 0 ? (
                  <select
                    value={imported.modeloEscolhido ?? ''}
                    onChange={(e) =>
                      updateLocal({
                        ...effectiveLocalConfig,
                        workflows: {
                          ...effectiveLocalConfig.workflows,
                          [kind]: {
                            ...imported,
                            modeloEscolhido: e.target.value || undefined,
                          },
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] font-mono text-[11px]"
                  >
                    <option value="">Usar valor padrão do arquivo JSON</option>
                    {modelOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={imported.modeloEscolhido ?? ''}
                    onChange={(e) =>
                      updateLocal({
                        ...effectiveLocalConfig,
                        workflows: {
                          ...effectiveLocalConfig.workflows,
                          [kind]: {
                            ...imported,
                            modeloEscolhido: e.target.value || undefined,
                          },
                        },
                      })
                    }
                    placeholder="Clique em Testar conexão para listar ou digite o nome exato do modelo"
                    className="w-full px-2.5 py-1.5 rounded bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] font-mono text-[11px]"
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="flex-1 overflow-y-auto studio-scroll bg-[#F3F2EE] dark:bg-[#0E1116]">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-10">
        <div className="flex items-end justify-between gap-4 pb-5 border-b border-[#DCD9D0] dark:border-[#232936]">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1C1F26] dark:text-[#ECEFF4]">
              Configurações
            </h1>
            <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
              {isDesktop
                ? 'Preferências visuais, armazenamento local, chave criptografada e provedores de IA.'
                : 'Preferências visuais e modelos do provedor Gemini por operação.'}
            </p>
          </div>
          {savedFeedback && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8F651A] dark:text-[#D4A14A] whitespace-nowrap shrink-0">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Salvo localmente
            </span>
          )}
        </div>

        {desktopError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200"
          >
            {desktopError}
          </div>
        )}

        {/* Aparência */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              Tema da interface
            </h2>
            <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
              Escolha o tema mais confortável para inspecionar traços e contraste do mapa.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={settings.theme === 'dark'}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                settings.theme === 'dark'
                  ? 'bg-[#131720] text-[#ECEFF4] shadow-sm'
                  : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Moon className="w-4 h-4" aria-hidden="true" />
              Escuro
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={settings.theme === 'light'}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                settings.theme === 'light'
                  ? 'bg-[#FAF9F6] text-[#1C1F26] shadow-sm'
                  : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Sun className="w-4 h-4" aria-hidden="true" />
              Claro
            </button>
          </div>
        </section>

        {/* Seções exclusivas para Desktop (Electron) — nunca renderizadas na web */}
        {isDesktop && (
          <>
            <hr className="border-[#DCD9D0] dark:border-[#232936]" />

            {/* Pasta de projetos */}
            <section className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
                  Pasta de projetos no computador
                </h2>
                <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
                  Todos os projetos salvos (imagem original intacta, ajustes e traduções) ficam armazenados na pasta escolhida abaixo.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-3">
                <p className="text-xs font-mono break-all text-[#1C1F26] dark:text-[#ECEFF4]">
                  {desktopInfo?.pastaProjetos || 'Carregando pasta...'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleChooseFolder()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    Escolher pasta
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenFolder()}
                    className="px-3.5 py-2 rounded-md text-xs font-medium border border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
                  >
                    Abrir no Explorador
                  </button>
                </div>
              </div>
            </section>

            <hr className="border-[#DCD9D0] dark:border-[#232936]" />

            {/* Chave do Gemini criptografada com safeStorage */}
            <section className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
                  Chave do Gemini (criptografada no Windows)
                </h2>
                <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
                  A chave é protegida pelo <span className="font-mono">safeStorage</span> do sistema operacional e nunca é exibida de volta na tela após salva.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-3">
                <p className="text-xs text-[#59606E] dark:text-[#96A0B2]">
                  Status:{' '}
                  <span className="font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                    {desktopInfo?.temChaveGemini
                      ? 'Chave salva e criptografada'
                      : 'Nenhuma chave configurada'}
                  </span>
                </p>

                {desktopInfo && !desktopInfo.criptografiaDisponivel && (
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    A criptografia nativa do sistema operacional não está disponível neste ambiente.
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="Cole sua chave do Gemini para salvar"
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 px-3 py-2 rounded-md text-xs font-mono bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] placeholder:text-[#7A8190] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
                  />
                  <button
                    type="button"
                    disabled={keyBusy || !keyDraft.trim()}
                    onClick={() => void handleSaveGeminiKey()}
                    className="px-4 py-2 rounded-md text-xs font-semibold bg-[#1C1F26] hover:bg-[#2F3440] dark:bg-[#222938] dark:hover:bg-[#2D3649] text-[#FAF9F6] dark:text-[#ECEFF4] disabled:opacity-50 whitespace-nowrap"
                  >
                    Salvar chave
                  </button>
                  {desktopInfo?.temChaveGemini && (
                    <>
                      <button
                        type="button"
                        disabled={keyBusy || keyTesting}
                        onClick={() => void handleTestGeminiKey()}
                        className="px-3.5 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50 whitespace-nowrap"
                      >
                        {keyTesting ? 'Testando...' : 'Testar chave'}
                      </button>
                      <button
                        type="button"
                        disabled={keyBusy}
                        onClick={() => void handleRemoveGeminiKey()}
                        className="px-3 py-2 rounded-md text-xs font-medium border border-red-300 dark:border-red-900/70 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                      >
                        Remover
                      </button>
                    </>
                  )}
                </div>

                {keyMessage && (
                  <p className="text-xs text-[#8F651A] dark:text-[#D4A14A]">{keyMessage}</p>
                )}

                {keyTestResult && (
                  <p
                    className={`p-2.5 rounded-md border text-xs ${
                      keyTestResult.ok
                        ? 'border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-200'
                    }`}
                  >
                    {keyTestResult.text}
                  </p>
                )}

                <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8] leading-relaxed">
                  Não precisa de Firebase nem configuração avançada no Google Cloud: crie sua chave em{' '}
                  <span className="font-mono">aistudio.google.com/apikey</span> e cole acima apenas uma vez.
                </p>
              </div>
            </section>
          </>
        )}

        <hr className="border-[#DCD9D0] dark:border-[#232936]" />

        {/* Provedor Gemini */}
        <section className="space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
              Provedor Gemini
            </h2>
            <p className="text-sm text-[#59606E] dark:text-[#96A0B2] leading-relaxed">
              {isDesktop ? (
                <>
                  As chamadas ao Gemini são realizadas pelo processo principal do Electron usando a chave criptografada no seu computador.
                </>
              ) : (
                <>
                  As chamadas ao Gemini (detecção de texto, tradução com glossário, colorização e melhoria opcional) são feitas pelo servidor da aplicação usando a variável{' '}
                  <span className="font-mono text-[#1C1F26] dark:text-[#ECEFF4]">
                    GEMINI_API_KEY
                  </span>{' '}
                  no <span className="font-mono">.env</span> local ou em Settings &gt; Secrets.
                </>
              )}
            </p>
            {!isDesktop && (
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={keyTesting}
                  onClick={() => void handleTestGeminiKey()}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50"
                >
                  {keyTesting ? 'Testando API...' : 'Testar chave da API'}
                </button>
                {serverConfigured === false && (
                  <span className="text-xs text-amber-800 dark:text-amber-300">
                    GEMINI_API_KEY ainda não detectada no servidor.
                  </span>
                )}
                {keyTestResult && (
                  <span
                    className={`text-xs ${
                      keyTestResult.ok
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-red-700 dark:text-red-300'
                    }`}
                  >
                    {keyTestResult.text}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Tipo de mapa padrão + resolução de saída Gemini */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-2">
              <label
                htmlFor="default-map-type"
                className="text-xs font-semibold text-[#1C1F26] dark:text-[#ECEFF4] block"
              >
                Tipo de mapa padrão
              </label>
              <select
                id="default-map-type"
                value={settings.defaultMapType}
                onChange={(e) => {
                  onUpdateSettings({
                    ...settings,
                    defaultMapType: e.target.value as MapTypeId,
                  });
                  flashSaved();
                }}
                className="w-full px-3 py-2 rounded-md text-xs bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
              >
                {MAP_TYPES.map((mt) => (
                  <option key={mt.id} value={mt.id}>
                    {mt.rotulo}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                Aplica regras específicas de OCR, tradução e preservação geográfica.
              </p>
            </div>

            <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-2">
              <label
                htmlFor="gemini-image-size"
                className="text-xs font-semibold text-[#1C1F26] dark:text-[#ECEFF4] block"
              >
                Resolução de saída de imagem (Gemini)
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['1K', '2K', '4K'] as GeminiImageSize[]).map((sz) => {
                  const active = settings.geminiImageSize === sz;
                  return (
                    <button
                      key={sz}
                      id={sz === '1K' ? 'gemini-image-size' : undefined}
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ ...settings, geminiImageSize: sz });
                        flashSaved();
                      }}
                      className={`py-2 rounded-md text-xs font-semibold border transition-colors ${
                        active
                          ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/15 text-[#8F651A] dark:text-[#E2B45E]'
                          : 'border-[#D4D0C5] dark:border-[#262C38] text-[#59606E] dark:text-[#96A0B2] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330]'
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                Recomendado <strong>2K ou 4K</strong> para impressão em tecido (requer Nano Banana 3, 2.1 ou Pro).
              </p>
            </div>
          </div>

          {/* Modelos Gemini por operação */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                  Modelos Gemini por operação
                </h3>
                <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
                  Clique em uma sugestão oficial ou digite qualquer ID de modelo.
                </p>
              </div>
              <button
                type="button"
                onClick={resetModels}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Restaurar padrão
              </button>
            </div>

            <div className="divide-y divide-[#E4E1D9] dark:divide-[#202633] border border-[#DCD9D0] dark:border-[#232936] rounded-lg bg-[#FAF9F6] dark:bg-[#151921]">
              {GEMINI_OPERATIONS_META.map((op) => {
                const suggestions =
                  op.tipo === 'texto'
                    ? GEMINI_TEXT_MODEL_SUGGESTIONS
                    : op.tipo === 'imagem'
                      ? GEMINI_IMAGE_MODEL_SUGGESTIONS
                      : [];
                return (
                  <div key={op.chave} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <label
                          htmlFor={`model-${op.chave}`}
                          className="text-sm font-medium text-[#1C1F26] dark:text-[#ECEFF4] block"
                        >
                          {op.rotulo}
                        </label>
                        <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
                          {op.descricao}
                        </p>
                      </div>
                      <input
                        id={`model-${op.chave}`}
                        type="text"
                        value={settings.geminiModels[op.chave]}
                        onChange={(e) => setModel(op.chave, e.target.value)}
                        placeholder="Defina o identificador do modelo"
                        spellCheck={false}
                        className="w-full sm:w-64 shrink-0 px-3 py-2 rounded-md text-xs font-mono bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] placeholder:text-[#7A8190] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
                      />
                    </div>
                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {suggestions.map((sug) => {
                          const isCurrent = settings.geminiModels[op.chave] === sug.id;
                          return (
                            <button
                              key={sug.id}
                              type="button"
                              title={sug.nota}
                              onClick={() => setModel(op.chave, sug.id)}
                              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                isCurrent
                                  ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#B8862D]/12 text-[#8F651A] dark:text-[#E2B45E]'
                                  : 'border-[#DCD9D0] dark:border-[#262C38] text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                              }`}
                            >
                              {sug.rotulo}
                              {sug.maxImageSize ? ` (${sug.maxImageSize})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Seção exclusiva para Desktop (Electron): LocalProvider completo (AMD / sem CUDA) */}
        {isDesktop && localProvider && (
          <>
            <hr className="border-[#DCD9D0] dark:border-[#232936]" />
            <section className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4] flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#B8862D] dark:text-[#D4A14A]" aria-hidden="true" />
                  {localProvider.nome}
                </h2>
                <p className="text-sm text-[#59606E] dark:text-[#96A0B2]">
                  {localProvider.descricao} Todas as requisições locais passam pelo processo principal do Electron. Se uma operação local falhar, o aplicativo avisa e nunca envia à nuvem sem sua confirmação.
                </p>
              </div>

              {/* ComfyUI */}
              <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                    Conexão com ComfyUI (AMD / DirectML ou CPU)
                  </h3>
                  <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
                    Informe o endereço do ComfyUI em execução no seu PC (ex.: <span className="font-mono">http://127.0.0.1:8188</span>).
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={effectiveLocalConfig.comfyUrl}
                    onChange={(e) =>
                      updateLocal({ ...effectiveLocalConfig, comfyUrl: e.target.value })
                    }
                    placeholder="http://127.0.0.1:8188"
                    spellCheck={false}
                    className="flex-1 px-3 py-2 rounded-md text-xs font-mono bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
                  />
                  <button
                    type="button"
                    disabled={comfyTesting}
                    onClick={() => void handleTestComfy()}
                    className="px-4 py-2 rounded-md text-xs font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] disabled:opacity-50 whitespace-nowrap"
                  >
                    {comfyTesting ? 'Testando...' : 'Testar conexão'}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <div className="space-y-0.5">
                    <label
                      htmlFor="local-tile-size"
                      className="text-xs font-medium text-[#2A2F3A] dark:text-[#D5DBE7] block"
                    >
                      Tamanho dos blocos para economizar memória de vídeo (VRAM)
                    </label>
                    <p className="text-[11px] text-[#59606E] dark:text-[#8D96A8]">
                      Mapas maiores que esse valor são processados em blocos com sobreposição.
                    </p>
                  </div>
                  <select
                    id="local-tile-size"
                    value={effectiveLocalConfig.tileSize}
                    onChange={(e) =>
                      updateLocal({
                        ...effectiveLocalConfig,
                        tileSize: Number(e.target.value),
                      })
                    }
                    className="w-full sm:w-36 px-3 py-1.5 rounded-md text-xs font-mono bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4]"
                  >
                    {TILE_SIZE_OPTIONS.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} px
                      </option>
                    ))}
                  </select>
                </div>

                {comfyResult && (
                  <div
                    className={`p-3 rounded-md border text-xs space-y-2 ${
                      comfyResult.conectado
                        ? 'border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-200'
                    }`}
                  >
                    {comfyResult.conectado ? (
                      <>
                        <p className="font-semibold">
                          Conectado ao ComfyUI
                          {comfyResult.dispositivo ? ` — ${comfyResult.dispositivo}` : ''}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                          <div>
                            <span className="font-semibold block">
                              Checkpoints ({comfyResult.modelos.checkpoints.length})
                            </span>
                            <span className="font-mono break-all opacity-90">
                              {comfyResult.modelos.checkpoints.slice(0, 4).join(', ') || 'Nenhum'}
                            </span>
                          </div>
                          <div>
                            <span className="font-semibold block">
                              Upscale ({comfyResult.modelos.upscaleModels.length})
                            </span>
                            <span className="font-mono break-all opacity-90">
                              {comfyResult.modelos.upscaleModels.slice(0, 4).join(', ') || 'Nenhum'}
                            </span>
                          </div>
                          <div>
                            <span className="font-semibold block">
                              ControlNet ({comfyResult.modelos.controlNets.length})
                            </span>
                            <span className="font-mono break-all opacity-90">
                              {comfyResult.modelos.controlNets.slice(0, 4).join(', ') || 'Nenhum'}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p>{comfyResult.erro || 'Não foi possível conectar ao ComfyUI.'}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Workflows API */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                  Workflows do ComfyUI (formato API JSON)
                </h3>
                {renderWorkflowEditor(
                  'ampliar',
                  'Ampliar / Melhorar',
                  'Ex.: RealESRGAN x4plus anime 6B. Mapeie o nó de entrada, modelo e saída.'
                )}
                {renderWorkflowEditor(
                  'colorir',
                  'Colorir',
                  'Ex.: SDXL + ControlNet de linhas. Mapeie entrada, prompt positivo, modelo e saída.'
                )}
              </div>

              {/* Serviço Python opcional */}
              <div className="p-4 rounded-lg border border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#151921] space-y-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                    Serviço Python opcional (PaddleOCR e LaMa — sem CUDA)
                  </h3>
                  <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
                    Script em <span className="font-mono">local-ai-service/app.py</span> configurado para CPU / AMD por padrão.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={effectiveLocalConfig.pythonUrl}
                    onChange={(e) =>
                      updateLocal({ ...effectiveLocalConfig, pythonUrl: e.target.value })
                    }
                    placeholder="http://127.0.0.1:8765"
                    spellCheck={false}
                    className="flex-1 px-3 py-2 rounded-md text-xs font-mono bg-[#F3F2EE] dark:bg-[#0E1116] border border-[#D4D0C5] dark:border-[#262C38] text-[#1C1F26] dark:text-[#ECEFF4] focus:outline-none focus:border-[#B8862D] dark:focus:border-[#D4A14A]"
                  />
                  <button
                    type="button"
                    disabled={pythonTesting}
                    onClick={() => void handleTestPython()}
                    className="px-4 py-2 rounded-md text-xs font-semibold border border-[#D4D0C5] dark:border-[#2C3444] text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-50 whitespace-nowrap"
                  >
                    {pythonTesting ? 'Testando...' : 'Testar serviço Python'}
                  </button>
                </div>

                {pythonResult && (
                  <div
                    className={`p-3 rounded-md border text-xs ${
                      pythonResult.conectado
                        ? 'border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                        : 'border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-200'
                    }`}
                  >
                    {pythonResult.conectado ? (
                      <p>
                        Conectado ({pythonResult.dispositivo || 'CPU'}). PaddleOCR:{' '}
                        <strong>{pythonResult.ocrDisponivel ? 'disponível' : 'não instalado'}</strong>{' '}
                        · LaMa:{' '}
                        <strong>{pythonResult.lamaDisponivel ? 'disponível' : 'não instalado'}</strong>.
                      </p>
                    ) : (
                      <p>
                        {pythonResult.erro || 'Não foi possível conectar ao serviço Python local.'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Escolha por operação */}
              <div className="space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
                    Provedor por operação
                  </h3>
                  <p className="text-xs text-[#59606E] dark:text-[#8D96A8]">
                    Escolha onde cada operação deve rodar. Se o provedor local falhar, o envio ao Gemini só acontece se você confirmar na tela.
                  </p>
                </div>

                <div className="divide-y divide-[#E4E1D9] dark:divide-[#202633] border border-[#DCD9D0] dark:border-[#232936] rounded-lg bg-[#FAF9F6] dark:bg-[#151921]">
                  {GEMINI_OPERATIONS_META.map((op) => {
                    const selected =
                      effectiveLocalConfig.provedoresPorOperacao[op.chave] ?? 'gemini';
                    const localSupported = localProvider.suporta[op.chave];
                    return (
                      <div
                        key={op.chave}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <span className="text-sm font-medium text-[#1C1F26] dark:text-[#ECEFF4] block">
                            {op.rotulo}
                          </span>
                          {!localSupported && (
                            <span className="text-[11px] text-[#59606E] dark:text-[#8D96A8] block">
                              Tradução automática usa Gemini (ou edição manual offline).
                            </span>
                          )}
                        </div>
                        <div className="inline-flex p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38] shrink-0 self-start sm:self-auto">
                          <button
                            type="button"
                            disabled={!localSupported}
                            onClick={() => setOperationProvider(op.chave, 'local')}
                            aria-pressed={selected === 'local'}
                            className={`px-3 py-1 rounded text-xs font-semibold transition-colors disabled:opacity-40 ${
                              selected === 'local'
                                ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C]'
                                : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                            }`}
                          >
                            Local
                          </button>
                          <button
                            type="button"
                            onClick={() => setOperationProvider(op.chave, 'gemini')}
                            aria-pressed={selected === 'gemini'}
                            className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                              selected === 'gemini'
                                ? 'bg-[#1C1F26] dark:bg-[#0E1116] text-[#ECEFF4]'
                                : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                            }`}
                          >
                            Gemini
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        <hr className="border-[#DCD9D0] dark:border-[#232936]" />

        <section className="space-y-2 text-sm text-[#59606E] dark:text-[#96A0B2]">
          <h2 className="text-base font-semibold text-[#1C1F26] dark:text-[#ECEFF4]">
            Plataforma detectada
          </h2>
          <p>
            Executando em{' '}
            <span className="font-medium text-[#1C1F26] dark:text-[#ECEFF4]">
              {isDesktop ? 'Aplicativo Desktop (Windows / Electron)' : 'Navegador Web'}
            </span>
            . Os projetos e ajustes ficam armazenados no dispositivo do usuário sem sobrescrever a imagem original.
          </p>
        </section>
      </div>
    </main>
  );
};

