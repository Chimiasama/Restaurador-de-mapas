# Guia passo a passo: Gerar o instalador para Windows (.exe)

Este projeto já está preparado com Electron (`electron/main.cjs`, `electron/preload.cjs` com `contextIsolation: true`) e configuração NSIS em `electron-builder.yml`.

## 1. Pré-requisitos no seu PC Windows

- **Node.js 20 LTS ou 22 LTS** instalado (https://nodejs.org)
- **Git** (opcional, ou apenas o `.zip` do projeto baixado/exportado)

## 2. Abrir a pasta do projeto no terminal (PowerShell)

```powershell
cd "C:\caminho\para\restaurador-de-mapas-de-rpg"
```

## 3. Instalar dependências do app e do Electron

```powershell
npm install
npm install --save-dev electron electron-builder
```

## 4. Adicionar os scripts de desktop no `package.json`

Dentro de `"scripts"` no seu `package.json`, acrescente:

```json
"electron:dev": "ELECTRON_DEV=true electron electron/main.cjs",
"electron:build-web": "cross-env ELECTRON_BUILD=true vite build",
"electron:dist": "cross-env ELECTRON_BUILD=true vite build && electron-builder --win nsis"
```

No Windows PowerShell, se preferir não instalar `cross-env`:

```powershell
$env:ELECTRON_BUILD="true"; npx vite build; npx electron-builder --win nsis
```

## 5. Onde o instalador é gerado

Após o comando terminar, abra a pasta `release/`:

- `release\Restaurador-de-Mapas-de-RPG-Setup-0.0.0.exe`

Basta executar o `.exe` para instalar com atalho na Área de Trabalho e no Menu Iniciar (em português do Brasil).

## 6. Segurança e funcionamento no Desktop

- **Projetos em pasta escolhida por você**: em **Configurações > Pasta de projetos (Desktop)**, escolha qualquer pasta do Windows. Cada projeto fica salvo em `<sua-pasta>\<id>\` com `projeto.json`, `original.<ext>` e `miniatura.jpg`.
- **Chave do Gemini criptografada**: em **Configurações > Chave do Gemini (safeStorage)**, a chave é criptografada pelo sistema operacional (**DPAPI do Windows**) via `safeStorage` do Electron e nunca retorna em texto puro para a interface.
- **Provedor Local (AMD / sem CUDA)**: em **Configurações > Provedor Local**, configure a URL do seu **ComfyUI** (ex.: `http://127.0.0.1:8188` rodando com `--directml`) e, opcionalmente, o serviço Python em `local-ai-service/` (`http://127.0.0.1:8765`).
