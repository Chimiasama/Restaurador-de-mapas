import { base64ToBlob } from '../image/alignmentCheck';
import {
  deduplicateDetections,
  mapTileDetectionsToGlobal,
  sliceImageIntoTiles,
  type RawModelTextDetection,
} from '../image/tiling';
import type { LocalAiConfig } from '../platform/detectPlatform';
import type {
  AICapabilityMap,
  AIProvider,
  ColorizeInput,
  DetectedTextRegion,
  EraseTextInput,
  ImagePayload,
  TranslatedTextRegion,
  TranslateTextInput,
  UpscaleInput,
} from './types';

export interface LocalProviderOptions {
  getConfig: () => LocalAiConfig;
}

const LOCAL_STYLE_PROMPTS: Record<string, string> = {
  pergaminho: 'classic antique parchment RPG map, muted sage greens, dusty slate blue water, warm sepia ink',
  aquarela: 'soft hand-painted watercolor fantasy map, delicate blue water washes, olive forest, crisp black ink lines',
  realista: 'realistic natural cartography colors, deep ocean blue, forest greens, rocky brown mountains',
  masmorra: 'dark fantasy dungeon map, cool slate stone floor, damp grey-blue walls, subtle warm torchlight',
  neve: 'winter frost RPG map, pale glacial white and ice blue, snow-dusted evergreens, slate water',
  deserto: 'arid desert RPG map, golden dunes, ochre sandstone mesas, teal oasis water',
  vulcao: 'volcanic ashlands RPG map, dark basalt stone, smoky grey mountains, restrained ember accents',
};

/**
 * Provedor de IA local (ComfyUI + serviço Python opcional PaddleOCR/LaMa).
 * Existe e é instanciado EXCLUSIVAMENTE quando `isDesktop === true`.
 * Todas as chamadas passam pelo processo principal do Electron.
 */
export class LocalProvider implements AIProvider {
  readonly id = 'local';
  readonly nome = 'IA Local (ComfyUI / Python)';
  readonly descricao =
    'Execução 100% local no seu PC via ComfyUI (compatível com AMD / DirectML) e serviço Python opcional para PaddleOCR e LaMa.';
  readonly disponivelNaWeb = false;
  readonly emBreve = false;

  readonly suporta: AICapabilityMap = {
    detectarTexto: true,
    traduzir: false, // Tradução semântica recomenda Gemini ou revisão manual
    apagarTexto: true,
    ampliar: true,
    colorir: true,
  };

  private readonly options: LocalProviderOptions;
  private cancelRequested = false;

  constructor(options: LocalProviderOptions) {
    this.options = options;
  }

  private getApi() {
    if (typeof window === 'undefined' || !window.desktopApi) {
      throw new Error('O provedor local está disponível somente no aplicativo Desktop (Electron).');
    }
    return window.desktopApi;
  }

  async cancelar(): Promise<void> {
    this.cancelRequested = true;
    const api = this.getApi();
    const cfg = this.options.getConfig();
    await api.comfy.cancelar(cfg.comfyUrl);
  }

  async detectarTexto(entrada: ImagePayload): Promise<DetectedTextRegion[]> {
    const api = this.getApi();
    const cfg = this.options.getConfig();
    this.cancelRequested = false;

    entrada.onProgress?.(5, 'Dividindo mapa em blocos para OCR local (PaddleOCR)...');
    const tiles = await sliceImageIntoTiles(entrada.imagem, entrada.largura, entrada.altura, {
      maxTileSize: Math.max(512, cfg.tileSize || 1024),
      overlapRatio: 0.2,
    });

    const allCandidates: ReturnType<typeof mapTileDetectionsToGlobal> = [];
    for (let i = 0; i < tiles.length; i++) {
      if (this.cancelRequested) {
        throw new Error('Detecção local cancelada pelo usuário.');
      }
      const tile = tiles[i];
      entrada.onProgress?.(
        10 + Math.round((i / tiles.length) * 80),
        `PaddleOCR analisando bloco ${i + 1} de ${tiles.length}...`
      );
      const res = await api.pythonLocal.detectarOcr(
        cfg.pythonUrl,
        tile.base64,
        tile.mimeType
      );
      const rawList = Array.isArray(res.textos) ? (res.textos as RawModelTextDetection[]) : [];
      allCandidates.push(
        ...mapTileDetectionsToGlobal(tile, rawList, entrada.largura, entrada.altura)
      );
    }

    entrada.onProgress?.(94, 'Removendo duplicatas entre blocos...');
    const result = deduplicateDetections(allCandidates);
    entrada.onProgress?.(100, `${result.length} texto(s) encontrado(s) localmente.`);
    return result;
  }

  async traduzir(_entrada: TranslateTextInput): Promise<TranslatedTextRegion[]> {
    throw new Error(
      'A tradução automática não está disponível no provedor local. Você pode editar manualmente ou confirmar o envio para o Gemini.'
    );
  }

  async apagarTexto(entrada: EraseTextInput): Promise<Blob> {
    const api = this.getApi();
    const cfg = this.options.getConfig();

    const bmp = await createImageBitmap(entrada.imagem);
    try {
      const w = bmp.width;
      const h = bmp.height;

      const imgCanvas = document.createElement('canvas');
      imgCanvas.width = w;
      imgCanvas.height = h;
      const imgCtx = imgCanvas.getContext('2d');
      if (!imgCtx) throw new Error('Falha ao preparar imagem para LaMa.');
      imgCtx.drawImage(bmp, 0, 0);

      // Gera máscara binária branca onde há textos a apagar
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = w;
      maskCanvas.height = h;
      const maskCtx = maskCanvas.getContext('2d');
      if (!maskCtx) throw new Error('Falha ao criar máscara para LaMa.');
      maskCtx.fillStyle = '#000000';
      maskCtx.fillRect(0, 0, w, h);
      maskCtx.fillStyle = '#FFFFFF';
      for (const r of entrada.regioes) {
        maskCtx.save();
        maskCtx.translate(r.x + r.largura / 2, r.y + r.altura / 2);
        maskCtx.rotate((r.angulo * Math.PI) / 180);
        const pad = Math.max(4, Math.min(r.largura, r.altura) * 0.1);
        maskCtx.fillRect(-r.largura / 2 - pad, -r.altura / 2 - pad, r.largura + pad * 2, r.altura + pad * 2);
        maskCtx.restore();
      }

      const imgB64 = imgCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
      const maskB64 = maskCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');

      entrada.onProgress?.(40, 'Executando LaMa local para apagar textos...');
      const res = await api.pythonLocal.apagarLaMa(cfg.pythonUrl, imgB64, maskB64);
      entrada.onProgress?.(100, 'Apagamento local concluído.');
      return base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
    } finally {
      bmp.close();
    }
  }

  private async runTiledComfyWorkflow(
    entrada: ImagePayload,
    kind: 'ampliar' | 'colorir',
    prompt?: string
  ): Promise<Blob> {
    const api = this.getApi();
    const cfg = this.options.getConfig();
    const imported = cfg.workflows[kind];
    if (!imported || !imported.workflow) {
      throw new Error(
        `Nenhum workflow do ComfyUI importado para "${kind}". Importe um arquivo JSON em formato API nas Configurações.`
      );
    }

    this.cancelRequested = false;
    const maxTile = Math.max(512, cfg.tileSize || 1024);
    const needsTiling = Math.max(entrada.largura, entrada.altura) > maxTile;

    if (!needsTiling) {
      entrada.onProgress?.(10, `Enviando mapa ao ComfyUI (${kind})...`);
      const bmp = await createImageBitmap(entrada.imagem);
      try {
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error('Falha ao preparar canvas.');
        ctx.drawImage(bmp, 0, 0);
        const b64 = c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');

        const res = await api.comfy.executarWorkflow({
          url: cfg.comfyUrl,
          workflow: imported.workflow,
          mapeamento: imported.mapeamento,
          imagemBase64: b64,
          mimeType: 'image/png',
          prompt,
          modelo: imported.modeloEscolhido,
        });
        entrada.onProgress?.(100, 'Concluído no ComfyUI.');
        return base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
      } finally {
        bmp.close();
      }
    }

    // Processamento em blocos com sobreposição para evitar falta de VRAM em placas AMD
    entrada.onProgress?.(5, 'Dividindo mapa em blocos para economizar memória de vídeo...');
    const tiles = await sliceImageIntoTiles(entrada.imagem, entrada.largura, entrada.altura, {
      singlePassLimit: maxTile,
      maxTileSize: maxTile,
      overlapRatio: 0.12,
    });

    const outCanvas = document.createElement('canvas');
    outCanvas.width = entrada.largura;
    outCanvas.height = entrada.altura;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Falha ao criar canvas de recomposição.');

    for (let i = 0; i < tiles.length; i++) {
      if (this.cancelRequested) {
        throw new Error('Operação cancelada pelo usuário.');
      }
      const tile = tiles[i];
      entrada.onProgress?.(
        10 + Math.round((i / tiles.length) * 82),
        `ComfyUI processando bloco ${i + 1} de ${tiles.length}...`
      );

      const res = await api.comfy.executarWorkflow({
        url: cfg.comfyUrl,
        workflow: imported.workflow,
        mapeamento: imported.mapeamento,
        imagemBase64: tile.base64,
        mimeType: tile.mimeType,
        prompt,
        modelo: imported.modeloEscolhido,
      });

      const tileBlob = base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
      const tileBmp = await createImageBitmap(tileBlob);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(tileBmp, tile.offsetX, tile.offsetY, tile.width, tile.height);
      tileBmp.close();
    }

    entrada.onProgress?.(96, 'Unindo blocos processados...');
    const finalBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem final dos blocos.'))),
        'image/png'
      );
    });
    entrada.onProgress?.(100, 'Processamento em blocos concluído no ComfyUI.');
    return finalBlob;
  }

  async ampliar(entrada: UpscaleInput): Promise<Blob> {
    return this.runTiledComfyWorkflow(entrada, 'ampliar');
  }

  async colorir(entrada: ColorizeInput): Promise<Blob> {
    const styleKey = entrada.instrucoesEstilo || 'pergaminho';
    const prompt =
      LOCAL_STYLE_PROMPTS[styleKey] || LOCAL_STYLE_PROMPTS.pergaminho;
    return this.runTiledComfyWorkflow(entrada, 'colorir', prompt);
  }
}
