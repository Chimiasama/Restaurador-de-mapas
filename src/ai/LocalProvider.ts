import { base64ToBlob } from '../image/alignmentCheck';
import { buildMergedCropRegions } from '../image/cropRegions';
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

    if (entrada.regioes.length === 0) {
      return entrada.imagem;
    }

    const bmp = await createImageBitmap(entrada.imagem);
    try {
      const w = bmp.width;
      const h = bmp.height;

      // Agrupa caixas próximas em recortes com contexto para economizar VRAM/RAM em mapas 4K/8K
      const crops = buildMergedCropRegions(entrada.regioes, w, h, {
        minMargin: 48,
        marginRatio: 0.45,
        maxCropSide: Math.min(1536, Math.max(768, cfg.tileSize || 1024)),
      });

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) throw new Error('Falha ao preparar canvas de saída para LaMa.');
      outCtx.drawImage(bmp, 0, 0);

      for (let i = 0; i < crops.length; i++) {
        const crop = crops[i];
        entrada.onProgress?.(
          Math.round((i / crops.length) * 90) + 5,
          crops.length === 1
            ? 'Executando LaMa local para apagar textos...'
            : `LaMa limpando região ${i + 1} de ${crops.length}...`
        );

        const imgCanvas = document.createElement('canvas');
        imgCanvas.width = crop.w;
        imgCanvas.height = crop.h;
        const imgCtx = imgCanvas.getContext('2d');
        if (!imgCtx) throw new Error('Falha ao preparar recorte para LaMa.');
        imgCtx.drawImage(bmp, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

        // Máscara binária branca apenas nas caixas pertencentes a este recorte
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = crop.w;
        maskCanvas.height = crop.h;
        const maskCtx = maskCanvas.getContext('2d');
        if (!maskCtx) throw new Error('Falha ao criar máscara para LaMa.');
        maskCtx.fillStyle = '#000000';
        maskCtx.fillRect(0, 0, crop.w, crop.h);
        maskCtx.fillStyle = '#FFFFFF';
        for (const rIdx of crop.indices) {
          const r = entrada.regioes[rIdx];
          if (!r) continue;
          maskCtx.save();
          maskCtx.translate(r.x - crop.x + r.largura / 2, r.y - crop.y + r.altura / 2);
          maskCtx.rotate((r.angulo * Math.PI) / 180);
          const pad = Math.max(4, Math.min(r.largura, r.altura) * 0.12);
          maskCtx.fillRect(
            -r.largura / 2 - pad,
            -r.altura / 2 - pad,
            r.largura + pad * 2,
            r.altura + pad * 2
          );
          maskCtx.restore();
        }

        const imgB64 = imgCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
        const maskB64 = maskCanvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');

        const res = await api.pythonLocal.apagarLaMa(cfg.pythonUrl, imgB64, maskB64);
        const patchedBlob = base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
        const patchedBmp = await createImageBitmap(patchedBlob);

        try {
          // Compõe SOMENTE os pixels dentro da máscara suave — pixels fora da caixa ficam 100% intactos!
          const maskedPatch = document.createElement('canvas');
          maskedPatch.width = crop.w;
          maskedPatch.height = crop.h;
          const mpCtx = maskedPatch.getContext('2d');
          if (!mpCtx) throw new Error('Falha ao compor recorte limpo.');

          // Desenha máscara com leve blur como alpha via pixel buffer
          const maskData = maskCtx.getImageData(0, 0, crop.w, crop.h);
          const alphaMask = document.createElement('canvas');
          alphaMask.width = crop.w;
          alphaMask.height = crop.h;
          const amCtx = alphaMask.getContext('2d');
          if (amCtx) {
            for (let p = 0; p < maskData.data.length; p += 4) {
              const v = maskData.data[p];
              maskData.data[p] = 255;
              maskData.data[p + 1] = 255;
              maskData.data[p + 2] = 255;
              maskData.data[p + 3] = v;
            }
            amCtx.putImageData(maskData, 0, 0);
            mpCtx.drawImage(alphaMask, 0, 0);
            mpCtx.globalCompositeOperation = 'source-in';
            mpCtx.drawImage(patchedBmp, 0, 0, crop.w, crop.h);
            mpCtx.globalCompositeOperation = 'source-over';
            outCtx.drawImage(maskedPatch, crop.x, crop.y);
          } else {
            outCtx.drawImage(patchedBmp, crop.x, crop.y, crop.w, crop.h);
          }
        } finally {
          patchedBmp.close();
        }
      }

      entrada.onProgress?.(100, `Limpeza LaMa concluída (${crops.length} região/ões).`);
      return await new Promise<Blob>((resolve, reject) => {
        outCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Falha ao exportar mapa limpo pelo LaMa.'))),
          'image/png'
        );
      });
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

    // Processamento em blocos com sobreposição para evitar falta de VRAM e eliminar costuras
    entrada.onProgress?.(5, 'Dividindo mapa em blocos com sobreposição...');
    const overlapRatio = 0.12;
    const tiles = await sliceImageIntoTiles(entrada.imagem, entrada.largura, entrada.altura, {
      singlePassLimit: maxTile,
      maxTileSize: maxTile,
      overlapRatio,
    });

    // Acumuladores criados após o 1º tile para respeitar o fator real de upscale (ex.: 2x / 4x)
    let outW = 0;
    let outH = 0;
    let scaleX = 1;
    let scaleY = 1;
    let sumR: Float32Array | null = null;
    let sumG: Float32Array | null = null;
    let sumB: Float32Array | null = null;
    let sumW: Float32Array | null = null;

    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
    if (!tempCtx) throw new Error('Falha ao criar canvas auxiliar para mistura de blocos.');

    for (let i = 0; i < tiles.length; i++) {
      if (this.cancelRequested) {
        throw new Error('Operação cancelada pelo usuário.');
      }
      const tile = tiles[i];
      entrada.onProgress?.(
        10 + Math.round((i / tiles.length) * 80),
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

      try {
        if (!sumR || !sumG || !sumB || !sumW) {
          // Detecta fator real retornado pelo workflow (1x na colorização, 2x/4x no Real-ESRGAN)
          scaleX = Math.max(1, Math.round((tileBmp.width / tile.width) * 100) / 100);
          scaleY = Math.max(1, Math.round((tileBmp.height / tile.height) * 100) / 100);
          // Normaliza fatores próximos de inteiros (ex.: 3.99 -> 4, 2.01 -> 2)
          for (const snap of [1, 2, 3, 4]) {
            if (Math.abs(scaleX - snap) < 0.08) scaleX = snap;
            if (Math.abs(scaleY - snap) < 0.08) scaleY = snap;
          }
          outW = Math.round(entrada.largura * scaleX);
          outH = Math.round(entrada.altura * scaleY);
          const totalPixels = outW * outH;
          if (totalPixels > 220_000_000) {
            throw new Error(
              `Saída ampliada (${outW}×${outH} px) excede o limite seguro de memória do aplicativo (220 MP). Reduza o fator de upscale no workflow.`
            );
          }
          sumR = new Float32Array(totalPixels);
          sumG = new Float32Array(totalPixels);
          sumB = new Float32Array(totalPixels);
          sumW = new Float32Array(totalPixels);
        }

        const dstX = Math.round(tile.offsetX * scaleX);
        const dstY = Math.round(tile.offsetY * scaleY);
        const dstW = Math.min(outW - dstX, Math.round(tile.width * scaleX));
        const dstH = Math.min(outH - dstY, Math.round(tile.height * scaleY));
        if (dstW <= 0 || dstH <= 0) continue;

        tempCanvas.width = dstW;
        tempCanvas.height = dstH;
        tempCtx.clearRect(0, 0, dstW, dstH);
        tempCtx.imageSmoothingEnabled = true;
        tempCtx.imageSmoothingQuality = 'high';
        tempCtx.drawImage(tileBmp, 0, 0, dstW, dstH);
        const tilePixels = tempCtx.getImageData(0, 0, dstW, dstH).data;

        // Largura da faixa de feathering (somente nas bordas internas que sobrepõem outro bloco)
        const featherX = Math.max(8, Math.round(dstW * overlapRatio * 0.65));
        const featherY = Math.max(8, Math.round(dstH * overlapRatio * 0.65));

        for (let ly = 0; ly < dstH; ly++) {
          let wy = 1;
          if (!tile.isEdgeYStart && ly < featherY) {
            wy = 0.5 - 0.5 * Math.cos((Math.PI * (ly + 0.5)) / featherY);
          } else if (!tile.isEdgeYEnd && ly >= dstH - featherY) {
            const d = dstH - 1 - ly;
            wy = 0.5 - 0.5 * Math.cos((Math.PI * (d + 0.5)) / featherY);
          }

          const gy = dstY + ly;
          const rowGlobal = gy * outW;
          const rowLocal = ly * dstW * 4;

          for (let lx = 0; lx < dstW; lx++) {
            let wx = 1;
            if (!tile.isEdgeXStart && lx < featherX) {
              wx = 0.5 - 0.5 * Math.cos((Math.PI * (lx + 0.5)) / featherX);
            } else if (!tile.isEdgeXEnd && lx >= dstW - featherX) {
              const d = dstW - 1 - lx;
              wx = 0.5 - 0.5 * Math.cos((Math.PI * (d + 0.5)) / featherX);
            }

            const weight = Math.max(0.001, wx * wy);
            const gIdx = rowGlobal + dstX + lx;
            const pIdx = rowLocal + lx * 4;

            sumR[gIdx] += tilePixels[pIdx] * weight;
            sumG[gIdx] += tilePixels[pIdx + 1] * weight;
            sumB[gIdx] += tilePixels[pIdx + 2] * weight;
            sumW[gIdx] += weight;
          }
        }
      } finally {
        tileBmp.close();
      }
    }

    if (!sumR || !sumG || !sumB || !sumW || outW === 0 || outH === 0) {
      throw new Error('Nenhum bloco retornado pelo ComfyUI.');
    }

    entrada.onProgress?.(94, `Unindo blocos com suavização (${outW}×${outH} px)...`);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Falha ao criar canvas de recomposição.');

    const outImg = outCtx.createImageData(outW, outH);
    const outData = outImg.data;
    const totalPixels = outW * outH;
    for (let p = 0; p < totalPixels; p++) {
      const w = sumW[p];
      const di = p * 4;
      if (w > 0) {
        outData[di] = Math.round(sumR[p] / w);
        outData[di + 1] = Math.round(sumG[p] / w);
        outData[di + 2] = Math.round(sumB[p] / w);
        outData[di + 3] = 255;
      } else {
        outData[di + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);

    const finalBlob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem final dos blocos.'))),
        'image/png'
      );
    });
    entrada.onProgress?.(100, `Processamento concluído (${outW}×${outH} px).`);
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
