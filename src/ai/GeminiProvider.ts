import type { GeminiImageSize, GeminiModelsConfig } from '../types/app';
import {
  deduplicateDetections,
  mapTileDetectionsToGlobal,
  sliceImageIntoTiles,
  type RawModelTextDetection,
} from '../image/tiling';
import { base64ToBlob, blobToScaledBase64 } from '../image/alignmentCheck';
import { isDesktop } from '../platform/detectPlatform';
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

export interface GeminiProviderConfig {
  getApiKey: () => string;
  getModels: () => GeminiModelsConfig;
  getImageSize?: () => GeminiImageSize;
}

/**
 * Provedor Gemini:
 * - Na Web: chama as rotas seguras do servidor (`/api/gemini/*`), mantendo a chave fora do navegador.
 * - No Desktop (Electron): chama os handlers IPC do processo principal (`window.desktopApi.gemini`),
 *   que leem a chave criptografada pelo sistema operacional (safeStorage / DPAPI).
 */
export class GeminiProvider implements AIProvider {
  readonly id = 'gemini';
  readonly nome = 'Gemini';
  readonly descricao =
    'Detecção em blocos com sobreposição, tradução com glossário e categoria, colorização (até 4K no Nano Banana 3) e melhoria opcional.';
  readonly disponivelNaWeb = true;
  readonly emBreve = false;

  readonly suporta: AICapabilityMap = {
    detectarTexto: true,
    traduzir: true,
    apagarTexto: false,
    ampliar: true,
    colorir: true,
  };

  private readonly config: GeminiProviderConfig;

  constructor(config: GeminiProviderConfig) {
    this.config = config;
  }

  async testarChave(modelo?: string): Promise<{ ok: boolean; modeloTestado: string; mensagem: string }> {
    const model = modelo?.trim() || this.config.getModels().detectarTexto?.trim() || 'gemini-helium';
    if (isDesktop && window.desktopApi) {
      return window.desktopApi.gemini.testarChave(model);
    }
    const res = await fetch('/api/gemini/testar-chave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelo: model }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      modeloTestado?: string;
      mensagem?: string;
      error?: string;
    };
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || `Falha ao validar a chave (HTTP ${res.status}).`);
    }
    return {
      ok: true,
      modeloTestado: payload.modeloTestado || model,
      mensagem: payload.mensagem || `Chave válida com "${model}".`,
    };
  }

  async detectarTexto(entrada: ImagePayload): Promise<DetectedTextRegion[]> {
    entrada.onProgress?.(5, 'Dividindo mapa em blocos com sobreposição...');
    const tiles = await sliceImageIntoTiles(
      entrada.imagem,
      entrada.largura,
      entrada.altura
    );

    const model = this.config.getModels().detectarTexto?.trim() || 'gemini-helium';
    const allCandidates: ReturnType<typeof mapTileDetectionsToGlobal> = [];

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const basePct = 10 + Math.round((i / tiles.length) * 80);
      entrada.onProgress?.(
        basePct,
        tiles.length === 1
          ? 'Analisando textos do mapa com Gemini...'
          : `Analisando bloco ${i + 1} de ${tiles.length}...`
      );

      let rawList: RawModelTextDetection[];
      if (isDesktop && window.desktopApi) {
        const res = await window.desktopApi.gemini.detectarTexto({
          imagemBase64: tile.base64,
          mimeType: tile.mimeType,
          modelo: model,
          tipoMapa: entrada.tipoMapa,
        });
        rawList = Array.isArray(res.textos) ? (res.textos as RawModelTextDetection[]) : [];
      } else {
        const res = await fetch('/api/gemini/detectar-texto', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imagemBase64: tile.base64,
            mimeType: tile.mimeType,
            modelo: model,
            tipoMapa: entrada.tipoMapa,
            larguraTile: tile.width,
            alturaTile: tile.height,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          textos?: RawModelTextDetection[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            payload.error ||
              `Falha ao detectar textos no bloco ${i + 1} (HTTP ${res.status}).`
          );
        }
        rawList = Array.isArray(payload.textos) ? payload.textos : [];
      }

      allCandidates.push(
        ...mapTileDetectionsToGlobal(tile, rawList, entrada.largura, entrada.altura)
      );
    }

    entrada.onProgress?.(94, 'Removendo duplicatas entre blocos...');
    const deduplicated = deduplicateDetections(allCandidates);
    entrada.onProgress?.(100, `${deduplicated.length} texto(s) encontrado(s).`);
    return deduplicated;
  }

  async traduzir(entrada: TranslateTextInput): Promise<TranslatedTextRegion[]> {
    if (entrada.regioes.length === 0) return [];
    const model = this.config.getModels().traduzir?.trim() || 'gemini-helium';
    const body = {
      itens: entrada.regioes.map((r) => ({
        id: r.id,
        texto: r.textoOriginal,
        ...(r.categoria ? { categoria: r.categoria } : {}),
      })),
      glossario: entrada.glossario.map((g) => ({
        original: g.original,
        traducao: g.traducao,
        manterOriginal: g.manterOriginal,
      })),
      tipoMapa: entrada.tipoMapa,
      modelo: model,
    };

    if (isDesktop && window.desktopApi) {
      const res = await window.desktopApi.gemini.traduzir(body);
      return Array.isArray(res.traducoes) ? (res.traducoes as TranslatedTextRegion[]) : [];
    }

    const res = await fetch('/api/gemini/traduzir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      traducoes?: TranslatedTextRegion[];
      error?: string;
    };

    if (!res.ok) {
      throw new Error(
        payload.error || `Falha ao traduzir textos com Gemini (HTTP ${res.status}).`
      );
    }

    return Array.isArray(payload.traducoes) ? payload.traducoes : [];
  }

  async apagarTexto(_entrada: EraseTextInput): Promise<Blob> {
    throw new Error(
      'O apagamento de texto no GeminiProvider não usa modelo de imagem; use o preenchimento local ou o serviço LaMa (desktop).'
    );
  }

  async ampliar(entrada: UpscaleInput): Promise<Blob> {
    const model =
      this.config.getModels().ampliar?.trim() || 'gemini-nano-banana-3';
    const imageSize = entrada.imageSize ?? this.config.getImageSize?.() ?? '2K';
    entrada.onProgress?.(15, 'Preparando mapa em alta para melhoria...');
    const maxInputSide = imageSize === '4K' ? 2400 : 2048;
    const encoded = await blobToScaledBase64(entrada.imagem, maxInputSide, 'image/jpeg');
    const body = {
      imagemBase64: encoded.base64,
      mimeType: encoded.mimeType,
      largura: entrada.largura,
      altura: entrada.altura,
      tipoMapa: entrada.tipoMapa,
      imageSize,
      modelo: model,
    };

    entrada.onProgress?.(40, `Enviando mapa ao Gemini (${model} · ${imageSize})...`);

    if (isDesktop && window.desktopApi) {
      const res = await window.desktopApi.gemini.melhorar(body);
      entrada.onProgress?.(100, 'Melhoria recebida.');
      return base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
    }

    const res = await fetch('/api/gemini/melhorar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      imagemBase64?: string;
      mimeType?: string;
      error?: string;
    };

    if (!res.ok || !payload.imagemBase64) {
      throw new Error(
        payload.error || `Falha ao melhorar imagem com Gemini (HTTP ${res.status}).`
      );
    }

    entrada.onProgress?.(100, 'Melhoria recebida.');
    return base64ToBlob(payload.imagemBase64, payload.mimeType || 'image/png');
  }

  async colorir(entrada: ColorizeInput): Promise<Blob> {
    const model =
      this.config.getModels().colorir?.trim() || 'gemini-nano-banana-3';
    const imageSize = entrada.imageSize ?? this.config.getImageSize?.() ?? '2K';
    entrada.onProgress?.(15, 'Preparando mapa sem camada de texto...');
    const maxInputSide = imageSize === '4K' ? 2400 : 2048;
    const encoded = await blobToScaledBase64(entrada.imagem, maxInputSide, 'image/jpeg');
    const body = {
      imagemBase64: encoded.base64,
      mimeType: encoded.mimeType,
      estilo: entrada.instrucoesEstilo || 'pergaminho',
      tipoMapa: entrada.tipoMapa,
      imageSize,
      largura: entrada.largura,
      altura: entrada.altura,
      modelo: model,
    };

    entrada.onProgress?.(40, `Gerando mapa colorido (${model} · ${imageSize})...`);

    if (isDesktop && window.desktopApi) {
      const res = await window.desktopApi.gemini.colorir(body);
      entrada.onProgress?.(100, 'Colorização recebida.');
      return base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
    }

    const res = await fetch('/api/gemini/colorir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      imagemBase64?: string;
      mimeType?: string;
      error?: string;
    };

    if (!res.ok || !payload.imagemBase64) {
      throw new Error(
        payload.error || `Falha ao colorir mapa com Gemini (HTTP ${res.status}).`
      );
    }

    entrada.onProgress?.(100, 'Colorização recebida.');
    return base64ToBlob(payload.imagemBase64, payload.mimeType || 'image/png');
  }

  async criarMapa(entrada: {
    descricao: string;
    tipoMapa: string;
    estilo: string;
    aspectRatio: string;
    imageSize?: GeminiImageSize;
  }): Promise<Blob> {
    const model =
      this.config.getModels().colorir?.trim() || 'gemini-nano-banana-3';
    const imageSize = entrada.imageSize ?? this.config.getImageSize?.() ?? '2K';
    const body = {
      descricao: entrada.descricao,
      tipoMapa: entrada.tipoMapa,
      estilo: entrada.estilo,
      aspectRatio: entrada.aspectRatio,
      imageSize,
      modelo: model,
    };

    if (isDesktop && window.desktopApi) {
      const res = await window.desktopApi.gemini.criarMapa(body);
      return base64ToBlob(res.imagemBase64, res.mimeType || 'image/png');
    }

    const res = await fetch('/api/gemini/criar-mapa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      imagemBase64?: string;
      mimeType?: string;
      error?: string;
    };
    if (!res.ok || !payload.imagemBase64) {
      throw new Error(
        payload.error || `Falha ao criar mapa com Gemini (HTTP ${res.status}).`
      );
    }
    return base64ToBlob(payload.imagemBase64, payload.mimeType || 'image/png');
  }
}
