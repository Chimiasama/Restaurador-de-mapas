export interface RectBox {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

export interface CropRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  indices: number[];
}

/**
 * Agrupa caixas de texto próximas em recortes retangulares com margem de contexto
 * para inpainting com LaMa. Isso mantém mapas 4K/8K rápidos, economiza RAM/VRAM
 * e garante que 100% dos pixels fora das regiões mascaradas fiquem intocados.
 */
export function buildMergedCropRegions(
  boxes: RectBox[],
  imageWidth: number,
  imageHeight: number,
  options?: { minMargin?: number; marginRatio?: number; maxCropSide?: number }
): CropRegion[] {
  const minMargin = options?.minMargin ?? 48;
  const marginRatio = options?.marginRatio ?? 0.45;
  const maxCropSide = options?.maxCropSide ?? 1536;

  const initial: CropRegion[] = boxes.map((b, idx) => {
    const pad = Math.max(minMargin, Math.round(Math.max(b.largura, b.altura) * marginRatio));
    const x0 = Math.max(0, Math.floor(b.x - pad));
    const y0 = Math.max(0, Math.floor(b.y - pad));
    const x1 = Math.min(imageWidth, Math.ceil(b.x + b.largura + pad));
    const y1 = Math.min(imageHeight, Math.ceil(b.y + b.altura + pad));
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), indices: [idx] };
  });

  // Funde regiões que se sobrepõem desde que o retângulo unido respeite maxCropSide
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < initial.length; i++) {
      for (let j = i + 1; j < initial.length; j++) {
        const a = initial[i];
        const b = initial[j];
        const overlaps =
          a.x < b.x + b.w &&
          a.x + a.w > b.x &&
          a.y < b.y + b.h &&
          a.y + a.h > b.y;
        if (!overlaps) continue;

        const nx = Math.min(a.x, b.x);
        const ny = Math.min(a.y, b.y);
        const nw = Math.max(a.x + a.w, b.x + b.w) - nx;
        const nh = Math.max(a.y + a.h, b.y + b.h) - ny;
        if (nw <= maxCropSide && nh <= maxCropSide) {
          initial[i] = { x: nx, y: ny, w: nw, h: nh, indices: [...a.indices, ...b.indices] };
          initial.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }

  return initial;
}
