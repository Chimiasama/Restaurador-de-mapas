import type { ExportFormat, ExportScale, ImageAdjustments } from '../types/app';
import { hasActiveAdjustments } from './defaults';
import { processImagePixels } from './pipeline';
import type { WorkerRequest, WorkerResponse } from './processor.worker';

export interface ProgressListener {
  (percent: number, stage: string): void;
}

interface PendingTask {
  resolve: (value: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: ProgressListener;
}

const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_PIXELS = 220_000_000;

export class ImageProcessorClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingTask>();

  constructor() {
    this.ensureWorker();
  }

  private ensureWorker(): Worker | null {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') return null;

    try {
      const worker = new Worker(new URL('./processor.worker.ts', import.meta.url), {
        type: 'module',
      });

      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        const task = this.pending.get(msg.requestId);
        if (!task) return;

        if (msg.type === 'PROGRESS') {
          task.onProgress?.(msg.percent, msg.stage);
          return;
        }

        this.pending.delete(msg.requestId);
        if (msg.type === 'ERROR') {
          const err = new Error(msg.message) as Error & { code?: string };
          if (msg.code) err.code = msg.code;
          task.reject(err);
        } else {
          task.resolve(msg);
        }
      };

      worker.onerror = (event) => {
        const err = new Error(
          event.message || 'Falha no Web Worker de processamento de imagem.'
        );
        this.pending.forEach((task) => task.reject(err));
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };

      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  async processPreview(
    source: ImageData,
    adjustments: ImageAdjustments,
    onProgress?: ProgressListener
  ): Promise<ImageData> {
    if (!hasActiveAdjustments(adjustments)) {
      return new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    }

    const worker = this.ensureWorker();
    const copy = new Uint8ClampedArray(source.data);

    if (!worker) {
      const processed = processImagePixels(
        copy,
        source.width,
        source.height,
        adjustments,
        onProgress
      );
      return new ImageData(new Uint8ClampedArray(processed), source.width, source.height);
    }

    const requestId = this.nextId++;
    const req: WorkerRequest = {
      type: 'PROCESS_PIXELS',
      requestId,
      width: source.width,
      height: source.height,
      buffer: copy.buffer,
      adjustments,
    };

    const res = await new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject, onProgress });
      worker.postMessage(req, [copy.buffer]);
    });

    if (res.type !== 'PIXELS_RESULT') {
      throw new Error('Resposta inesperada do processador de imagem.');
    }

    return new ImageData(new Uint8ClampedArray(res.buffer), res.width, res.height);
  }

  async exportImage(
    originalBlob: Blob,
    adjustments: ImageAdjustments,
    format: ExportFormat,
    scale: ExportScale,
    jpegQuality: number,
    onProgress?: ProgressListener
  ): Promise<{ blob: Blob; width: number; height: number }> {
    const skipAdjustments = !hasActiveAdjustments(adjustments);
    const worker = this.ensureWorker();

    if (worker) {
      const requestId = this.nextId++;
      const req: WorkerRequest = {
        type: 'EXPORT_IMAGE',
        requestId,
        blob: originalBlob,
        adjustments,
        format,
        scale,
        jpegQuality,
        skipAdjustments,
      };

      try {
        const res = await new Promise<WorkerResponse>((resolve, reject) => {
          this.pending.set(requestId, { resolve, reject, onProgress });
          worker.postMessage(req);
        });

        if (res.type === 'EXPORT_RESULT') {
          return { blob: res.blob, width: res.width, height: res.height };
        }
      } catch (err) {
        const code = (err as Error & { code?: string })?.code;
        if (code !== 'NO_OFFSCREEN_CANVAS') {
          throw err;
        }
        // Fallback gracioso usando canvas HTML + worker apenas para pixels
      }
    }

    return this.exportWithMainCanvasFallback(
      originalBlob,
      adjustments,
      format,
      scale,
      jpegQuality,
      skipAdjustments,
      onProgress
    );
  }

  private async exportWithMainCanvasFallback(
    originalBlob: Blob,
    adjustments: ImageAdjustments,
    format: ExportFormat,
    scale: ExportScale,
    jpegQuality: number,
    skipAdjustments: boolean,
    onProgress?: ProgressListener
  ): Promise<{ blob: Blob; width: number; height: number }> {
    onProgress?.(5, 'Decodificando imagem original...');
    const bitmap = await createImageBitmap(originalBlob);
    const srcW = bitmap.width;
    const srcH = bitmap.height;
    const outW = srcW * scale;
    const outH = srcH * scale;

    if (outW > MAX_CANVAS_SIDE || outH > MAX_CANVAS_SIDE || outW * outH > MAX_CANVAS_PIXELS) {
      bitmap.close();
      throw new Error(
        `A resolução de saída (${outW}×${outH} px) excede o limite seguro do navegador. Exporte na escala 1x (original).`
      );
    }

    const workCanvas = document.createElement('canvas');
    workCanvas.width = srcW;
    workCanvas.height = srcH;
    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      throw new Error('Falha ao inicializar canvas de exportação.');
    }

    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    if (!skipAdjustments) {
      const srcData = ctx.getImageData(0, 0, srcW, srcH);
      const processed = await this.processPreview(srcData, adjustments, (p, s) => {
        onProgress?.(10 + Math.round(p * 0.7), s);
      });
      ctx.putImageData(processed, 0, 0);
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      throw new Error('Falha ao criar canvas final para exportação.');
    }

    if (format === 'jpeg') {
      outCtx.fillStyle = '#FFFFFF';
      outCtx.fillRect(0, 0, outW, outH);
    }

    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    onProgress?.(85, scale === 2 ? `Redimensionando para ${outW}×${outH} px...` : 'Finalizando...');
    outCtx.drawImage(workCanvas, 0, 0, outW, outH);

    onProgress?.(92, format === 'png' ? 'Codificando PNG...' : 'Codificando JPG...');
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Falha ao gerar arquivo final da imagem.'));
        },
        mime,
        format === 'jpeg' ? jpegQuality : undefined
      );
    });

    onProgress?.(100, 'Exportação concluída.');
    return { blob, width: outW, height: outH };
  }

  dispose(): void {
    this.pending.forEach((task) => task.reject(new Error('Processador encerrado.')));
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

export const imageProcessor = new ImageProcessorClient();
