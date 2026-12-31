import type {
  AIOperationName,
  GeminiImageSize,
  GlossaryEntry,
  LabelCategory,
  MapTypeId,
} from '../types/app';

export type AICapabilityMap = Record<AIOperationName, boolean>;

export interface ImagePayload {
  imagem: Blob;
  largura: number;
  altura: number;
  tipoMapa?: MapTypeId;
  onProgress?: (percent: number, stage: string) => void;
}

export interface DetectedTextRegion {
  id: string;
  textoOriginal: string;
  categoria?: LabelCategory;
  x: number;
  y: number;
  largura: number;
  altura: number;
  angulo: number;
  tamanho: number;
  cor: string;
  curvatura: number;
  maiusculas: boolean;
}

export interface TranslateTextInput {
  regioes: Array<{ id: string; textoOriginal: string; categoria?: LabelCategory }>;
  idiomaOrigem: 'en';
  idiomaDestino: 'pt-BR';
  glossario: GlossaryEntry[];
  tipoMapa?: MapTypeId;
}

export interface TranslatedTextRegion {
  id: string;
  textoTraduzido: string;
}

export interface EraseTextInput extends ImagePayload {
  regioes: DetectedTextRegion[];
}

export interface UpscaleInput extends ImagePayload {
  fator: 2 | 4;
  imageSize?: GeminiImageSize;
}

export interface ColorizeInput extends ImagePayload {
  instrucoesEstilo?: string;
  imageSize?: GeminiImageSize;
}

export interface AIProvider {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string;
  readonly disponivelNaWeb: boolean;
  readonly emBreve: boolean;
  readonly suporta: AICapabilityMap;

  detectarTexto(entrada: ImagePayload): Promise<DetectedTextRegion[]>;
  traduzir(entrada: TranslateTextInput): Promise<TranslatedTextRegion[]>;
  apagarTexto(entrada: EraseTextInput): Promise<Blob>;
  ampliar(entrada: UpscaleInput): Promise<Blob>;
  colorir(entrada: ColorizeInput): Promise<Blob>;
}
