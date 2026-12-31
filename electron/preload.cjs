'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Ponte segura entre o processo de renderização (React) e o processo principal (Electron).
 * Mantém contextIsolation ativado, nodeIntegration desativado e nunca expõe ipcRenderer puro.
 */
contextBridge.exposeInMainWorld('desktopApi', {
  versao: '1.0.0',
  plataforma: process.platform,

  obterConfig: () => ipcRenderer.invoke('desktop:config-obter'),
  escolherPastaProjetos: () => ipcRenderer.invoke('desktop:pasta-escolher'),
  abrirPastaProjetos: () => ipcRenderer.invoke('desktop:pasta-abrir'),

  chaveGemini: {
    salvar: (apiKey) => ipcRenderer.invoke('desktop:chave-salvar', apiKey),
    remover: () => ipcRenderer.invoke('desktop:chave-remover'),
    obterStatus: () => ipcRenderer.invoke('desktop:chave-status'),
  },

  localConfig: {
    obter: () => ipcRenderer.invoke('desktop:local-config-obter'),
    salvar: (cfg) => ipcRenderer.invoke('desktop:local-config-salvar', cfg),
  },

  comfy: {
    testarConexao: (url) => ipcRenderer.invoke('desktop:comfy-testar', url),
    executarWorkflow: (req) => ipcRenderer.invoke('desktop:comfy-executar', req),
    cancelar: (url) => ipcRenderer.invoke('desktop:comfy-cancelar', url),
  },

  pythonLocal: {
    testarConexao: (url) => ipcRenderer.invoke('desktop:python-testar', url),
    detectarOcr: (url, imagemBase64, mimeType) =>
      ipcRenderer.invoke('desktop:python-ocr', url, imagemBase64, mimeType),
    apagarLaMa: (url, imagemBase64, mascaraBase64) =>
      ipcRenderer.invoke('desktop:python-inpaint', url, imagemBase64, mascaraBase64),
  },

  projetos: {
    listar: () => ipcRenderer.invoke('desktop:projetos-listar'),
    obter: (id) => ipcRenderer.invoke('desktop:projetos-obter', id),
    salvar: (payload) => ipcRenderer.invoke('desktop:projetos-salvar', payload),
    renomear: (id, novoNome) => ipcRenderer.invoke('desktop:projetos-renomear', id, novoNome),
    excluir: (id) => ipcRenderer.invoke('desktop:projetos-excluir', id),
  },

  gemini: {
    testarChave: (modelo) => ipcRenderer.invoke('desktop:gemini-testar', modelo),
    detectarTexto: (body) => ipcRenderer.invoke('desktop:gemini-detectar', body),
    traduzir: (body) => ipcRenderer.invoke('desktop:gemini-traduzir', body),
    colorir: (body) => ipcRenderer.invoke('desktop:gemini-colorir', body),
    melhorar: (body) => ipcRenderer.invoke('desktop:gemini-melhorar', body),
    criarMapa: (body) => ipcRenderer.invoke('desktop:gemini-criar-mapa', body),
  },
});
