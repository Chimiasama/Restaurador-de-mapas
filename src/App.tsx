import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Grid,
  Languages,
  MapPin,
  Palette,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { GeminiProvider } from './ai/GeminiProvider';
import { LocalProvider } from './ai/LocalProvider';
import sampleMapUrl from './assets/images/sample_rpg_map_1798209585320.jpg';
import { COLORIZE_STYLES, ColorizePanel } from './components/ColorizePanel';
import { CostConfirmModal } from './components/CostConfirmModal';
import { ExportModal } from './components/ExportModal';
import { FallbackCloudModal } from './components/FallbackCloudModal';
import { GlossaryModal } from './components/GlossaryModal';
import { GridPanel } from './components/GridPanel';
import { Header } from './components/Header';
import { InspectorPanel } from './components/InspectorPanel';
import { MapViewport } from './components/MapViewport';
import { PlayersPanel } from './components/PlayersPanel';
import { PoiPanel } from './components/PoiPanel';
import { PrintFogPanel } from './components/PrintFogPanel';
import { ProjectsView } from './components/ProjectsView';
import { SettingsView } from './components/SettingsView';
import { TranslationPanel } from './components/TranslationPanel';
import { DEFAULT_FOG_SETTINGS, cloneFogSettings } from './image/fogRenderer';
import {
  DEFAULT_PRINT_FOG_STATE,
  buildLogicalCovers,
  clonePrintFogState,
  computeUncoveredStats,
  createPrintAreaId,
} from './image/printFogGeometry';
import {
  exportCoversPdf,
  exportDmSheetPdf,
  exportMapPdf,
} from './image/printFogPdf';
import {
  DEFAULT_GRID_SETTINGS,
  cloneGridSettings,
  suggestCellSize,
} from './image/gridRenderer';
import {
  DEFAULT_POI_STATE,
  clonePoiState,
  getPoiIconMeta,
  suggestPoiSize,
} from './image/poiRenderer';
import {
  DEFAULT_LOCAL_AI_CONFIG,
  isDesktop,
  type LocalAiConfig,
} from './platform/detectPlatform';
import { CreateMapModal } from './components/CreateMapModal';
import { getCategoryStylePatch } from './config/mapPrompts';
import { alignAndCheckImage, type AlignmentReport } from './image/alignmentCheck';
import {
  DEFAULT_ADJUSTMENTS,
  areAdjustmentsEqual,
  cloneAdjustments,
} from './image/defaults';
import {
  decodeBlobToActiveDocument,
  generateThumbnailBlob,
  isSupportedImageFile,
  stripFileExtension,
} from './image/fileImport';
import { buildNonDestructivePatchCanvas } from './image/textEraser';
import { imageProcessor } from './image/workerClient';
import { loadGlossary, mergeGlossaries, saveGlossary } from './storage/glossaryStorage';
import {
  deleteProject as dbDeleteProject,
  generateProjectId,
  getProject as dbGetProject,
  listProjects as dbListProjects,
  renameProject as dbRenameProject,
  saveProject as dbSaveProject,
} from './storage/projectsDb';
import {
  applyThemeToDocument,
  loadSettings,
  saveSettings,
} from './storage/settingsStorage';
import type {
  ActiveDocument,
  AppSettings,
  AppView,
  ColorizeStyleId,
  EditorMode,
  FogSettings,
  FogShape,
  FogToolMode,
  GlossaryEntry,
  GridSettings,
  ImageAdjustments,
  ManualBrushStroke,
  MapTypeId,
  PoiIconId,
  PoiMarker,
  PrintFogArea,
  PrintFogState,
  PrintFogToolMode,
  PrintPoint,
  ProcessingTaskState,
  ProjectRecord,
  ProjectSummary,
  SavedColorizeState,
  SavedEnhanceState,
  SavedPoiState,
  TranslationItem,
} from './types/app';

interface EditorSnapshot {
  ajustes: ImageAdjustments;
  traducaoItens: TranslationItem[];
  brushStrokes: ManualBrushStroke[];
  grade: GridSettings;
  pois: SavedPoiState;
  nevoa: FogSettings;
  nevoaImpressao: PrintFogState;
}

const MAX_HISTORY_STEPS = 60;

function createItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [glossary, setGlossary] = useState<GlossaryEntry[]>(() => loadGlossary());
  const [projectGlossary, setProjectGlossary] = useState<GlossaryEntry[]>([]);
  const [mapType, setMapType] = useState<MapTypeId>(() => loadSettings().defaultMapType);
  const effectiveGlossary = useMemo(
    () => mergeGlossaries(glossary, projectGlossary),
    [glossary, projectGlossary]
  );
  const [activeView, setActiveView] = useState<AppView>('editor');
  const [editorMode, setEditorMode] = useState<EditorMode>('ajustes');
  const [activeDoc, setActiveDoc] = useState<ActiveDocument | null>(null);
  const [adjustedBuffer, setAdjustedBuffer] = useState<ImageData | null>(null);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);

  // Estado de tradução / revisão
  const [translationItems, setTranslationItems] = useState<TranslationItem[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [showTranslatedText, setShowTranslatedText] = useState(true);
  const [showEraseLayer, setShowEraseLayer] = useState(true);
  const [brushMode, setBrushMode] = useState<'off' | 'limpar' | 'restaurar'>('off');
  const [brushRadius, setBrushRadius] = useState(24);
  const [brushStrokes, setBrushStrokes] = useState<ManualBrushStroke[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [translationDirty, setTranslationDirty] = useState(false);

  // Estado da grade tática customizável
  const [gridSettings, setGridSettings] = useState<GridSettings>(DEFAULT_GRID_SETTINGS);
  const [gridAlignMode, setGridAlignMode] = useState(false);
  const [gridDirty, setGridDirty] = useState(false);

  // Ajustes não destrutivos da imagem
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(() =>
    cloneAdjustments(DEFAULT_ADJUSTMENTS)
  );

  // Estado dos marcadores de Pontos de Interesse (POI)
  const [poiState, setPoiState] = useState<SavedPoiState>(DEFAULT_POI_STATE);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [poiPlacementIcon, setPoiPlacementIcon] = useState<PoiIconId | null>(null);
  const [poiDirty, setPoiDirty] = useState(false);

  // Estado da Versão dos Jogadores e Névoa de Guerra
  const [playersSubMode, setPlayersSubMode] = useState<'digital' | 'impressao'>('digital');
  const [fogSettings, setFogSettings] = useState<FogSettings>(() =>
    cloneFogSettings(DEFAULT_FOG_SETTINGS)
  );
  const [fogTool, setFogTool] = useState<FogToolMode>('off');
  const [fogBrushRadius, setFogBrushRadius] = useState(64);
  const [fogDirty, setFogDirty] = useState(false);

  // Estado da Névoa de Guerra para Impressão (PDF)
  const [printFog, setPrintFog] = useState<PrintFogState>(() =>
    clonePrintFogState(DEFAULT_PRINT_FOG_STATE)
  );
  const [printFogSelectedId, setPrintFogSelectedId] = useState<string | null>(null);
  const [printFogTool, setPrintFogTool] = useState<PrintFogToolMode>('retangulo');
  const [printFogBrushRadius, setPrintFogBrushRadius] = useState(80);
  const [printFogPolygonDraft, setPrintFogPolygonDraft] = useState<PrintPoint[]>([]);
  const [printFogPlayerPreview, setPrintFogPlayerPreview] = useState(false);
  const [printFogRevealedIds, setPrintFogRevealedIds] = useState<string[]>([]);
  const [printFogShowUncovered, setPrintFogShowUncovered] = useState(false);
  const [printFogDirty, setPrintFogDirty] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [printExportInclude, setPrintExportInclude] = useState({
    traducao: true,
    colorizacao: true,
    grade: true,
    pois: true,
  });

  // Estado de colorização e melhoria opcional
  const [colorizeStyle, setColorizeStyle] = useState<ColorizeStyleId>('pergaminho');
  const [colorizeIntensity, setColorizeIntensity] = useState(85);
  const [colorizeEnabled, setColorizeEnabled] = useState(true);
  const [colorizeCreativeMode, setColorizeCreativeMode] = useState(false);
  const [colorizeBlob, setColorizeBlob] = useState<Blob | null>(null);
  const [colorizeUrl, setColorizeUrl] = useState<string | null>(null);
  const [colorizeAlignment, setColorizeAlignment] = useState<AlignmentReport | null>(null);
  const [colorizeDirty, setColorizeDirty] = useState(false);
  const [isColorizing, setIsColorizing] = useState(false);

  // Camada opcional de fundo limpo via LaMa local (preserva traços complexos)
  const [cleanBgBlob, setCleanBgBlob] = useState<Blob | null>(null);
  const [cleanBgUrl, setCleanBgUrl] = useState<string | null>(null);
  const [isRunningLaMa, setIsRunningLaMa] = useState(false);

  // Criador de mapas mudos (sem texto)
  const [createMapOpen, setCreateMapOpen] = useState(false);
  const [isCreatingMap, setIsCreatingMap] = useState(false);

  const [enhanceBlob, setEnhanceBlob] = useState<Blob | null>(null);
  const [enhanceUrl, setEnhanceUrl] = useState<string | null>(null);
  const [enhanceAccepted, setEnhanceAccepted] = useState(false);
  const [enhanceAlignment, setEnhanceAlignment] = useState<AlignmentReport | null>(null);
  const [enhanceDirty, setEnhanceDirty] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [forceCompareToken, setForceCompareToken] = useState(0);

  // Modal de confirmação de custo antes de chamadas de imagem na nuvem
  const [costConfirm, setCostConfirm] = useState<null | 'colorir' | 'melhorar'>(null);

  // Configuração local exclusiva do Desktop (Electron)
  const [localConfig, setLocalConfig] = useState<LocalAiConfig>(DEFAULT_LOCAL_AI_CONFIG);
  const localConfigRef = useRef<LocalAiConfig>(DEFAULT_LOCAL_AI_CONFIG);
  const [cancellableLocalJob, setCancellableLocalJob] = useState(false);

  // Confirmação explícita antes de enviar à nuvem quando o provedor local falha
  const [fallbackModal, setFallbackModal] = useState<null | {
    operacao: 'detectarTexto' | 'colorir' | 'melhorar';
    rotulo: string;
    erro: string;
  }>(null);

  const [taskState, setTaskState] = useState<ProcessingTaskState>({
    ativa: false,
    rotulo: '',
    progresso: 0,
  });
  const [isProcessingPreview, setIsProcessingPreview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [isDraggingGlobal, setIsDraggingGlobal] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const thumbUrlsRef = useRef<string[]>([]);
  const dragCounterRef = useRef(0);
  const previewSeqRef = useRef(0);

  // Histórico unificado de Desfazer / Refazer para todas as camadas editáveis
  const undoStackRef = useRef<EditorSnapshot[]>([]);
  const redoStackRef = useRef<EditorSnapshot[]>([]);
  const transientStartRef = useRef<EditorSnapshot | null>(null);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const liveSnapshotRef = useRef<EditorSnapshot>({
    ajustes: cloneAdjustments(DEFAULT_ADJUSTMENTS),
    traducaoItens: [],
    brushStrokes: [],
    grade: cloneGridSettings(DEFAULT_GRID_SETTINGS),
    pois: clonePoiState(DEFAULT_POI_STATE),
    nevoa: cloneFogSettings(DEFAULT_FOG_SETTINGS),
    nevoaImpressao: clonePrintFogState(DEFAULT_PRINT_FOG_STATE),
  });
  liveSnapshotRef.current = {
    ajustes: adjustments,
    traducaoItens: translationItems,
    brushStrokes,
    grade: gridSettings,
    pois: poiState,
    nevoa: fogSettings,
    nevoaImpressao: printFog,
  };

  const cloneSnapshot = useCallback((src: EditorSnapshot): EditorSnapshot => ({
    ajustes: cloneAdjustments(src.ajustes),
    traducaoItens: src.traducaoItens.map((item) => ({ ...item })),
    brushStrokes: src.brushStrokes.map((s) => ({
      ...s,
      pontos: s.pontos.map((pt) => ({ ...pt })),
    })),
    grade: cloneGridSettings(src.grade),
    pois: clonePoiState(src.pois),
    nevoa: cloneFogSettings(src.nevoa),
    nevoaImpressao: clonePrintFogState(src.nevoaImpressao),
  }), []);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const resetUnifiedHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    transientStartRef.current = null;
    lastCoalesceRef.current = null;
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const pushUndoSnapshot = useCallback(
    (coalesceKey?: string) => {
      const now = Date.now();
      if (coalesceKey) {
        const last = lastCoalesceRef.current;
        if (last && last.key === coalesceKey && now - last.at < 450) {
          lastCoalesceRef.current = { key: coalesceKey, at: now };
          return;
        }
        lastCoalesceRef.current = { key: coalesceKey, at: now };
      } else {
        lastCoalesceRef.current = null;
      }
      transientStartRef.current = null;
      const snap = cloneSnapshot(liveSnapshotRef.current);
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > MAX_HISTORY_STEPS) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      syncHistoryFlags();
    },
    [cloneSnapshot, syncHistoryFlags]
  );

  const beginTransientSnapshot = useCallback(() => {
    if (transientStartRef.current === null) {
      transientStartRef.current = cloneSnapshot(liveSnapshotRef.current);
    }
  }, [cloneSnapshot]);

  const commitTransientSnapshot = useCallback(() => {
    const start = transientStartRef.current;
    transientStartRef.current = null;
    if (!start) return;
    const current = liveSnapshotRef.current;
    const changed = JSON.stringify(start) !== JSON.stringify(current);
    if (!changed) return;
    undoStackRef.current.push(start);
    if (undoStackRef.current.length > MAX_HISTORY_STEPS) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const applySnapshot = useCallback(
    (snap: EditorSnapshot) => {
      setAdjustments(cloneAdjustments(snap.ajustes));
      setTranslationItems(snap.traducaoItens.map((item) => ({ ...item })));
      setBrushStrokes(
        snap.brushStrokes.map((s) => ({
          ...s,
          pontos: s.pontos.map((pt) => ({ ...pt })),
        }))
      );
      setGridSettings(cloneGridSettings(snap.grade));
      setPoiState(clonePoiState(snap.pois));
      setFogSettings(cloneFogSettings(snap.nevoa));
      setPrintFog(clonePrintFogState(snap.nevoaImpressao));
      setSelectedTextId((prev) =>
        prev && snap.traducaoItens.some((i) => i.id === prev) ? prev : null
      );
      setSelectedPoiId((prev) =>
        prev && snap.pois.itens.some((i) => i.id === prev) ? prev : null
      );
      setPrintFogSelectedId((prev) =>
        prev && snap.nevoaImpressao.areas.some((a) => a.id === prev) ? prev : null
      );
      setTranslationDirty(true);
      setGridDirty(true);
      setPoiDirty(true);
      setFogDirty(true);
      setPrintFogDirty(true);
    },
    []
  );

  const handleUndo = useCallback(() => {
    transientStartRef.current = null;
    lastCoalesceRef.current = null;
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    redoStackRef.current.push(cloneSnapshot(liveSnapshotRef.current));
    applySnapshot(previous);
    syncHistoryFlags();
  }, [applySnapshot, cloneSnapshot, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    transientStartRef.current = null;
    lastCoalesceRef.current = null;
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(cloneSnapshot(liveSnapshotRef.current));
    applySnapshot(next);
    syncHistoryFlags();
  }, [applySnapshot, cloneSnapshot, syncHistoryFlags]);

  const handleAdjustmentsTransient = useCallback(
    (next: ImageAdjustments) => {
      beginTransientSnapshot();
      setAdjustments(next);
    },
    [beginTransientSnapshot]
  );

  const handleAdjustmentsCommit = useCallback(
    (next: ImageAdjustments) => {
      pushUndoSnapshot();
      setAdjustments(next);
    },
    [pushUndoSnapshot]
  );

  const geminiProvider = useMemo(
    () =>
      new GeminiProvider({
        getApiKey: () => settings.geminiApiKey,
        getModels: () => settings.geminiModels,
        getImageSize: () => settings.geminiImageSize,
      }),
    [settings.geminiApiKey, settings.geminiModels, settings.geminiImageSize]
  );

  const localProvider = useMemo(
    () =>
      isDesktop
        ? new LocalProvider({ getConfig: () => localConfigRef.current })
        : null,
    []
  );

  useEffect(() => {
    localConfigRef.current = localConfig;
  }, [localConfig]);

  useEffect(() => {
    if (!isDesktop || !window.desktopApi) return;
    window.desktopApi.localConfig
      .obter()
      .then((cfg) => {
        if (cfg) {
          setLocalConfig({
            ...DEFAULT_LOCAL_AI_CONFIG,
            ...cfg,
            provedoresPorOperacao: {
              ...DEFAULT_LOCAL_AI_CONFIG.provedoresPorOperacao,
              ...(cfg.provedoresPorOperacao ?? {}),
            },
            workflows: {
              ...DEFAULT_LOCAL_AI_CONFIG.workflows,
              ...(cfg.workflows ?? {}),
            },
          });
        }
      })
      .catch(() => {
        // Mantém configuração padrão se ainda não existir arquivo salvo
      });
  }, []);

  const handleUpdateLocalConfig = useCallback((next: LocalAiConfig) => {
    setLocalConfig(next);
    localConfigRef.current = next;
    if (isDesktop && window.desktopApi) {
      void window.desktopApi.localConfig.salvar(next);
    }
  }, []);

  const handleCancelLocalJob = useCallback(async () => {
    if (!localProvider) return;
    try {
      await localProvider.cancelar();
      setBannerNotice('Solicitação de cancelamento enviada ao provedor local.');
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Erro ao cancelar operação local.'
      );
    } finally {
      setCancellableLocalJob(false);
    }
  }, [localProvider]);

  // Persiste tema, configurações e glossário
  useEffect(() => {
    applyThemeToDocument(settings.theme);
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveGlossary(glossary);
  }, [glossary]);

  // Libera URLs temporárias
  useEffect(() => {
    return () => {
      thumbUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      thumbUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    return () => {
      if (colorizeUrl) URL.revokeObjectURL(colorizeUrl);
    };
  }, [colorizeUrl]);

  useEffect(() => {
    return () => {
      if (enhanceUrl) URL.revokeObjectURL(enhanceUrl);
    };
  }, [enhanceUrl]);

  const clearGeneratedImageLayers = useCallback(() => {
    setColorizeBlob(null);
    setColorizeUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setColorizeAlignment(null);
    setEnhanceBlob(null);
    setEnhanceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setEnhanceAccepted(false);
    setEnhanceAlignment(null);
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const records = await dbListProjects();
      thumbUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      const newUrls: string[] = [];

      const summaries: ProjectSummary[] = records.map((rec) => {
        let miniaturaUrl: string | null = null;
        if (rec.miniatura) {
          miniaturaUrl = URL.createObjectURL(rec.miniatura);
          newUrls.push(miniaturaUrl);
        }
        return {
          id: rec.id,
          nome: rec.nome,
          mimeType: rec.mimeType,
          largura: rec.largura,
          altura: rec.altura,
          tamanhoBytes: rec.tamanhoBytes,
          miniaturaUrl,
          ajustes: rec.ajustes,
          qtdTraducoes: rec.traducao?.itens?.length ?? 0,
          criadoEm: rec.criadoEm,
          atualizadoEm: rec.atualizadoEm,
        };
      });

      thumbUrlsRef.current = newUrls;
      setProjects(summaries);
    } catch (err) {
      setProjectsError(
        err instanceof Error
          ? err.message
          : isDesktop
            ? 'Erro ao carregar a lista de projetos da pasta local.'
            : 'Erro ao carregar a lista de projetos do IndexedDB.'
      );
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  // Processamento não destrutivo da prévia via Web Worker
  useEffect(() => {
    if (!activeDoc) {
      setAdjustedBuffer(null);
      setIsProcessingPreview(false);
      return;
    }

    const seq = ++previewSeqRef.current;
    const timer = window.setTimeout(async () => {
      setIsProcessingPreview(true);
      try {
        const result = await imageProcessor.processPreview(
          activeDoc.previewOriginalBuffer,
          adjustments
        );
        if (seq === previewSeqRef.current) {
          setAdjustedBuffer(result);
        }
      } catch (err) {
        if (seq === previewSeqRef.current) {
          setBannerError(
            err instanceof Error
              ? err.message
              : 'Falha ao aplicar os ajustes na prévia do mapa.'
          );
        }
      } finally {
        if (seq === previewSeqRef.current) {
          setIsProcessingPreview(false);
        }
      }
    }, 35);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeDoc, adjustments]);

  const loadDocumentState = useCallback(
    (doc: ActiveDocument, initialAdjustments = DEFAULT_ADJUSTMENTS) => {
      setActiveDoc(doc);
      setAdjustedBuffer(doc.previewOriginalBuffer);
      setAdjustments(cloneAdjustments(initialAdjustments));
      resetUnifiedHistory();
      clearGeneratedImageLayers();

      // Restaura colorização salva (se houver)
      if (doc.colorizacaoSalva) {
        setColorizeStyle(doc.colorizacaoSalva.estilo);
        setColorizeIntensity(doc.colorizacaoSalva.intensidade);
        setColorizeEnabled(doc.colorizacaoSalva.ativa);
        setColorizeAlignment(doc.colorizacaoSalva.alinhamento);
        if (doc.colorizacaoSalva.imagem) {
          setColorizeBlob(doc.colorizacaoSalva.imagem);
          setColorizeUrl(URL.createObjectURL(doc.colorizacaoSalva.imagem));
        }
      } else {
        setColorizeStyle('pergaminho');
        setColorizeIntensity(85);
        setColorizeEnabled(true);
      }
      setColorizeDirty(false);

      // Restaura melhoria opcional salva (se houver)
      if (doc.melhoriaSalva) {
        setEnhanceAccepted(doc.melhoriaSalva.ativa);
        setEnhanceAlignment(doc.melhoriaSalva.alinhamento);
        if (doc.melhoriaSalva.imagem) {
          setEnhanceBlob(doc.melhoriaSalva.imagem);
          setEnhanceUrl(URL.createObjectURL(doc.melhoriaSalva.imagem));
        }
      }
      setEnhanceDirty(false);

      const savedTr = doc.traducaoSalva;
      setTranslationItems(savedTr?.itens ?? []);
      setBrushStrokes(savedTr?.pinceis ?? []);
      setShowTranslatedText(savedTr?.exibirTextoTraduzido ?? true);
      setShowEraseLayer(savedTr?.exibirLimpezaFundo ?? true);
      setColorizeCreativeMode(Boolean(doc.colorizacaoSalva?.modoCriativo));
      setMapType(savedTr?.tipoMapa ?? settings.defaultMapType);
      setProjectGlossary(savedTr?.glossarioProjeto ?? []);
      setCleanBgBlob(savedTr?.fundoLimpoBlob ?? null);
      setCleanBgUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return savedTr?.fundoLimpoBlob ? URL.createObjectURL(savedTr.fundoLimpoBlob) : null;
      });
      setSelectedTextId(null);
      setBrushMode('off');
      setTranslationDirty(false);
      setGridAlignMode(false);
      setGridSettings(
        doc.gradeSalva
          ? cloneGridSettings(doc.gradeSalva)
          : {
              ...DEFAULT_GRID_SETTINGS,
              tamanhoCelula: suggestCellSize(doc.largura, doc.altura),
            }
      );
      setGridDirty(false);
      setPoiState(
        doc.poisSalvos ? clonePoiState(doc.poisSalvos) : clonePoiState(DEFAULT_POI_STATE)
      );
      setSelectedPoiId(null);
      setPoiPlacementIcon(null);
      setPoiDirty(false);
      setFogSettings(
        doc.nevoaSalva
          ? cloneFogSettings(doc.nevoaSalva)
          : cloneFogSettings(DEFAULT_FOG_SETTINGS)
      );
      setFogTool('off');
      setFogDirty(false);
      setPrintFog(
        doc.nevoaImpressaoSalva
          ? clonePrintFogState(doc.nevoaImpressaoSalva)
          : {
              ...clonePrintFogState(DEFAULT_PRINT_FOG_STATE),
              config: {
                ...DEFAULT_PRINT_FOG_STATE.config,
                pxPorQuadrado: doc.gradeSalva?.ativa
                  ? doc.gradeSalva.tamanhoCelula
                  : suggestCellSize(doc.largura, doc.altura),
                papel: { ...DEFAULT_PRINT_FOG_STATE.config.papel },
              },
            }
      );
      setPrintFogSelectedId(null);
      setPrintFogPolygonDraft([]);
      setPrintFogPlayerPreview(false);
      setPrintFogRevealedIds([]);
      setPrintFogShowUncovered(false);
      setPrintFogDirty(false);
      setActiveView('editor');
    },
    [clearGeneratedImageLayers, resetUnifiedHistory]
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      setBannerError(null);
      setBannerNotice(null);

      if (!isSupportedImageFile(file)) {
        setBannerError(
          `Formato não suportado (${file.name}). Selecione uma imagem PNG, JPG ou WEBP.`
        );
        return;
      }

      setTaskState({
        ativa: true,
        rotulo: 'Importando e decodificando imagem...',
        progresso: 10,
      });

      try {
        const { doc, aviso } = await decodeBlobToActiveDocument({
          blob: file,
          nome: stripFileExtension(file.name),
          onProgress: (progresso, rotulo) =>
            setTaskState({ ativa: true, rotulo, progresso }),
        });

        loadDocumentState(doc, DEFAULT_ADJUSTMENTS);
        setEditorMode('ajustes');
        if (aviso) setBannerNotice(aviso);
      } catch (err) {
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Erro ao importar o arquivo de imagem.'
        );
      } finally {
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [loadDocumentState]
  );

  const handleLoadSample = useCallback(async () => {
    setBannerError(null);
    setBannerNotice(null);
    setTaskState({
      ativa: true,
      rotulo: 'Carregando mapa de exemplo...',
      progresso: 20,
    });

    try {
      const response = await fetch(sampleMapUrl);
      if (!response.ok) {
        throw new Error('Não foi possível carregar o mapa de exemplo.');
      }
      const blob = await response.blob();
      const { doc } = await decodeBlobToActiveDocument({
        blob,
        nome: 'Mapa de exemplo — Ironhold',
        ehExemplo: true,
        onProgress: (progresso, rotulo) =>
          setTaskState({ ativa: true, rotulo, progresso }),
      });

      loadDocumentState(doc, DEFAULT_ADJUSTMENTS);
      setEditorMode('ajustes');
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'Erro ao abrir o mapa de exemplo.'
      );
    } finally {
      setTaskState({ ativa: false, rotulo: '', progresso: 0 });
    }
  }, [loadDocumentState]);

  const handleSaveProject = useCallback(async () => {
    if (!activeDoc) return;
    setIsSaving(true);
    setBannerError(null);
    setBannerNotice(null);

    try {
      const id = activeDoc.id ?? generateProjectId();
      const now = Date.now();
      const thumb = await generateThumbnailBlob(activeDoc.previewOriginalBuffer);
      const traducao = {
        itens: translationItems,
        pinceis: brushStrokes,
        exibirTextoTraduzido: showTranslatedText,
        exibirLimpezaFundo: showEraseLayer,
        tipoMapa: mapType,
        glossarioProjeto: projectGlossary.length > 0 ? projectGlossary : undefined,
        fundoLimpoBlob: cleanBgBlob ?? undefined,
      };

      const nevoa = cloneFogSettings(fogSettings);
      const nevoaImpressao = clonePrintFogState(printFog);
      const colorizacao: SavedColorizeState | undefined = colorizeBlob
        ? {
            imagem: colorizeBlob,
            estilo: colorizeStyle,
            intensidade: colorizeIntensity,
            ativa: colorizeEnabled,
            modoCriativo: colorizeCreativeMode,
            alinhamento: colorizeAlignment,
          }
        : undefined;
      const melhoria: SavedEnhanceState | undefined = enhanceBlob
        ? {
            imagem: enhanceBlob,
            ativa: enhanceAccepted,
            alinhamento: enhanceAlignment,
          }
        : undefined;

      const record: ProjectRecord = {
        id,
        nome: activeDoc.nome,
        mimeType: activeDoc.mimeType,
        largura: activeDoc.largura,
        altura: activeDoc.altura,
        tamanhoBytes: activeDoc.tamanhoBytes,
        imagemOriginal: activeDoc.imagemOriginal,
        miniatura: thumb,
        ajustes: cloneAdjustments(adjustments),
        traducao,
        grade: cloneGridSettings(gridSettings),
        pois: clonePoiState(poiState),
        nevoa,
        nevoaImpressao,
        colorizacao,
        melhoria,
        criadoEm: activeDoc.criadoEm,
        atualizadoEm: now,
      };

      await dbSaveProject(record);
      setActiveDoc((prev) =>
        prev
          ? {
              ...prev,
              id,
              ajustesSalvos: cloneAdjustments(adjustments),
              traducaoSalva: traducao,
              gradeSalva: cloneGridSettings(gridSettings),
              poisSalvos: clonePoiState(poiState),
              nevoaSalva: nevoa,
              nevoaImpressaoSalva: nevoaImpressao,
              colorizacaoSalva: colorizacao ?? null,
              melhoriaSalva: melhoria ?? null,
              atualizadoEm: now,
            }
          : null
      );
      setTranslationDirty(false);
      setGridDirty(false);
      setPoiDirty(false);
      setFogDirty(false);
      setPrintFogDirty(false);
      setColorizeDirty(false);
      setEnhanceDirty(false);
      setBannerNotice(
        isDesktop
          ? 'Projeto salvo na pasta local escolhida com todas as camadas e original intacto.'
          : 'Projeto salvo localmente no IndexedDB com todas as camadas e original intacto.'
      );
      await refreshProjects();
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : isDesktop
            ? 'Erro ao salvar o projeto na pasta local.'
            : 'Erro ao salvar o projeto no IndexedDB.'
      );
    } finally {
      setIsSaving(false);
    }
  }, [
    activeDoc,
    adjustments,
    brushStrokes,
    colorizeAlignment,
    colorizeBlob,
    colorizeEnabled,
    colorizeIntensity,
    colorizeStyle,
    enhanceAccepted,
    enhanceAlignment,
    enhanceBlob,
    fogSettings,
    gridSettings,
    poiState,
    printFog,
    refreshProjects,
    showEraseLayer,
    showTranslatedText,
    translationItems,
  ]);

  const handleOpenProject = useCallback(
    async (id: string) => {
      setBannerError(null);
      setBannerNotice(null);
      setTaskState({
        ativa: true,
        rotulo: isDesktop
          ? 'Abrindo projeto da pasta local...'
          : 'Abrindo projeto do IndexedDB...',
        progresso: 15,
      });

      try {
        const record = await dbGetProject(id);
        if (!record) {
          throw new Error(
            isDesktop
              ? 'Projeto não encontrado na pasta local.'
              : 'Projeto não encontrado no IndexedDB.'
          );
        }

        const { doc, aviso } = await decodeBlobToActiveDocument({
          blob: record.imagemOriginal,
          nome: record.nome,
          id: record.id,
          ajustes: record.ajustes,
          traducao: record.traducao ?? null,
          grade: record.grade ?? null,
          pois: record.pois ?? null,
          nevoa: record.nevoa ?? null,
          nevoaImpressao: record.nevoaImpressao ?? null,
          colorizacao: record.colorizacao ?? null,
          melhoria: record.melhoria ?? null,
          criadoEm: record.criadoEm,
          atualizadoEm: record.atualizadoEm,
          onProgress: (progresso, rotulo) =>
            setTaskState({ ativa: true, rotulo, progresso }),
        });

        loadDocumentState(doc, record.ajustes);
        if (aviso) setBannerNotice(aviso);
      } catch (err) {
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Erro ao abrir o projeto selecionado.'
        );
      } finally {
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [loadDocumentState]
  );

  const handleRenameProject = useCallback(
    async (id: string, novoNome: string) => {
      setBannerError(null);
      try {
        await dbRenameProject(id, novoNome);
        setActiveDoc((prev) =>
          prev && prev.id === id ? { ...prev, nome: novoNome } : prev
        );
        await refreshProjects();
      } catch (err) {
        setBannerError(
          err instanceof Error ? err.message : 'Erro ao renomear projeto.'
        );
      }
    },
    [refreshProjects]
  );

  const handleDeleteProject = useCallback(
    async (id: string) => {
      setBannerError(null);
      try {
        await dbDeleteProject(id);
        setActiveDoc((prev) =>
          prev && prev.id === id
            ? { ...prev, id: null, ajustesSalvos: null }
            : prev
        );
        await refreshProjects();
      } catch (err) {
        setBannerError(
          err instanceof Error ? err.message : 'Erro ao excluir projeto.'
        );
      }
    },
    [refreshProjects]
  );

  const handleRenameActiveDocument = useCallback(
    (novoNome: string) => {
      setActiveDoc((prev) => (prev ? { ...prev, nome: novoNome } : null));
      if (activeDoc?.id) {
        void handleRenameProject(activeDoc.id, novoNome);
      }
    },
    [activeDoc?.id, handleRenameProject]
  );

  // Construção do mapa base EM RESOLUÇÃO REAL SEM a camada de texto nova (para Colorir e Melhorar/Upscale)
  const buildBaseMapBlobWithoutNewText = useCallback(
    async (preferEnhanced = false): Promise<{ blob: Blob; width: number; height: number }> => {
      if (!activeDoc) throw new Error('Nenhum mapa aberto.');
      const sourceBlob =
        preferEnhanced && enhanceAccepted && enhanceBlob
          ? enhanceBlob
          : activeDoc.imagemOriginal;
      const bmp = await createImageBitmap(sourceBlob);
      try {
        const w = bmp.width;
        const h = bmp.height;
        const hasErase =
          showEraseLayer &&
          (translationItems.some((i) => i.status === 'aprovado' && i.apagarOriginal) ||
            brushStrokes.length > 0);

        if (!hasErase) {
          return { blob: sourceBlob, width: w, height: h };
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Falha ao preparar mapa base em alta resolução.');
        ctx.drawImage(bmp, 0, 0, w, h);

        const scaleX = w / activeDoc.largura;
        const scaleY = h / activeDoc.altura;
        const patch = buildNonDestructivePatchCanvas(
          canvas,
          translationItems,
          brushStrokes,
          scaleX,
          scaleY,
          showEraseLayer
        );
        ctx.drawImage(patch, 0, 0);

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem base em alta resolução.'))),
            'image/png'
          );
        });
        return { blob, width: w, height: h };
      } finally {
        bmp.close();
      }
    },
    [activeDoc, brushStrokes, enhanceAccepted, enhanceBlob, showEraseLayer, translationItems]
  );

  // 1. Detectar textos com blocos sobrepostos + deduplicação
  const handleDetectTexts = useCallback(
    async (forceCloud = false) => {
      if (!activeDoc) return;
      const useLocal =
        !forceCloud &&
        isDesktop &&
        localProvider !== null &&
        localConfigRef.current.provedoresPorOperacao.detectarTexto === 'local';

      setBannerError(null);
      setBannerNotice(null);
      setIsDetecting(true);
      setCancellableLocalJob(useLocal);
      setTaskState({
        ativa: true,
        rotulo: useLocal
          ? 'Preparando mapa para OCR local (PaddleOCR)...'
          : 'Preparando mapa para detecção de textos...',
        progresso: 5,
      });

      try {
        const provider = useLocal && localProvider ? localProvider : geminiProvider;
        const regions = await provider.detectarTexto({
          imagem: activeDoc.imagemOriginal,
          largura: activeDoc.largura,
          altura: activeDoc.altura,
          tipoMapa: mapType,
          onProgress: (progresso, rotulo) =>
            setTaskState({ ativa: true, rotulo, progresso }),
        });

        const mappedItems: TranslationItem[] = regions.map((r) => ({
          id: r.id,
          textoOriginal: r.textoOriginal,
          textoTraduzido: '',
          categoria: r.categoria,
          x: r.x,
          y: r.y,
          largura: r.largura,
          altura: r.altura,
          angulo: r.angulo,
          tamanho: r.tamanho,
          cor: r.cor,
          curvatura: r.curvatura,
          fonte: 'cinzel',
          ajusteAutomatico: true,
          escalaManual: 1,
          negrito: false,
          maiusculas: r.maiusculas,
          espacamento: 0.02,
          contornoCor: '#f5ebd6',
          contornoEspessura: 6,
          apagarOriginal: true,
          status: 'pendente',
          manual: false,
        }));

        pushUndoSnapshot();
        setTranslationItems(mappedItems);
        setSelectedTextId(mappedItems[0]?.id ?? null);
        setTranslationDirty(true);
        setBannerNotice(
          mappedItems.length > 0
            ? `${mappedItems.length} texto(s) detectado(s). Revise, traduza ou edite antes de aprovar.`
            : 'Nenhum texto legível foi encontrado neste mapa.'
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : useLocal
              ? 'Erro ao detectar textos no serviço local (PaddleOCR).'
              : 'Erro ao detectar textos com o provedor Gemini.';
        if (useLocal && !message.toLowerCase().includes('cancelad')) {
          setFallbackModal({
            operacao: 'detectarTexto',
            rotulo: 'Detecção de texto (OCR)',
            erro: message,
          });
        } else {
          setBannerError(message);
        }
      } finally {
        setIsDetecting(false);
        setCancellableLocalJob(false);
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [activeDoc, geminiProvider, localProvider, mapType, pushUndoSnapshot]
  );

  // 2. Traduzir textos detectados usando glossário mesclado (global + projeto), categoria e tipo de mapa
  const handleTranslateAll = useCallback(async () => {
    const targets = translationItems.filter(
      (i) => i.status !== 'ignorado' && i.textoOriginal.trim().length > 0
    );
    if (targets.length === 0) return;

    setBannerError(null);
    setBannerNotice(null);
    setIsTranslating(true);
    setTaskState({
      ativa: true,
      rotulo: `Traduzindo ${targets.length} item(ns) com o glossário...`,
      progresso: 35,
    });

    try {
      const results = await geminiProvider.traduzir({
        regioes: targets.map((t) => ({
          id: t.id,
          textoOriginal: t.textoOriginal,
          categoria: t.categoria,
        })),
        idiomaOrigem: 'en',
        idiomaDestino: 'pt-BR',
        glossario: effectiveGlossary,
        tipoMapa: mapType,
      });

      const byId = new Map(results.map((r) => [r.id, r.textoTraduzido]));
      pushUndoSnapshot();
      setTranslationItems((prev) =>
        prev.map((item) => {
          const translated = byId.get(item.id);
          return translated !== undefined
            ? { ...item, textoTraduzido: translated }
            : item;
        })
      );
      setTranslationDirty(true);
      setBannerNotice(
        'Traduções preenchidas para revisão. Confira eventuais avisos (⚠) antes de clicar em "Aprovar".'
      );
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'Erro ao traduzir textos com o provedor Gemini.'
      );
    } finally {
      setIsTranslating(false);
      setTaskState({ ativa: false, rotulo: '', progresso: 0 });
    }
  }, [effectiveGlossary, geminiProvider, mapType, pushUndoSnapshot, translationItems]);

  const handleAddManualItem = useCallback(() => {
    if (!activeDoc) return;
    const w = Math.round(Math.min(360, activeDoc.largura * 0.22));
    const h = Math.round(Math.min(84, activeDoc.altura * 0.08));
    const newItem: TranslationItem = {
      id: createItemId(),
      textoOriginal: 'Novo rótulo',
      textoTraduzido: 'Novo rótulo',
      x: Math.round((activeDoc.largura - w) / 2),
      y: Math.round((activeDoc.altura - h) / 2),
      largura: w,
      altura: h,
      angulo: 0,
      tamanho: Math.max(16, Math.round(h * 0.65)),
      cor: '#1c1712',
      curvatura: 0,
      fonte: 'cinzel',
      ajusteAutomatico: true,
      escalaManual: 1,
      negrito: false,
      maiusculas: true,
      espacamento: 0.02,
      contornoCor: '#f5ebd6',
      contornoEspessura: 6,
      apagarOriginal: false,
      status: 'pendente',
      manual: true,
    };
    pushUndoSnapshot();
    setTranslationItems((prev) => [newItem, ...prev]);
    setSelectedTextId(newItem.id);
    setBrushMode('off');
    setTranslationDirty(true);
  }, [activeDoc, pushUndoSnapshot]);

  const handleUpdateTextItem = useCallback(
    (id: string, patch: Partial<TranslationItem>) => {
      pushUndoSnapshot(`text_${id}`);
      setTranslationItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
      setTranslationDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleDeleteTextItem = useCallback((id: string) => {
    pushUndoSnapshot();
    setTranslationItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedTextId((prev) => (prev === id ? null : prev));
    setTranslationDirty(true);
  }, [pushUndoSnapshot]);

  const handleApproveAll = useCallback(() => {
    pushUndoSnapshot();
    setTranslationItems((prev) =>
      prev.map((item) =>
        item.status === 'pendente' ? { ...item, status: 'aprovado' } : item
      )
    );
    setTranslationDirty(true);
  }, [pushUndoSnapshot]);

  // Aplica presets de fonte/espaçamento/cor por categoria cartográfica em todos os rótulos
  const handleApplyAllCategoryStyles = useCallback(() => {
    if (translationItems.length === 0) return;
    pushUndoSnapshot();
    setTranslationItems((prev) =>
      prev.map((item) =>
        item.categoria ? { ...item, ...getCategoryStylePatch(item.categoria) } : item
      )
    );
    setTranslationDirty(true);
    setBannerNotice('Estilos cartográficos aplicados conforme a categoria de cada rótulo.');
  }, [pushUndoSnapshot, translationItems.length]);

  // Executa LaMa local por recortes com margem inteligente sobre os textos aprovados
  const handleRunLaMa = useCallback(async () => {
    if (!activeDoc || !localProvider) return;
    const targets = translationItems.filter(
      (i) => i.status === 'aprovado' && i.apagarOriginal
    );
    if (targets.length === 0) {
      setBannerNotice('Aprove pelo menos um rótulo com "Apagar antigo" marcado antes de rodar o LaMa.');
      return;
    }

    setBannerError(null);
    setBannerNotice(null);
    setIsRunningLaMa(true);
    setTaskState({
      ativa: true,
      rotulo: 'Preparando recortes para limpeza com LaMa local...',
      progresso: 5,
    });

    try {
      const baseBlob =
        enhanceAccepted && enhanceBlob ? enhanceBlob : activeDoc.imagemOriginal;
      const baseBmp = await createImageBitmap(baseBlob);
      const scaleX = baseBmp.width / activeDoc.largura;
      const scaleY = baseBmp.height / activeDoc.altura;
      const bw = baseBmp.width;
      const bh = baseBmp.height;
      baseBmp.close();

      const cleaned = await localProvider.apagarTexto({
        imagem: baseBlob,
        largura: bw,
        altura: bh,
        regioes: targets.map((t) => ({
          id: t.id,
          textoOriginal: t.textoOriginal,
          categoria: t.categoria,
          x: t.x * scaleX,
          y: t.y * scaleY,
          largura: t.largura * scaleX,
          altura: t.altura * scaleY,
          angulo: t.angulo,
          tamanho: t.tamanho * scaleY,
          cor: t.cor,
          curvatura: t.curvatura,
          maiusculas: t.maiusculas,
        })),
        onProgress: (progresso, rotulo) =>
          setTaskState({ ativa: true, rotulo, progresso }),
      });

      setCleanBgBlob(cleaned);
      setCleanBgUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(cleaned);
      });
      setShowEraseLayer(true);
      setTranslationDirty(true);
      setBannerNotice(
        `Fundo limpo via LaMa aplicado em ${targets.length} rótulo(s) sem alterar pixels fora das caixas.`
      );
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'Erro ao executar limpeza com LaMa local. Verifique se o serviço Python está em execução.'
      );
    } finally {
      setIsRunningLaMa(false);
      setTaskState({ ativa: false, rotulo: '', progresso: 0 });
    }
  }, [activeDoc, enhanceAccepted, enhanceBlob, localProvider, translationItems]);

  // Cria novo mapa mudo (sem texto) via Gemini / Nano Banana e abre direto no editor
  const handleCreateMap = useCallback(
    async (opts: {
      nome: string;
      descricao: string;
      tipoMapa: MapTypeId;
      estilo: ColorizeStyleId;
      aspectRatio: string;
      imageSize: '1K' | '2K' | '4K';
    }) => {
      setBannerError(null);
      setBannerNotice(null);
      setIsCreatingMap(true);
      setTaskState({
        ativa: true,
        rotulo: `Gerando mapa mudo (${opts.aspectRatio} · ${opts.imageSize})...`,
        progresso: 30,
      });

      try {
        const blob = await geminiProvider.criarMapa({
          descricao: opts.descricao,
          tipoMapa: opts.tipoMapa,
          estilo: opts.estilo,
          aspectRatio: opts.aspectRatio,
          imageSize: opts.imageSize,
        });
        const decoded = await decodeBlobToActiveDocument({
          blob,
          nome: opts.nome,
        });
        setMapType(opts.tipoMapa);
        setTranslationItems([]);
        setBrushStrokes([]);
        setProjectGlossary([]);
        setCleanBgBlob(null);
        setCleanBgUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setColorizeBlob(null);
        setColorizeUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setEnhanceBlob(null);
        setEnhanceUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setCreateMapOpen(false);
        setActiveDoc(decoded.doc);
        setActiveView('editor');
        setEditorMode('traducao');
        setBannerNotice(
          decoded.aviso
            ? decoded.aviso
            : 'Mapa mudo gerado! Agora use "Adicionar manual" para inserir os nomes em português com fontes reais.'
        );
      } catch (err) {
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Erro ao criar mapa mudo com o provedor Gemini.'
        );
      } finally {
        setIsCreatingMap(false);
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [geminiProvider]
  );

  // Colorir (Local via ComfyUI ou Gemini após confirmação explícita de custo)
  const executeColorize = useCallback(
    async (forceCloud = false) => {
      if (!activeDoc) return;
      const useLocal =
        !forceCloud &&
        isDesktop &&
        localProvider !== null &&
        localConfigRef.current.provedoresPorOperacao.colorir === 'local';

      setCostConfirm(null);
      setBannerError(null);
      setBannerNotice(null);
      setIsColorizing(true);
      setCancellableLocalJob(useLocal);
      setTaskState({
        ativa: true,
        rotulo: useLocal
          ? 'Preparando mapa em alta resolução para ComfyUI...'
          : 'Preparando mapa em alta resolução para colorir...',
        progresso: 10,
      });

      try {
        const base = await buildBaseMapBlobWithoutNewText(true);
        const provider = useLocal && localProvider ? localProvider : geminiProvider;
        const rawColorBlob = await provider.colorir({
          imagem: base.blob,
          largura: base.width,
          altura: base.height,
          tipoMapa: mapType,
          instrucoesEstilo: colorizeStyle,
          imageSize: settings.geminiImageSize,
          onProgress: (progresso, rotulo) =>
            setTaskState({
              ativa: true,
              rotulo,
              progresso: Math.round(progresso * 0.85),
            }),
        });

        setTaskState({
          ativa: true,
          rotulo: 'Alinhando resultado e verificando quadrantes (4×4)...',
          progresso: 90,
        });

        const { alignedBlob, report } = await alignAndCheckImage(
          base.blob,
          rawColorBlob,
          base.width,
          base.height
        );

        setColorizeBlob(alignedBlob);
        setColorizeUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(alignedBlob);
        });
        setColorizeAlignment(report);
        setColorizeEnabled(true);
        setColorizeDirty(true);
        setBannerNotice(
          report.desalinhado && report.mensagemAviso
            ? report.mensagemAviso
            : `Colorização aplicada somente em modo cor (${Math.round(report.correlacao * 100)}% de aderência estrutural · saída ${report.larguraRecebida}×${report.alturaRecebida} px).`
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : useLocal
              ? 'Erro ao colorir o mapa no ComfyUI local.'
              : 'Erro ao colorir o mapa com o provedor Gemini.';
        if (useLocal && !message.toLowerCase().includes('cancelad')) {
          setFallbackModal({
            operacao: 'colorir',
            rotulo: 'Colorir mapa',
            erro: message,
          });
        } else {
          setBannerError(message);
        }
      } finally {
        setIsColorizing(false);
        setCancellableLocalJob(false);
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [
      activeDoc,
      buildBaseMapBlobWithoutNewText,
      colorizeStyle,
      geminiProvider,
      localProvider,
      mapType,
      settings.geminiImageSize,
    ]
  );

  // Melhorar com IA (opcional, Local via ComfyUI ou Gemini, preservando resolução ampliada 2x/4x!)
  const executeEnhance = useCallback(
    async (forceCloud = false) => {
      if (!activeDoc) return;
      const useLocal =
        !forceCloud &&
        isDesktop &&
        localProvider !== null &&
        localConfigRef.current.provedoresPorOperacao.ampliar === 'local';

      setCostConfirm(null);
      setBannerError(null);
      setBannerNotice(null);
      setIsEnhancing(true);
      setCancellableLocalJob(useLocal);
      setTaskState({
        ativa: true,
        rotulo: useLocal
          ? 'Preparando mapa original para ampliar no ComfyUI...'
          : 'Preparando mapa original para melhoria...',
        progresso: 10,
      });

      try {
        const base = await buildBaseMapBlobWithoutNewText(false);
        const provider = useLocal && localProvider ? localProvider : geminiProvider;
        const rawEnhancedBlob = await provider.ampliar({
          imagem: base.blob,
          largura: base.width,
          altura: base.height,
          tipoMapa: mapType,
          fator: 2,
          imageSize: settings.geminiImageSize,
          onProgress: (progresso, rotulo) =>
            setTaskState({
              ativa: true,
              rotulo,
              progresso: Math.round(progresso * 0.85),
            }),
        });

        setTaskState({
          ativa: true,
          rotulo: 'Verificando aderência estrutural em alta resolução...',
          progresso: 92,
        });

        const { alignedBlob, report } = await alignAndCheckImage(
          base.blob,
          rawEnhancedBlob,
          base.width,
          base.height,
          { preserveGeneratedResolution: true }
        );

        setEnhanceBlob(alignedBlob);
        setEnhanceUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(alignedBlob);
        });
        setEnhanceAlignment(report);
        setEnhanceAccepted(true);
        setEnhanceDirty(true);
        setForceCompareToken((n) => n + 1);
        setBannerNotice(
          report.desalinhado && report.mensagemAviso
            ? report.mensagemAviso
            : `Ampliação/melhoria concluída (${report.larguraRecebida}×${report.alturaRecebida} px, ${Math.round(report.correlacao * 100)}% de aderência estrutural) e aberta no comparador Antes / Depois.`
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : useLocal
              ? 'Erro ao ampliar/melhorar no ComfyUI local.'
              : 'Erro ao executar melhoria opcional com Gemini.';
        if (useLocal && !message.toLowerCase().includes('cancelad')) {
          setFallbackModal({
            operacao: 'melhorar',
            rotulo: 'Melhorar / Ampliar com IA',
            erro: message,
          });
        } else {
          setBannerError(message);
        }
      } finally {
        setIsEnhancing(false);
        setCancellableLocalJob(false);
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [
      activeDoc,
      buildBaseMapBlobWithoutNewText,
      geminiProvider,
      localProvider,
      mapType,
      settings.geminiImageSize,
    ]
  );

  // Atalhos globais de desfazer/refazer e salvar
  useEffect(() => {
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

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (activeView !== 'editor' || !activeDoc) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (activeView !== 'editor' || !activeDoc) return;
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeView !== 'editor' || !activeDoc) return;
        e.preventDefault();
        void handleSaveProject();
      } else if (e.key === 'Escape' && printFogPolygonDraft.length > 0) {
        e.preventDefault();
        setPrintFogPolygonDraft([]);
      } else if (e.key === 'Enter' && printFogPolygonDraft.length >= 3) {
        e.preventDefault();
        const pts = [...printFogPolygonDraft];
        setPrintFogPolygonDraft([]);
        pushUndoSnapshot();
        setPrintFog((prev) => {
          const nextNum =
            prev.areas.reduce((m, a) => Math.max(m, a.numero), 0) + 1;
          const nextOrder =
            prev.areas.reduce((m, a) => Math.max(m, a.ordem), 0) + 1;
          const newArea: PrintFogArea = {
            id: createPrintAreaId(),
            numero: nextNum,
            nome: '',
            ordem: nextOrder,
            tipo: 'poligono',
            pontos: pts,
            secreta: false,
            grupoTampaId: null,
            disfarcarComoBloco: false,
            folgaDisfarcePx: Math.round(prev.config.pxPorQuadrado * 0.5),
          };
          setPrintFogSelectedId(newArea.id);
          return { ...prev, ativa: true, areas: [...prev.areas, newArea] };
        });
        setPrintFogDirty(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc, activeView, handleRedo, handleSaveProject, handleUndo, printFogPolygonDraft, pushUndoSnapshot]);

  // Arrastar e soltar global
  const onDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) {
      dragCounterRef.current += 1;
      setIsDraggingGlobal(true);
    }
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setIsDraggingGlobal(false);
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingGlobal(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleImportFile(file);
  };

  const handlePlacePoi = useCallback(
    (x: number, y: number, icon: PoiIconId) => {
      if (!activeDoc) return;
      const meta = getPoiIconMeta(icon);
      const marker: PoiMarker = {
        id: createItemId(),
        x,
        y,
        icone: icon,
        titulo: meta.nome,
        nota: '',
        cor: meta.corPadrao,
        tamanho: suggestPoiSize(activeDoc.largura, activeDoc.altura),
        exibirRotulo: true,
        somenteMestre: meta.somenteMestrePadrao,
      };
      pushUndoSnapshot();
      setPoiState((prev) => ({
        ...prev,
        exibirMarcadores: true,
        itens: [...prev.itens, marker],
      }));
      setSelectedPoiId(marker.id);
      setPoiDirty(true);
    },
    [activeDoc, pushUndoSnapshot]
  );

  const handleUpdatePoi = useCallback(
    (id: string, patch: Partial<PoiMarker>) => {
      pushUndoSnapshot(`poi_${id}`);
      setPoiState((prev) => ({
        ...prev,
        itens: prev.itens.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      }));
      setPoiDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleDeletePoi = useCallback(
    (id: string) => {
      pushUndoSnapshot();
      setPoiState((prev) => ({
        ...prev,
        itens: prev.itens.filter((item) => item.id !== id),
      }));
      setSelectedPoiId((prev) => (prev === id ? null : prev));
      setPoiDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleAddFogShape = useCallback(
    (shape: FogShape) => {
      pushUndoSnapshot();
      setFogSettings((prev) => ({
        ...prev,
        ativa: true,
        formas: [...prev.formas, shape],
      }));
      setFogDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleCoverWholeMapWithFog = useCallback(() => {
    if (!activeDoc) return;
    pushUndoSnapshot();
    const coverRect: FogShape = {
      id: `fog_cover_${Date.now()}`,
      tipo: 'rect',
      acao: 'ocultar',
      x: 0,
      y: 0,
      largura: activeDoc.largura,
      altura: activeDoc.altura,
    };
    setFogSettings((prev) => ({
      ...prev,
      ativa: true,
      formas: [coverRect],
    }));
    setFogDirty(true);
  }, [activeDoc, pushUndoSnapshot]);

  // Handlers da Névoa de Guerra para Impressão (PDF)
  const handleAddPrintArea = useCallback(
    (tipo: 'retangulo' | 'poligono' | 'pincel', pontos: PrintPoint[], raio?: number) => {
      pushUndoSnapshot();
      const id = createPrintAreaId();
      setPrintFog((prev) => {
        const nextNum = prev.areas.reduce((m, a) => Math.max(m, a.numero), 0) + 1;
        const nextOrder = prev.areas.reduce((m, a) => Math.max(m, a.ordem), 0) + 1;
        const area: PrintFogArea = {
          id,
          numero: nextNum,
          nome: '',
          ordem: nextOrder,
          tipo,
          pontos: pontos.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
          raio: tipo === 'pincel' ? raio ?? 80 : undefined,
          secreta: false,
          grupoTampaId: null,
          disfarcarComoBloco: false,
          folgaDisfarcePx: Math.round(prev.config.pxPorQuadrado * 0.5),
        };
        return { ...prev, ativa: true, areas: [...prev.areas, area] };
      });
      setPrintFogSelectedId(id);
      setPrintFogDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleClosePolygonDraft = useCallback(() => {
    if (printFogPolygonDraft.length < 3) return;
    const pts = [...printFogPolygonDraft];
    setPrintFogPolygonDraft([]);
    handleAddPrintArea('poligono', pts);
  }, [handleAddPrintArea, printFogPolygonDraft]);

  const handleUpdatePrintArea = useCallback(
    (id: string, patch: Partial<PrintFogArea>, coalesceKey?: string) => {
      pushUndoSnapshot(coalesceKey ?? `pfa_${id}`);
      setPrintFog((prev) => ({
        ...prev,
        areas: prev.areas.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
      setPrintFogDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleUpdatePrintAreaPoints = useCallback((id: string, pontos: PrintPoint[]) => {
    setPrintFog((prev) => ({
      ...prev,
      areas: prev.areas.map((a) => (a.id === id ? { ...a, pontos } : a)),
    }));
    setPrintFogDirty(true);
  }, []);

  const handleDeletePrintArea = useCallback(
    (id: string) => {
      pushUndoSnapshot();
      setPrintFog((prev) => ({
        ...prev,
        areas: prev.areas
          .filter((a) => a.id !== id)
          .map((a) => (a.grupoTampaId === id ? { ...a, grupoTampaId: null } : a)),
      }));
      setPrintFogSelectedId((prev) => (prev === id ? null : prev));
      setPrintFogDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleMovePrintAreaOrder = useCallback(
    (id: string, direction: 'up' | 'down') => {
      pushUndoSnapshot();
      setPrintFog((prev) => {
        const sorted = [...prev.areas].sort((a, b) => a.ordem - b.ordem || a.numero - b.numero);
        const idx = sorted.findIndex((a) => a.id === id);
        if (idx === -1) return prev;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
        const tmp = sorted[idx];
        sorted[idx] = sorted[swapIdx];
        sorted[swapIdx] = tmp;
        const reordered = sorted.map((a, i) => ({ ...a, ordem: i + 1 }));
        return { ...prev, areas: reordered };
      });
      setPrintFogDirty(true);
    },
    [pushUndoSnapshot]
  );

  const handleCalibrateGridSquare = useCallback(
    (pxWidth: number) => {
      pushUndoSnapshot();
      setPrintFog((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          pxPorQuadrado: Math.max(8, pxWidth),
        },
      }));
      setPrintFogTool('selecionar');
      setPrintFogDirty(true);
      setBannerNotice(
        `Escala calibrada: 1 quadrado = ${Math.round(pxWidth)} px (${String(printFog.config.cmPorQuadrado).replace('.', ',')} cm).`
      );
    },
    [printFog.config.cmPorQuadrado, pushUndoSnapshot]
  );

  const handleExportPrintPdf = useCallback(
    async (kind: 'mapa' | 'tampas' | 'mestre' | 'todos') => {
      if (!activeDoc) return;
      setBannerError(null);
      setBannerNotice(null);
      setIsExportingPdf(true);
      setTaskState({
        ativa: true,
        rotulo: 'Preparando arquivos PDF para impressão...',
        progresso: 5,
      });

      const baseSource = {
        doc: activeDoc,
        adjustments,
        translationItems,
        brushStrokes,
        colorizeBlob,
        colorizeEnabled,
        colorizeIntensity,
        enhanceBlob,
        enhanceAccepted,
        gridSettings,
        poiState,
        areas: printFog.areas,
        config: printFog.config,
        incluirTraducao: printExportInclude.traducao,
        incluirColorizacao: printExportInclude.colorizacao,
        incluirGrade: printExportInclude.grade,
        incluirPoisPublicos: printExportInclude.pois,
      };

      try {
        const exported: string[] = [];
        if (kind === 'mapa' || kind === 'todos') {
          const r = await exportMapPdf({
            ...baseSource,
            onProgress: (progresso, rotulo) =>
              setTaskState({ ativa: true, rotulo, progresso }),
          });
          exported.push(`Mapa (${r.sheets} fls.)`);
        }
        if (kind === 'tampas' || kind === 'todos') {
          const r = await exportCoversPdf({
            ...baseSource,
            onProgress: (progresso, rotulo) =>
              setTaskState({ ativa: true, rotulo, progresso }),
          });
          exported.push(`Tampas (${r.covers} tampas / ${r.sheets} fls.)`);
        }
        if (kind === 'mestre' || kind === 'todos') {
          await exportDmSheetPdf({
            ...baseSource,
            onProgress: (progresso, rotulo) =>
              setTaskState({ ativa: true, rotulo, progresso }),
          });
          exported.push('Folha do Mestre');
        }
        setBannerNotice(
          `PDF(s) exportado(s): ${exported.join(', ')}. Imprima em 100% e confira a régua de 5 cm.`
        );
      } catch (err) {
        setBannerError(
          err instanceof Error
            ? err.message
            : 'Erro ao gerar os arquivos PDF de névoa de guerra.'
        );
      } finally {
        setIsExportingPdf(false);
        setTaskState({ ativa: false, rotulo: '', progresso: 0 });
      }
    },
    [
      activeDoc,
      adjustments,
      brushStrokes,
      colorizeBlob,
      colorizeEnabled,
      colorizeIntensity,
      enhanceAccepted,
      enhanceBlob,
      gridSettings,
      poiState,
      printExportInclude,
      printFog.areas,
      printFog.config,
      translationItems,
    ]
  );

  const uncoveredReport = useMemo(() => {
    if (!activeDoc || editorMode !== 'jogadores' || playersSubMode !== 'impressao') {
      return null;
    }
    return computeUncoveredStats(
      activeDoc.largura,
      activeDoc.altura,
      printFog.areas,
      printFog.config,
      300
    );
  }, [activeDoc, editorMode, playersSubMode, printFog.areas, printFog.config]);

  const hasUnsavedChanges =
    activeDoc !== null &&
    (activeDoc.id === null ||
      activeDoc.ajustesSalvos === null ||
      translationDirty ||
      gridDirty ||
      poiDirty ||
      fogDirty ||
      printFogDirty ||
      colorizeDirty ||
      enhanceDirty ||
      !areAdjustmentsEqual(activeDoc.ajustesSalvos, adjustments));

  const selectedStyleMeta = COLORIZE_STYLES.find((s) => s.id === colorizeStyle);

  return (
    <div
      className="h-screen flex flex-col overflow-hidden bg-[#F3F2EE] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4]"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleImportFile(file);
        }}
      />

      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        hasDocument={activeDoc !== null}
        projectsCount={projects.length}
        onTriggerImport={() => fileInputRef.current?.click()}
        onOpenExport={() => setExportOpen(true)}
        onOpenCreateMap={() => setCreateMapOpen(true)}
      />

      {bannerError && (
        <div
          role="alert"
          className="shrink-0 px-4 sm:px-6 py-2.5 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900/70 flex items-center justify-between gap-3 text-xs sm:text-sm text-red-800 dark:text-red-200"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{bannerError}</span>
          </span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            aria-label="Fechar mensagem de erro"
            className="p-1 rounded hover:bg-red-200/50 dark:hover:bg-red-900/40 shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {bannerNotice && !bannerError && (
        <div
          role="status"
          className="shrink-0 px-4 sm:px-6 py-2 bg-[#ECEAE3] dark:bg-[#191E29] border-b border-[#DCD9D0] dark:border-[#262C38] flex items-center justify-between gap-3 text-xs text-[#2A2F3A] dark:text-[#CBD3E1]"
        >
          <span className="truncate">{bannerNotice}</span>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            aria-label="Fechar aviso"
            className="p-1 rounded hover:bg-[#DEDBD2] dark:hover:bg-[#232A38] shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {taskState.ativa && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 px-4 sm:px-6 py-2 bg-[#FAF9F6] dark:bg-[#151921] border-b border-[#DCD9D0] dark:border-[#232936] space-y-1"
        >
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[#2A2F3A] dark:text-[#D5DBE7] truncate">
              {taskState.rotulo}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono-tabular text-[#9F7222] dark:text-[#D4A14A] font-medium">
                {taskState.progresso}%
              </span>
              {cancellableLocalJob && (
                <button
                  type="button"
                  onClick={() => void handleCancelLocalJob()}
                  className="px-2 py-0.5 rounded border border-red-300 dark:border-red-900/70 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-[#E6E3DA] dark:bg-[#232936] overflow-hidden">
            <div
              className="h-full bg-[#B8862D] dark:bg-[#D4A14A] transition-[width] duration-150"
              style={{ width: `${taskState.progresso}%` }}
            />
          </div>
        </div>
      )}

      {activeView === 'editor' && (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          <MapViewport
            doc={activeDoc}
            adjustedBuffer={adjustedBuffer}
            editorMode={editorMode}
            canUndo={canUndo}
            canRedo={canRedo}
            isDraggingGlobal={isDraggingGlobal}
            projectsCount={projects.length}
            forceCompareToken={forceCompareToken}
            colorizeUrl={colorizeUrl}
            colorizeEnabled={colorizeEnabled}
            colorizeIntensity={colorizeIntensity}
            colorizeCreativeMode={colorizeCreativeMode}
            cleanBgUrl={cleanBgUrl}
            enhanceUrl={enhanceUrl}
            enhanceActive={enhanceAccepted}
            translationItems={translationItems}
            selectedTextId={selectedTextId}
            showTranslatedText={showTranslatedText}
            showEraseLayer={showEraseLayer}
            brushMode={brushMode}
            brushRadius={brushRadius}
            brushStrokes={brushStrokes}
            gridSettings={gridSettings}
            gridAlignMode={gridAlignMode}
            poiState={poiState}
            selectedPoiId={selectedPoiId}
            poiPlacementIcon={poiPlacementIcon}
            fogSettings={fogSettings}
            fogTool={fogTool}
            fogBrushRadius={fogBrushRadius}
            playersSubMode={playersSubMode}
            printFog={printFog}
            printFogSelectedId={printFogSelectedId}
            printFogTool={printFogTool}
            printFogBrushRadius={printFogBrushRadius}
            printFogPlayerPreview={printFogPlayerPreview}
            printFogRevealedIds={printFogRevealedIds}
            printFogUncoveredCanvas={uncoveredReport?.highlightCanvas ?? null}
            printFogShowUncovered={printFogShowUncovered}
            printFogPolygonDraft={printFogPolygonDraft}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onTriggerImport={() => fileInputRef.current?.click()}
            onLoadSample={() => void handleLoadSample()}
            onOpenProjects={() => setActiveView('projetos')}
            onSelectTextItem={setSelectedTextId}
            onUpdateTextItem={handleUpdateTextItem}
            onAddBrushStroke={(stroke) => {
              pushUndoSnapshot();
              setBrushStrokes((prev) => [...prev, stroke]);
              setTranslationDirty(true);
            }}
            onChangeGrid={(next) => {
              pushUndoSnapshot('grid');
              setGridSettings(next);
              setGridDirty(true);
            }}
            onSelectPoi={(id) => {
              setSelectedPoiId(id);
            }}
            onPlacePoi={handlePlacePoi}
            onUpdatePoi={handleUpdatePoi}
            onAddFogShape={handleAddFogShape}
            onSelectPrintArea={setPrintFogSelectedId}
            onAddPrintArea={handleAddPrintArea}
            onUpdatePrintAreaPoints={handleUpdatePrintAreaPoints}
            onAddPolygonDraftPoint={(pt) =>
              setPrintFogPolygonDraft((prev) => [...prev, pt])
            }
            onClosePolygonDraft={handleClosePolygonDraft}
            onCalibrateGridSquare={handleCalibrateGridSquare}
            onToggleRevealPrintCover={(coverId) =>
              setPrintFogRevealedIds((prev) =>
                prev.includes(coverId)
                  ? prev.filter((id) => id !== coverId)
                  : [...prev, coverId]
              )
            }
            onBeginTransient={beginTransientSnapshot}
            onCommitTransient={commitTransientSnapshot}
          />

          {activeDoc && (
            <aside className="w-full lg:w-[376px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#DCD9D0] dark:border-[#232936] bg-[#FAF9F6] dark:bg-[#131720] flex flex-col min-h-0 overflow-hidden">
              {/* Abas compactas com ícones e tooltips */}
              <div
                role="tablist"
                aria-label="Ferramentas do mapa"
                className="shrink-0 grid grid-cols-6 border-b border-[#DCD9D0] dark:border-[#232936] bg-[#F3F2EE]/70 dark:bg-[#10141C]"
              >
                {(
                  [
                    {
                      mode: 'ajustes',
                      label: 'Ajust.',
                      tooltip: 'Ajustes não destrutivos da imagem',
                      icon: SlidersHorizontal,
                    },
                    {
                      mode: 'traducao',
                      label: 'Trad.',
                      tooltip: 'Detectar e traduzir textos do mapa',
                      icon: Languages,
                      activeDot: translationItems.length > 0 || brushStrokes.length > 0,
                      badge: translationItems.length > 0 ? translationItems.length : undefined,
                    },
                    {
                      mode: 'colorir',
                      label: 'Cor',
                      tooltip: 'Colorir mapa e melhorar qualidade',
                      icon: Palette,
                      activeDot: colorizeUrl !== null || enhanceUrl !== null,
                    },
                    {
                      mode: 'grade',
                      label: 'Grade',
                      tooltip: 'Grade tática quadrada ou hexagonal',
                      icon: Grid,
                      activeDot: gridSettings.ativa,
                    },
                    {
                      mode: 'poi',
                      label: 'POI',
                      tooltip: 'Marcadores de pontos de interesse',
                      icon: MapPin,
                      activeDot: poiState.itens.length > 0,
                      badge: poiState.itens.length > 0 ? poiState.itens.length : undefined,
                    },
                    {
                      mode: 'jogadores',
                      label: 'Névoa',
                      tooltip: 'Versão dos jogadores e névoa de guerra (digital e impressão)',
                      icon: Users,
                      activeDot: fogSettings.ativa || printFog.ativa,
                    },
                  ] as Array<{
                    mode: EditorMode;
                    label: string;
                    tooltip: string;
                    icon: React.FC<{ className?: string }>;
                    activeDot?: boolean;
                    badge?: number;
                  }>
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = editorMode === tab.mode;
                  return (
                    <button
                      key={tab.mode}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      title={tab.tooltip}
                      aria-label={tab.tooltip}
                      onClick={() => {
                        if (tab.mode !== 'grade' && gridAlignMode) setGridAlignMode(false);
                        if (tab.mode !== 'poi' && poiPlacementIcon) setPoiPlacementIcon(null);
                        if (tab.mode !== 'jogadores' && fogTool !== 'off') setFogTool('off');
                        setEditorMode(tab.mode);
                      }}
                      className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 transition-colors ${
                        active
                          ? 'text-[#1C1F26] dark:text-[#ECEFF4] bg-[#FAF9F6] dark:bg-[#131720]'
                          : 'text-[#59606E] dark:text-[#8D96A8] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                      }`}
                    >
                      <span className="relative inline-flex">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        {tab.badge !== undefined ? (
                          <span
                            aria-hidden="true"
                            className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] text-[9px] font-bold leading-[14px] text-center"
                          >
                            {tab.badge > 99 ? '99+' : tab.badge}
                          </span>
                        ) : tab.activeDot ? (
                          <span
                            aria-hidden="true"
                            className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#B8862D] dark:bg-[#D4A14A]"
                          />
                        ) : null}
                      </span>
                      <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                        {tab.label}
                      </span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#B8862D] dark:bg-[#D4A14A]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {editorMode === 'ajustes' && (
                <InspectorPanel
                  doc={activeDoc}
                  adjustments={adjustments}
                  hasUnsavedChanges={hasUnsavedChanges}
                  isSaving={isSaving}
                  isProcessing={isProcessingPreview}
                  onChangeTransient={handleAdjustmentsTransient}
                  onCommitBatch={commitTransientSnapshot}
                  onChangeAndCommit={handleAdjustmentsCommit}
                  onResetAll={() =>
                    handleAdjustmentsCommit(cloneAdjustments(DEFAULT_ADJUSTMENTS))
                  }
                  onSaveProject={() => void handleSaveProject()}
                  onRenameDocument={handleRenameActiveDocument}
                  onOpenTranslation={() => setEditorMode('traducao')}
                  onOpenColorize={() => setEditorMode('colorir')}
                  onOpenGrid={() => setEditorMode('grade')}
                  onOpenPlayers={() => setEditorMode('jogadores')}
                />
              )}

              {editorMode === 'traducao' && (
                <TranslationPanel
                  items={translationItems}
                  selectedId={selectedTextId}
                  glossaryCount={effectiveGlossary.length}
                  glossary={effectiveGlossary}
                  mapType={mapType}
                  onChangeMapType={(nextType) => {
                    setMapType(nextType);
                    setTranslationDirty(true);
                  }}
                  isDetecting={isDetecting}
                  isTranslating={isTranslating}
                  isRunningLaMa={isRunningLaMa}
                  hasCleanBg={cleanBgBlob !== null}
                  lamaAvailable={isDesktop && localProvider !== null}
                  onRunLaMa={() => void handleRunLaMa()}
                  onClearCleanBg={() => {
                    setCleanBgBlob(null);
                    setCleanBgUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                    setTranslationDirty(true);
                  }}
                  onApplyAllCategoryStyles={handleApplyAllCategoryStyles}
                  showTranslatedText={showTranslatedText}
                  showEraseLayer={showEraseLayer}
                  brushMode={brushMode}
                  brushRadius={brushRadius}
                  brushStrokesCount={brushStrokes.length}
                  brushStrokes={brushStrokes}
                  onSelectItem={setSelectedTextId}
                  onDetectTexts={() => void handleDetectTexts()}
                  onTranslateAll={() => void handleTranslateAll()}
                  onOpenGlossary={() => setGlossaryOpen(true)}
                  onAddManualItem={handleAddManualItem}
                  onUpdateItem={handleUpdateTextItem}
                  onDeleteItem={handleDeleteTextItem}
                  onApproveAll={handleApproveAll}
                  onToggleShowTranslated={() => {
                    setShowTranslatedText((v) => !v);
                    setTranslationDirty(true);
                  }}
                  onToggleShowErase={() => {
                    setShowEraseLayer((v) => !v);
                    setTranslationDirty(true);
                  }}
                  onSetBrushMode={setBrushMode}
                  onSetBrushRadius={setBrushRadius}
                  onUndoBrushStroke={() => {
                    pushUndoSnapshot();
                    setBrushStrokes((prev) => prev.slice(0, -1));
                    setTranslationDirty(true);
                  }}
                  onClearBrushStrokes={() => {
                    pushUndoSnapshot();
                    setBrushStrokes([]);
                    setTranslationDirty(true);
                  }}
                />
              )}

              {editorMode === 'colorir' && (
                <ColorizePanel
                  selectedStyle={colorizeStyle}
                  colorizeIntensity={colorizeIntensity}
                  colorizeEnabled={colorizeEnabled}
                  colorizeCreativeMode={colorizeCreativeMode}
                  hasColorizeResult={colorizeUrl !== null}
                  colorizeAlignment={colorizeAlignment}
                  colorizeModel={
                    settings.geminiModels.colorir || 'gemini-nano-banana-3'
                  }
                  isColorizing={isColorizing}
                  colorizeIsLocal={
                    isDesktop && localConfig.provedoresPorOperacao.colorir === 'local'
                  }
                  hasEnhanceResult={enhanceUrl !== null}
                  enhanceAccepted={enhanceAccepted}
                  enhanceAlignment={enhanceAlignment}
                  enhanceModel={
                    settings.geminiModels.ampliar || 'gemini-nano-banana-3'
                  }
                  isEnhancing={isEnhancing}
                  enhanceIsLocal={
                    isDesktop && localConfig.provedoresPorOperacao.ampliar === 'local'
                  }
                  onSelectStyle={setColorizeStyle}
                  onChangeIntensity={(v) => {
                    setColorizeIntensity(v);
                    if (colorizeBlob) setColorizeDirty(true);
                  }}
                  onToggleColorizeEnabled={(enabled) => {
                    setColorizeEnabled(enabled);
                    if (colorizeBlob) setColorizeDirty(true);
                  }}
                  onToggleCreativeMode={(creative) => {
                    setColorizeCreativeMode(creative);
                    if (colorizeBlob) setColorizeDirty(true);
                  }}
                  onRequestColorize={() => {
                    if (
                      isDesktop &&
                      localConfig.provedoresPorOperacao.colorir === 'local'
                    ) {
                      void executeColorize(false);
                    } else {
                      setCostConfirm('colorir');
                    }
                  }}
                  onClearColorize={() => {
                    setColorizeBlob(null);
                    setColorizeUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                    setColorizeAlignment(null);
                    setColorizeDirty(true);
                  }}
                  onRequestEnhance={() => {
                    if (
                      isDesktop &&
                      localConfig.provedoresPorOperacao.ampliar === 'local'
                    ) {
                      void executeEnhance(false);
                    } else {
                      setCostConfirm('melhorar');
                    }
                  }}
                  onSetEnhanceAccepted={(accepted) => {
                    setEnhanceAccepted(accepted);
                    if (enhanceBlob) setEnhanceDirty(true);
                    setForceCompareToken((n) => n + 1);
                  }}
                  onCompareEnhance={() => setForceCompareToken((n) => n + 1)}
                  onClearEnhance={() => {
                    setEnhanceBlob(null);
                    setEnhanceUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                    setEnhanceAccepted(false);
                    setEnhanceAlignment(null);
                    setEnhanceDirty(true);
                  }}
                />
              )}

              {editorMode === 'grade' && (
                <GridPanel
                  grid={gridSettings}
                  mapWidth={activeDoc.largura}
                  mapHeight={activeDoc.altura}
                  alignMode={gridAlignMode}
                  onChange={(next) => {
                    pushUndoSnapshot('grid');
                    setGridSettings(next);
                    setGridDirty(true);
                  }}
                  onToggleAlignMode={setGridAlignMode}
                />
              )}

              {editorMode === 'poi' && (
                <PoiPanel
                  poiState={poiState}
                  selectedId={selectedPoiId}
                  placementIcon={poiPlacementIcon}
                  onSelectPoi={setSelectedPoiId}
                  onSetPlacementIcon={setPoiPlacementIcon}
                  onUpdateState={(next) => {
                    pushUndoSnapshot('poi_state');
                    setPoiState(next);
                    setPoiDirty(true);
                  }}
                  onUpdateMarker={handleUpdatePoi}
                  onDeleteMarker={handleDeletePoi}
                  onAddAtCenter={(icon) => {
                    if (!activeDoc) return;
                    handlePlacePoi(
                      Math.round(activeDoc.largura / 2),
                      Math.round(activeDoc.altura / 2),
                      icon
                    );
                  }}
                />
              )}

              {editorMode === 'jogadores' && (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <div className="shrink-0 p-2.5 border-b border-[#E4E1D9] dark:border-[#202633] bg-[#F3F2EE]/60 dark:bg-[#10141C]">
                    <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#E6E3DA] dark:bg-[#1A1F2A] border border-[#D8D4C9] dark:border-[#262C38]">
                      <button
                        type="button"
                        aria-pressed={playersSubMode === 'digital'}
                        onClick={() => setPlayersSubMode('digital')}
                        className={`py-1.5 rounded text-xs font-semibold transition-colors ${
                          playersSubMode === 'digital'
                            ? 'bg-[#FAF9F6] dark:bg-[#0E1116] text-[#1C1F26] dark:text-[#ECEFF4] shadow-sm'
                            : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                        }`}
                      >
                        Digital (VTT)
                      </button>
                      <button
                        type="button"
                        aria-pressed={playersSubMode === 'impressao'}
                        onClick={() => setPlayersSubMode('impressao')}
                        className={`py-1.5 rounded text-xs font-semibold transition-colors ${
                          playersSubMode === 'impressao'
                            ? 'bg-[#B8862D] dark:bg-[#D4A14A] text-[#FAF9F6] dark:text-[#12151C] shadow-sm'
                            : 'text-[#59606E] dark:text-[#96A0B2] hover:text-[#1C1F26] dark:hover:text-[#ECEFF4]'
                        }`}
                      >
                        Impressão (PDF)
                      </button>
                    </div>
                  </div>

                  {playersSubMode === 'digital' ? (
                    <PlayersPanel
                      fog={fogSettings}
                      tool={fogTool}
                      brushRadius={fogBrushRadius}
                      dmPoisCount={poiState.itens.filter((i) => i.somenteMestre).length}
                      onChangeFog={(next, recordHistory = true) => {
                        if (recordHistory) pushUndoSnapshot('fog');
                        setFogSettings(next);
                        setFogDirty(true);
                      }}
                      onSetTool={setFogTool}
                      onSetBrushRadius={setFogBrushRadius}
                      onCoverWholeMap={handleCoverWholeMapWithFog}
                      onUndoLastShape={() => {
                        if (fogSettings.formas.length === 0) return;
                        pushUndoSnapshot();
                        setFogSettings((prev) => ({
                          ...prev,
                          formas: prev.formas.slice(0, -1),
                        }));
                        setFogDirty(true);
                      }}
                      onClearAllFog={() => {
                        if (fogSettings.formas.length === 0) return;
                        pushUndoSnapshot();
                        setFogSettings((prev) => ({
                          ...prev,
                          formas: [],
                        }));
                        setFogDirty(true);
                      }}
                    />
                  ) : (
                    <div className="flex-1 overflow-y-auto studio-scroll">
                      <PrintFogPanel
                        docWidth={activeDoc.largura}
                        docHeight={activeDoc.altura}
                        printFog={printFog}
                        selectedAreaId={printFogSelectedId}
                        tool={printFogTool}
                        brushRadius={printFogBrushRadius}
                        polygonDraftCount={printFogPolygonDraft.length}
                        playerPreview={printFogPlayerPreview}
                        revealedCoverIds={printFogRevealedIds}
                        showUncoveredHighlight={printFogShowUncovered}
                        uncoveredPercent={uncoveredReport?.percentualDescoberto ?? 100}
                        gridActive={gridSettings.ativa}
                        gridCellSize={gridSettings.tamanhoCelula}
                        isExportingPdf={isExportingPdf}
                        hasTranslation={translationItems.some((i) => i.status === 'aprovado')}
                        hasColorize={colorizeBlob !== null}
                        exportIncludeTranslation={printExportInclude.traducao}
                        exportIncludeColorize={printExportInclude.colorizacao}
                        exportIncludeGrid={printExportInclude.grade}
                        exportIncludePois={printExportInclude.pois}
                        onChangeState={(next, recordHistory = true, coalesceKey) => {
                          if (recordHistory) pushUndoSnapshot(coalesceKey ?? 'print_fog');
                          setPrintFog(next);
                          setPrintFogDirty(true);
                        }}
                        onSelectArea={setPrintFogSelectedId}
                        onSetTool={(t) => {
                          if (t !== 'poligono' && printFogPolygonDraft.length > 0) {
                            setPrintFogPolygonDraft([]);
                          }
                          setPrintFogTool(t);
                        }}
                        onSetBrushRadius={setPrintFogBrushRadius}
                        onFinishPolygonDraft={handleClosePolygonDraft}
                        onCancelPolygonDraft={() => setPrintFogPolygonDraft([])}
                        onUpdateArea={handleUpdatePrintArea}
                        onDeleteArea={handleDeletePrintArea}
                        onMoveAreaOrder={handleMovePrintAreaOrder}
                        onTogglePlayerPreview={(enabled) => {
                          setPrintFogPlayerPreview(enabled);
                          if (enabled) setPrintFogRevealedIds([]);
                        }}
                        onCoverAllPreview={() => setPrintFogRevealedIds([])}
                        onRevealAllPreview={() =>
                          setPrintFogRevealedIds(
                            buildLogicalCovers(printFog.areas).map((c) => c.id)
                          )
                        }
                        onToggleUncoveredHighlight={setPrintFogShowUncovered}
                        onUseActiveGridScale={() => {
                          pushUndoSnapshot();
                          setPrintFog((prev) => ({
                            ...prev,
                            config: {
                              ...prev.config,
                              pxPorQuadrado: Math.max(8, gridSettings.tamanhoCelula),
                            },
                          }));
                          setPrintFogDirty(true);
                        }}
                        onToggleExportInclude={(field, value) =>
                          setPrintExportInclude((prev) => ({ ...prev, [field]: value }))
                        }
                        onExportPdf={(kind) => void handleExportPrintPdf(kind)}
                      />
                    </div>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>
      )}

      {activeView === 'projetos' && (
        <ProjectsView
          projects={projects}
          activeProjectId={activeDoc?.id ?? null}
          isLoading={projectsLoading}
          error={projectsError}
          onOpenProject={(id) => void handleOpenProject(id)}
          onRenameProject={handleRenameProject}
          onDeleteProject={handleDeleteProject}
          onTriggerImport={() => fileInputRef.current?.click()}
        />
      )}

      {activeView === 'configuracoes' && (
        <SettingsView
          settings={settings}
          onUpdateSettings={setSettings}
          localConfig={isDesktop ? localConfig : undefined}
          onUpdateLocalConfig={isDesktop ? handleUpdateLocalConfig : undefined}
        />
      )}

      {glossaryOpen && (
        <GlossaryModal
          entries={glossary}
          onChange={setGlossary}
          projectEntries={activeDoc ? projectGlossary : undefined}
          onChangeProject={
            activeDoc
              ? (next) => {
                  setProjectGlossary(next);
                  setTranslationDirty(true);
                }
              : undefined
          }
          projectName={activeDoc?.nome}
          onClose={() => setGlossaryOpen(false)}
        />
      )}

      {fallbackModal && (
        <FallbackCloudModal
          operacaoRotulo={fallbackModal.rotulo}
          erroLocal={fallbackModal.erro}
          onCancel={() => {
            setFallbackModal(null);
            setBannerNotice('Operação mantida offline. Nada foi enviado à nuvem.');
          }}
          onConfirmCloud={() => {
            const op = fallbackModal.operacao;
            setFallbackModal(null);
            if (op === 'detectarTexto') {
              void handleDetectTexts(true);
            } else {
              // Mantém confirmação de custo antes de chamar modelo de imagem na nuvem
              setCostConfirm(op);
            }
          }}
        />
      )}

      {costConfirm && activeDoc && (
        <CostConfirmModal
          titulo={
            costConfirm === 'colorir'
              ? 'Confirmar envio para Colorir'
              : 'Confirmar melhoria com IA'
          }
          descricao={
            costConfirm === 'colorir'
              ? `O mapa será enviado sem a camada de texto para receber colorização no estilo "${selectedStyleMeta?.nome ?? colorizeStyle}". Apenas a cor (modo de mesclagem cor) será aplicada sobre o original.`
              : 'O mapa será enviado para limpeza e realce opcional de traços. O resultado sempre abrirá no comparador Antes / Depois contra o original.'
          }
          modelo={
            costConfirm === 'colorir'
              ? settings.geminiModels.colorir || 'gemini-3.1-flash-lite-image'
              : settings.geminiModels.ampliar || 'gemini-3.1-flash-lite-image'
          }
          detalhes={[
            `Dimensões do arquivo: ${activeDoc.largura}×${activeDoc.altura} px`,
            'A imagem original nunca é sobrescrita.',
            costConfirm === 'colorir'
              ? 'Verificação automática de alinhamento será feita ao receber o resultado.'
              : 'Você poderá descartar o resultado a qualquer momento.',
          ]}
          onCancel={() => setCostConfirm(null)}
          onConfirm={() => {
            if (costConfirm === 'colorir') void executeColorize(true);
            else void executeEnhance(true);
          }}
        />
      )}

      {exportOpen && activeDoc && (
        <ExportModal
          doc={activeDoc}
          adjustments={adjustments}
          translationItems={translationItems}
          brushStrokes={brushStrokes}
          cleanBgBlob={cleanBgBlob}
          colorizeBlob={colorizeBlob}
          colorizeEnabled={colorizeEnabled}
          colorizeIntensity={colorizeIntensity}
          colorizeCreativeMode={colorizeCreativeMode}
          enhanceBlob={enhanceBlob}
          enhanceAccepted={enhanceAccepted}
          gridSettings={gridSettings}
          poiState={poiState}
          fogSettings={fogSettings}
          onClose={() => setExportOpen(false)}
        />
      )}

      {createMapOpen && (
        <CreateMapModal
          defaultMapType={settings.defaultMapType}
          defaultImageSize={settings.geminiImageSize}
          imageModel={settings.geminiModels.colorir || 'gemini-nano-banana-3'}
          isCreating={isCreatingMap}
          onClose={() => setCreateMapOpen(false)}
          onCreate={(opts) => void handleCreateMap(opts)}
        />
      )}
    </div>
  );
}
