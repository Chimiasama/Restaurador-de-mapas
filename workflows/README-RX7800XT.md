# Kit ComfyUI — AMD Radeon RX 7800 XT (16 GB VRAM)

Estes workflows em formato **API JSON** estão prontos para importar em **Configurações → Workflows do ComfyUI** no aplicativo Desktop (Windows).

## 1. Recomendação de execução para RX 7800 XT no Windows

- **DirectML (mais simples):** `python main.py --directml --listen 127.0.0.1 --port 8188`
- **ZLUDA / ROCm (mais rápido):** se já usa ZLUDA ou ROCm (WSL/Linux), pode manter o comando padrão e usar blocos de `1280` ou `1536 px` com folga nos 16 GB de VRAM.
- No app **Restaurador de Mapas de RPG**, em **Tamanho dos blocos (VRAM)**:
  - Para **Upscale 4x** (`4x-UltraSharp` / `RealESRGAN`): use `1024 px` (cada bloco vira `4096 px` e o app une tudo com *feathering* suave, sem costuras!).
  - Para **Colorização SDXL + ControlNet**: use `1024 px`.

## 2. Workflows incluídos

### `upscale-4x-fiel.json` (RECOMENDADO para impressão em tecido)
- **Tipo:** determinístico (zero difusão criativa — **nunca troca montanha por lago**).
- **Modelo necessário** (pasta `ComfyUI/models/upscale_models/`):
  - `4x-UltraSharp.pth` (excelente equilíbrio para mapas pintados e linhas) **ou**
  - `RealESRGAN_x4plus_anime_6B.pth` (ótimo para mapas em linha/nanquim P&B)
- No app, mapeie:
  - Entrada: `#1 — LoadImage` (`image`)
  - Modelo: `#2 — UpscaleModelLoader` (`model_name`)
  - Saída: `#4 — SaveImage`

### `colorir-controlnet-fiel.json` (colorização offline)
- **Modelos necessários:**
  - Checkpoint SDXL (`ComfyUI/models/checkpoints/`): ex. `sd_xl_base_1.0.safetensors`
  - ControlNet (`ComfyUI/models/controlnet/`): ex. `controlnet-canny-sdxl-1.0.safetensors`
- No app, o resultado colorido é sempre mesclado em **modo `color`** por cima dos traços originais/upscalados (100% fiel à geografia).

> Dica: use o preset **Tecido** na janela **Exportar** para conferir o DPI efetivo no tamanho físico em cm (ideal ≥ 200 DPI) e baixar o **PNG sem perdas** ou **PDF em escala real**.
