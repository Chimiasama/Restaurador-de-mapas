"""
Serviço local opcional para o Restaurador de Mapas de RPG (Desktop).
Fornece:
  - /health   : verifica disponibilidade de PaddleOCR e LaMa
  - /ocr      : detecção de texto com PaddleOCR (sem depender de CUDA)
  - /inpaint  : apagamento de texto com LaMa (sem depender de CUDA)

Projetado para PCs com placa AMD (Windows DirectML / CPU / ONNX) ou Linux ROCm.
Nenhuma chamada sai do seu computador.
"""

from __future__ import annotations

import base64
import io
import math
import os
from typing import List, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image
import numpy as np

app = FastAPI(title="Serviço Local de OCR e LaMa (AMD / CPU)", version="1.0.0")

# Nunca força CUDA; padrão seguro em CPU para máxima compatibilidade com AMD no Windows.
DEVICE = os.environ.get("RPG_LOCAL_DEVICE", "cpu").lower()

_ocr_engine = None
_ocr_error: Optional[str] = None
_lama_model = None
_lama_error: Optional[str] = None


def load_ocr():
    global _ocr_engine, _ocr_error
    if _ocr_engine is not None or _ocr_error is not None:
        return _ocr_engine
    try:
        from paddleocr import PaddleOCR

        # use_gpu=False evita dependência de CUDA no Windows com AMD
        _ocr_engine = PaddleOCR(
            use_angle_cls=True,
            lang="en",
            use_gpu=False,
            show_log=False,
        )
        return _ocr_engine
    except Exception as exc:  # pragma: no cover
        _ocr_error = str(exc)
        return None


def load_lama():
    global _lama_model, _lama_error
    if _lama_model is not None or _lama_error is not None:
        return _lama_model
    try:
        from simple_lama_inpainting import SimpleLama

        # Usa CPU por padrão (compatível com AMD sem CUDA).
        _lama_model = SimpleLama(device=DEVICE if DEVICE != "cuda" else "cpu")
        return _lama_model
    except Exception as exc:  # pragma: no cover
        _lama_error = str(exc)
        return None


def decode_base64_image(data: str) -> Image.Image:
    clean = data.split(",", 1)[1] if "," in data else data
    raw = base64.b64decode(clean)
    return Image.open(io.BytesIO(raw)).convert("RGB")


def estimate_ink_color(rgb_arr: np.ndarray, x1: int, y1: int, x2: int, y2: int) -> str:
    crop = rgb_arr[max(0, y1):max(1, y2), max(0, x1):max(1, x2)]
    if crop.size == 0:
        return "#1c1712"
    pixels = crop.reshape(-1, 3)
    lum = 0.299 * pixels[:, 0] + 0.587 * pixels[:, 1] + 0.114 * pixels[:, 2]
    # Amostra os 15% pixels mais escuros (tinta do rótulo)
    cutoff = np.percentile(lum, 15)
    dark = pixels[lum <= cutoff]
    if dark.size == 0:
        return "#1c1712"
    mean = np.median(dark, axis=0).astype(int)
    return f"#{mean[0]:02x}{mean[1]:02x}{mean[2]:02x}"


class OcrRequest(BaseModel):
    imagemBase64: str
    mimeType: Optional[str] = "image/jpeg"


class InpaintRequest(BaseModel):
    imagemBase64: str
    mascaraBase64: str


@app.get("/health")
def health():
    ocr_ready = load_ocr() is not None
    lama_ready = load_lama() is not None
    return {
        "status": "ok",
        "device": DEVICE,
        "ocr": ocr_ready,
        "ocrError": _ocr_error,
        "lama": lama_ready,
        "lamaError": _lama_error,
    }


@app.post("/ocr")
def ocr(req: OcrRequest):
    engine = load_ocr()
    if engine is None:
        raise HTTPException(
            status_code=503,
            detail=f"PaddleOCR não disponível: {_ocr_error or 'instale paddleocr e paddlepaddle'}",
        )

    img = decode_base64_image(req.imagemBase64)
    w, h = img.size
    arr = np.array(img)

    result = engine.ocr(arr, cls=True)
    textos: List[dict] = []

    if result and len(result) > 0 and result[0]:
        for line in result[0]:
            box, info = line[0], line[1]
            text = str(info[0]).strip()
            if not text:
                continue
            xs = [float(p[0]) for p in box]
            ys = [float(p[1]) for p in box]
            min_x, max_x = min(xs), max(xs)
            min_y, max_y = min(ys), max(ys)

            dx = float(box[1][0]) - float(box[0][0])
            dy = float(box[1][1]) - float(box[0][1])
            angle = math.degrees(math.atan2(dy, dx))

            nx = max(0.0, min(1000.0, (min_x / w) * 1000.0))
            ny = max(0.0, min(1000.0, (min_y / h) * 1000.0))
            nw = max(4.0, min(1000.0 - nx, ((max_x - min_x) / w) * 1000.0))
            nh = max(4.0, min(1000.0 - ny, ((max_y - min_y) / h) * 1000.0))
            cor = estimate_ink_color(arr, int(min_x), int(min_y), int(max_x), int(max_y))

            textos.append(
                {
                    "texto": text,
                    "x": round(nx, 2),
                    "y": round(ny, 2),
                    "largura": round(nw, 2),
                    "altura": round(nh, 2),
                    "angulo": round(angle, 1),
                    "tamanho": round(nh * 0.78, 1),
                    "cor": cor,
                    "curvatura": 0,
                    "maiusculas": text.isupper(),
                }
            )

    return {"textos": textos}


@app.post("/inpaint")
def inpaint(req: InpaintRequest):
    model = load_lama()
    if model is None:
        raise HTTPException(
            status_code=503,
            detail=f"LaMa não disponível: {_lama_error or 'instale simple-lama-inpainting'}",
        )

    img = decode_base64_image(req.imagemBase64)
    mask_clean = req.mascaraBase64.split(",", 1)[1] if "," in req.mascaraBase64 else req.mascaraBase64
    mask = Image.open(io.BytesIO(base64.b64decode(mask_clean))).convert("L")
    if mask.size != img.size:
        mask = mask.resize(img.size)

    output = model(img, mask)
    buf = io.BytesIO()
    output.save(buf, format="PNG")
    out_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return {"imagemBase64": out_b64, "mimeType": "image/png"}
