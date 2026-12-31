import type { GeminiModelsConfig } from '../types/app';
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
    'Detecção em blocos com sobreposição, tradução com glossário, colorização e melhoria opcional.';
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
      itens: entrada.regioes.map((r) => ({ id: r.id, texto: r.textoOriginal })),
      glossario: entrada.glossario.map((g) => ({
        original: g.original,
        traducao: g.traducao,
        manterOriginal: g.manterOriginal,
      })),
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
      this.config.getModels().ampliar?.trim() || 'gemini-3.1-flash-lite-image';
    entrada.onProgress?.(15, 'Preparando mapa para melhoria opcional...');
    const encoded = await blobToScaledBase64(entrada.imagem, 1600, 'image/jpeg');
    const body = {
      imagemBase64: encoded.base64,
      mimeType: encoded.mimeType,
      largura: entrada.largura,
      altura: entrada.altura,
      modelo: model,
    };

    entrada.onProgress?.(40, 'Enviando mapa ao Gemini para melhoria...');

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
      this.config.getModels().colorir?.trim() || 'gemini-3.1-flash-lite-image';
    entrada.onProgress?.(15, 'Preparando mapa sem camada de texto...');
    const encoded = await blobToScaledBase64(entrada.imagem, 1600, 'image/jpeg');
    const body = {
      imagemBase64: encoded.base64,
      mimeType: encoded.mimeType,
      estilo: entrada.instrucoesEstilo || 'pergaminho',
      largura: entrada.largura,
      altura: entrada.altura,
      modelo: model,
    };

    entrada.onProgress?.(40, 'Gerando mapa colorido com Gemini...');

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
}
