import type { FogSettings, FogShape, FogViewMode } from '../types/app';

export const DEFAULT_FOG_SETTINGS: FogSettings = {
  ativa: false,
  modoVisualizacao: 'mestre',
  opacidadeMestre: 60,
  cor: '#0E1116',
  ocultarPoisMestre: true,
  formas: [],
};

export const FOG_COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Obsidiana', hex: '#0E1116' },
  { label: 'Ardósia', hex: '#232A38' },
  { label: 'Pergaminho escuro', hex: '#3A3229' },
  { label: 'Névoa clara', hex: '#DFDDD5' },
];

export function cloneFogSettings(fog: FogSettings): FogSettings {
  return {
    ...fog,
    formas: fog.formas.map((f) =>
      f.tipo === 'rect'
        ? { ...f }
        : { ...f, pontos: f.pontos.map((pt) => ({ ...pt })) }
    ),
  };
}

/**
 * Desenha a máscara de névoa de guerra em um canvas offscreen usando
 * `source-over` para ocultar e `destination-out` para revelar salas,
 * depois aplica sobre o canvas alvo com opacidade de mestre (translúcida) ou
 * jogadores (opaca).
 */
export function renderFogMaskToCanvas(
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fog: FogSettings,
  viewMode: FogViewMode,
  scaleX: number,
  scaleY: number,
  extraShapes: FogShape[] = []
): void {
  const allShapes = extraShapes.length > 0 ? [...fog.formas, ...extraShapes] : fog.formas;
  if (!fog.ativa || allShapes.length === 0) return;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = Math.max(1, Math.round(width));
  maskCanvas.height = Math.max(1, Math.round(height));
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return;

  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';

  for (const shape of allShapes) {
    mctx.save();
    if (shape.acao === 'revelar') {
      mctx.globalCompositeOperation = 'destination-out';
      mctx.fillStyle = '#000000';
      mctx.strokeStyle = '#000000';
    } else {
      mctx.globalCompositeOperation = 'source-over';
      mctx.fillStyle = fog.cor;
      mctx.strokeStyle = fog.cor;
    }

    if (shape.tipo === 'rect') {
      mctx.fillRect(
        shape.x * scaleX,
        shape.y * scaleY,
        shape.largura * scaleX,
        shape.altura * scaleY
      );
    } else if (shape.pontos.length > 0) {
      const avgScale = (scaleX + scaleY) / 2;
      const radiusPx = Math.max(1, shape.raio * avgScale);
      if (shape.pontos.length === 1) {
        mctx.beginPath();
        mctx.arc(
          shape.pontos[0].x * scaleX,
          shape.pontos[0].y * scaleY,
          radiusPx,
          0,
          Math.PI * 2
        );
        mctx.fill();
      } else {
        mctx.lineWidth = radiusPx * 2;
        mctx.beginPath();
        mctx.moveTo(shape.pontos[0].x * scaleX, shape.pontos[0].y * scaleY);
        for (let i = 1; i < shape.pontos.length; i++) {
          mctx.lineTo(shape.pontos[i].x * scaleX, shape.pontos[i].y * scaleY);
        }
        mctx.stroke();
      }
    }
    mctx.restore();
  }

  targetCtx.save();
  targetCtx.globalAlpha =
    viewMode === 'jogadores'
      ? 1
      : Math.max(0.15, Math.min(0.95, fog.opacidadeMestre / 100));
  targetCtx.drawImage(maskCanvas, 0, 0, width, height);
  targetCtx.restore();
}
