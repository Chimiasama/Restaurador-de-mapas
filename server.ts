import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_MODEL = 'gemini-helium';
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';

interface MapTypeRules {
  rotulo: string;
  descricao: string;
  ocrRules: string;
  translationRules: string;
  preservationRules: string;
}

interface SharedMapPrompts {
  defaultMapType: string;
  mapTypes: Record<string, MapTypeRules>;
  labelCategories: Record<string, { rotulo: string }>;
  stylePrompts: Record<string, string>;
  commonPreservationTail: string;
  blankMapCreationTail: string;
}

const SHARED_PROMPTS: SharedMapPrompts = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'shared', 'mapPrompts.json'), 'utf-8')
);

const LABEL_CATEGORY_KEYS = Object.keys(SHARED_PROMPTS.labelCategories);
const VALID_IMAGE_SIZES = new Set(['1K', '2K', '4K']);

function getMapTypeRules(tipoMapa?: string): { id: string; rules: MapTypeRules } {
  const key =
    tipoMapa && tipoMapa in SHARED_PROMPTS.mapTypes
      ? tipoMapa
      : SHARED_PROMPTS.defaultMapType;
  return { id: key, rules: SHARED_PROMPTS.mapTypes[key] };
}

function modelSupportsImageSize(modelId: string): boolean {
  const m = (modelId || '').trim().toLowerCase();
  if (!m || m.includes('flash-lite-image')) return false;
  return (
    m.includes('nano-banana-3') ||
    m.includes('nano-banana-2.1') ||
    m.includes('3-pro-image')
  );
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Chave da API do Gemini não configurada no servidor. Configure GEMINI_API_KEY no arquivo .env local ou em Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'restaurador-mapas-rpg-web' } },
  });
}

function getUpstreamErrorInfo(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : 'Erro desconhecido ao comunicar com o Gemini.';

  if (rawMessage.includes('GEMINI_API_KEY') || rawMessage.includes('Secrets')) {
    return { status: 503, message: rawMessage };
  }
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('401') ||
    rawMessage.includes('403')
  ) {
    return {
      status: 403,
      message:
        'A chave da API do Gemini foi recusada. Verifique se ela está correta e ativa em aistudio.google.com/apikey.',
    };
  }
  if (
    rawMessage.toLowerCase().includes('billing') ||
    rawMessage.toLowerCase().includes('payment')
  ) {
    return {
      status: 402,
      message:
        'Este modelo exige faturamento (billing) ativo na sua conta do Google AI Studio. Ative em aistudio.google.com/apikey ou use o provedor local (ComfyUI).',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message:
        'Limite de requisições ou cota do Gemini atingido temporariamente (429). Aguarde alguns instantes e tente novamente.',
    };
  }
  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return {
      status: 404,
      message:
        'Modelo Gemini não encontrado. Confira o identificador do modelo nas Configurações.',
    };
  }

  return { status: 500, message: rawMessage };
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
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

const app = express();
app.use(express.json({ limit: '40mb' }));

// Status de configuração no servidor (não expõe nenhum segredo)
app.get('/api/gemini/status', (_req: Request, res: Response) => {
  res.json({
    configurado: Boolean(process.env.GEMINI_API_KEY),
    modeloPadrao: DEFAULT_MODEL,
    modeloImagemPadrao: DEFAULT_IMAGE_MODEL,
  });
});

// 0. Testar chave da API do Gemini com chamada mínima
app.post('/api/gemini/testar-chave', async (req: Request, res: Response) => {
  try {
    const model =
      typeof req.body?.modelo === 'string' && req.body.modelo.trim()
        ? req.body.modelo.trim()
        : DEFAULT_MODEL;
    const ai = getGeminiClient();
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
    res.json({
      ok: true,
      modeloTestado: model,
      mensagem: `Chave válida! Modelo "${model}" respondeu corretamente${reply ? ` ("${reply}")` : ''}.`,
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ ok: false, error: info.message });
  }
});

interface DetectTileRequestBody {
  imagemBase64?: string;
  mimeType?: string;
  modelo?: string;
  tipoMapa?: string;
  larguraTile?: number;
  alturaTile?: number;
}

// 1. Detectar textos de um bloco (tile) do mapa em JSON estruturado com categoria cartográfica
app.post('/api/gemini/detectar-texto', async (req: Request, res: Response) => {
  try {
    const body = req.body as DetectTileRequestBody;
    if (!body?.imagemBase64 || typeof body.imagemBase64 !== 'string') {
      res.status(400).json({ error: 'Imagem do bloco ausente ou inválida.' });
      return;
    }

    const mimeType =
      body.mimeType === 'image/png' || body.mimeType === 'image/webp'
        ? body.mimeType
        : 'image/jpeg';
    const model = body.modelo?.trim() || DEFAULT_MODEL;
    const { id: tipoMapa, rules } = getMapTypeRules(body.tipoMapa);
    const cleanBase64 = body.imagemBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const ai = getGeminiClient();

    const schema = {
      type: 'object',
      properties: {
        textos: {
          type: 'array',
          description: 'Todos os textos, rótulos, títulos e números legíveis na imagem.',
          items: {
            type: 'object',
            properties: {
              texto: {
                type: 'string',
                description:
                  'Texto exato exatamente como aparece escrito no mapa. Mantenha rótulos multi-linha juntos quando formarem um único nome de local (ex: "SEA OF SORROWS").',
              },
              categoria: {
                type: 'string',
                enum: LABEL_CATEGORY_KEYS,
                description: 'Categoria cartográfica provável deste rótulo.',
              },
              x: {
                type: 'number',
                description:
                  'Coordenada X do canto esquerdo da caixa delimitadora, normalizada entre 0 e 1000.',
              },
              y: {
                type: 'number',
                description:
                  'Coordenada Y do canto superior da caixa delimitadora, normalizada entre 0 e 1000.',
              },
              largura: {
                type: 'number',
                description:
                  'Largura da caixa delimitadora, normalizada entre 0 e 1000.',
              },
              altura: {
                type: 'number',
                description:
                  'Altura da caixa delimitadora, normalizada entre 0 e 1000.',
              },
              angulo: {
                type: 'number',
                description:
                  'Ângulo de inclinação em graus (-180 a 180). 0 para horizontal, positivo para sentido horário.',
              },
              tamanho: {
                type: 'number',
                description:
                  'Altura estimada das letras maiúsculas em pixels relativos à escala vertical 0..1000.',
              },
              cor: {
                type: 'string',
                description:
                  'Cor predominante da tinta do texto em formato hexadecimal (ex: "#1a1410").',
              },
              curvatura: {
                type: 'number',
                description:
                  'Estimativa de curvatura do texto de -100 (arco para baixo) a 100 (arco para cima). 0 se reto.',
              },
              maiusculas: {
                type: 'boolean',
                description: 'Verdadeiro se o texto estiver todo em letras maiúsculas.',
              },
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
      '2) Agrupe palavras que pertençam claramente ao mesmo rótulo/título em uma única caixa delimitadora precisa; nunca agrupe rótulos de lugares distintos. ' +
      '3) Não invente palavras inexistentes em cima de hachuras, montanhas ou ondas; reporte apenas letras e números reais desenhados no mapa. ' +
      '4) Classifique cada rótulo com a categoria cartográfica mais adequada. ' +
      '5) Use coordenadas normalizadas de 0 a 1000 relativas à largura e altura deste recorte. ' +
      '6) Estime com cuidado ângulo (em graus, positivo no sentido horário), curvatura (-100 a 100) e cor hexadecimal real da tinta.';

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Detecte todos os textos visíveis neste bloco de mapa de RPG e retorne no formato JSON solicitado.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      })
    );

    const rawText = interaction.output_text?.trim() || '{"textos":[]}';
    let parsed: { textos?: unknown[] };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({
        error: 'O modelo retornou um JSON inválido durante a detecção de textos.',
      });
      return;
    }

    const textos = Array.isArray(parsed.textos) ? parsed.textos : [];
    res.json({ textos, modeloUsado: model, tipoMapa });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

interface GlossaryEntryPayload {
  original: string;
  traducao: string;
  manterOriginal?: boolean;
}

interface TranslateRequestBody {
  itens?: Array<{ id: string; texto: string; categoria?: string }>;
  glossario?: GlossaryEntryPayload[];
  tipoMapa?: string;
  modelo?: string;
}

// 2. Traduzir textos detectados para português do Brasil respeitando o glossário e tipo de mapa
app.post('/api/gemini/traduzir', async (req: Request, res: Response) => {
  try {
    const body = req.body as TranslateRequestBody;
    const itens = Array.isArray(body?.itens) ? body.itens : [];
    if (itens.length === 0) {
      res.json({ traducoes: [] });
      return;
    }

    const glossario = Array.isArray(body?.glossario) ? body.glossario : [];
    const model = body.modelo?.trim() || DEFAULT_MODEL;
    const { id: tipoMapa, rules } = getMapTypeRules(body.tipoMapa);
    const ai = getGeminiClient();

    const schema = {
      type: 'object',
      properties: {
        traducoes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              textoTraduzido: {
                type: 'string',
                description:
                  'Tradução natural para português do Brasil respeitando o glossário, a categoria geográfica e mantendo caixa semelhante à original.',
              },
            },
            required: ['id', 'textoTraduzido'],
          },
        },
      },
      required: ['traducoes'],
    };

    const glossaryRules =
      glossario.length > 0
        ? glossario
            .map((g) =>
              g.manterOriginal
                ? `- "${g.original}" -> MANTER ORIGINAL ("${g.original}")`
                : `- "${g.original}" -> "${g.traducao}"`
            )
            .join('\n')
        : 'Nenhum termo fixo informado.';

    const systemInstruction =
      `Você é um tradutor profissional especializado em RPG de mesa e cartografia histórica/fantástica para português do Brasil (pt-BR). Tipo de mapa: ${rules.rotulo}. ` +
      'Regras: ' +
      '1) Aplique RIGOROSAMENTE o glossário fornecido abaixo. Quando um termo estiver marcado como MANTER ORIGINAL, preserve-o intacto. ' +
      `2) Regras específicas deste mapa: ${rules.translationRules} ` +
      '3) Números, códigos de sala/hexágono, coordenadas e siglas cardeais únicas (ex: "N" para Norte — mantenha "N") devem ser preservados exatamente. ' +
      '4) Se o mesmo texto original aparecer mais de uma vez na lista, traduza de forma IDÊNTICA em todas as ocorrências. ' +
      '5) Respeite o estilo de maiúsculas/minúsculas do texto original (ex: se está tudo em MAIÚSCULAS, traduza em MAIÚSCULAS). ' +
      '6) Mantenha as traduções concisas e sem explicações extras para caberem no espaço visual do mapa. ' +
      '7) Não altere os IDs fornecidos.\n\n' +
      `Glossário:\n${glossaryRules}`;

    const promptPayload = JSON.stringify({ tipoMapa, itens }, null, 2);

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: `Traduza os seguintes rótulos de mapa do inglês para português do Brasil (considere a categoria de cada rótulo):\n${promptPayload}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      })
    );

    const rawText = interaction.output_text?.trim() || '{"traducoes":[]}';
    let parsed: { traducoes?: unknown[] };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({
        error: 'O modelo retornou um JSON inválido durante a tradução.',
      });
      return;
    }

    const traducoes = Array.isArray(parsed.traducoes) ? parsed.traducoes : [];
    res.json({ traducoes, modeloUsado: model, tipoMapa });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

const SUPPORTED_ASPECT_RATIOS: Array<{ label: string; value: number }> = [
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

function closestAspectRatio(width: number, height: number): string {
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

interface ColorizeRequestBody {
  imagemBase64?: string;
  mimeType?: string;
  estilo?: string;
  tipoMapa?: string;
  imageSize?: string;
  largura?: number;
  altura?: number;
  modelo?: string;
}

// 3. Colorir mapa sem alterar desenho/geometria (preservando costas, rios, montanhas, paredes e símbolos)
app.post('/api/gemini/colorir', async (req: Request, res: Response) => {
  try {
    const body = req.body as ColorizeRequestBody;
    if (!body?.imagemBase64 || typeof body.imagemBase64 !== 'string') {
      res.status(400).json({ error: 'Imagem do mapa ausente ou inválida.' });
      return;
    }

    const mimeType =
      body.mimeType === 'image/png' || body.mimeType === 'image/webp'
        ? body.mimeType
        : 'image/jpeg';
    const styleKey =
      body.estilo && body.estilo in SHARED_PROMPTS.stylePrompts
        ? body.estilo
        : 'pergaminho';
    const { rules } = getMapTypeRules(body.tipoMapa);
    const model = body.modelo?.trim() || DEFAULT_IMAGE_MODEL;
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = body.imagemBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';
    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: aspectRatio,
    };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const ai = getGeminiClient();
    const prompt =
      `${SHARED_PROMPTS.stylePrompts[styleKey]} ` +
      `MAP TYPE PRESERVATION (${rules.rotulo}): ${rules.preservationRules} ` +
      SHARED_PROMPTS.commonPreservationTail;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: 'O modelo não retornou nenhuma imagem colorida. Tente novamente ou verifique o modelo configurado.',
      });
      return;
    }

    res.json({
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
      modeloUsado: model,
      aspectRatioUsado: aspectRatio,
      imageSizeUsado: modelSupportsImageSize(model) ? requestedSize : '1K',
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

interface EnhanceRequestBody {
  imagemBase64?: string;
  mimeType?: string;
  tipoMapa?: string;
  imageSize?: string;
  largura?: number;
  altura?: number;
  modelo?: string;
}

// 4. Melhorar com IA (opcional, sempre comparado ao original)
app.post('/api/gemini/melhorar', async (req: Request, res: Response) => {
  try {
    const body = req.body as EnhanceRequestBody;
    if (!body?.imagemBase64 || typeof body.imagemBase64 !== 'string') {
      res.status(400).json({ error: 'Imagem do mapa ausente ou inválida.' });
      return;
    }

    const mimeType =
      body.mimeType === 'image/png' || body.mimeType === 'image/webp'
        ? body.mimeType
        : 'image/jpeg';
    const { rules } = getMapTypeRules(body.tipoMapa);
    const model = body.modelo?.trim() || DEFAULT_IMAGE_MODEL;
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = body.imagemBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';
    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: aspectRatio,
    };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const ai = getGeminiClient();
    const prompt =
      'Restore and subtly clean this scanned tabletop RPG map: reduce scan grain and compression artifacts, crisp up existing fine ink linework, and even out minor smudges on the paper while keeping existing colors intact. ' +
      `MAP TYPE PRESERVATION (${rules.rotulo}): ${rules.preservationRules} ` +
      SHARED_PROMPTS.commonPreservationTail;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: 'O modelo não retornou uma imagem melhorada.',
      });
      return;
    }

    res.json({
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
      modeloUsado: model,
      aspectRatioUsado: aspectRatio,
      imageSizeUsado: modelSupportsImageSize(model) ? requestedSize : '1K',
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

interface CreateMapRequestBody {
  descricao?: string;
  tipoMapa?: string;
  estilo?: string;
  aspectRatio?: string;
  imageSize?: string;
  modelo?: string;
}

// 5. Criar mapa novo MUDO (sem nenhum texto/letra/número) usando Nano Banana / Gemini Image
app.post('/api/gemini/criar-mapa', async (req: Request, res: Response) => {
  try {
    const body = req.body as CreateMapRequestBody;
    const descricao = typeof body?.descricao === 'string' ? body.descricao.trim() : '';
    if (!descricao) {
      res.status(400).json({ error: 'Descreva o mapa que você deseja criar.' });
      return;
    }

    const styleKey =
      body.estilo && body.estilo in SHARED_PROMPTS.stylePrompts
        ? body.estilo
        : 'pergaminho';
    const { id: tipoMapa, rules } = getMapTypeRules(body.tipoMapa);
    const model = body.modelo?.trim() || DEFAULT_IMAGE_MODEL;
    const allowedAr = new Set(SUPPORTED_ASPECT_RATIOS.map((a) => a.label));
    const aspectRatio =
      body.aspectRatio && allowedAr.has(body.aspectRatio) ? body.aspectRatio : '16:9';
    const requestedSize =
      body.imageSize && VALID_IMAGE_SIZES.has(body.imageSize) ? body.imageSize : '2K';

    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: aspectRatio,
    };
    if (modelSupportsImageSize(model)) {
      responseFormat.image_size = requestedSize;
    }

    const prompt =
      `Create a top-down tabletop RPG map of type: ${rules.rotulo} (${rules.descricao}). ` +
      `Style guidance: ${SHARED_PROMPTS.stylePrompts[styleKey].replace(/^Colorize strictly/i, 'Illustrate strictly')} ` +
      `Map contents requested by user: ${descricao} ` +
      SHARED_PROMPTS.blankMapCreationTail;

    const ai = getGeminiClient();
    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        input: [{ type: 'text', text: prompt }],
        response_format: responseFormat,
        store: false,
      })
    );

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: 'O modelo não retornou nenhuma imagem ao criar o mapa. Tente novamente.',
      });
      return;
    }

    res.json({
      imagemBase64: img.data,
      mimeType: img.mime_type || 'image/png',
      modeloUsado: model,
      tipoMapa,
      aspectRatioUsado: aspectRatio,
      imageSizeUsado: modelSupportsImageSize(model) ? requestedSize : '1K',
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Restaurador de Mapas de RPG ativo em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
