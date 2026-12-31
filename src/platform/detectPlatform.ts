import type {
  AIOperationName,
  ColorizeStyleId,
  FogSettings,
  GridSettings,
  ImageAdjustments,
  PrintFogState,
  SavedAlignmentSummary,
  SavedPoiState,
  SavedTranslationState,
} from '../types/app';

export type ProviderChoice = 'local' | 'gemini';

export interface ComfyNodeFieldMapping {
  nodeId: string;
  field: string;
}

export interface ComfyWorkflowMapping {
  imagemEntrada?: ComfyNodeFieldMapping;
  promptPositivo?: ComfyNodeFieldMapping;
  modeloSelecionado?: ComfyNodeFieldMapping;
  noSaida?: { nodeId: string };
}

export interface ImportedComfyWorkflow {
  nomeArquivo: string;
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
  mapeamento: ComfyWorkflowMapping;
  modeloEscolhido?: string;
}

export interface LocalAiConfig {
  comfyUrl: string;
  pythonUrl: string;
  tileSize: number;
  provedoresPorOperacao: Record<AIOperationName, ProviderChoice>;
  workflows: {
    ampliar: ImportedComfyWorkflow | null;
    colorir: ImportedComfyWorkflow | null;
  };
}

export interface ComfyTestResult {
  conectado: boolean;
  url: string;
  dispositivo?: string;
  erro?: string;
  modelos: {
    checkpoints: string[];
    upscaleModels: string[];
    controlNets: string[];
  };
}

export interface PythonTestResult {
  conectado: boolean;
  url: string;
  ocrDisponivel?: boolean;
  lamaDisponivel?: boolean;
  dispositivo?: string;
  erro?: string;
}

export interface DesktopConfigInfo {
  versao: string;
  plataforma: string;
  pastaProjetos: string;
  criptografiaDisponivel: boolean;
  temChaveGemini: boolean;
}

export interface DesktopProjectMeta {
  id: string;
  nome: string;
  mimeType: string;
  largura: number;
  altura: number;
  tamanhoBytes: number;
  ajustes: ImageAdjustments;
  traducao?: SavedTranslationState;
  grade?: GridSettings;
  pois?: SavedPoiState;
  nevoa?: FogSettings;
  nevoaImpressao?: PrintFogState;
  colorizacao?: {
    estilo: ColorizeStyleId;
    intensidade: number;
    ativa: boolean;
    modoCriativo?: boolean;
    alinhamento: SavedAlignmentSummary | null;
  } | null;
  melhoria?: {
    ativa: boolean;
    alinhamento: SavedAlignmentSummary | null;
  } | null;
  criadoEm: number;
  atualizadoEm: number;
  miniaturaBase64?: string | null;
}

export interface DesktopProjectFull extends DesktopProjectMeta {
  imagemBytes: Uint8Array;
  miniaturaBytes: Uint8Array | null;
  colorizacaoBytes?: Uint8Array | null;
  melhoriaBytes?: Uint8Array | null;
  fundoLimpoBytes?: Uint8Array | null;
}

export interface DesktopApiBridge {
  versao: string;
  plataforma: string;

  obterConfig(): Promise<DesktopConfigInfo>;
  escolherPastaProjetos(): Promise<string | null>;
  abrirPastaProjetos(): Promise<boolean>;

  chaveGemini: {
    salvar(apiKey: string): Promise<{ salvo: boolean }>;
    remover(): Promise<{ removido: boolean }>;
    obterStatus(): Promise<{ criptografiaDisponivel: boolean; temChaveGemini: boolean }>;
  };

  localConfig: {
    obter(): Promise<LocalAiConfig>;
    salvar(cfg: LocalAiConfig): Promise<{ salvo: boolean }>;
  };

  comfy: {
    testarConexao(url: string): Promise<ComfyTestResult>;
    executarWorkflow(req: {
      url: string;
      workflow: Record<string, unknown>;
      mapeamento: ComfyWorkflowMapping;
      imagemBase64: string;
      mimeType: string;
      prompt?: string;
      modelo?: string;
    }): Promise<{ imagemBase64: string; mimeType: string }>;
    cancelar(url: string): Promise<{ cancelado: boolean }>;
  };

  pythonLocal: {
    testarConexao(url: string): Promise<PythonTestResult>;
    detectarOcr(
      url: string,
      imagemBase64: string,
      mimeType: string
    ): Promise<{ textos: unknown[] }>;
    apagarLaMa(
      url: string,
      imagemBase64: string,
      mascaraBase64: string
    ): Promise<{ imagemBase64: string; mimeType: string }>;
  };

  projetos: {
    listar(): Promise<DesktopProjectMeta[]>;
    obter(id: string): Promise<DesktopProjectFull | null>;
    salvar(payload: {
      id: string;
      nome: string;
      mimeType: string;
      largura: number;
      altura: number;
      tamanhoBytes: number;
      ajustes: ImageAdjustments;
      traducao?: SavedTranslationState;
      grade?: GridSettings;
      pois?: SavedPoiState;
      nevoa?: FogSettings;
      nevoaImpressao?: PrintFogState;
      colorizacao?: {
        estilo: ColorizeStyleId;
        intensidade: number;
        ativa: boolean;
        modoCriativo?: boolean;
        alinhamento: SavedAlignmentSummary | null;
      } | null;
      melhoria?: {
        ativa: boolean;
        alinhamento: SavedAlignmentSummary | null;
      } | null;
      criadoEm: number;
      atualizadoEm: number;
      imagemBytes?: Uint8Array;
      miniaturaBytes?: Uint8Array | null;
      colorizacaoBytes?: Uint8Array | null;
      melhoriaBytes?: Uint8Array | null;
      fundoLimpoBytes?: Uint8Array | null;
    }): Promise<DesktopProjectMeta>;
    renomear(id: string, novoNome: string): Promise<DesktopProjectMeta>;
    excluir(id: string): Promise<{ excluido: boolean }>;
  };

  gemini: {
    testarChave(modelo?: string): Promise<{ ok: boolean; modeloTestado: string; mensagem: string }>;
    detectarTexto(body: unknown): Promise<{ textos: unknown[] }>;
    traduzir(body: unknown): Promise<{ traducoes: unknown[] }>;
    colorir(body: unknown): Promise<{ imagemBase64: string; mimeType: string }>;
    melhorar(body: unknown): Promise<{ imagemBase64: string; mimeType: string }>;
    criarMapa(body: unknown): Promise<{ imagemBase64: string; mimeType: string }>;
  };
}

declare global {
  interface Window {
    desktopApi?: DesktopApiBridge;
  }
}

/**
 * Verdadeiro somente quando executado dentro do empacotamento desktop (Electron)
 * que expõe `window.desktopApi` via preload com contextIsolation.
 */
export function isDesktopPlatform(): boolean {
  return typeof window !== 'undefined' && Boolean(window.desktopApi);
}

export const isDesktop: boolean = isDesktopPlatform();

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfig = {
  comfyUrl: 'http://127.0.0.1:8188',
  pythonUrl: 'http://127.0.0.1:8765',
  tileSize: 1024,
  provedoresPorOperacao: {
    detectarTexto: 'gemini',
    traduzir: 'gemini',
    apagarTexto: 'local',
    ampliar: 'local',
    colorir: 'local',
  },
  workflows: {
    ampliar: null,
    colorir: null,
  },
};
