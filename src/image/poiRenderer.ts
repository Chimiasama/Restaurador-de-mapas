import type { PoiIconId, PoiMarker, SavedPoiState } from '../types/app';

export interface PoiIconMeta {
  id: PoiIconId;
  nome: string;
  corPadrao: string;
  somenteMestrePadrao: boolean;
  /** Caminhos SVG no viewBox 0 0 24 24 (compartilhados entre visualizador e exportação) */
  paths: Array<{ d: string; fill?: boolean; strokeWidth?: number }>;
}

export const POI_ICONS: PoiIconMeta[] = [
  {
    id: 'taverna',
    nome: 'Taverna',
    corPadrao: '#B87A24',
    somenteMestrePadrao: false,
    // Caneca estilizada com alça e espuma
    paths: [
      { d: 'M5 8h10v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8z', fill: true },
      { d: 'M15 10h2.5a2.5 2.5 0 0 1 0 5H15', fill: false, strokeWidth: 2 },
      { d: 'M4.5 7.5a2.5 2.5 0 0 1 4-2 2.8 2.8 0 0 1 5 0 2.2 2.2 0 0 1 3 2', fill: false, strokeWidth: 1.8 },
    ],
  },
  {
    id: 'armadilha',
    nome: 'Armadilha',
    corPadrao: '#B83227',
    somenteMestrePadrao: true,
    // Triângulo de perigo com exclamação
    paths: [
      { d: 'M12 4L3.5 19h17L12 4z', fill: false, strokeWidth: 2 },
      { d: 'M12 9.5v4.5', fill: false, strokeWidth: 2 },
      { d: 'M12 16.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', fill: true },
    ],
  },
  {
    id: 'tesouro',
    nome: 'Tesouro',
    corPadrao: '#C9971C',
    somenteMestrePadrao: false,
    // Gema / diamante facetado
    paths: [
      { d: 'M6 5h12l4 5-10 10L2 10l4-5z', fill: false, strokeWidth: 1.9 },
      { d: 'M2 10h20', fill: false, strokeWidth: 1.6 },
      { d: 'M8.5 5L7 10l5 10 5-10-1.5-5', fill: false, strokeWidth: 1.4 },
    ],
  },
  {
    id: 'calabouco',
    nome: 'Calabouço',
    corPadrao: '#3A4252',
    somenteMestrePadrao: false,
    // Portal arqueado com grades de masmorra
    paths: [
      { d: 'M5 20V11a7 7 0 0 1 14 0v9H5z', fill: false, strokeWidth: 2 },
      { d: 'M9 6.5V20M12 4.5V20M15 6.5V20', fill: false, strokeWidth: 1.5 },
      { d: 'M5.5 12h13M5.5 16h13', fill: false, strokeWidth: 1.4 },
    ],
  },
  {
    id: 'torre',
    nome: 'Torre',
    corPadrao: '#555E70',
    somenteMestrePadrao: false,
    // Torre com ameias
    paths: [
      { d: 'M7 4h2.5v2.5h5V4H17v4.5l-1.5 1.5v10h-7V10L7 8.5V4z', fill: false, strokeWidth: 1.8 },
      { d: 'M10.5 20v-4a1.5 1.5 0 0 1 3 0v4', fill: true },
    ],
  },
  {
    id: 'cidade',
    nome: 'Vila',
    corPadrao: '#4F6D48',
    somenteMestrePadrao: false,
    // Casa / assentamento
    paths: [
      { d: 'M3.5 11.5L12 4.5l8.5 7', fill: false, strokeWidth: 2 },
      { d: 'M6 10v9.5h12V10', fill: false, strokeWidth: 1.9 },
      { d: 'M10 19.5V14h4v5.5', fill: true },
    ],
  },
  {
    id: 'encontro',
    nome: 'Encontro',
    corPadrao: '#7A428A',
    somenteMestrePadrao: true,
    // Estrela de quatro pontas / bússola de evento
    paths: [
      { d: 'M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3z', fill: true },
    ],
  },
  {
    id: 'misterio',
    nome: 'Mistério',
    corPadrao: '#3B678A',
    somenteMestrePadrao: false,
    // Ponto de interrogação
    paths: [
      { d: 'M9 9a3 3 0 1 1 4.8 2.4c-.9.7-1.8 1.3-1.8 2.6v.5', fill: false, strokeWidth: 2.2 },
      { d: 'M12 18m-1.15 0a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0', fill: true },
    ],
  },
];

export const POI_COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Âmbar (Taverna)', hex: '#B87A24' },
  { label: 'Carmesim (Armadilha)', hex: '#B83227' },
  { label: 'Ouro (Tesouro)', hex: '#C9971C' },
  { label: 'Ardósia (Calabouço)', hex: '#3A4252' },
  { label: 'Musgo (Vila)', hex: '#4F6D48' },
  { label: 'Azul (Mistério)', hex: '#3B678A' },
  { label: 'Púrpura (Encontro)', hex: '#7A428A' },
];

export function getPoiIconMeta(id: PoiIconId): PoiIconMeta {
  return POI_ICONS.find((i) => i.id === id) ?? POI_ICONS[0];
}

export const DEFAULT_POI_STATE: SavedPoiState = {
  itens: [],
  exibirMarcadores: true,
  ocultarSomenteMestre: false,
};

export function clonePoiState(state: SavedPoiState): SavedPoiState {
  return {
    exibirMarcadores: state.exibirMarcadores,
    ocultarSomenteMestre: state.ocultarSomenteMestre,
    itens: state.itens.map((item) => ({ ...item })),
  };
}

export function suggestPoiSize(largura: number, altura: number): number {
  const ref = Math.min(largura, altura);
  return Math.max(30, Math.min(72, Math.round(ref / 20)));
}

/**
 * Desenha a camada de marcadores POI em um canvas de exportação (1x ou 2x)
 * utilizando os mesmos caminhos vetoriais exibidos na tela.
 */
export function drawPoiLayerOnCanvas(
  ctx: CanvasRenderingContext2D,
  state: SavedPoiState,
  includeDmOnly: boolean,
  scale: number
): void {
  if (!state.exibirMarcadores || state.itens.length === 0) return;

  const visible = state.itens.filter((m) => includeDmOnly || !m.somenteMestre);
  if (visible.length === 0) return;

  ctx.save();
  ctx.scale(scale, scale);

  for (const marker of visible) {
    const meta = getPoiIconMeta(marker.icone);
    const size = Math.max(20, marker.tamanho);
    const r = size / 2;

    ctx.save();
    ctx.translate(marker.x, marker.y);

    // Sombra suave para destacar do pergaminho ou pedra
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = Math.max(4, size * 0.16);
    ctx.shadowOffsetY = Math.max(1.5, size * 0.06);

    // Medalhão circular estilo cartografia
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = marker.cor;
    ctx.fill();

    // Borda pergaminho nítida (sem sombra)
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.6, size * 0.06);
    ctx.strokeStyle = marker.somenteMestre ? '#FDE68A' : '#FAF9F6';
    if (marker.somenteMestre) {
      ctx.setLineDash([Math.max(3, size * 0.1), Math.max(2, size * 0.07)]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Ícone interno (viewBox 24x24 centralizado)
    const iconScale = (size * 0.56) / 24;
    ctx.save();
    ctx.scale(iconScale, iconScale);
    ctx.translate(-12, -12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FAF9F6';
    ctx.fillStyle = '#FAF9F6';

    for (const seg of meta.paths) {
      const p = new Path2D(seg.d);
      if (seg.fill) {
        ctx.fill(p);
      } else {
        ctx.lineWidth = seg.strokeWidth ?? 1.8;
        ctx.stroke(p);
      }
    }
    ctx.restore();

    // Rótulo opcional abaixo do marcador
    if (marker.exibirRotulo && marker.titulo.trim()) {
      const label = marker.titulo.trim();
      const fontSize = Math.max(10, Math.round(size * 0.3));
      ctx.font = `600 ${fontSize}px "DM Sans", system-ui, sans-serif`;
      const metrics = ctx.measureText(label);
      const padX = Math.max(5, fontSize * 0.45);
      const padY = Math.max(2.5, fontSize * 0.25);
      const boxW = metrics.width + padX * 2;
      const boxH = fontSize + padY * 2;
      const boxY = r + Math.max(4, size * 0.12);

      ctx.fillStyle = 'rgba(20, 24, 32, 0.86)';
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, boxY, boxW, boxH, Math.min(6, boxH / 3));
      ctx.fill();

      ctx.fillStyle = '#FAF9F6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, boxY + boxH / 2);
    }

    ctx.restore();
  }

  ctx.restore();
}
