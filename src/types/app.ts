export type ThemeMode = 'dark' | 'light';

export type AppView = 'editor' | 'projetos' | 'configuracoes';

export type EditorMode = 'ajustes' | 'traducao' | 'colorir' | 'grade' | 'poi' | 'jogadores';

export type ColorizeStyleId =
  | 'pergaminho'
  | 'aquarela'
  | 'realista'
  | 'masmorra'
  | 'neve'
  | 'deserto'
  | 'vulcao';

export type MapTypeId =
  | 'mundo'
  | 'geopolitico'
  | 'cidade'
  | 'dungeon'
  | 'hexcrawl';

export type LabelCategory =
  | 'oceano'
  | 'mar'
  | 'baia'
  | 'rio'
  | 'lago'
  | 'montanha'
  | 'floresta'
  | 'deserto'
  | 'pantano'
  | 'regiao'
  | 'reino'
  | 'cidade'
  | 'estrada'
  | 'legenda'
  | 'bussola'
  | 'numero'
  | 'outro';

export type GeminiImageSize = '1K' | '2K' | '4K';

export type AIOperationName =
  | 'detectarTexto'
  | 'traduzir'
  | 'apagarTexto'
  | 'ampliar'
  | 'colorir';

export interface GeminiModelsConfig {
  detectarTexto: string;
  traduzir: string;
  apagarTexto: string;
  ampliar: string;
  colorir: string;
}

export interface AppSettings {
  theme: ThemeMode;
  geminiApiKey: string;
  geminiModels: GeminiModelsConfig;
  geminiImageSize: GeminiImageSize;
  defaultMapType: MapTypeId;
}

export interface ImageAdjustments {
  brilho: number; // -100 a 100
  contraste: number; // -100 a 100
  nivelPreto: number; // 0 a 245
  nivelGamma: number; // 0.25 a 3.0
  nivelBranco: number; // 10 a 255
  nitidez: number; // 0 a 100
  reducaoRuido: number; // 0 a 100
  pretoEBranco: boolean;
  limpezaAmarelado: number; // 0 a 100
}

export type TranslationItemStatus = 'pendente' | 'aprovado' | 'ignorado';

export type FantasyFontId =
  | 'cinzel'
  | 'im-fell'
  | 'uncial'
  | 'medieval'
  | 'garamond'
  | 'fraunces'
  | 'dm-sans';

export interface TranslationItem {
  id: string;
  textoOriginal: string;
  textoTraduzido: string;
  /** Categoria cartográfica detectada (opcional p/ compatibilidade com projetos antigos) */
  categoria?: LabelCategory;
  /** Caixa delimitadora em pixels absolutos da imagem original */
  x: number;
  y: number;
  largura: number;
  altura: number;
  /** Rotação em graus (-180 a 180, sentido horário) */
  angulo: number;
  /** Tamanho base estimado em pixels da imagem original */
  tamanho: number;
  /** Cor da tinta em hexadecimal */
  cor: string;
  /** Curvatura do arco (-100 arco para baixo, 0 reto, +100 arco para cima) */
  curvatura: number;
  /** Pontos de controle absolutos (mapa) para curvas multi-ponto (ex.: rios sinuosos) */
  curvaPontos?: Array<{ x: number; y: number }>;
  fonte: FantasyFontId;
  ajusteAutomatico: boolean;
  escalaManual: number; // multiplicador 0.4..2.5 quando auto-fit desativado ou ajuste fino
  negrito: boolean;
  maiusculas: boolean;
  espacamento: number; // tracking em em (-0.05..0.3)
  contornoCor: string;
  contornoEspessura: number; // em % do tamanho da fonte (0..22)
  apagarOriginal: boolean;
  status: TranslationItemStatus;
  manual: boolean;
}

export interface GlossaryEntry {
  id: string;
  original: string;
  traducao: string;
  manterOriginal: boolean;
}

export interface ManualBrushStroke {
  id: string;
  modo: 'limpar' | 'restaurar';
  raio: number; // em pixels da imagem original
  pontos: Array<{ x: number; y: number }>;
}

export interface SavedTranslationState {
  itens: TranslationItem[];
  pinceis: ManualBrushStroke[];
  exibirTextoTraduzido: boolean;
  exibirLimpezaFundo: boolean;
  tipoMapa?: MapTypeId;
  glossarioProjeto?: GlossaryEntry[];
  fundoLimpoBlob?: Blob | null;
}

export type GridType = 'quadrado' | 'hex-plano' | 'hex-pontudo';

export type GridLineStyle = 'solida' | 'tracejada' | 'pontilhada';

export interface GridSettings {
  ativa: boolean;
  tipo: GridType;
  /** Tamanho da célula em pixels originais (lado do quadrado ou distância entre lados paralelos do hexágono) */
  tamanhoCelula: number;
  /** Espessura da linha em pixels originais */
  espessuraLinha: number;
  cor: string;
  /** Opacidade de 5 a 100% */
  opacidade: number;
  estiloLinha: GridLineStyle;
  /** Deslocamento horizontal em pixels originais */
  offsetX: number;
  /** Deslocamento vertical em pixels originais */
  offsetY: number;
  /** Rotação fina em graus (-15 a +15) para alinhar mapas escaneados levemente tortos */
  rotacao: number;
  /** Exibe coordenadas discretas (A1, B2 ou 0101) */
  coordenadas: boolean;
  /** Subdivisão 2x2 dentro de quadrados */
  subdivisoes: boolean;
}

export type PoiIconId =
  | 'taverna'
  | 'armadilha'
  | 'tesouro'
  | 'calabouco'
  | 'torre'
  | 'cidade'
  | 'encontro'
  | 'misterio';

export interface PoiMarker {
  id: string;
  /** Posição central em pixels absolutos da imagem original */
  x: number;
  y: number;
  icone: PoiIconId;
  titulo: string;
  nota: string;
  cor: string;
  /** Diâmetro do marcador em pixels originais */
  tamanho: number;
  exibirRotulo: boolean;
  /** Se verdadeiro, pode ser ocultado no modo de visão dos jogadores */
  somenteMestre: boolean;
}

export interface SavedPoiState {
  itens: PoiMarker[];
  exibirMarcadores: boolean;
  ocultarSomenteMestre: boolean;
}

export type FogToolMode =
  | 'off'
  | 'rect-ocultar'
  | 'rect-revelar'
  | 'pincel-ocultar'
  | 'pincel-revelar';

export type FogViewMode = 'mestre' | 'jogadores';

export type FogShape =
  | {
      id: string;
      tipo: 'rect';
      acao: 'ocultar' | 'revelar';
      x: number;
      y: number;
      largura: number;
      altura: number;
    }
  | {
      id: string;
      tipo: 'brush';
      acao: 'ocultar' | 'revelar';
      raio: number;
      pontos: Array<{ x: number; y: number }>;
    };

export interface FogSettings {
  ativa: boolean;
  modoVisualizacao: FogViewMode;
  opacidadeMestre: number; // 20 a 85%
  cor: string;
  ocultarPoisMestre: boolean;
  formas: FogShape[];
}

export type PrintFogToolMode =
  | 'selecionar'
  | 'retangulo'
  | 'poligono'
  | 'pincel'
  | 'calibrar';

export type PrintFogShapeKind = 'retangulo' | 'poligono' | 'pincel';

export type PrintPaperSize = 'a4' | 'a3' | 'carta';
export type PrintOrientation = 'retrato' | 'paisagem';
export type PrintCoverFillStyle = 'preto' | 'textura' | 'economizar';

export interface PrintPoint {
  x: number;
  y: number;
}

export interface PrintFogArea {
  id: string;
  numero: number;
  nome: string;
  ordem: number;
  tipo: PrintFogShapeKind;
  pontos: PrintPoint[];
  /** Raio do pincel em pixels originais (quando tipo === 'pincel') */
  raio?: number;
  /** Marca sala ou passagem secreta cujo formato não deve vazar na tampa */
  secreta: boolean;
  /** ID da tampa vizinha à qual esta área será fundida fisicamente */
  grupoTampaId: string | null;
  /** Se verdadeiro, a tampa física vira um bloco retangular maior para disfarçar a forma */
  disfarcarComoBloco: boolean;
  /** Folga extra em pixels originais aplicada ao bloco retangular de disfarce */
  folgaDisfarcePx: number;
}

export interface PrintPaperSettings {
  tamanho: PrintPaperSize;
  orientacao: PrintOrientation;
  margemMm: number;
  sobreposicaoMm: number;
  marcasCorte: boolean;
  identificacaoFolha: boolean;
}

export interface PrintFogConfig {
  encaixeGrid: boolean;
  /** Largura de um quadrado do grid em pixels da imagem original */
  pxPorQuadrado: number;
  /** Medida física de um quadrado do grid em cm (padrão 2,54 cm) */
  cmPorQuadrado: number;
  /** Folga extra nas bordas das tampas em mm (padrão 2 mm) */
  folgaTampaMm: number;
  estiloTampa: PrintCoverFillStyle;
  papel: PrintPaperSettings;
}

export interface PrintFogState {
  ativa: boolean;
  areas: PrintFogArea[];
  config: PrintFogConfig;
}

export interface SavedAlignmentSummary {
  correlacao: number;
  diferencaProporcao: number;
  larguraRecebida: number;
  alturaRecebida: number;
  desalinhado: boolean;
  mensagemAviso: string | null;
  piorCelula?: {
    linha: number;
    coluna: number;
    correlacao: number;
  };
  quadrantesDivergentes?: number;
}

export interface SavedColorizeState {
  imagem: Blob | null;
  estilo: ColorizeStyleId;
  intensidade: number;
  ativa: boolean;
  modoCriativo?: boolean;
  alinhamento: SavedAlignmentSummary | null;
}

export interface SavedEnhanceState {
  imagem: Blob | null;
  ativa: boolean;
  alinhamento: SavedAlignmentSummary | null;
}

export interface ProjectRecord {
  id: string;
  nome: string;
  mimeType: string;
  largura: number;
  altura: number;
  tamanhoBytes: number;
  imagemOriginal: Blob;
  miniatura: Blob | null;
  ajustes: ImageAdjustments;
  traducao?: SavedTranslationState;
  grade?: GridSettings;
  pois?: SavedPoiState;
  nevoa?: FogSettings;
  nevoaImpressao?: PrintFogState;
  colorizacao?: SavedColorizeState;
  melhoria?: SavedEnhanceState;
  criadoEm: number;
  atualizadoEm: number;
}

export interface ProjectSummary {
  id: string;
  nome: string;
  mimeType: string;
  largura: number;
  altura: number;
  tamanhoBytes: number;
  miniaturaUrl: string | null;
  ajustes: ImageAdjustments;
  qtdTraducoes: number;
  criadoEm: number;
  atualizadoEm: number;
}

export type ExportFormat = 'png' | 'jpeg' | 'webp';
export type ExportScale = 1 | 2;
export type ExportVttPreset = 'personalizado' | 'tecido' | 'roll20' | 'foundry' | 'owlbear';

export interface ExportOptions {
  formato: ExportFormat;
  escala: ExportScale;
  qualidadeJpeg: number; // 0.5 a 1.0
  nomeArquivo: string;
  incluirTraducao: boolean;
}

export interface ProcessingTaskState {
  ativa: boolean;
  rotulo: string;
  progresso: number; // 0 a 100
}

export interface ActiveDocument {
  id: string | null; // null se ainda não salvo no IndexedDB
  nome: string;
  mimeType: string;
  largura: number;
  altura: number;
  tamanhoBytes: number;
  imagemOriginal: Blob;
  previewLargura: number;
  previewAltura: number;
  previewOriginalBuffer: ImageData;
  ajustesSalvos: ImageAdjustments | null;
  traducaoSalva: SavedTranslationState | null;
  gradeSalva: GridSettings | null;
  poisSalvos: SavedPoiState | null;
  nevoaSalva: FogSettings | null;
  nevoaImpressaoSalva: PrintFogState | null;
  colorizacaoSalva: SavedColorizeState | null;
  melhoriaSalva: SavedEnhanceState | null;
  criadoEm: number;
  atualizadoEm: number;
  ehExemplo: boolean;
}
