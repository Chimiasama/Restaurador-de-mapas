'use strict';

const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_CONFIG_FILE = 'app-config.json';
const LOCAL_AI_CONFIG_FILE = 'local-ai-config.json';
const ENCRYPTED_KEY_FILE = 'gemini-key.enc';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const DEFAULT_TEXT_MODEL = 'gemini-helium';
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';

const SHARED_PROMPTS = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'shared', 'mapPrompts.json'), 'utf-8')
);
const STYLE_PROMPTS = SHARED_PROMPTS.stylePrompts;
const LABEL_CATEGORY_KEYS = Object.keys(SHARED_PROMPTS.labelCategories);
const VALID_IMAGE_SIZES = new Set(['1K', '2K', '4K']);

function getMapTypeRules(tipoMapa) {
  const key =
    tipoMapa && tipoMapa in SHARED_PROMPTS.mapTypes
      ? tipoMapa
      : SHARED_PROMPTS.defaultMapType;
  return { id: key, rules: SHARED_PROMPTS.mapTypes[key] };
}

function modelSupportsImageSize(modelId) {
  const m = String(modelId || '').trim().toLowerCase();
  if (!m || m.includes('flash-lite-image')) return false;
  return (
    m.includes('nano-banana-3') ||
    m.includes('nano-banana-2.1') ||
    m.includes('3-pro-image')
  );
}

function formatGeminiError(err) {
  const raw = err instanceof Error ? err.message : 'Erro desconhecido ao comunicar com o Gemini.';
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('401') || raw.includes('403')) {
    return 'A chave da API do Gemini foi recusada. Verifique se ela está correta e ativa em aistudio.google.com/apikey.';
  }
  if (raw.toLowerCase().includes('billing') || raw.toLowerCase().includes('payment')) {
    return 'Este modelo exige faturamento (billing) ativo no Google AI Studio. Ative em aistudio.google.com/apikey ou use o provedor local (ComfyUI).';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'Limite de requisições ou cota do Gemini atingido temporariamente (429). Aguarde alguns instantes e tente novamente.';
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return 'Modelo Gemini não encontrado. Confira o identificador do modelo nas Configurações.';
  }
  return raw;
}

async function withRetry(fn, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('fetch failed');
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw lastError;
}

let activeComfyCancel = false;
let activeAbortController = null;

const SUPPORTED_ASPECT_RATIOS = [
  { label: '1:1', value: 1 },
  { label: '2:3', value: 2 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '3:4', value: 3 / 4 },
  { label: '4:3', value: 4 / 3 },
  { label: '4:5', value: 4 / 5 },
  { label: '5:4', value: 5 / 4 },
  { label: '9:16', value: 9 / 16 },
  { label: '16:9', value: 16 / 9 },
  { label: '21:9', value: 21 / 9 },
];

function closestAspectRatio(width, height) {
  if (!width || !height) return '4:3';
  const ratio = width / height;
  let best = SUPPORTED_ASPECT_RATIOS[0];
  let bestDiff = Math.abs(ratio - best.value);
  for (const ar of SUPPORTED_ASPECT_RATIOS) {
    const diff = Math.abs(ratio - ar.value);
    if (diff < bestDiff) {
      best = ar;
      bestDiff = diff;
    }
  }
  return best.label;
}

function getConfigPath() {
  return path.join(app.getPath('userData'), APP_CONFIG_FILE);
}

function getLocalAiConfigPath() {
  return path.join(app.getPath('userData'), LOCAL_AI_CONFIG_FILE);
}

function getEncryptedKeyPath() {
  return path.join(app.getPath('userData'), ENCRYPTED_KEY_FILE);
}

function readJsonFile(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function getProjectsDir() {
  const cfg = readJsonFile(getConfigPath(), {});
  if (cfg.projectsDir && typeof cfg.projectsDir === 'string') {
    return path.resolve(cfg.projectsDir);
  }
  return path.resolve(app.getPath('documents'), 'Restaurador de Mapas de RPG');
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function resolveProjectFolder(id) {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
    throw new Error('Identificador de projeto inválido.');
  }
  const baseDir = getProjectsDir();
  ensureDir(baseDir);
  const resolved = path.resolve(baseDir, id);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Caminho de projeto fora da pasta autorizada.');
  }
  return resolved;
}

function mimeToExtension(mimeType) {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

function validateServiceUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Endereço inválido. Use o formato http://127.0.0.1:8188');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocolo não permitido. Use apenas http:// ou https://');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

function readDecryptedGeminiKey() {
  const keyPath = getEncryptedKeyPath();
  if (!fs.existsSync(keyPath)) return null;
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Armazenamento criptografado (safeStorage) indisponível neste sistema.');
  }
  const encrypted = fs.readFileSync(keyPath);
  const decrypted = safeStorage.decryptString(encrypted);
  return decrypted && decrypted.trim() ? decrypted.trim() : null;
}

async function createGeminiClient() {
  const apiKey = readDecryptedGeminiKey() || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Nenhuma chave do Gemini salva. Configure-a em Configurações > Chave do Gemini (safeStorage).'
    );
  }
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'restaurador-mapas-rpg-desktop' } },
  });
}

// =========================================================================
// IPC: Plataforma e Pasta de Projetos
// =========================================================================

ipcMain.handle('desktop:config-obter', async () => {
  const projectsDir = getProjectsDir();
  return {
    versao: app.getVersion(),
    plataforma: process.platform,
    pastaProjetos: projectsDir,
    criptografiaDisponivel: safeStorage.isEncryptionAvailable(),
    temChaveGemini: fs.existsSync(getEncryptedKeyPath()),
  };
});

ipcMain.handle('desktop:pasta-escolher', async () => {
  const currentDir = getProjectsDir();
  const result = await dialog.showOpenDialog({
    title: 'Escolher pasta para salvar projetos de mapas',
    defaultPath: fs.existsSync(currentDir) ? currentDir : app.getPath('documents'),
    properties: ['openDirectory', 'createDirectory'],
  });

  if (result.canceled || result.filePaths.length === 0) return null;

  const chosen = path.resolve(result.filePaths[0]);
  ensureDir(chosen);
  const cfg = readJsonFile(getConfigPath(), {});
  writeJsonFile(getConfigPath(), { ...cfg, projectsDir: chosen });
  return chosen;
});

ipcMain.handle('desktop:pasta-abrir', async () => {
  const dir = getProjectsDir();
  ensureDir(dir);
  await shell.openPath(dir);
  return true;
});

// =========================================================================
// IPC: Chave do Gemini criptografada (safeStorage / DPAPI no Windows)
// =========================================================================

ipcMain.handle('desktop:chave-salvar', async (_event, apiKey) => {
  if (typeof apiKey !== 'string' || apiKey.trim().length < 8) {
    throw new Error('Informe uma chave válida do Gemini.');
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'O safeStorage (criptografia do sistema operacional) não está disponível neste ambiente.'
    );
  }
  const encrypted = safeStorage.encryptString(apiKey.trim());
  ensureDir(app.getPath('userData'));
  fs.writeFileSync(getEncryptedKeyPath(), encrypted);
  return { salvo: true };
});

ipcMain.handle('desktop:chave-remover', async () => {
  const keyPath = getEncryptedKeyPath();
  if (fs.existsSync(keyPath)) fs.unlinkSync(keyPath);
  return { removido: true };
});

ipcMain.handle('desktop:chave-status', async () => ({
  criptografiaDisponivel: safeStorage.isEncryptionAvailable(),
  temChaveGemini: fs.existsSync(getEncryptedKeyPath()),
}));

// =========================================================================
// IPC: Configuração persistente de IA Local (ComfyUI + Python + roteamento)
// =========================================================================

const DEFAULT_LOCAL_CONFIG = {
  comfyUrl: 'http://127.0.0.1:8188',
  pythonUrl: 'http://127.0.0.1:8765',
  tileSize: 1024,
  provedoresPorOperacao: {
    detectarTexto: 'gemini',
    traduzir: 'gemini',
    apagarTexto: 'local',
    ampliar: 'local',
    colorir: 'local',
  },
  workflows: {
    ampliar: null,
    colorir: null,
  },
};

ipcMain.handle('desktop:local-config-obter', async () => {
  const stored = readJsonFile(getLocalAiConfigPath(), {});
  return {
    ...DEFAULT_LOCAL_CONFIG,
    ...stored,
    provedoresPorOperacao: {
      ...DEFAULT_LOCAL_CONFIG.provedoresPorOperacao,
      ...(stored.provedoresPorOperacao || {}),
    },
    workflows: {
      ...DEFAULT_LOCAL_CONFIG.workflows,
      ...(stored.workflows || {}),
    },
  };
});

ipcMain.handle('desktop:local-config-salvar', async (_event, nextConfig) => {
  if (!nextConfig || typeof nextConfig !== 'object') {
    throw new Error('Configuração local inválida.');
  }
  writeJsonFile(getLocalAiConfigPath(), nextConfig);
  return { salvo: true };
});

// =========================================================================
// IPC: ComfyUI (chamadas feitas pelo processo principal do Electron)
// =========================================================================

function extractComboValues(objectInfo, nodeName, inputName) {
  const node = objectInfo && objectInfo[nodeName];
  const raw = node && node.input && node.input.required && node.input.required[inputName];
  if (Array.isArray(raw) && Array.isArray(raw[0])) {
    return raw[0].filter((x) => typeof x === 'string');
  }
  return [];
}

ipcMain.handle('desktop:comfy-testar', async (_event, rawUrl) => {
  const baseUrl = validateServiceUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const statsRes = await fetch(`${baseUrl}/system_stats`, { signal: controller.signal });
    if (!statsRes.ok) {
      throw new Error(`ComfyUI respondeu com HTTP ${statsRes.status}.`);
    }
    const stats = await statsRes.json().catch(() => ({}));

    const infoRes = await fetch(`${baseUrl}/object_info`, { signal: controller.signal });
    const objectInfo = infoRes.ok ? await infoRes.json().catch(() => ({})) : {};

    const checkpoints = extractComboValues(objectInfo, 'CheckpointLoaderSimple', 'ckpt_name');
    const upscaleModels = extractComboValues(objectInfo, 'UpscaleModelLoader', 'model_name');
    const controlNets = extractComboValues(objectInfo, 'ControlNetLoader', 'control_net_name');

    const deviceInfo =
      stats && Array.isArray(stats.devices) && stats.devices[0]
        ? `${stats.devices[0].name || 'Dispositivo'} (${stats.devices[0].type || 'auto'})`
        : 'Dispositivo não informado';

    return {
      conectado: true,
      url: baseUrl,
      dispositivo: deviceInfo,
      modelos: {
        checkpoints,
        upscaleModels,
        controlNets,
      },
    };
  } catch (err) {
    const message =
      err && err.name === 'AbortError'
        ? `Tempo esgotado ao conectar em ${baseUrl}. Verifique se o ComfyUI está aberto.`
        : err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao ComfyUI.';
    return {
      conectado: false,
      url: baseUrl,
      erro: message,
      modelos: { checkpoints: [], upscaleModels: [], controlNets: [] },
    };
  } finally {
    clearTimeout(timeout);
  }
});

ipcMain.handle('desktop:comfy-cancelar', async (_event, rawUrl) => {
  activeComfyCancel = true;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  try {
    const baseUrl = validateServiceUrl(rawUrl);
    await fetch(`${baseUrl}/interrupt`, { method: 'POST' });
  } catch {
    // ignora falha ao interromper se serviço já caiu
  }
  return { cancelado: true };
});

ipcMain.handle('desktop:comfy-executar', async (_event, req) => {
  const baseUrl = validateServiceUrl(req && req.url);
  if (!req || !req.workflow || typeof req.workflow !== 'object') {
    throw new Error('Nenhum workflow ComfyUI em formato API configurado para esta operação.');
  }

  activeComfyCancel = false;
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;

  try {
    // 1. Envia a imagem/bloco para /upload/image do ComfyUI
    const cleanBase64 = String(req.imagemBase64 || '').replace(
      /^data:image\/[a-zA-Z+]+;base64,/,
      ''
    );
    const imgBuffer = Buffer.from(cleanBase64, 'base64');
    const filename = `rpgmap_${Date.now()}.png`;
    const form = new FormData();
    form.append('image', new Blob([imgBuffer], { type: req.mimeType || 'image/png' }), filename);
    form.append('overwrite', 'true');

    const uploadRes = await fetch(`${baseUrl}/upload/image`, {
      method: 'POST',
      body: form,
      signal,
    });
    if (!uploadRes.ok) {
      throw new Error(`Falha ao enviar imagem ao ComfyUI (HTTP ${uploadRes.status}).`);
    }
    const uploadData = await uploadRes.json();
    const uploadedName = uploadData.name || filename;

    // 2. Clona workflow e aplica mapeamento de campos de entrada
    const workflow = JSON.parse(JSON.stringify(req.workflow));
    const map = req.mapeamento || {};

    if (map.imagemEntrada && map.imagemEntrada.nodeId && map.imagemEntrada.field) {
      const node = workflow[map.imagemEntrada.nodeId];
      if (node && node.inputs) {
        node.inputs[map.imagemEntrada.field] = uploadedName;
      }
    }

    if (map.promptPositivo && map.promptPositivo.nodeId && map.promptPositivo.field && req.prompt) {
      const node = workflow[map.promptPositivo.nodeId];
      if (node && node.inputs) {
        node.inputs[map.promptPositivo.field] = req.prompt;
      }
    }

    if (map.modeloSelecionado && map.modeloSelecionado.nodeId && map.modeloSelecionado.field && req.modelo) {
      const node = workflow[map.modeloSelecionado.nodeId];
      if (node && node.inputs) {
        node.inputs[map.modeloSelecionado.field] = req.modelo;
      }
    }

    // 3. Enfileira execução em /prompt
    const promptRes = await fetch(`${baseUrl}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow }),
      signal,
    });
    if (!promptRes.ok) {
      const errTxt = await promptRes.text().catch(() => '');
      throw new Error(`ComfyUI recusou o workflow (HTTP ${promptRes.status}): ${errTxt.slice(0, 220)}`);
    }
    const promptData = await promptRes.json();
    const promptId = promptData.prompt_id;
    if (!promptId) {
      throw new Error('ComfyUI não retornou prompt_id.');
    }

    // 4. Polling de /history até concluir ou cancelar
    const maxAttempts = 300; // até ~5 minutos
    let outputImageMeta = null;

    for (let i = 0; i < maxAttempts; i++) {
      if (activeComfyCancel) {
        throw new Error('Operação cancelada pelo usuário.');
      }
      await new Promise((r) => setTimeout(r, 1000));

      const histRes = await fetch(`${baseUrl}/history/${encodeURIComponent(promptId)}`, { signal });
      if (!histRes.ok) continue;
      const hist = await histRes.json();
      const job = hist && hist[promptId];
      if (!job) continue;

      if (job.status && job.status.status_str === 'error') {
        throw new Error('O workflow retornou erro interno no ComfyUI.');
      }

      const outputs = job.outputs || {};
      const preferredNodeId = map.noSaida && map.noSaida.nodeId;
      const nodeOrder = preferredNodeId && outputs[preferredNodeId]
        ? [preferredNodeId, ...Object.keys(outputs)]
        : Object.keys(outputs);

      for (const nid of nodeOrder) {
        const out = outputs[nid];
        if (out && Array.isArray(out.images) && out.images.length > 0) {
          outputImageMeta = out.images[0];
          break;
        }
      }
      if (outputImageMeta) break;
    }

    if (!outputImageMeta) {
      throw new Error('Tempo esgotado aguardando imagem do ComfyUI.');
    }

    // 5. Baixa imagem resultante de /view
    const params = new URLSearchParams({
      filename: outputImageMeta.filename,
      subfolder: outputImageMeta.subfolder || '',
      type: outputImageMeta.type || 'output',
    });
    const viewRes = await fetch(`${baseUrl}/view?${params.toString()}`, { signal });
    if (!viewRes.ok) {
      throw new Error(`Falha ao baixar saída do ComfyUI (HTTP ${viewRes.status}).`);
    }
    const outBuffer = Buffer.from(await viewRes.arrayBuffer());
    return {
      imagemBase64: outBuffer.toString('base64'),
      mimeType: viewRes.headers.get('content-type') || 'image/png',
    };
  } catch (err) {
    if (activeComfyCancel || (err && err.name === 'AbortError')) {
      throw new Error('Operação cancelada pelo usuário.');
    }
    throw err;
  } finally {
    activeAbortController = null;
  }
});

// =========================================================================
// IPC: Serviço local opcional em Python (PaddleOCR + LaMa, sem depender de CUDA)
// =========================================================================

ipcMain.handle('desktop:python-testar', async (_event, rawUrl) => {
  const baseUrl = validateServiceUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
    if (!res.ok) return { conectado: false, url: baseUrl, erro: `HTTP ${res.status}` };
    const data = await res.json().catch(() => ({}));
    return {
      conectado: true,
      url: baseUrl,
      ocrDisponivel: Boolean(data.ocr),
      lamaDisponivel: Boolean(data.lama),
      dispositivo: data.device || 'cpu',
    };
  } catch {
    return {
      conectado: false,
      url: baseUrl,
      erro: 'Serviço Python opcional não está respondendo neste endereço.',
    };
  } finally {
    clearTimeout(timeout);
  }
});

ipcMain.handle('desktop:python-ocr', async (_event, rawUrl, imagemBase64, mimeType) => {
  const baseUrl = validateServiceUrl(rawUrl);
  const res = await fetch(`${baseUrl}/ocr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imagemBase64, mimeType: mimeType || 'image/jpeg' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || `Falha no serviço PaddleOCR (HTTP ${res.status}).`);
  }
  return data;
});

ipcMain.handle('desktop:python-inpaint', async (_event, rawUrl, imagemBase64, mascaraBase64) => {
  const baseUrl = validateServiceUrl(rawUrl);
  const res = await fetch(`${baseUrl}/inpaint`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imagemBase64, mascaraBase64 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || `Falha no serviço LaMa (HTTP ${res.status}).`);
  }
  return data;
});

// =========================================================================
// IPC: Projetos em disco (pasta escolhida pelo usuário)
// =========================================================================

ipcMain.handle('desktop:projetos-listar', async () => {
  const baseDir = getProjectsDir();
  ensureDir(baseDir);

  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const items = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !SAFE_ID_RE.test(entry.name)) continue;
    const folder = path.resolve(baseDir, entry.name);
    if (!folder.startsWith(baseDir + path.sep)) continue;

    const metaPath = path.join(folder, 'projeto.json');
    if (!fs.existsSync(metaPath)) continue;

    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      const thumbPath = path.join(folder, 'miniatura.jpg');
      let miniaturaBase64 = null;
      if (fs.existsSync(thumbPath)) {
        miniaturaBase64 = fs.readFileSync(thumbPath).toString('base64');
      }
      items.push({ ...meta, miniaturaBase64 });
    } catch {
      // ignora pasta corrompida
    }
  }

  items.sort((a, b) => (b.atualizadoEm || 0) - (a.atualizadoEm || 0));
  return items;
});

ipcMain.handle('desktop:projetos-obter', async (_event, id) => {
  const folder = resolveProjectFolder(id);
  const metaPath = path.join(folder, 'projeto.json');
  if (!fs.existsSync(metaPath)) return null;

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  const ext = mimeToExtension(meta.mimeType);
  const originalPath = path.join(folder, `original.${ext}`);
  if (!fs.existsSync(originalPath)) {
    throw new Error(`Imagem original ausente para o projeto "${meta.nome || id}".`);
  }

  const imagemBytes = fs.readFileSync(originalPath);
  const thumbPath = path.join(folder, 'miniatura.jpg');
  const miniaturaBytes = fs.existsSync(thumbPath) ? fs.readFileSync(thumbPath) : null;
  const colorPath = path.join(folder, 'colorizacao.png');
  const colorizacaoBytes = fs.existsSync(colorPath) ? fs.readFileSync(colorPath) : null;
  const enhancePath = path.join(folder, 'melhoria.png');
  const melhoriaBytes = fs.existsSync(enhancePath) ? fs.readFileSync(enhancePath) : null;
  const cleanBgPath = path.join(folder, 'fundoLimpo.png');
  const fundoLimpoBytes = fs.existsSync(cleanBgPath) ? fs.readFileSync(cleanBgPath) : null;

  return {
    ...meta,
    imagemBytes: new Uint8Array(imagemBytes),
    miniaturaBytes: miniaturaBytes ? new Uint8Array(miniaturaBytes) : null,
    colorizacaoBytes: colorizacaoBytes ? new Uint8Array(colorizacaoBytes) : null,
    melhoriaBytes: melhoriaBytes ? new Uint8Array(melhoriaBytes) : null,
    fundoLimpoBytes: fundoLimpoBytes ? new Uint8Array(fundoLimpoBytes) : null,
  };
});

ipcMain.handle('desktop:projetos-salvar', async (_event, payload) => {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Dados do projeto inválidos.');
  }
  const folder = resolveProjectFolder(payload.id);
  ensureDir(folder);

  const ext = mimeToExtension(payload.mimeType);
  if (payload.imagemBytes) {
    fs.writeFileSync(path.join(folder, `original.${ext}`), Buffer.from(payload.imagemBytes));
  }
  if (payload.miniaturaBytes) {
    fs.writeFileSync(path.join(folder, 'miniatura.jpg'), Buffer.from(payload.miniaturaBytes));
  }

  const colorPath = path.join(folder, 'colorizacao.png');
  if (payload.colorizacaoBytes) {
    fs.writeFileSync(colorPath, Buffer.from(payload.colorizacaoBytes));
  } else if (payload.colorizacao === null && fs.existsSync(colorPath)) {
    fs.unlinkSync(colorPath);
  }

  const enhancePath = path.join(folder, 'melhoria.png');
  if (payload.melhoriaBytes) {
    fs.writeFileSync(enhancePath, Buffer.from(payload.melhoriaBytes));
  } else if (payload.melhoria === null && fs.existsSync(enhancePath)) {
    fs.unlinkSync(enhancePath);
  }

  const cleanBgPath = path.join(folder, 'fundoLimpo.png');
  if (payload.fundoLimpoBytes) {
    fs.writeFileSync(cleanBgPath, Buffer.from(payload.fundoLimpoBytes));
  } else if (payload.fundoLimpoBytes === null && fs.existsSync(cleanBgPath)) {
    fs.unlinkSync(cleanBgPath);
  }

  let safeTraducao = undefined;
  if (payload.traducao && typeof payload.traducao === 'object') {
    safeTraducao = { ...payload.traducao };
    delete safeTraducao.fundoLimpoBlob;
  }

  const meta = {
    id: payload.id,
    nome: String(payload.nome || 'Mapa sem título').slice(0, 200),
    mimeType: payload.mimeType || 'image/png',
    largura: Number(payload.largura) || 0,
    altura: Number(payload.altura) || 0,
    tamanhoBytes: Number(payload.tamanhoBytes) || 0,
    ajustes: payload.ajustes,
    traducao: safeTraducao,
    grade: payload.grade || undefined,
    pois: payload.pois || undefined,
    nevoa: payload.nevoa || undefined,
    nevoaImpressao: payload.nevoaImpressao || undefined,
    colorizacao: payload.colorizacao || undefined,
    melhoria: payload.melhoria || undefined,
    criadoEm: Number(payload.criadoEm) || Date.now(),
    atualizadoEm: Number(payload.atualizadoEm) || Date.now(),
  };

  fs.writeFileSync(path.join(folder, 'projeto.json'), JSON.stringify(meta, null, 2), 'utf-8');
  return meta;
});

ipcMain.handle('desktop:projetos-renomear', async (_event, id, novoNome) => {
  const folder = resolveProjectFolder(id);
  const metaPath = path.join(folder, 'projeto.json');
  if (!fs.existsSync(metaPath)) {
    throw new Error('Projeto não encontrado na pasta local.');
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
  meta.nome = String(novoNome || meta.nome).trim().slice(0, 200) || meta.nome;
  meta.atualizadoEm = Date.now();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');
  return meta;
});

ipcMain.handle('desktop:projetos-excluir', async (_event, id) => {
  const folder = resolveProjectFolder(id);
  if (fs.existsSync(folder)) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return { excluido: true };
});

// =========================================================================
// IPC: Chamadas Gemini no processo principal (chave segura fora do renderer)
// =========================================================================

ipcMain.handle('desktop:gemini-testar', async (_event, modelo) => {
  try {
    const ai = await createGeminiClient();
    const model = (typeof modelo === 'string' && modelo.trim()) || DEFAULT_TEXT_MODEL;
    const interaction = await withRetry(
      () =>
        ai.interactions.create({
          model,
          input: 'Responda apenas com a palavra: OK',
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
      1
    );
    const reply = (interaction.output_text || '').trim().slice(0, 60);
    return {
      ok: true,
      modeloTestado: model,
      mensagem: `Chave válida! Modelo "${model}" respondeu corretamente${reply ? ` ("${reply}")` : ''}.`,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

ipcMain.handle('desktop:gemini-detectar', async (_event, body) => {
  try {
    const ai = await createGeminiClient();
    const model = (body && body.modelo && String(body.modelo).trim()) || DEFAULT_TEXT_MODEL;
    const { rules } = getMapTypeRules(body && body.tipoMapa);
    const mimeType =
      body.mimeType === 'image/png' || body.mimeType === 'image/webp'
        ? body.mimeType
        : 'image/jpeg';
    const cleanBase64 = String(body.imagemBase64 || '').replace(
      /^data:image\/[a-zA-Z+]+;base64,/,
      ''
    );

    const schema = {
      type: 'object',
      properties: {
        textos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              texto: { type: 'string' },
              categoria: { type: 'string', enum: LABEL_CATEGORY_KEYS },
              x: { type: 'number' },
              y: { type: 'number' },
              largura: { type: 'number' },
              altura: { type: 'number' },
              angulo: { type: 'number' },
              tamanho: { type: 'number' },
              cor: { type: 'string' },
              curvatura: { type: 'number' },
              maiusculas: { type: 'boolean' },
            },
            required: ['texto', 'categoria', 'x', 'y', 'largura', 'altura', 'angulo', 'tamanho', 'cor'],
          },
        },
      },
      required: ['textos'],
    };

    const systemInstruction =
      `Você é um especialista em OCR e análise cartográfica de mapas de RPG (tipo atual: ${rules.rotulo}). ` +
      'Identifique TODOS os textos, nomes de locais, legendas, títulos, direções cardeais (como "N") e números visíveis. ' +
      `Foco específico deste tipo de mapa: ${rules.ocrRules} ` +
      'Regras rigorosas: ' +
      '1) Retorne o texto EXATAMENTE como está escrito (não traduza nesta etapa). ' +
      '2) Agrupe palavras do mesmo rótulo em uma única caixa delimitadora; nunca agrupe rótulos distintos. ' +
      '3) Não invente palavras em cima de hachuras, montanhas ou ondas. ' +
      '4) Classifique cada rótulo com a categoria cartográfica mais adequada. ' +
      '5) Use coordenadas normalizadas de 0 a 1000 relativas a este recorte. ' +
      '6) Estime ângulo (graus), curvatura (-100 a 100) e cor hexadecimal real da tinta.';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: [
          { type: 'image', mime_type: mimeType, data: cleanBase64 },
          { type: 'text', text: 'Detecte todos os textos visíveis neste bloco de mapa.' },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"textos":[]}');
    return { textos: Array.isArray(parsed.textos) ? parsed.textos : [] };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

ipcMain.handle('desktop:gemini-traduzir', async (_event, body) => {
  try {
    const ai = await createGeminiClient();
    const model = (body && body.modelo && String(body.modelo).trim()) || DEFAULT_TEXT_MODEL;
    const { id: tipoMapa, rules } = getMapTypeRules(body && body.tipoMapa);
    const itens = Array.isArray(body.itens) ? body.itens : [];
    if (itens.length === 0) return { traducoes: [] };

    const glossario = Array.isArray(body.glossario) ? body.glossario : [];
    const glossaryRules =
      glossario.length > 0
        ? glossario
            .map((g) =>
              g.manterOriginal
                ? `- "${g.original}" -> MANTER ORIGINAL ("${g.original}")`
                : `- "${g.original}" -> "${g.traducao}"`
            )
            .join('\n')
        : 'Nenhum termo fixo.';

    const schema = {
      type: 'object',
      properties: {
        traducoes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              textoTraduzido: { type: 'string' },
            },
            required: ['id', 'textoTraduzido'],
          },
        },
      },
      required: ['traducoes'],
    };

    const systemInstruction =
      `Você é um tradutor profissional especializado em RPG de mesa e cartografia para português do Brasil (pt-BR). Tipo de mapa: ${rules.rotulo}. ` +
      'Regras: ' +
      '1) Aplique RIGOROSAMENTE o glossário fornecido abaixo. Quando um termo estiver marcado como MANTER ORIGINAL, preserve-o intacto. ' +
      `2) Regras específicas deste mapa: ${rules.translationRules} ` +
      '3) Números, códigos de sala/hexágono, coordenadas e siglas cardeais únicas (ex: "N") devem ser preservados exatamente. ' +
      '4) Se o mesmo texto original aparecer mais de uma vez, traduza de forma IDÊNTICA em todas as ocorrências. ' +
      '5) Respeite o estilo de maiúsculas/minúsculas do texto original. ' +
      '6) Mantenha as traduções concisas e sem explicações extras. ' +
      '7) Não altere os IDs fornecidos.\n\n' +
      `Glossário:\n${glossaryRules}`;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: `Traduza os seguintes rótulos de mapa do inglês para português do Brasil:\n${JSON.stringify({ tipoMapa, itens }, null, 2)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"traducoes":[]}');
    return { traducoes: Array.isArray(parsed.traducoes) ? parsed.traducoes : [] };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

ipcMain.handle('desktop:gemini-colorir', async (_event, body) => {
  try {
    const ai = await createGeminiClient();
    const model = (body && body.modelo && String(body.modelo).trim()) || DEFAULT_IMAGE_MODEL;
    const styleKey = body.estilo && STYLE_PROMPTS[body.estilo] ? body.estilo : 'pergaminho';
    const { rules } = getMapTypeRules(body && body.tipoMapa);
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = String(body.imagemBase64 || '').replace(
      /^data:image\/[a-zA-Z+]+;base64,/,
      ''
    );

    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';
    const responseFormat = { type: 'image', aspect_ratio: aspectRatio };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const prompt =
      `${STYLE_PROMPTS[styleKey]} ` +
      `MAP TYPE PRESERVATION (${rules.rotulo}): ${rules.preservationRules} ` +
      SHARED_PROMPTS.commonPreservationTail;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [
          { type: 'image', mime_type: body.mimeType || 'image/jpeg', data: cleanBase64 },
          { type: 'text', text: prompt },
        ],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img || !img.data) {
      throw new Error('O modelo não retornou uma imagem colorida.');
    }
    return {
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

ipcMain.handle('desktop:gemini-melhorar', async (_event, body) => {
  try {
    const ai = await createGeminiClient();
    const model = (body && body.modelo && String(body.modelo).trim()) || DEFAULT_IMAGE_MODEL;
    const { rules } = getMapTypeRules(body && body.tipoMapa);
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = String(body.imagemBase64 || '').replace(
      /^data:image\/[a-zA-Z+]+;base64,/,
      ''
    );

    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';
    const responseFormat = { type: 'image', aspect_ratio: aspectRatio };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const prompt =
      'Restore and subtly clean this scanned tabletop RPG map: reduce scan grain and compression artifacts, crisp up existing fine ink linework, and even out minor smudges on the paper while keeping existing colors intact. ' +
      `MAP TYPE PRESERVATION (${rules.rotulo}): ${rules.preservationRules} ` +
      SHARED_PROMPTS.commonPreservationTail;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [
          { type: 'image', mime_type: body.mimeType || 'image/jpeg', data: cleanBase64 },
          { type: 'text', text: prompt },
        ],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img || !img.data) {
      throw new Error('O modelo não retornou uma imagem melhorada.');
    }
    return {
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

ipcMain.handle('desktop:gemini-criar-mapa', async (_event, body) => {
  try {
    const ai = await createGeminiClient();
    const descricao = body && typeof body.descricao === 'string' ? body.descricao.trim() : '';
    if (!descricao) {
      throw new Error('Descreva o mapa que você deseja criar.');
    }

    const styleKey = body.estilo && STYLE_PROMPTS[body.estilo] ? body.estilo : 'pergaminho';
    const { rules } = getMapTypeRules(body && body.tipoMapa);
    const model = (body && body.modelo && String(body.modelo).trim()) || DEFAULT_IMAGE_MODEL;
    const allowedAr = new Set(SUPPORTED_ASPECT_RATIOS.map((a) => a.label));
    const aspectRatio =
      body.aspectRatio && allowedAr.has(body.aspectRatio) ? body.aspectRatio : '16:9';
    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';

    const responseFormat = { type: 'image', aspect_ratio: aspectRatio };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const prompt =
      `Create a top-down tabletop RPG map of type: ${rules.rotulo} (${rules.descricao}). ` +
      `Style guidance: ${STYLE_PROMPTS[styleKey].replace(/^Colorize strictly/i, 'Illustrate strictly')} ` +
      `Map contents requested by user: ${descricao} ` +
      SHARED_PROMPTS.blankMapCreationTail;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [{ type: 'text', text: prompt }],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img || !img.data) {
      throw new Error('O modelo não retornou nenhuma imagem ao criar o mapa.');
    }
    return {
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
});

// =========================================================================
// Janela Principal (endurecida: contextIsolation, sandbox, sem nodeIntegration)
// =========================================================================

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'Restaurador de Mapas de RPG',
    backgroundColor: '#0E1116',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const isLocalFile = targetUrl.startsWith('file://');
    const isDevServer =
      process.env.ELECTRON_DEV === 'true' && targetUrl.startsWith('http://localhost:3000');
    if (!isLocalFile && !isDevServer) {
      event.preventDefault();
    }
  });

  if (process.env.ELECTRON_DEV === 'true') {
    win.loadURL('http://localhost:3000');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
