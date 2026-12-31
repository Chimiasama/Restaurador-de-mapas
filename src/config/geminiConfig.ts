import type { AIOperationName, GeminiImageSize, GeminiModelsConfig } from '../types/app';

/**
 * Configuração padrão dos nomes dos modelos Gemini.
 * Todos os nomes podem ser alterados livremente na tela de Configurações.
 */
export const DEFAULT_GEMINI_MODELS: GeminiModelsConfig = {
  detectarTexto: 'gemini-helium',
  traduzir: 'gemini-helium',
  apagarTexto: '',
  ampliar: 'gemini-nano-banana-3',
  colorir: 'gemini-nano-banana-3',
};

export const DEFAULT_GEMINI_IMAGE_SIZE: GeminiImageSize = '2K';

export interface GeminiModelSuggestion {
  id: string;
  rotulo: string;
  nota: string;
  suportaImageSize?: boolean;
  maxImageSize?: GeminiImageSize;
}

export const GEMINI_TEXT_MODEL_SUGGESTIONS: GeminiModelSuggestion[] = [
  {
    id: 'gemini-helium',
    rotulo: 'Gemini Helium',
    nota: 'Padrão rápido e inteligente (free/paid tier, JSON estruturado).',
  },
  {
    id: 'gemini-3.5-flash-lite',
    rotulo: 'Gemini 3.5 Flash-Lite',
    nota: 'Alternativa de menor custo para alto volume de blocos.',
  },
];

export const GEMINI_IMAGE_MODEL_SUGGESTIONS: GeminiModelSuggestion[] = [
  {
    id: 'gemini-nano-banana-3',
    rotulo: 'Nano Banana 3',
    nota: 'Melhor fidelidade (suporta 1K, 2K e 4K — ideal para impressão em tecido).',
    suportaImageSize: true,
    maxImageSize: '4K',
  },
  {
    id: 'gemini-nano-banana-2.1',
    rotulo: 'Nano Banana 2.1',
    nota: 'Equilíbrio entre velocidade e edição fiel com máscara.',
    suportaImageSize: true,
    maxImageSize: '4K',
  },
  {
    id: 'gemini-3-pro-image',
    rotulo: 'Nano Banana Pro',
    nota: 'Acabamento de estúdio até 4K (maior custo).',
    suportaImageSize: true,
    maxImageSize: '4K',
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    rotulo: 'Nano Banana 2 Lite',
    nota: 'Mais rápido/barato, porém limitado a 1K (1024 px máx.).',
    suportaImageSize: false,
    maxImageSize: '1K',
  },
];

export function modelSupportsImageSize(modelId: string): boolean {
  const m = (modelId || '').trim().toLowerCase();
  if (!m) return false;
  if (m.includes('flash-lite-image')) return false;
  return (
    m.includes('nano-banana-3') ||
    m.includes('nano-banana-2.1') ||
    m.includes('3-pro-image')
  );
}

export interface GeminiOperationMeta {
  chave: AIOperationName;
  rotulo: string;
  descricao: string;
  tipo: 'texto' | 'imagem' | 'inpaint';
}

export const GEMINI_OPERATIONS_META: GeminiOperationMeta[] = [
  {
    chave: 'detectarTexto',
    rotulo: 'Detectar texto',
    descricao: 'Identifica rótulos, títulos, categorias geográficas e números originais no mapa.',
    tipo: 'texto',
  },
  {
    chave: 'traduzir',
    rotulo: 'Traduzir',
    descricao: 'Traduz os textos detectados do inglês para o português com glossário.',
    tipo: 'texto',
  },
  {
    chave: 'apagarTexto',
    rotulo: 'Apagar texto',
    descricao: 'Prepara a área original do rótulo preservando o traço ao redor (LaMa local recomendado).',
    tipo: 'inpaint',
  },
  {
    chave: 'ampliar',
    rotulo: 'Ampliar / Melhorar',
    descricao: 'Para upscale fiel 2x/4x use ComfyUI (Real-ESRGAN) ou limpeza suave via IA.',
    tipo: 'imagem',
  },
  {
    chave: 'colorir',
    rotulo: 'Colorir',
    descricao: 'Colorização preservando costa, rios, montanhas, estradas, paredes e símbolos.',
    tipo: 'imagem',
  },
];
