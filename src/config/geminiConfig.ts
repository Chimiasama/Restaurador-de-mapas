import type { AIOperationName, GeminiModelsConfig } from '../types/app';

/**
 * Configuração padrão dos nomes dos modelos Gemini.
 * Todos os nomes podem ser alterados livremente na tela de Configurações.
 */
export const DEFAULT_GEMINI_MODELS: GeminiModelsConfig = {
  detectarTexto: 'gemini-helium',
  traduzir: 'gemini-helium',
  apagarTexto: '',
  ampliar: 'gemini-3.1-flash-lite-image',
  colorir: 'gemini-3.1-flash-lite-image',
};

export interface GeminiOperationMeta {
  chave: AIOperationName;
  rotulo: string;
  descricao: string;
}

export const GEMINI_OPERATIONS_META: GeminiOperationMeta[] = [
  {
    chave: 'detectarTexto',
    rotulo: 'Detectar texto',
    descricao: 'Identifica rótulos, títulos e números originais no mapa.',
  },
  {
    chave: 'traduzir',
    rotulo: 'Traduzir',
    descricao: 'Traduz os textos detectados do inglês para o português.',
  },
  {
    chave: 'apagarTexto',
    rotulo: 'Apagar texto',
    descricao: 'Prepara a área original do rótulo preservando o traço ao redor.',
  },
  {
    chave: 'ampliar',
    rotulo: 'Ampliar',
    descricao: 'Aumento de resolução assistido por IA (futura Fase 2+).',
  },
  {
    chave: 'colorir',
    rotulo: 'Colorir',
    descricao: 'Colorização preservando paredes, rios, estradas e símbolos.',
  },
];
