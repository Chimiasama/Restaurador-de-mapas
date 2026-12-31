import type { ImageAdjustments, ProjectRecord } from '../types/app';
import { cloneAdjustments } from '../image/defaults';
import { base64ToBlob } from '../image/alignmentCheck';
import { isDesktop } from '../platform/detectPlatform';

const DB_NAME = 'restaurador_mapas_rpg_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projetos';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB não está disponível neste navegador.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('atualizadoEm', 'atualizadoEm', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Falha ao abrir o banco local de projetos (IndexedDB).'));
  });
}

export function generateProjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Lista projetos da pasta escolhida pelo usuário (Desktop Electron) ou do IndexedDB (Web).
 */
export async function listProjects(): Promise<ProjectRecord[]> {
  if (isDesktop && window.desktopApi) {
    const metas = await window.desktopApi.projetos.listar();
    return metas.map((m) => ({
      id: m.id,
      nome: m.nome,
      mimeType: m.mimeType,
      largura: m.largura,
      altura: m.altura,
      tamanhoBytes: m.tamanhoBytes,
      imagemOriginal: new Blob([], { type: m.mimeType }),
      miniatura: m.miniaturaBase64 ? base64ToBlob(m.miniaturaBase64, 'image/jpeg') : null,
      ajustes: m.ajustes,
      traducao: m.traducao,
      grade: m.grade,
      pois: m.pois,
      nevoa: m.nevoa,
      criadoEm: m.criadoEm,
      atualizadoEm: m.atualizadoEm,
    }));
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();

    req.onsuccess = () => {
      const items = (req.result as ProjectRecord[]) ?? [];
      items.sort((a, b) => b.atualizadoEm - a.atualizadoEm);
      resolve(items);
    };
    req.onerror = () =>
      reject(req.error ?? new Error('Não foi possível listar os projetos salvos.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  if (isDesktop && window.desktopApi) {
    const full = await window.desktopApi.projetos.obter(id);
    if (!full) return null;
    return {
      id: full.id,
      nome: full.nome,
      mimeType: full.mimeType,
      largura: full.largura,
      altura: full.altura,
      tamanhoBytes: full.tamanhoBytes,
      imagemOriginal: new Blob([new Uint8Array(full.imagemBytes)], { type: full.mimeType }),
      miniatura: full.miniaturaBytes
        ? new Blob([new Uint8Array(full.miniaturaBytes)], { type: 'image/jpeg' })
        : null,
      ajustes: full.ajustes,
      traducao: full.traducao
        ? {
            ...full.traducao,
            fundoLimpoBlob: full.fundoLimpoBytes
              ? new Blob([new Uint8Array(full.fundoLimpoBytes)], { type: 'image/png' })
              : null,
          }
        : undefined,
      grade: full.grade,
      pois: full.pois,
      nevoa: full.nevoa,
      nevoaImpressao: full.nevoaImpressao,
      colorizacao: full.colorizacao
        ? {
            estilo: full.colorizacao.estilo,
            intensidade: full.colorizacao.intensidade,
            ativa: full.colorizacao.ativa,
            modoCriativo: full.colorizacao.modoCriativo,
            alinhamento: full.colorizacao.alinhamento,
            imagem: full.colorizacaoBytes
              ? new Blob([new Uint8Array(full.colorizacaoBytes)], { type: 'image/png' })
              : null,
          }
        : undefined,
      melhoria: full.melhoria
        ? {
            ativa: full.melhoria.ativa,
            alinhamento: full.melhoria.alinhamento,
            imagem: full.melhoriaBytes
              ? new Blob([new Uint8Array(full.melhoriaBytes)], { type: 'image/png' })
              : null,
          }
        : undefined,
      criadoEm: full.criadoEm,
      atualizadoEm: full.atualizadoEm,
    };
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.get(id);

    req.onsuccess = () => resolve((req.result as ProjectRecord) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Erro ao carregar o projeto do IndexedDB.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveProject(record: ProjectRecord): Promise<ProjectRecord> {
  const payload: ProjectRecord = {
    ...record,
    ajustes: cloneAdjustments(record.ajustes),
  };

  if (isDesktop && window.desktopApi) {
    const imgArr = new Uint8Array(await payload.imagemOriginal.arrayBuffer());
    const thumbArr = payload.miniatura
      ? new Uint8Array(await payload.miniatura.arrayBuffer())
      : null;

    const colorArr = payload.colorizacao?.imagem
      ? new Uint8Array(await payload.colorizacao.imagem.arrayBuffer())
      : null;
    const enhanceArr = payload.melhoria?.imagem
      ? new Uint8Array(await payload.melhoria.imagem.arrayBuffer())
      : null;
    const cleanBgArr = payload.traducao?.fundoLimpoBlob
      ? new Uint8Array(await payload.traducao.fundoLimpoBlob.arrayBuffer())
      : null;

    const traducaoSemBlob = payload.traducao
      ? { ...payload.traducao, fundoLimpoBlob: undefined }
      : undefined;

    await window.desktopApi.projetos.salvar({
      id: payload.id,
      nome: payload.nome,
      mimeType: payload.mimeType,
      largura: payload.largura,
      altura: payload.altura,
      tamanhoBytes: payload.tamanhoBytes,
      ajustes: payload.ajustes,
      traducao: traducaoSemBlob,
      grade: payload.grade,
      pois: payload.pois,
      nevoa: payload.nevoa,
      nevoaImpressao: payload.nevoaImpressao,
      colorizacao: payload.colorizacao?.imagem
        ? {
            estilo: payload.colorizacao.estilo,
            intensidade: payload.colorizacao.intensidade,
            ativa: payload.colorizacao.ativa,
            modoCriativo: payload.colorizacao.modoCriativo,
            alinhamento: payload.colorizacao.alinhamento,
          }
        : null,
      melhoria: payload.melhoria?.imagem
        ? {
            ativa: payload.melhoria.ativa,
            alinhamento: payload.melhoria.alinhamento,
          }
        : null,
      criadoEm: payload.criadoEm,
      atualizadoEm: payload.atualizadoEm,
      imagemBytes: imgArr,
      miniaturaBytes: thumbArr,
      colorizacaoBytes: colorArr,
      melhoriaBytes: enhanceArr,
      fundoLimpoBytes: cleanBgArr,
    });
    return payload;
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.put(payload);

    req.onsuccess = () => resolve(payload);
    req.onerror = () => {
      const message =
        req.error?.name === 'QuotaExceededError'
          ? 'Espaço local insuficiente no navegador para salvar esta imagem no IndexedDB.'
          : 'Não foi possível salvar o projeto no IndexedDB.';
      reject(new Error(message));
    };
    tx.oncomplete = () => db.close();
  });
}

export async function renameProject(id: string, novoNome: string): Promise<ProjectRecord> {
  if (isDesktop && window.desktopApi) {
    const updated = await window.desktopApi.projetos.renomear(id, novoNome);
    return {
      id: updated.id,
      nome: updated.nome,
      mimeType: updated.mimeType,
      largura: updated.largura,
      altura: updated.altura,
      tamanhoBytes: updated.tamanhoBytes,
      imagemOriginal: new Blob([], { type: updated.mimeType }),
      miniatura: null,
      ajustes: updated.ajustes,
      traducao: updated.traducao,
      grade: updated.grade,
      pois: updated.pois,
      nevoa: updated.nevoa,
      criadoEm: updated.criadoEm,
      atualizadoEm: updated.atualizadoEm,
    };
  }

  const existing = await getProject(id);
  if (!existing) throw new Error('Projeto não encontrado para renomear.');
  return saveProject({
    ...existing,
    nome: novoNome.trim() || existing.nome,
    atualizadoEm: Date.now(),
  });
}

export async function updateProjectAdjustments(
  id: string,
  ajustes: ImageAdjustments
): Promise<ProjectRecord> {
  const existing = await getProject(id);
  if (!existing) throw new Error('Projeto não encontrado para atualizar ajustes.');
  return saveProject({
    ...existing,
    ajustes: cloneAdjustments(ajustes),
    atualizadoEm: Date.now(),
  });
}

export async function deleteProject(id: string): Promise<void> {
  if (isDesktop && window.desktopApi) {
    await window.desktopApi.projetos.excluir(id);
    return;
  }

  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Falha ao excluir o projeto do IndexedDB.'));
    tx.oncomplete = () => db.close();
  });
}
