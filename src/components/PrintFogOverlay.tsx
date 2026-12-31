import React, { useMemo } from 'react';
import {
  buildLogicalCovers,
  drawLogicalCoverMask,
  findCoverLabelPoint,
  getAreaBounds,
} from '../image/printFogGeometry';
import type {
  PrintFogArea,
  PrintFogState,
  PrintFogToolMode,
  PrintPoint,
} from '../types/app';

interface PrintFogOverlayProps {
  docWidth: number;
  docHeight: number;
  zoom: number;
  printFog: PrintFogState;
  selectedAreaId: string | null;
  tool: PrintFogToolMode;
  playerPreview: boolean;
  revealedCoverIds: string[];
  uncoveredCanvas: HTMLCanvasElement | null;
  showUncoveredHighlight: boolean;
  liveRectPoints: PrintPoint[] | null;
  liveBrushPoints: PrintPoint[] | null;
  liveBrushRadius: number;
  polygonDraft: PrintPoint[];
  calibrationLine: { start: PrintPoint; end: PrintPoint } | null;
  onToggleRevealCover: (coverId: string) => void;
  onSelectAndStartMove: (
    e: React.PointerEvent,
    area: PrintFogArea
  ) => void;
  onStartResizeHandle: (
    e: React.PointerEvent,
    area: PrintFogArea,
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
  ) => void;
  onStartDragVertex: (
    e: React.PointerEvent,
    area: PrintFogArea,
    vertexIndex: number
  ) => void;
  onRemoveVertex: (areaId: string, vertexIndex: number) => void;
  onEdgeDoubleClick: (e: React.MouseEvent, area: PrintFogArea) => void;
  onClosePolygon: () => void;
}

const RECT_HANDLES: Array<{
  id: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
  cursor: string;
}> = [
  { id: 'nw', cursor: 'nwse-resize' },
  { id: 'n', cursor: 'ns-resize' },
  { id: 'ne', cursor: 'nesw-resize' },
  { id: 'e', cursor: 'ew-resize' },
  { id: 'se', cursor: 'nwse-resize' },
  { id: 's', cursor: 'ns-resize' },
  { id: 'sw', cursor: 'nesw-resize' },
  { id: 'w', cursor: 'ew-resize' },
];

function pointsToSvgStr(pts: PrintPoint[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

export const PrintFogOverlay: React.FC<PrintFogOverlayProps> = ({
  docWidth,
  docHeight,
  zoom,
  printFog,
  selectedAreaId,
  tool,
  playerPreview,
  revealedCoverIds,
  uncoveredCanvas,
  showUncoveredHighlight,
  liveRectPoints,
  liveBrushPoints,
  liveBrushRadius,
  polygonDraft,
  calibrationLine,
  onToggleRevealCover,
  onSelectAndStartMove,
  onStartResizeHandle,
  onStartDragVertex,
  onRemoveVertex,
  onEdgeDoubleClick,
  onClosePolygon,
}) => {
  const { areas, config } = printFog;
  const covers = useMemo(() => buildLogicalCovers(areas), [areas]);
  const mmPorPx =
    (Math.max(0.1, config.cmPorQuadrado) * 10) / Math.max(1, config.pxPorQuadrado);
  const bleedPx = config.folgaTampaMm / mmPorPx;
  const revealedSet = useMemo(() => new Set(revealedCoverIds), [revealedCoverIds]);

  const highlightUrl = useMemo(() => {
    if (!showUncoveredHighlight || !uncoveredCanvas || playerPreview) return null;
    try {
      return uncoveredCanvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }, [playerPreview, showUncoveredHighlight, uncoveredCanvas]);

  // Gera dataURL opaco leve de cada tampa física no Modo Jogadores
  // para respeitar exatamente pincéis, fusões de portas secretas e bleed em mm
  const playerCoverMaskUrl = useMemo(() => {
    if (!playerPreview || !printFog.ativa) return null;
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(docWidth, docHeight, 1));
    const w = Math.max(16, Math.round(docWidth * scale));
    const h = Math.max(16, Math.round(docHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    for (const cover of covers) {
      if (revealedSet.has(cover.id)) continue;
      drawLogicalCoverMask(ctx, cover, scale, scale, bleedPx, '#0E1116');
    }
    return canvas.toDataURL('image/png');
  }, [bleedPx, covers, docHeight, docWidth, playerPreview, printFog.ativa, revealedSet]);

  if (!printFog.ativa && !highlightUrl) return null;

  const invZoom = Math.max(0.2, 1 / Math.max(zoom, 0.05));
  const strokeW = Math.max(1.2, 2 * invZoom);
  const handleR = Math.max(4, 6.5 * invZoom);
  const canEditAreas = !playerPreview && tool === 'selecionar';

  return (
    <div className="absolute inset-0 z-[25] pointer-events-none select-none">
      {/* Destaque de áreas descobertas */}
      {highlightUrl && (
        <img
          src={highlightUrl}
          alt=""
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
      )}

      {/* Modo Jogadores: tampas 100% opacas que revelam ao clicar */}
      {playerPreview && printFog.ativa && (
        <>
          {playerCoverMaskUrl && (
            <img
              src={playerCoverMaskUrl}
              alt=""
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
          )}
          <svg
            viewBox={`0 0 ${docWidth} ${docHeight}`}
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
          >
            {covers.map((cover) => {
              const isRevealed = revealedSet.has(cover.id);
              const lp = findCoverLabelPoint(cover);
              const badgeR = Math.max(12, 14 * invZoom);
              const outlinePad = cover.isDisguisedBlock ? bleedPx : 0;
              return (
                <g
                  key={cover.id}
                  className="pointer-events-auto cursor-pointer"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onToggleRevealCover(cover.id);
                  }}
                >
                  {cover.isDisguisedBlock ? (
                    <rect
                      x={cover.bounds.minX - outlinePad}
                      y={cover.bounds.minY - outlinePad}
                      width={cover.bounds.width + outlinePad * 2}
                      height={cover.bounds.height + outlinePad * 2}
                      fill="transparent"
                      stroke={isRevealed ? 'rgba(212,161,74,0.45)' : 'rgba(148,163,184,0.55)'}
                      strokeWidth={strokeW}
                      strokeDasharray={isRevealed ? `${6 * invZoom} ${4 * invZoom}` : undefined}
                    />
                  ) : (
                    cover.members.map((m) =>
                      m.tipo === 'pincel' ? (
                        <polyline
                          key={m.id}
                          points={pointsToSvgStr(m.pontos)}
                          fill="none"
                          stroke={isRevealed ? 'rgba(212,161,74,0.28)' : 'transparent'}
                          strokeWidth={(m.raio ?? 40) * 2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ) : (
                        <polygon
                          key={m.id}
                          points={pointsToSvgStr(m.pontos)}
                          fill="transparent"
                          stroke={isRevealed ? 'rgba(212,161,74,0.45)' : 'rgba(148,163,184,0.45)'}
                          strokeWidth={strokeW}
                          strokeDasharray={isRevealed ? `${6 * invZoom} ${4 * invZoom}` : undefined}
                        />
                      )
                    )
                  )}

                  {!isRevealed && (
                    <g>
                      <circle
                        cx={lp.x}
                        cy={lp.y}
                        r={badgeR}
                        fill="rgba(30,36,48,0.6)"
                        stroke="rgba(148,163,184,0.5)"
                        strokeWidth={Math.max(1, invZoom)}
                      />
                      <text
                        x={lp.x}
                        y={lp.y}
                        fill="rgba(175,184,199,0.9)"
                        fontSize={Math.max(10, 11 * invZoom)}
                        fontWeight={700}
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {cover.numero}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </>
      )}

      {/* Modo Edição: áreas translúcidas, grupos disfarçados, alças e rascunhos */}
      {!playerPreview && printFog.ativa && (
        <svg
          viewBox={`0 0 ${docWidth} ${docHeight}`}
          className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        >
          {/* Silhueta externa de tampas agrupadas ou disfarçadas (ajuda o mestre a ver que o formato está oculto!) */}
          {covers.map((cover) => {
            if (!cover.isDisguisedBlock && cover.members.length < 2) return null;
            return (
              <rect
                key={`grp_${cover.id}`}
                x={cover.bounds.minX - bleedPx}
                y={cover.bounds.minY - bleedPx}
                width={cover.bounds.width + bleedPx * 2}
                height={cover.bounds.height + bleedPx * 2}
                fill="rgba(185, 28, 28, 0.06)"
                stroke="#DC2626"
                strokeWidth={Math.max(1.5, 2.2 * invZoom)}
                strokeDasharray={`${8 * invZoom} ${5 * invZoom}`}
                className="pointer-events-none"
              />
            );
          })}

          {/* Áreas individuais */}
          {areas.map((area) => {
            const isSelected = area.id === selectedAreaId;
            const b = getAreaBounds(area);
            const fill = area.secreta
              ? isSelected
                ? 'rgba(217, 119, 6, 0.34)'
                : 'rgba(217, 119, 6, 0.22)'
              : isSelected
                ? 'rgba(212, 161, 74, 0.28)'
                : 'rgba(30, 41, 59, 0.28)';
            const stroke = isSelected
              ? '#D4A14A'
              : area.secreta
                ? '#F59E0B'
                : '#64748B';
            const badgeR = Math.max(12, 14 * invZoom);

            return (
              <g key={area.id}>
                {area.tipo === 'pincel' ? (
                  <polyline
                    points={pointsToSvgStr(area.pontos)}
                    fill="none"
                    stroke={
                      area.secreta
                        ? 'rgba(217, 119, 6, 0.32)'
                        : isSelected
                          ? 'rgba(212, 161, 74, 0.36)'
                          : 'rgba(30, 41, 59, 0.34)'
                    }
                    strokeWidth={(area.raio ?? 40) * 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={canEditAreas ? 'pointer-events-auto cursor-move' : 'pointer-events-none'}
                    onPointerDown={(e) => {
                      if (canEditAreas) onSelectAndStartMove(e, area);
                    }}
                  />
                ) : (
                  <polygon
                    points={pointsToSvgStr(area.pontos)}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? strokeW * 1.4 : strokeW}
                    strokeDasharray={area.secreta ? `${6 * invZoom} ${4 * invZoom}` : undefined}
                    className={canEditAreas ? 'pointer-events-auto cursor-move' : 'pointer-events-none'}
                    onPointerDown={(e) => {
                      if (canEditAreas) onSelectAndStartMove(e, area);
                    }}
                    onDoubleClick={(e) => {
                      if (canEditAreas && area.tipo === 'poligono') {
                        onEdgeDoubleClick(e, area);
                      }
                    }}
                  />
                )}

                {/* Emblema numerado */}
                <g
                  className={canEditAreas ? 'pointer-events-auto cursor-move' : 'pointer-events-none'}
                  onPointerDown={(e) => {
                    if (canEditAreas) onSelectAndStartMove(e, area);
                  }}
                >
                  <circle
                    cx={b.cx}
                    cy={b.cy}
                    r={badgeR}
                    fill={area.secreta ? '#B45309' : isSelected ? '#B8862D' : '#1E293B'}
                    stroke="#FAF9F6"
                    strokeWidth={Math.max(1.2, 1.8 * invZoom)}
                  />
                  <text
                    x={b.cx}
                    y={b.cy}
                    fill="#FAF9F6"
                    fontSize={Math.max(10, 12 * invZoom)}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {area.numero}
                  </text>
                </g>

                {/* Alças de redimensionamento (Retângulo selecionado) */}
                {canEditAreas && isSelected && area.tipo === 'retangulo' &&
                  RECT_HANDLES.map(({ id, cursor }) => {
                    const hx =
                      id.includes('w') ? b.minX : id.includes('e') ? b.maxX : b.cx;
                    const hy =
                      id.includes('n') ? b.minY : id.includes('s') ? b.maxY : b.cy;
                    const size = handleR * 1.6;
                    return (
                      <rect
                        key={id}
                        x={hx - size / 2}
                        y={hy - size / 2}
                        width={size}
                        height={size}
                        rx={size * 0.2}
                        fill="#FAF9F6"
                        stroke="#B8862D"
                        strokeWidth={Math.max(1.2, 1.8 * invZoom)}
                        style={{ cursor }}
                        className="pointer-events-auto"
                        onPointerDown={(e) => onStartResizeHandle(e, area, id)}
                      />
                    );
                  })}

                {/* Vértices editáveis (Polígono selecionado) */}
                {canEditAreas && isSelected && area.tipo === 'poligono' &&
                  area.pontos.map((pt, idx) => (
                    <circle
                      key={idx}
                      cx={pt.x}
                      cy={pt.y}
                      r={handleR}
                      fill="#FAF9F6"
                      stroke="#B8862D"
                      strokeWidth={Math.max(1.2, 1.8 * invZoom)}
                      className="pointer-events-auto cursor-move"
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        onStartDragVertex(e, area, idx);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onRemoveVertex(area.id, idx);
                      }}
                    >
                      <title>Arraste para mover · Botão direito remove</title>
                    </circle>
                  ))}
              </g>
            );
          })}

          {/* Rascunho de retângulo sendo desenhado */}
          {liveRectPoints && liveRectPoints.length === 4 && (
            <polygon
              points={pointsToSvgStr(liveRectPoints)}
              fill="rgba(212, 161, 74, 0.25)"
              stroke="#D4A14A"
              strokeWidth={strokeW * 1.3}
              strokeDasharray={`${6 * invZoom} ${4 * invZoom}`}
            />
          )}

          {/* Rascunho de pincel livre */}
          {liveBrushPoints && liveBrushPoints.length > 0 && (
            <polyline
              points={pointsToSvgStr(liveBrushPoints)}
              fill="none"
              stroke="rgba(212, 161, 74, 0.35)"
              strokeWidth={liveBrushRadius * 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Rascunho de polígono */}
          {polygonDraft.length > 0 && (
            <g>
              <polyline
                points={pointsToSvgStr(polygonDraft)}
                fill="rgba(212, 161, 74, 0.14)"
                stroke="#D4A14A"
                strokeWidth={strokeW * 1.3}
              />
              {polygonDraft.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === 0 && polygonDraft.length >= 3 ? handleR * 1.35 : handleR * 0.9}
                  fill={idx === 0 && polygonDraft.length >= 3 ? '#D4A14A' : '#FAF9F6'}
                  stroke="#B8862D"
                  strokeWidth={Math.max(1.2, 1.8 * invZoom)}
                  className={
                    idx === 0 && polygonDraft.length >= 3
                      ? 'pointer-events-auto cursor-pointer'
                      : 'pointer-events-none'
                  }
                  onPointerDown={(e) => {
                    if (idx === 0 && polygonDraft.length >= 3) {
                      e.stopPropagation();
                      onClosePolygon();
                    }
                  }}
                />
              ))}
            </g>
          )}

          {/* Linha de calibração do quadrado do grid */}
          {calibrationLine && (
            <g>
              <line
                x1={calibrationLine.start.x}
                y1={calibrationLine.start.y}
                x2={calibrationLine.end.x}
                y2={calibrationLine.end.y}
                stroke="#D4A14A"
                strokeWidth={strokeW * 1.8}
              />
              <circle
                cx={calibrationLine.start.x}
                cy={calibrationLine.start.y}
                r={handleR}
                fill="#D4A14A"
              />
              <circle
                cx={calibrationLine.end.x}
                cy={calibrationLine.end.y}
                r={handleR}
                fill="#D4A14A"
              />
              <text
                x={(calibrationLine.start.x + calibrationLine.end.x) / 2}
                y={(calibrationLine.start.y + calibrationLine.end.y) / 2 - 12 * invZoom}
                fill="#FAF9F6"
                stroke="#131720"
                strokeWidth={3 * invZoom}
                paintOrder="stroke fill"
                fontSize={13 * invZoom}
                fontWeight={700}
                textAnchor="middle"
              >
                {Math.round(
                  Math.hypot(
                    calibrationLine.end.x - calibrationLine.start.x,
                    calibrationLine.end.y - calibrationLine.start.y
                  )
                )}{' '}
                px
              </text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
};
