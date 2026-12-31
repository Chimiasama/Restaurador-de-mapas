# Serviço Local Opcional (PaddleOCR + LaMa) — Compatível com AMD (sem CUDA)

Este serviço é totalmente opcional e roda apenas no seu computador. Ele não depende de CUDA.

## Instalação no Windows (Python 3.10 ou 3.11)

```powershell
cd local-ai-service
python -m venv .venv
.venv\Scripts\activate
pip install --upgrade pip
pip install -r requirements.txt
```

## Como iniciar

```powershell
uvicorn app:app --host 127.0.0.1 --port 8765
```

Depois, no aplicativo **Restaurador de Mapas de RPG (Desktop)**:
1. Abra **Configurações > Provedor Local**.
2. Confirme o endereço do serviço Python: `http://127.0.0.1:8765`.
3. Clique em **Testar serviço Python**.

## ComfyUI com placa AMD no Windows

Para ampliar e colorir localmente sem depender de CUDA:
- Use **ComfyUI** com **DirectML** (`torch-directml`) ou **ROCm** (Linux/WSL) ou **ZLUDA**.
- Inicie o ComfyUI com:
  ```powershell
  python main.py --directml --listen 127.0.0.1 --port 8188
  ```
- Ative **Dev mode** no ComfyUI e use **Save (API Format)** para exportar seus workflows de **Ampliar** (ex.: `RealESRGAN_x4plus_anime_6B.pth`) e **Colorir** (ex.: SDXL + ControlNet de linhas) e importá-los em **Configurações > Workflows ComfyUI**.
- Em **Tamanho do bloco (VRAM)**, use `768` ou `1024` se sua placa AMD tiver 8 GB–12 GB de VRAM.
