import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  FolderOpen,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  RotateCw,
  Scan,
  Undo2,
  Upload,
} from 'lucide-react';
import { renderFogMaskToCanvas } from '../image/fogRenderer';
import {
  computeGridLabels,
  computeGridTileGeometry,
  getStrokeDashArray,
} from '../image/gridRenderer';
import { getPoiIconMeta } from '../image/poiRenderer';
import {
  findNearestEdgeIndex,
  getAreaBounds,
  makeRectPoints,
  moveAreaPoints,
  resizeRectHandle,
  snapPointToGrid,
} from '../image/printFogGeometry';
import { buildNonDestructivePatchCanvas } from '../image/textEraser';
import {
  buildSvgCurvePath,
  buildSvgMultiPointCurvePath,
  computeFittedFontSize,
  getFontCssFamily,
  getRenderedTextString,
} from '../image/textRenderer';
import { PrintFogOverlay } from './PrintFogOverlay';
import type {
  ActiveDocument,
  EditorMode,
  FogSettings,
  FogShape,
  FogToolMode,
  GridSettings,
  ManualBrushStroke,
  PoiIconId,
  PoiMarker,
  PrintFogArea,
  PrintFogState,
  PrintFogToolMode,
  PrintPoint,
  SavedPoiState,
  TranslationItem,
} from '../types/app';
import sampleMapUrl from '../assets/images/sample_rpg_map_1798209585320.jpg';

interface MapViewportProps {
  doc: ActiveDocument | null;
  adjustedBuffer: ImageData | null;
  editorMode: EditorMode;
  canUndo: boolean;
  canRedo: boolean;
  isDraggingGlobal: boolean;
  projectsCount: number;
  forceCompareToken: number;

  // Colorização (modo mesclagem 'color' sobre original ou criativo) e melhoria opcional
  colorizeUrl: string | null;
  colorizeEnabled: boolean;
  colorizeIntensity: number;
  colorizeCreativeMode?: boolean;
  cleanBgUrl?: string | null;
  enhanceUrl: string | null;
  enhanceActive: boolean;

  // Revisão de tradução, texto real e pincel manual
  translationItems: TranslationItem[];
  selectedTextId: string | null;
  showTranslatedText: boolean;
  showEraseLayer: boolean;
  brushMode: 'off' | 'limpar' | 'restaurar';
  brushRadius: number;
  brushStrokes: ManualBrushStroke[];

  // Grade tática customizável
  gridSettings: GridSettings;
  gridAlignMode: boolean;

  // Marcadores de Pontos de Interesse (POI)
  poiState: SavedPoiState;
  selectedPoiId: string | null;
  poiPlacementIcon: PoiIconId | null;

  // Versão dos jogadores e névoa de guerra
  fogSettings: FogSettings;
  fogTool: FogToolMode;
  fogBrushRadius: number;

  // Névoa de guerra para impressão (PDF)
  playersSubMode: 'digital' | 'impressao';
  printFog: PrintFogState;
  printFogSelectedId: string | null;
  printFogTool: PrintFogToolMode;
  printFogBrushRadius: number;
  printFogPlayerPreview: boolean;
  printFogRevealedIds: string[];
  printFogUncoveredCanvas: HTMLCanvasElement | null;
  printFogShowUncovered: boolean;
  printFogPolygonDraft: PrintPoint[];

  onUndo: () => void;
  onRedo: () => void;
  onTriggerImport: () => void;
  onLoadSample: () => void;
  onOpenProjects: () => void;
  onSelectTextItem: (id: string | null) => void;
  onUpdateTextItem: (id: string, patch: Partial<TranslationItem>) => void;
  onAddBrushStroke: (stroke: ManualBrushStroke) => void;
  onChangeGrid: (next: GridSettings) => void;
  onSelectPoi: (id: string | null) => void;
  onPlacePoi: (x: number, y: number, icon: PoiIconId) => void;
  onUpdatePoi: (id: string, patch: Partial<PoiMarker>) => void;
  onAddFogShape: (shape: FogShape) => void;
  onSelectPrintArea: (id: string | null) => void;
  onAddPrintArea: (tipo: 'retangulo' | 'poligono' | 'pincel', pontos: PrintPoint[], raio?: number) => void;
  onUpdatePrintAreaPoints: (id: string, pontos: PrintPoint[]) => void;
  onAddPolygonDraftPoint: (pt: PrintPoint) => void;
  onClosePolygonDraft: () => void;
  onCalibrateGridSquare: (pxWidth: number) => void;
  onToggleRevealPrintCover: (coverId: string) => void;
  onBeginTransient?: () => void;
  onCommitTransient?: () => void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

export const MapViewport: React.FC<MapViewportProps> = ({
  doc,
  adjustedBuffer,
  editorMode,
  canUndo,
  canRedo,
  isDraggingGlobal,
  projectsCount,
  forceCompareToken,
  colorizeUrl,
  colorizeEnabled,
  colorizeIntensity,
  colorizeCreativeMode = false,
  cleanBgUrl = null,
  enhanceUrl,
  enhanceActive,
  translationItems,
  selectedTextId,
  showTranslatedText,
  showEraseLayer,
  brushMode,
  brushRadius,
  brushStrokes,
  gridSettings,
  gridAlignMode,
  poiState,
  selectedPoiId,
  poiPlacementIcon,
  fogSettings,
  fogTool,
  fogBrushRadius,
  playersSubMode,
  printFog,
  printFogSelectedId,
  printFogTool,
  printFogBrushRadius,
  printFogPlayerPreview,
  printFogRevealedIds,
  printFogUncoveredCanvas,
  printFogShowUncovered,
  printFogPolygonDraft,
  onUndo,
  onRedo,
  onTriggerImport,
  onLoadSample,
  onOpenProjects,
  onSelectTextItem,
  onUpdateTextItem,
  onAddBrushStroke,
  onChangeGrid,
  onSelectPoi,
  onPlacePoi,
  onUpdatePoi,
  onAddFogShape,
  onSelectPrintArea,
  onAddPrintArea,
  onUpdatePrintAreaPoints,
  onAddPolygonDraftPoint,
  onClosePolygonDraft,
  onCalibrateGridSquare,
  onToggleRevealPrintCover,
  onBeginTransient,
  onCommitTransient,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const adjustedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const patchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [splitPercent, setSplitPercent] = useState(50);
  const [isPanning, setIsPanning] = useState(false);

  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const isSplittingRef = useRef(false);

  const dragBoxRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const rotateBoxRef = useRef<{
    id: string;
    cx: number;
    cy: number;
  } | null>(null);
  const dragCurvePtRef = useRef<{
    id: string;
    pointIndex: number;
    points: Array<{ x: number; y: number }>;
  } | null>(null);

  const brushStrokeRef = useRef<{
    id: string;
    modo: 'limpar' | 'restaurar';
    raio: number;
    pontos: Array<{ x: number; y: number }>;
  } | null>(null);
  const [liveBrushStroke, setLiveBrushStroke] = useState<ManualBrushStroke | null>(null);

  const gridDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const poiDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const fogRectRef = useRef<{
    id: string;
    acao: 'ocultar' | 'revelar';
    startX: number;
    startY: number;
    shape: Extract<FogShape, { tipo: 'rect' }>;
  } | null>(null);

  const fogBrushRef = useRef<Extract<FogShape, { tipo: 'brush' }> | null>(null);
  const [liveFogShape, setLiveFogShape] = useState<FogShape | null>(null);

  // Refs para edição da névoa de guerra para impressão
  const printRectStartRef = useRef<PrintPoint | null>(null);
  const printRectPointsRef = useRef<PrintPoint[] | null>(null);
  const [livePrintRect, setLivePrintRect] = useState<PrintPoint[] | null>(null);
  const printBrushRef = useRef<PrintPoint[] | null>(null);
  const [livePrintBrush, setLivePrintBrush] = useState<PrintPoint[] | null>(null);
  const printCalibStartRef = useRef<PrintPoint | null>(null);
  const printCalibLineRef = useRef<{ start: PrintPoint; end: PrintPoint } | null>(null);
  const [calibrationLine, setCalibrationLine] = useState<{ start: PrintPoint; end: PrintPoint } | null>(null);
  const printMoveRef = useRef<{
    id: string;
    startPt: PrintPoint;
    origArea: PrintFogArea;
  } | null>(null);
  const printResizeRef = useRef<{
    id: string;
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
    origBounds: ReturnType<typeof getAreaBounds>;
  } | null>(null);
  const printVertexRef = useRef<{
    id: string;
    index: number;
    origPoints: PrintPoint[];
  } | null>(null);

  const [hoveredPoiId, setHoveredPoiId] = useState<string | null>(null);

  const isPrintFogTab = editorMode === 'jogadores' && playersSubMode === 'impressao';
  const isPrintFogDrawActive =
    isPrintFogTab &&
    printFog.ativa &&
    !printFogPlayerPreview &&
    printFogTool !== 'selecionar';

  const isBrushActive = editorMode === 'traducao' && brushMode !== 'off';
  const isGridDraggingMode = editorMode === 'grade' && gridAlignMode && gridSettings.ativa;
  const isPoiPlacementMode = editorMode === 'poi' && poiPlacementIcon !== null;
  const isFogToolActive =
    editorMode === 'jogadores' &&
    playersSubMode === 'digital' &&
    fogSettings.ativa &&
    fogTool !== 'off';

  const visiblePois = useMemo(() => {
    if (!poiState.exibirMarcadores) return [];
    const hideDmByDigitalFog =
      playersSubMode === 'digital' &&
      fogSettings.ativa &&
      fogSettings.modoVisualizacao === 'jogadores' &&
      fogSettings.ocultarPoisMestre;
    const hideDmByPrintFog =
      isPrintFogTab && printFog.ativa && printFogPlayerPreview;
    return poiState.itens.filter((m) => {
      if (poiState.ocultarSomenteMestre && m.somenteMestre) return false;
      if ((hideDmByDigitalFog || hideDmByPrintFog) && m.somenteMestre) return false;
      return true;
    });
  }, [fogSettings, isPrintFogTab, playersSubMode, poiState, printFog.ativa, printFogPlayerPreview]);

  const gridGeom = useMemo(
    () => (gridSettings.ativa ? computeGridTileGeometry(gridSettings) : null),
    [gridSettings]
  );

  const gridLabels = useMemo(
    () =>
      doc && gridSettings.ativa && gridSettings.coordenadas
        ? computeGridLabels(doc.largura, doc.altura, gridSettings)
        : [],
    [doc, gridSettings]
  );

  const gridDashArray = useMemo(() => {
    const arr = getStrokeDashArray(gridSettings.estiloLinha, gridSettings.espessuraLinha);
    return arr.length > 0 ? arr.join(' ') : undefined;
  }, [gridSettings.estiloLinha, gridSettings.espessuraLinha]);

  // Ativa comparador automaticamente quando solicitado (ex.: ao concluir Melhorar com IA)
  const lastCompareTokenRef = useRef(forceCompareToken);
  useEffect(() => {
    if (forceCompareToken !== lastCompareTokenRef.current) {
      lastCompareTokenRef.current = forceCompareToken;
      setCompareEnabled(true);
      setSplitPercent(50);
    }
  }, [forceCompareToken]);

  const fitToScreen = useCallback(() => {
    if (!doc || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pad = 48;
    const availW = Math.max(100, rect.width - pad);
    const availH = Math.max(100, rect.height - pad);
    const scale = Math.min(availW / doc.largura, availH / doc.altura, 2);
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale));
    setZoom(clamped);
    setPan({ x: 0, y: 0 });
  }, [doc]);

  const setActualSize = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomByFactor = useCallback((factor: number) => {
    setZoom((prev) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev * factor)));
  }, []);

  const lastDocRef = useRef<string | null>(null);
  useEffect(() => {
    if (!doc) {
      lastDocRef.current = null;
      return;
    }
    const key = `${doc.id ?? 'unsaved'}_${doc.largura}x${doc.altura}_${doc.criadoEm}`;
    if (lastDocRef.current !== key) {
      lastDocRef.current = key;
      requestAnimationFrame(() => {
        fitToScreen();
      });
    }
  }, [doc, fitToScreen]);

  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '0') {
        e.preventDefault();
        fitToScreen();
      } else if (e.key === '1') {
        e.preventDefault();
        setActualSize();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomByFactor(1.25);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomByFactor(0.8);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, fitToScreen, setActualSize, zoomByFactor]);

  // Desenha canvas original
  useEffect(() => {
    const canvas = originalCanvasRef.current;
    if (!canvas || !doc) return;
    canvas.width = doc.previewLargura;
    canvas.height = doc.previewAltura;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(doc.previewOriginalBuffer, 0, 0);
  }, [doc]);

  // Desenha canvas ajustado
  useEffect(() => {
    const canvas = adjustedCanvasRef.current;
    if (!canvas || !doc) return;
    const buffer = adjustedBuffer ?? doc.previewOriginalBuffer;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(buffer, 0, 0);
  }, [doc, adjustedBuffer]);

  // Reconstrói camada não destrutiva de apagamento (textos aprovados + pincel manual)
  const combinedStrokes = useMemo(
    () => (liveBrushStroke ? [...brushStrokes, liveBrushStroke] : brushStrokes),
    [brushStrokes, liveBrushStroke]
  );

  useEffect(() => {
    const patchEl = patchCanvasRef.current;
    const baseEl = adjustedCanvasRef.current;
    if (!patchEl || !baseEl || !doc) return;

    patchEl.width = doc.previewLargura;
    patchEl.height = doc.previewAltura;
    const ctx = patchEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, patchEl.width, patchEl.height);

    const hasAutoTargets =
      showEraseLayer &&
      !cleanBgUrl &&
      translationItems.some((i) => i.status === 'aprovado' && i.apagarOriginal);
    if (!hasAutoTargets && combinedStrokes.length === 0) return;

    const timer = window.setTimeout(() => {
      const scaleX = doc.previewLargura / doc.largura;
      const scaleY = doc.previewAltura / doc.altura;
      const generated = buildNonDestructivePatchCanvas(
        baseEl,
        translationItems,
        combinedStrokes,
        scaleX,
        scaleY,
        showEraseLayer && !cleanBgUrl
      );
      ctx.clearRect(0, 0, patchEl.width, patchEl.height);
      ctx.drawImage(generated, 0, 0);
    }, liveBrushStroke ? 0 : 40);

    return () => window.clearTimeout(timer);
  }, [
    doc,
    adjustedBuffer,
    translationItems,
    combinedStrokes,
    showEraseLayer,
    cleanBgUrl,
    liveBrushStroke,
  ]);

  // Renderiza máscara não destrutiva de névoa de guerra
  useEffect(() => {
    const canvas = fogCanvasRef.current;
    if (!canvas || !doc) return;
    canvas.width = doc.previewLargura;
    canvas.height = doc.previewAltura;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!fogSettings.ativa) return;

    const scaleX = doc.previewLargura / doc.largura;
    const scaleY = doc.previewAltura / doc.altura;
    renderFogMaskToCanvas(
      ctx,
      doc.previewLargura,
      doc.previewAltura,
      fogSettings,
      fogSettings.modoVisualizacao,
      scaleX,
      scaleY,
      liveFogShape ? [liveFogShape] : []
    );
  }, [doc, fogSettings, liveFogShape]);

  const clientToImagePoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      if (!doc || !stageRef.current) return null;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: Math.max(0, Math.min(doc.largura, ((clientX - rect.left) / rect.width) * doc.largura)),
        y: Math.max(0, Math.min(doc.altura, ((clientY - rect.top) / rect.height) * doc.altura)),
      };
    },
    [doc]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (!doc || !containerRef.current) return;
      e.preventDefault();
      const rect = containerRef.current.getBoundingClientRect();
      const cursorX = e.clientX - (rect.left + rect.width / 2);
      const cursorY = e.clientY - (rect.top + rect.height / 2);

      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      setZoom((prevZoom) => {
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prevZoom * factor));
        const ratio = nextZoom / prevZoom;
        setPan((prevPan) => ({
          x: cursorX - (cursorX - prevPan.x) * ratio,
          y: cursorY - (cursorY - prevPan.y) * ratio,
        }));
        return nextZoom;
      });
    },
    [doc]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc || isSplittingRef.current || dragBoxRef.current || rotateBoxRef.current) return;

    // Pincel manual de correção
    if (isBrushActive && e.button === 0) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const stroke = {
        id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        modo: brushMode as 'limpar' | 'restaurar',
        raio: brushRadius,
        pontos: [pt],
      };
      brushStrokeRef.current = stroke;
      setLiveBrushStroke(stroke);
      return;
    }

    // Ferramentas de névoa de guerra para impressão (retângulo, polígono, pincel, calibrar)
    if (isPrintFogDrawActive && e.button === 0) {
      const rawPt = clientToImagePoint(e.clientX, e.clientY);
      if (!rawPt) return;
      const pt =
        printFogTool === 'calibrar' || printFogTool === 'pincel'
          ? rawPt
          : snapPointToGrid(
              rawPt,
              printFog.config.encaixeGrid,
              printFog.config.pxPorQuadrado,
              gridSettings
            );

      if (printFogTool === 'poligono') {
        onAddPolygonDraftPoint(pt);
        return;
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      if (printFogTool === 'retangulo') {
        printRectStartRef.current = pt;
        const rectPts = makeRectPoints(pt.x, pt.y, pt.x, pt.y);
        printRectPointsRef.current = rectPts;
        setLivePrintRect(rectPts);
        return;
      }
      if (printFogTool === 'pincel') {
        printBrushRef.current = [pt];
        setLivePrintBrush([pt]);
        return;
      }
      if (printFogTool === 'calibrar') {
        printCalibStartRef.current = pt;
        const line = { start: pt, end: pt };
        printCalibLineRef.current = line;
        setCalibrationLine(line);
        return;
      }
    }

    // Ferramentas de névoa de guerra (retângulo ou pincel)
    if (isFogToolActive && e.button === 0) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const id = `fog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const acao =
        fogTool === 'rect-ocultar' || fogTool === 'pincel-ocultar'
          ? 'ocultar'
          : 'revelar';

      if (fogTool === 'rect-ocultar' || fogTool === 'rect-revelar') {
        const shape: Extract<FogShape, { tipo: 'rect' }> = {
          id,
          tipo: 'rect',
          acao,
          x: Math.round(pt.x),
          y: Math.round(pt.y),
          largura: 0,
          altura: 0,
        };
        fogRectRef.current = {
          id,
          acao,
          startX: pt.x,
          startY: pt.y,
          shape,
        };
        setLiveFogShape(shape);
      } else {
        const shape: Extract<FogShape, { tipo: 'brush' }> = {
          id,
          tipo: 'brush',
          acao,
          raio: fogBrushRadius,
          pontos: [pt],
        };
        fogBrushRef.current = shape;
        setLiveFogShape(shape);
      }
      return;
    }

    // Arrastar para alinhar a grade tática diretamente sobre o mapa
    if (isGridDraggingMode && e.button === 0) {
      e.currentTarget.setPointerCapture(e.pointerId);
      onBeginTransient?.();
      gridDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        origOffsetX: gridSettings.offsetX,
        origOffsetY: gridSettings.offsetY,
      };
      return;
    }

    // Posicionar novo marcador POI ao clicar no mapa
    if (isPoiPlacementMode && poiPlacementIcon && e.button === 0) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      onPlacePoi(Math.round(pt.x), Math.round(pt.y), poiPlacementIcon);
      return;
    }

    if (e.button !== 0 && e.button !== 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSplittingRef.current && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0) {
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitPercent(Math.max(0, Math.min(100, pct)));
      }
      return;
    }

    if (brushStrokeRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const last =
        brushStrokeRef.current.pontos[brushStrokeRef.current.pontos.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= Math.max(2, brushRadius * 0.18)) {
        const next = {
          ...brushStrokeRef.current,
          pontos: [...brushStrokeRef.current.pontos, pt],
        };
        brushStrokeRef.current = next;
        setLiveBrushStroke(next);
      }
      return;
    }

    // Interações da névoa de impressão (criar/editar/calibrar)
    if (printRectStartRef.current) {
      const rawPt = clientToImagePoint(e.clientX, e.clientY);
      if (!rawPt) return;
      const pt = snapPointToGrid(
        rawPt,
        printFog.config.encaixeGrid,
        printFog.config.pxPorQuadrado,
        gridSettings
      );
      const rectPts = makeRectPoints(
        printRectStartRef.current.x,
        printRectStartRef.current.y,
        pt.x,
        pt.y
      );
      printRectPointsRef.current = rectPts;
      setLivePrintRect(rectPts);
      return;
    }

    if (printBrushRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const last = printBrushRef.current[printBrushRef.current.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= Math.max(4, printFogBrushRadius * 0.22)) {
        const next = [...printBrushRef.current, pt];
        printBrushRef.current = next;
        setLivePrintBrush(next);
      }
      return;
    }

    if (printCalibStartRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const line = { start: printCalibStartRef.current, end: pt };
      printCalibLineRef.current = line;
      setCalibrationLine(line);
      return;
    }

    if (printMoveRef.current && doc) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const dx = pt.x - printMoveRef.current.startPt.x;
      const dy = pt.y - printMoveRef.current.startPt.y;
      const snappedDx =
        printFog.config.encaixeGrid && gridSettings.ativa
          ? Math.round(dx / Math.max(8, gridSettings.tamanhoCelula)) * gridSettings.tamanhoCelula
          : printFog.config.encaixeGrid
            ? Math.round(dx / Math.max(8, printFog.config.pxPorQuadrado)) * printFog.config.pxPorQuadrado
            : dx;
      const snappedDy =
        printFog.config.encaixeGrid && gridSettings.ativa
          ? Math.round(dy / Math.max(8, gridSettings.tamanhoCelula)) * gridSettings.tamanhoCelula
          : printFog.config.encaixeGrid
            ? Math.round(dy / Math.max(8, printFog.config.pxPorQuadrado)) * printFog.config.pxPorQuadrado
            : dy;
      const moved = moveAreaPoints(
        printMoveRef.current.origArea,
        snappedDx,
        snappedDy,
        doc.largura,
        doc.altura
      );
      onUpdatePrintAreaPoints(printMoveRef.current.id, moved);
      return;
    }

    if (printResizeRef.current && doc) {
      const rawPt = clientToImagePoint(e.clientX, e.clientY);
      if (!rawPt) return;
      const pt = snapPointToGrid(
        rawPt,
        printFog.config.encaixeGrid,
        printFog.config.pxPorQuadrado,
        gridSettings
      );
      const resized = resizeRectHandle(
        printResizeRef.current.origBounds,
        printResizeRef.current.handle,
        pt,
        doc.largura,
        doc.altura
      );
      onUpdatePrintAreaPoints(printResizeRef.current.id, resized);
      return;
    }

    if (printVertexRef.current) {
      const rawPt = clientToImagePoint(e.clientX, e.clientY);
      if (!rawPt) return;
      const pt = snapPointToGrid(
        rawPt,
        printFog.config.encaixeGrid,
        printFog.config.pxPorQuadrado,
        gridSettings
      );
      const nextPts = printVertexRef.current.origPoints.map((p, idx) =>
        idx === printVertexRef.current!.index ? { x: Math.round(pt.x), y: Math.round(pt.y) } : p
      );
      onUpdatePrintAreaPoints(printVertexRef.current.id, nextPts);
      return;
    }

    if (fogRectRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const sx = fogRectRef.current.startX;
      const sy = fogRectRef.current.startY;
      const shape: Extract<FogShape, { tipo: 'rect' }> = {
        id: fogRectRef.current.id,
        tipo: 'rect',
        acao: fogRectRef.current.acao,
        x: Math.round(Math.min(sx, pt.x)),
        y: Math.round(Math.min(sy, pt.y)),
        largura: Math.round(Math.abs(pt.x - sx)),
        altura: Math.round(Math.abs(pt.y - sy)),
      };
      fogRectRef.current.shape = shape;
      setLiveFogShape(shape);
      return;
    }

    if (fogBrushRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const last =
        fogBrushRef.current.pontos[fogBrushRef.current.pontos.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= Math.max(3, fogBrushRadius * 0.2)) {
        const next: Extract<FogShape, { tipo: 'brush' }> = {
          ...fogBrushRef.current,
          pontos: [...fogBrushRef.current.pontos, pt],
        };
        fogBrushRef.current = next;
        setLiveFogShape(next);
      }
      return;
    }

    if (dragBoxRef.current) {
      const dx = (e.clientX - dragBoxRef.current.startClientX) / zoom;
      const dy = (e.clientY - dragBoxRef.current.startClientY) / zoom;
      onUpdateTextItem(dragBoxRef.current.id, {
        x: Math.round(dragBoxRef.current.origX + dx),
        y: Math.round(dragBoxRef.current.origY + dy),
      });
      return;
    }

    if (dragCurvePtRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const nextPts = dragCurvePtRef.current.points.map((p, idx) =>
        idx === dragCurvePtRef.current?.pointIndex
          ? { x: Math.round(pt.x), y: Math.round(pt.y) }
          : p
      );
      dragCurvePtRef.current = { ...dragCurvePtRef.current, points: nextPts };
      onUpdateTextItem(dragCurvePtRef.current.id, { curvaPontos: nextPts });
      return;
    }

    if (rotateBoxRef.current) {
      const pt = clientToImagePoint(e.clientX, e.clientY);
      if (!pt) return;
      const angleRad = Math.atan2(
        pt.y - rotateBoxRef.current.cy,
        pt.x - rotateBoxRef.current.cx
      );
      const deg = Math.round(((angleRad * 180) / Math.PI + 90) * 10) / 10;
      const norm = deg > 180 ? deg - 360 : deg < -180 ? deg + 360 : deg;
      onUpdateTextItem(rotateBoxRef.current.id, { angulo: norm });
      return;
    }

    if (gridDragRef.current) {
      const dx = (e.clientX - gridDragRef.current.startClientX) / zoom;
      const dy = (e.clientY - gridDragRef.current.startClientY) / zoom;
      const rad = (-gridSettings.rotacao * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const localDx = dx * cos - dy * sin;
      const localDy = dx * sin + dy * cos;
      onChangeGrid({
        ...gridSettings,
        offsetX: Math.round(gridDragRef.current.origOffsetX + localDx),
        offsetY: Math.round(gridDragRef.current.origOffsetY + localDy),
      });
      return;
    }

    if (poiDragRef.current) {
      const dx = (e.clientX - poiDragRef.current.startClientX) / zoom;
      const dy = (e.clientY - poiDragRef.current.startClientY) / zoom;
      const nx = doc
        ? Math.max(0, Math.min(doc.largura, Math.round(poiDragRef.current.origX + dx)))
        : Math.round(poiDragRef.current.origX + dx);
      const ny = doc
        ? Math.max(0, Math.min(doc.altura, Math.round(poiDragRef.current.origY + dy)))
        : Math.round(poiDragRef.current.origY + dy);
      onUpdatePoi(poiDragRef.current.id, { x: nx, y: ny });
      return;
    }

    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({
      x: panStartRef.current.panX + dx,
      y: panStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    if (brushStrokeRef.current) {
      onAddBrushStroke(brushStrokeRef.current);
      brushStrokeRef.current = null;
      setLiveBrushStroke(null);
    }
    if (fogRectRef.current) {
      const committed = fogRectRef.current.shape;
      fogRectRef.current = null;
      setLiveFogShape(null);
      if (committed.largura >= 6 && committed.altura >= 6) {
        onAddFogShape(committed);
      }
    }
    if (fogBrushRef.current) {
      const committed = fogBrushRef.current;
      fogBrushRef.current = null;
      setLiveFogShape(null);
      onAddFogShape(committed);
    }
    if (printRectStartRef.current) {
      const committed = printRectPointsRef.current ?? livePrintRect;
      printRectStartRef.current = null;
      printRectPointsRef.current = null;
      setLivePrintRect(null);
      if (committed && committed.length === 4) {
        const w = Math.abs(committed[1].x - committed[0].x);
        const h = Math.abs(committed[2].y - committed[0].y);
        if (w >= 12 && h >= 12) {
          onAddPrintArea('retangulo', committed);
        }
      }
    }
    if (printBrushRef.current) {
      const committed = printBrushRef.current;
      printBrushRef.current = null;
      setLivePrintBrush(null);
      if (committed.length >= 1) {
        onAddPrintArea('pincel', committed, printFogBrushRadius);
      }
    }
    if (printCalibStartRef.current) {
      const line = printCalibLineRef.current ?? calibrationLine;
      printCalibStartRef.current = null;
      printCalibLineRef.current = null;
      setCalibrationLine(null);
      if (line) {
        const dist = Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
        if (dist >= 10) {
          onCalibrateGridSquare(Math.round(dist));
        }
      }
    }
    const hadTransientDrag = Boolean(
      dragBoxRef.current ||
        rotateBoxRef.current ||
        dragCurvePtRef.current ||
        gridDragRef.current ||
        poiDragRef.current ||
        printMoveRef.current ||
        printResizeRef.current ||
        printVertexRef.current
    );
    setIsPanning(false);
    panStartRef.current = null;
    isSplittingRef.current = false;
    dragBoxRef.current = null;
    rotateBoxRef.current = null;
    dragCurvePtRef.current = null;
    gridDragRef.current = null;
    poiDragRef.current = null;
    printMoveRef.current = null;
    printResizeRef.current = null;
    printVertexRef.current = null;
    if (hadTransientDrag) {
      onCommitTransient?.();
    }
  };

  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    isSplittingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  if (!doc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center drafting-canvas-bg p-6 sm:p-10 relative overflow-y-auto">
        <div
          className={`w-full max-w-2xl rounded-xl border border-dashed transition-colors p-8 sm:p-12 text-center bg-[#FAF9F6]/90 dark:bg-[#131720]/90 ${
            isDraggingGlobal
              ? 'border-[#B8862D] dark:border-[#D4A14A] bg-[#FAF9F6] dark:bg-[#171C26]'
              : 'border-[#C9C4B7] dark:border-[#2C3444]'
          }`}
        >
          <div className="mx-auto w-12 h-12 rounded-lg bg-[#ECEAE3] dark:bg-[#1C212C] flex items-center justify-center mb-5 text-[#B8862D] dark:text-[#D4A14A]">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1C1F26] dark:text-[#ECEFF4] [text-wrap:balance]">
            Arraste seu mapa de RPG para restaurar
          </h1>
          <p className="mt-3 text-sm text-[#59606E] dark:text-[#96A0B2] max-w-md mx-auto leading-relaxed">
            Suporta PNG, JPG e WEBP de até 8000 px. Todos os ajustes são não destrutivos e a imagem original nunca é sobrescrita.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onTriggerImport}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold bg-[#B8862D] hover:bg-[#9F7222] dark:bg-[#D4A14A] dark:hover:bg-[#C08E39] text-[#FAF9F6] dark:text-[#12151C] transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Escolher imagem
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium border border-[#D4D0C5] dark:border-[#2D3545] text-[#1C1F26] dark:text-[#DCE2EC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap"
            >
              Abrir mapa de exemplo
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-[#E6E3DA] dark:border-[#202633] flex flex-col sm:flex-row items-center justify-center gap-4 text-left">
            <button
              type="button"
              onClick={onLoadSample}
              className="w-28 h-20 rounded-md overflow-hidden border border-[#DCD9D0] dark:border-[#2A3140] shrink-0 bg-[#ECEAE3] dark:bg-[#1A1F2A] hover:opacity-90 transition-opacity"
              aria-label="Abrir mapa de exemplo Ironhold"
            >
              <img
                src={sampleMapUrl}
                alt="Exemplo de mapa de RPG em pergaminho amarelado"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
            <div className="text-xs text-[#59606E] dark:text-[#8D96A8] space-y-1 max-w-xs text-center sm:text-left">
              <p className="font-medium text-[#2A2F3A] dark:text-[#C8D0DF]">
                Teste imediato com mapa em pergaminho
              </p>
              <p>
                Experimente limpar o fundo amarelado, traduzir rótulos, colorir em 7 estilos e comparar antes/depois.
              </p>
              {projectsCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenProjects}
                  className="inline-flex items-center gap-1.5 text-[#9F7222] dark:text-[#D4A14A] hover:underline pt-1 font-medium"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  Abrir {projectsCount === 1 ? '1 projeto salvo' : `${projectsCount} projetos salvos`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isDownscaledPreview =
    doc.previewLargura < doc.largura || doc.previewAltura < doc.altura;

  return (
    <div className="flex-1 min-h-[420px] flex flex-col relative overflow-hidden">
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`flex-1 relative overflow-hidden drafting-canvas-bg select-none touch-none ${
          isBrushActive || isPoiPlacementMode || isFogToolActive || isPrintFogDrawActive
            ? 'cursor-crosshair'
            : isGridDraggingMode
              ? 'cursor-move'
              : isPanning
                ? 'cursor-grabbing'
                : 'cursor-grab'
        }`}
      >
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            ref={stageRef}
            className="relative shadow-2xl shadow-black/25 dark:shadow-black/55 bg-white pointer-events-none"
            style={{
              width: `${doc.largura}px`,
              height: `${doc.altura}px`,
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
          >
            {/* Camada base: restaurado / ajustado */}
            <canvas
              ref={adjustedCanvasRef}
              className="block w-full h-full"
              style={{ imageRendering: zoom >= 2 ? 'pixelated' : 'auto' }}
            />

            {/* Camada opcional: melhoria com IA */}
            {enhanceUrl && enhanceActive && (
              <img
                src={enhanceUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="block w-full h-full absolute inset-0 pointer-events-none"
              />
            )}

            {/* Camada de fundo limpo LaMa (quando gerada e limpeza visível) */}
            {cleanBgUrl && showEraseLayer && (
              <img
                src={cleanBgUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="block w-full h-full absolute inset-0 pointer-events-none"
              />
            )}

            {/* Camada de colorização (modo fiel 'color' ou reestilização criativa 'normal') */}
            {colorizeUrl && colorizeEnabled && colorizeIntensity > 0 && (
              <img
                src={colorizeUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="block w-full h-full absolute inset-0 pointer-events-none"
                style={{
                  mixBlendMode: colorizeCreativeMode ? 'normal' : 'color',
                  opacity: Math.max(0, Math.min(1, colorizeIntensity / 100)),
                }}
              />
            )}

            {/* Camada não destrutiva de apagamento (textos aprovados ou só traços manuais se LaMa ativo) */}
            <canvas
              ref={patchCanvasRef}
              className="block w-full h-full absolute inset-0 pointer-events-none"
              style={{ imageRendering: zoom >= 2 ? 'pixelated' : 'auto' }}
            />

            {/* Camada vetorial real de texto traduzido (SVG com contorno, arco simples e curva livre multi-ponto) */}
            {showTranslatedText && translationItems.some((i) => i.status === 'aprovado') && (
              <svg
                viewBox={`0 0 ${doc.largura} ${doc.altura}`}
                className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
              >
                <defs>
                  {translationItems.map((item) => {
                    if (item.status !== 'aprovado') return null;
                    if (item.curvaPontos && item.curvaPontos.length >= 2) {
                      const d = buildSvgMultiPointCurvePath(item.curvaPontos);
                      return <path key={`mp-${item.id}`} id={`mcurve-${item.id}`} d={d} fill="none" />;
                    }
                    if (Math.abs(item.curvatura) < 2) return null;
                    const pathD = buildSvgCurvePath(0, 0, item.largura, item.curvatura);
                    return <path key={`p-${item.id}`} id={`curve-${item.id}`} d={pathD} fill="none" />;
                  })}
                </defs>

                {translationItems.map((item) => {
                  if (item.status !== 'aprovado') return null;
                  const text = getRenderedTextString(item);
                  if (!text) return null;

                  const fontSize = computeFittedFontSize(item);
                  const strokeWidth = (item.contornoEspessura / 100) * fontSize * 2;
                  const family = getFontCssFamily(item.fonte);
                  const weight = item.negrito ? 700 : 500;

                  if (item.curvaPontos && item.curvaPontos.length >= 2) {
                    return (
                      <text
                        key={item.id}
                        fill={item.cor}
                        stroke={strokeWidth > 0.2 ? item.contornoCor : 'none'}
                        strokeWidth={strokeWidth}
                        strokeLinejoin="round"
                        paintOrder="stroke fill"
                        fontFamily={family}
                        fontWeight={weight}
                        fontSize={fontSize}
                        letterSpacing={`${item.espacamento}em`}
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        <textPath href={`#mcurve-${item.id}`} startOffset="50%">
                          {text.replace(/\n+/g, ' ')}
                        </textPath>
                      </text>
                    );
                  }

                  const cx = item.x + item.largura / 2;
                  const cy = item.y + item.altura / 2;
                  const lines = text.split('\n');
                  const lineHeight = fontSize * 1.15;
                  const isCurved = Math.abs(item.curvatura) >= 2 && lines.length === 1;

                  return (
                    <g key={item.id} transform={`translate(${cx}, ${cy}) rotate(${item.angulo})`}>
                      {isCurved ? (
                        <text
                          fill={item.cor}
                          stroke={strokeWidth > 0.2 ? item.contornoCor : 'none'}
                          strokeWidth={strokeWidth}
                          strokeLinejoin="round"
                          paintOrder="stroke fill"
                          fontFamily={family}
                          fontWeight={weight}
                          fontSize={fontSize}
                          letterSpacing={`${item.espacamento}em`}
                          textAnchor="middle"
                          dominantBaseline="central"
                        >
                          <textPath href={`#curve-${item.id}`} startOffset="50%">
                            {lines[0]}
                          </textPath>
                        </text>
                      ) : (
                        lines.map((line, idx) => (
                          <text
                            key={idx}
                            x={0}
                            y={-((lines.length - 1) * lineHeight) / 2 + idx * lineHeight}
                            fill={item.cor}
                            stroke={strokeWidth > 0.2 ? item.contornoCor : 'none'}
                            strokeWidth={strokeWidth}
                            strokeLinejoin="round"
                            paintOrder="stroke fill"
                            fontFamily={family}
                            fontWeight={weight}
                            fontSize={fontSize}
                            letterSpacing={`${item.espacamento}em`}
                            textAnchor="middle"
                            dominantBaseline="central"
                          >
                            {line}
                          </text>
                        ))
                      )}
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Camada vetorial de grade tática (quadrados, hex plano ou hex pontudo) */}
            {gridSettings.ativa && gridSettings.opacidade > 0 && gridGeom && (
              <svg
                viewBox={`0 0 ${doc.largura} ${doc.altura}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
                style={{ opacity: Math.max(0, Math.min(1, gridSettings.opacidade / 100)) }}
              >
                <defs>
                  <clipPath id="tactical-grid-map-clip">
                    <rect x={0} y={0} width={doc.largura} height={doc.altura} />
                  </clipPath>
                  <pattern
                    id="tactical-grid-pattern"
                    width={gridGeom.tileW}
                    height={gridGeom.tileH}
                    patternUnits="userSpaceOnUse"
                    patternTransform={`translate(${gridSettings.offsetX}, ${gridSettings.offsetY})`}
                  >
                    {gridGeom.subPathD && (
                      <path
                        d={gridGeom.subPathD}
                        fill="none"
                        stroke={gridSettings.cor}
                        strokeOpacity={0.42}
                        strokeWidth={Math.max(0.4, gridSettings.espessuraLinha * 0.65)}
                        strokeDasharray={`${gridSettings.espessuraLinha * 2} ${gridSettings.espessuraLinha * 2.5}`}
                      />
                    )}
                    <path
                      d={gridGeom.pathD}
                      fill="none"
                      stroke={gridSettings.cor}
                      strokeWidth={Math.max(0.5, gridSettings.espessuraLinha)}
                      strokeDasharray={gridDashArray}
                      strokeLinecap={
                        gridSettings.estiloLinha === 'pontilhada' ? 'round' : 'square'
                      }
                    />
                  </pattern>
                </defs>

                <g clipPath="url(#tactical-grid-map-clip)">
                  <g
                    transform={
                      Math.abs(gridSettings.rotacao) > 0.001
                        ? `translate(${doc.largura / 2}, ${doc.altura / 2}) rotate(${gridSettings.rotacao}) translate(${-doc.largura / 2}, ${-doc.altura / 2})`
                        : undefined
                    }
                  >
                    {(() => {
                      const diag = Math.hypot(doc.largura, doc.altura);
                      const pad =
                        Math.ceil((diag - Math.min(doc.largura, doc.altura)) / 2) +
                        gridGeom.tileW +
                        gridGeom.tileH;
                      return (
                        <rect
                          x={-pad}
                          y={-pad}
                          width={doc.largura + pad * 2}
                          height={doc.altura + pad * 2}
                          fill="url(#tactical-grid-pattern)"
                        />
                      );
                    })()}

                    {gridLabels.length > 0 && (
                      <g
                        fill={gridSettings.cor}
                        fontFamily='"IBM Plex Mono", ui-monospace, monospace'
                        fontWeight={600}
                        fontSize={Math.max(8, Math.min(26, gridSettings.tamanhoCelula * 0.2))}
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {gridLabels.map((lbl) => (
                          <text key={lbl.key} x={lbl.x} y={lbl.y}>
                            {lbl.text}
                          </text>
                        ))}
                      </g>
                    )}
                  </g>
                </g>
              </svg>
            )}

            {/* Camada interativa de marcadores de Pontos de Interesse (POI) */}
            {visiblePois.length > 0 && (
              <div className="absolute inset-0 pointer-events-none isolate z-10">
                {visiblePois.map((marker) => {
                  const meta = getPoiIconMeta(marker.icone);
                  const isSelected = marker.id === selectedPoiId;
                  const isHovered = marker.id === hoveredPoiId;
                  const size = Math.max(20, marker.tamanho);
                  const showTooltip =
                    !isFogToolActive &&
                    (isHovered || (isSelected && editorMode !== 'poi')) &&
                    Boolean(marker.titulo.trim() || marker.nota.trim());

                  return (
                    <div
                      key={marker.id}
                      style={{
                        left: `${marker.x}px`,
                        top: `${marker.y}px`,
                        width: `${size}px`,
                        height: `${size}px`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: isSelected || isHovered ? 20 : 10,
                      }}
                      className={`absolute ${
                        isFogToolActive
                          ? 'pointer-events-none'
                          : editorMode === 'poi' && !isPoiPlacementMode
                            ? 'pointer-events-auto cursor-move'
                            : 'pointer-events-auto cursor-pointer'
                      }`}
                      onPointerEnter={() => setHoveredPoiId(marker.id)}
                      onPointerLeave={() =>
                        setHoveredPoiId((prev) => (prev === marker.id ? null : prev))
                      }
                      onPointerDown={(e) => {
                        if (isPoiPlacementMode || isFogToolActive) return;
                        e.stopPropagation();
                        onSelectPoi(marker.id);
                        if (editorMode === 'poi' && e.button === 0) {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          onBeginTransient?.();
                          poiDragRef.current = {
                            id: marker.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: marker.x,
                            origY: marker.y,
                          };
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${meta.nome}: ${marker.titulo || meta.nome}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectPoi(marker.id);
                        }
                      }}
                    >
                      <div
                        className={`w-full h-full rounded-full flex items-center justify-center shadow-lg transition-transform ${
                          isSelected ? 'ring-4 ring-[#D4A14A]/80 scale-110' : 'hover:scale-105'
                        }`}
                        style={{
                          backgroundColor: marker.cor,
                          border: `${Math.max(1.8, size * 0.06)}px ${
                            marker.somenteMestre ? 'dashed #FDE68A' : 'solid #FAF9F6'
                          }`,
                        }}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="w-[56%] h-[56%] text-[#FAF9F6]"
                          fill="none"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          {meta.paths.map((seg, idx) =>
                            seg.fill ? (
                              <path key={idx} d={seg.d} fill="currentColor" stroke="none" />
                            ) : (
                              <path
                                key={idx}
                                d={seg.d}
                                strokeWidth={seg.strokeWidth ?? 1.8}
                              />
                            )
                          )}
                        </svg>
                      </div>

                      {marker.exibirRotulo && marker.titulo.trim() && (
                        <div
                          className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-[#141820]/85 text-[#FAF9F6] font-semibold pointer-events-none"
                          style={{
                            top: `${size + Math.max(4, size * 0.12)}px`,
                            fontSize: `${Math.max(10, Math.round(size * 0.3))}px`,
                            lineHeight: 1.15,
                          }}
                        >
                          {marker.titulo}
                        </div>
                      )}

                      {showTooltip && (
                        <div
                          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-max max-w-[240px] rounded-md border border-[#D4A14A]/60 bg-[#131720]/95 text-[#ECEFF4] px-2.5 py-2 shadow-xl pointer-events-none text-left"
                          style={{
                            transform: `translateX(-50%) scale(${Math.min(1.6, Math.max(0.75, 1 / zoom))})`,
                            transformOrigin: 'bottom center',
                          }}
                        >
                          <p className="text-[11px] font-semibold leading-tight text-[#F5D08A]">
                            {marker.titulo || meta.nome}
                          </p>
                          {marker.nota.trim() && (
                            <p className="text-[10px] leading-snug text-[#CBD3E1] mt-1">
                              {marker.nota}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Camada não destrutiva de névoa de guerra digital (somente modo digital) */}
            <canvas
              ref={fogCanvasRef}
              className={`block w-full h-full absolute inset-0 pointer-events-none z-20 ${
                isPrintFogTab ? 'hidden' : ''
              }`}
            />

            {/* Camada interativa de névoa de guerra para impressão (PDF) */}
            {isPrintFogTab && (
              <PrintFogOverlay
                docWidth={doc.largura}
                docHeight={doc.altura}
                zoom={zoom}
                printFog={printFog}
                selectedAreaId={printFogSelectedId}
                tool={printFogTool}
                playerPreview={printFogPlayerPreview}
                revealedCoverIds={printFogRevealedIds}
                uncoveredCanvas={printFogUncoveredCanvas}
                showUncoveredHighlight={printFogShowUncovered}
                liveRectPoints={livePrintRect}
                liveBrushPoints={livePrintBrush}
                liveBrushRadius={printFogBrushRadius}
                polygonDraft={printFogPolygonDraft}
                calibrationLine={calibrationLine}
                onToggleRevealCover={onToggleRevealPrintCover}
                onSelectAndStartMove={(e, area) => {
                  e.stopPropagation();
                  const pt = clientToImagePoint(e.clientX, e.clientY);
                  if (!pt) return;
                  onSelectPrintArea(area.id);
                  if (e.button === 0) {
                    onBeginTransient?.();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    printMoveRef.current = {
                      id: area.id,
                      startPt: pt,
                      origArea: area,
                    };
                  }
                }}
                onStartResizeHandle={(e, area, handle) => {
                  e.stopPropagation();
                  onSelectPrintArea(area.id);
                  onBeginTransient?.();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  printResizeRef.current = {
                    id: area.id,
                    handle,
                    origBounds: getAreaBounds(area),
                  };
                }}
                onStartDragVertex={(e, area, vertexIndex) => {
                  e.stopPropagation();
                  onSelectPrintArea(area.id);
                  onBeginTransient?.();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  printVertexRef.current = {
                    id: area.id,
                    index: vertexIndex,
                    origPoints: area.pontos.map((p) => ({ ...p })),
                  };
                }}
                onRemoveVertex={(areaId, vertexIndex) => {
                  const target = printFog.areas.find((a) => a.id === areaId);
                  if (!target || target.pontos.length <= 3) return;
                  onBeginTransient?.();
                  const next = target.pontos.filter((_, idx) => idx !== vertexIndex);
                  onUpdatePrintAreaPoints(areaId, next);
                  onCommitTransient?.();
                }}
                onEdgeDoubleClick={(e, area) => {
                  e.stopPropagation();
                  const pt = clientToImagePoint(e.clientX, e.clientY);
                  if (!pt) return;
                  const edgeIdx = findNearestEdgeIndex(pt, area.pontos, 40 / Math.max(0.1, zoom));
                  if (edgeIdx < 0) return;
                  onBeginTransient?.();
                  const nextPts = [
                    ...area.pontos.slice(0, edgeIdx + 1),
                    { x: Math.round(pt.x), y: Math.round(pt.y) },
                    ...area.pontos.slice(edgeIdx + 1),
                  ];
                  onUpdatePrintAreaPoints(area.id, nextPts);
                  onCommitTransient?.();
                }}
                onClosePolygon={onClosePolygonDraft}
              />
            )}

            {/* Caixas interativas de revisão (somente no modo Traduzir, quando pincel está desligado) */}
            {editorMode === 'traducao' && !isBrushActive && (
              <div className="absolute inset-0 pointer-events-none z-30">
                {translationItems.map((item) => {
                  const isSelected = item.id === selectedTextId;
                  const borderColor =
                    item.status === 'aprovado'
                      ? isSelected
                        ? '#D4A14A'
                        : 'rgba(212, 161, 74, 0.72)'
                      : item.status === 'ignorado'
                        ? 'rgba(120, 128, 145, 0.45)'
                        : isSelected
                          ? '#D4A14A'
                          : 'rgba(56, 139, 253, 0.65)';

                  return (
                    <div
                      key={item.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTextItem(item.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        onBeginTransient?.();
                        dragBoxRef.current = {
                          id: item.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: item.x,
                          origY: item.y,
                        };
                      }}
                      className="absolute pointer-events-auto cursor-move"
                      style={{
                        left: `${item.x}px`,
                        top: `${item.y}px`,
                        width: `${item.largura}px`,
                        height: `${item.altura}px`,
                        transform: `rotate(${item.angulo}deg)`,
                        border: `${Math.max(1.5, (isSelected ? 2.5 : 1.5) / zoom)}px ${
                          item.status === 'ignorado' ? 'dashed' : 'solid'
                        } ${borderColor}`,
                        backgroundColor: isSelected
                          ? 'rgba(212, 161, 74, 0.12)'
                          : 'transparent',
                      }}
                      title={`${item.textoOriginal} → ${item.textoTraduzido || '(sem tradução)'}`}
                    >
                      {isSelected && (
                        <button
                          type="button"
                          aria-label="Girar caixa de texto"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            onBeginTransient?.();
                            rotateBoxRef.current = {
                              id: item.id,
                              cx: item.x + item.largura / 2,
                              cy: item.y + item.altura / 2,
                            };
                          }}
                          className="absolute left-1/2 -translate-x-1/2 rounded-full bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] flex items-center justify-center shadow cursor-grab"
                          style={{
                            top: `${-26 / zoom}px`,
                            width: `${22 / zoom}px`,
                            height: `${22 / zoom}px`,
                          }}
                        >
                          <RotateCw
                            style={{ width: `${12 / zoom}px`, height: `${12 / zoom}px` }}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Alças arrastáveis para curva livre multi-ponto do item selecionado */}
                {(() => {
                  const sel = translationItems.find((i) => i.id === selectedTextId);
                  if (!sel || !sel.curvaPontos || sel.curvaPontos.length < 2) return null;
                  const pathD = buildSvgMultiPointCurvePath(sel.curvaPontos);
                  return (
                    <>
                      <svg
                        viewBox={`0 0 ${doc.largura} ${doc.altura}`}
                        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                      >
                        <path
                          d={pathD}
                          fill="none"
                          stroke="#D4A14A"
                          strokeWidth={Math.max(1.5, 2 / zoom)}
                          strokeDasharray={`${6 / zoom} ${4 / zoom}`}
                        />
                      </svg>
                      {sel.curvaPontos.map((pt, idx) => (
                        <button
                          key={`cpt-${idx}`}
                          type="button"
                          aria-label={`Mover ponto ${idx + 1} da curva`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            onBeginTransient?.();
                            dragCurvePtRef.current = {
                              id: sel.id,
                              pointIndex: idx,
                              points: sel.curvaPontos ?? [],
                            };
                          }}
                          className="absolute rounded-full bg-[#D4A14A] border-2 border-[#0E1116] shadow pointer-events-auto cursor-grab -translate-x-1/2 -translate-y-1/2"
                          style={{
                            left: `${pt.x}px`,
                            top: `${pt.y}px`,
                            width: `${14 / zoom}px`,
                            height: `${14 / zoom}px`,
                          }}
                        />
                      ))}
                    </>
                  );
                })()}
              </div>
            )}

            {/* Camada superior (somente no modo comparador): original recortado */}
            <canvas
              ref={originalCanvasRef}
              className="block w-full h-full absolute inset-0 z-40"
              style={{
                imageRendering: zoom >= 2 ? 'pixelated' : 'auto',
                clipPath: compareEnabled
                  ? `inset(0 ${100 - splitPercent}% 0 0)`
                  : 'inset(0 100% 0 0)',
              }}
            />
          </div>
        </div>

        {/* Sobreposição interativa do divisor Antes / Depois */}
        {compareEnabled && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div className="absolute inset-0 flex items-center justify-center">
              <div
                className="relative"
                style={{
                  width: `${doc.largura}px`,
                  height: `${doc.altura}px`,
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                <div
                  onPointerDown={handleSplitPointerDown}
                  className="absolute top-0 bottom-0 pointer-events-auto cursor-ew-resize"
                  style={{
                    left: `${splitPercent}%`,
                    width: `${Math.max(20, 28 / zoom)}px`,
                    transform: 'translateX(-50%)',
                  }}
                >
                  <div
                    className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 bg-[#B8862D] dark:bg-[#D4A14A]"
                    style={{ width: `${Math.max(1.5, 2 / zoom)}px` }}
                  />
                  <div
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#B8862D] dark:bg-[#D4A14A] border-2 border-[#FAF9F6] dark:border-[#131720] shadow-md flex items-center justify-center text-[#FAF9F6] dark:text-[#12151C]"
                    style={{
                      width: `${Math.max(24, 34 / zoom)}px`,
                      height: `${Math.max(24, 34 / zoom)}px`,
                    }}
                  >
                    <Columns2
                      style={{
                        width: `${Math.max(12, 16 / zoom)}px`,
                        height: `${Math.max(12, 16 / zoom)}px`,
                      }}
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#131720]/80 text-[#FAF9F6] text-[11px] font-medium">
              Antes (original)
            </div>
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded bg-[#131720]/80 text-[#FAF9F6] text-[11px] font-medium">
              Depois (atual)
            </div>
          </div>
        )}

        {isDraggingGlobal && (
          <div className="absolute inset-0 bg-[#0E1116]/65 backdrop-blur-[2px] flex items-center justify-center z-20 pointer-events-none">
            <div className="px-6 py-4 rounded-lg border border-dashed border-[#D4A14A] bg-[#131720] text-[#ECEFF4] text-sm font-medium">
              Solte o arquivo PNG, JPG ou WEBP para abrir no editor
            </div>
          </div>
        )}

        {isDownscaledPreview && (
          <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded bg-[#FAF9F6]/90 dark:bg-[#131720]/85 border border-[#DCD9D0] dark:border-[#232936] text-[11px] text-[#59606E] dark:text-[#96A0B2] font-mono-tabular pointer-events-none">
            Prévia {doc.previewLargura}×{doc.previewAltura} px · Exportação usa {doc.largura}×{doc.altura} px
          </div>
        )}

        {isGridDraggingMode && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-xs font-semibold shadow-md pointer-events-none">
            Arraste sobre o mapa para alinhar a grade (X: {gridSettings.offsetX} px · Y: {gridSettings.offsetY} px)
          </div>
        )}

        {isPoiPlacementMode && poiPlacementIcon && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-xs font-semibold shadow-md pointer-events-none">
            Clique no mapa para posicionar &ldquo;{getPoiIconMeta(poiPlacementIcon).nome}&rdquo;
          </div>
        )}

        {isFogToolActive && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-xs font-semibold shadow-md pointer-events-none">
            {fogTool === 'rect-ocultar'
              ? 'Arraste no mapa para ocultar uma sala ou região'
              : fogTool === 'rect-revelar'
                ? 'Arraste no mapa para revelar uma área oculta'
                : fogTool === 'pincel-ocultar'
                  ? `Pincel ocultar (${fogBrushRadius} px) — pinte áreas secretas`
                  : `Pincel revelar (${fogBrushRadius} px) — revele áreas descobertas`}
          </div>
        )}

        {isPrintFogDrawActive && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-xs font-semibold shadow-md pointer-events-none">
            {printFogTool === 'retangulo'
              ? 'Arraste para marcar uma área retangular de tampa'
              : printFogTool === 'poligono'
                ? 'Clique nos cantos do polígono (clique no 1º ponto ou "Fechar" para concluir)'
                : printFogTool === 'pincel'
                  ? `Pincel (${printFogBrushRadius} px) — pinte a área da tampa`
                  : 'Arraste uma linha sobre a largura de 1 quadrado do grid para calibrar a escala'}
          </div>
        )}

        {isPrintFogTab && printFogPlayerPreview && printFog.ativa && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-[#1C1F26]/90 text-[#FAF9F6] text-xs font-semibold shadow-md pointer-events-none border border-[#D4A14A]/60">
            Modo Jogadores — clique em cada tampa para revelar ou cobrir
          </div>
        )}
      </div>

      {/* Barra inferior de controles do visualizador */}
      <div className="shrink-0 border-t border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#131720] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Desfazer (Ctrl+Z)"
            aria-label="Desfazer"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-35 transition-colors"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Refazer (Ctrl+Y)"
            aria-label="Refazer"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] disabled:opacity-35 transition-colors"
          >
            <Redo2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <span aria-hidden="true" className="w-px h-5 bg-[#DCD9D0] dark:bg-[#262C38] mx-1" />

          <button
            type="button"
            onClick={() => setCompareEnabled((v) => !v)}
            aria-pressed={compareEnabled}
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              compareEnabled
                ? 'bg-[#B8862D]/15 dark:bg-[#D4A14A]/20 text-[#8F651A] dark:text-[#E2B45E] border border-[#B8862D]/40 dark:border-[#D4A14A]/45'
                : 'text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] border border-transparent'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            Antes / Depois
          </button>

          {compareEnabled && (
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(splitPercent)}
              onChange={(e) => setSplitPercent(Number(e.target.value))}
              aria-label="Posição do divisor antes e depois"
              className="studio-slider w-20 hidden sm:block ml-1"
            />
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoomByFactor(0.8)}
            title="Reduzir zoom (-)"
            aria-label="Reduzir zoom"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="font-mono-tabular text-xs min-w-[3.5rem] text-center text-[#2A2F3A] dark:text-[#D5DBE7]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomByFactor(1.25)}
            title="Aumentar zoom (+)"
            aria-label="Aumentar zoom"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[#1C1F26] dark:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <span aria-hidden="true" className="w-px h-5 bg-[#DCD9D0] dark:bg-[#262C38] mx-1" />

          <button
            type="button"
            onClick={fitToScreen}
            title="Ajustar à tela (0)"
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md text-xs font-medium text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            Ajustar
          </button>
          <button
            type="button"
            onClick={setActualSize}
            title="Tamanho real 100% (1)"
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md text-xs font-medium text-[#2A2F3A] dark:text-[#C5CDDC] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap shrink-0"
          >
            <Scan className="w-3.5 h-3.5" aria-hidden="true" />
            100%
          </button>

          <span
            aria-hidden="true"
            className="w-px h-5 bg-[#DCD9D0] dark:bg-[#262C38] mx-1 hidden sm:block"
          />

          <button
            type="button"
            onClick={onTriggerImport}
            title="Importar outra imagem"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md text-xs font-medium text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4] hover:bg-[#ECEAE3] dark:hover:bg-[#1D2330] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Trocar
          </button>
        </div>
      </div>
    </div>
  );
};
