import { processImagePixels } from './pipeline';
import type { ExportFormat, ExportScale, ImageAdjustments } from '../types/app';

export type WorkerRequest =
  | {
      type: 'PROCESS_PIXELS';
      requestId: number;
      width: number;
      height: number;
      buffer: ArrayBuffer;
      adjustments: ImageAdjustments;
    }
  | {
      type: 'EXPORT_IMAGE';
      requestId: number;
      blob: Blob;
      adjustments: ImageAdjustments;
      format: ExportFormat;
      scale: ExportScale;
      jpegQuality: number;
      skipAdjustments: boolean;
    };

export type WorkerResponse =
  | {
      type: 'PROGRESS';
      requestId: number;
      percent: number;
      stage: string;
    }
  | {
      type: 'PIXELS_RESULT';
      requestId: number;
      width: number;
      height: number;
      buffer: ArrayBuffer;
    }
  | {
      type: 'EXPORT_RESULT';
      requestId: number;
      blob: Blob;
      width: number;
      height: number;
    }
  | {
      type: 'ERROR';
      requestId: number;
      message: string;
      code?: string;
    };

const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_PIXELS = 220_000_000;

function postProgress(requestId: number, percent: number, stage: string): void {
  const msg: WorkerResponse = {
    type: 'PROGRESS',
    requestId,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    stage,
  };
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  try {
    if (req.type === 'PROCESS_PIXELS') {
      const source = new Uint8ClampedArray(req.buffer);
      const output = processImagePixels(
        source,
        req.width,
        req.height,
        req.adjustments,
        (percent, stage) => postProgress(req.requestId, percent, stage)
      );

      const response: WorkerResponse = {
        type: 'PIXELS_RESULT',
        requestId: req.requestId,
        width: req.width,
        height: req.height,
        buffer: output.buffer as ArrayBuffer,
      };
      (
        self as unknown as {
          postMessage: (message: WorkerResponse, transfer: Transferable[]) => void;
        }
      ).postMessage(response, [output.buffer as ArrayBuffer]);
      return;
    }

    if (req.type === 'EXPORT_IMAGE') {
      if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
        const err: WorkerResponse = {
          type: 'ERROR',
          requestId: req.requestId,
          code: 'NO_OFFSCREEN_CANVAS',
          message: 'OffscreenCanvas indisponível neste navegador.',
        };
        self.postMessage(err);
        return;
      }

      postProgress(req.requestId, 4, 'Decodificando imagem original...');
      const bitmap = await createImageBitmap(req.blob);
      const srcW = bitmap.width;
      const srcH = bitmap.height;
      const outW = srcW * req.scale;
      const outH = srcH * req.scale;

      if (outW > MAX_CANVAS_SIDE || outH > MAX_CANVAS_SIDE || outW * outH > MAX_CANVAS_PIXELS) {
        bitmap.close();
        const err: WorkerResponse = {
          type: 'ERROR',
          requestId: req.requestId,
          message: `A resolução de saída (${outW}×${outH} px) excede o limite seguro de memória do navegador. Exporte na escala 1x (original).`,
        };
        self.postMessage(err);
        return;
      }

      const workCanvas = new OffscreenCanvas(srcW, srcH);
      const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!workCtx) {
        bitmap.close();
        throw new Error('Não foi possível criar o contexto 2D para exportação.');
      }

      workCtx.drawImage(bitmap, 0, 0);
      bitmap.close();

      if (!req.skipAdjustments) {
        postProgress(req.requestId, 12, 'Lendo pixels em resolução total...');
        const imageData = workCtx.getImageData(0, 0, srcW, srcH);
        const processed = processImagePixels(
          imageData.data,
          srcW,
          srcH,
          req.adjustments,
          (percent, stage) => postProgress(req.requestId, 12 + percent * 0.68, stage)
        );
        const outImageData = new ImageData(
          new Uint8ClampedArray(processed),
          srcW,
          srcH
        );
        workCtx.putImageData(outImageData, 0, 0);
      } else {
        postProgress(req.requestId, 55, 'Preparando imagem original...');
      }

      let finalCanvas: OffscreenCanvas = workCanvas;
      if (req.scale === 2) {
        postProgress(req.requestId, 82, `Redimensionando para ${outW}×${outH} px (sem IA)...`);
        const scaled = new OffscreenCanvas(outW, outH);
        const scaledCtx = scaled.getContext('2d');
        if (!scaledCtx) {
          throw new Error('Falha ao criar canvas de redimensionamento 2x.');
        }
        // Em JPG o fundo transparente deve virar branco
        if (req.format === 'jpeg') {
          scaledCtx.fillStyle = '#FFFFFF';
          scaledCtx.fillRect(0, 0, outW, outH);
        }
        scaledCtx.imageSmoothingEnabled = true;
        scaledCtx.imageSmoothingQuality = 'high';
        scaledCtx.drawImage(workCanvas, 0, 0, outW, outH);
        finalCanvas = scaled;
      } else if (req.format === 'jpeg') {
        const bgCanvas = new OffscreenCanvas(outW, outH);
        const bgCtx = bgCanvas.getContext('2d');
        if (bgCtx) {
          bgCtx.fillStyle = '#FFFFFF';
          bgCtx.fillRect(0, 0, outW, outH);
          bgCtx.drawImage(workCanvas, 0, 0);
          finalCanvas = bgCanvas;
        }
      }

      postProgress(
        req.requestId,
        92,
        req.format === 'png' ? 'Codificando arquivo PNG...' : 'Codificando arquivo JPG...'
      );

      const mime = req.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await finalCanvas.convertToBlob({
        type: mime,
        quality: req.format === 'jpeg' ? req.jpegQuality : undefined,
      });

      postProgress(req.requestId, 100, 'Exportação concluída.');
      const response: WorkerResponse = {
        type: 'EXPORT_RESULT',
        requestId: req.requestId,
        blob,
        width: outW,
        height: outH,
      };
      self.postMessage(response);
      return;
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erro inesperado durante o processamento da imagem.';
    const err: WorkerResponse = {
      type: 'ERROR',
      requestId: req.requestId,
      message,
    };
    self.postMessage(err);
  }
};
