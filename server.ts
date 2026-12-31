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

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Chave da API do Gemini não configurada no servidor. Configure GEMINI_API_KEY em Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getUpstreamErrorInfo(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : 'Erro desconhecido ao comunicar com o Gemini.';

  if (rawMessage.includes('GEMINI_API_KEY') || rawMessage.includes('Secrets')) {
    return { status: 503, message: rawMessage };
  }
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        'A chave da API do Gemini foi recusada. Verifique a chave configurada em Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message:
        'Limite de requisições do Gemini atingido temporariamente (429). Aguarde alguns instantes e tente novamente.',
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
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: '25mb' }));

// Status de configuração no servidor (não expõe nenhum segredo)
app.get('/api/gemini/status', (_req: Request, res: Response) => {
  res.json({
    configurado: Boolean(process.env.GEMINI_API_KEY),
    modeloPadrao: DEFAULT_MODEL,
  });
});

interface DetectTileRequestBody {
  imagemBase64?: string;
  mimeType?: string;
  modelo?: string;
  larguraTile?: number;
  alturaTile?: number;
}

// 1. Detectar textos de um bloco (tile) do mapa em JSON estruturado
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
            required: ['texto', 'x', 'y', 'largura', 'altura', 'angulo', 'tamanho', 'cor'],
          },
        },
      },
      required: ['textos'],
    };

    const systemInstruction =
      'Você é um especialista em OCR e análise cartográfica de mapas de RPG (mundos, reinos, cidades e dungeons). ' +
      'Identifique TODOS os textos, nomes de locais, legendas, títulos, direções cardeais (como "N") e números visíveis. ' +
      'Regras rigorosas: ' +
      '1) Retorne o texto EXATAMENTE como está escrito (não traduza nesta etapa). ' +
      '2) Agrupe palavras que pertençam claramente ao mesmo rótulo/título em uma única caixa delimitadora precisa (ex: "KING\'S HIGHWAY", "DUNGEON: SHADOWFANG KEEP" ou "WHISPERING PINE FOREST"). ' +
      '3) Não invente palavras inexistentes; reporte apenas letras e números reais desenhados no mapa. ' +
      '4) Use coordenadas normalizadas de 0 a 1000 relativas à largura e altura deste recorte. ' +
      '5) Estime com cuidado ângulo (em graus, positivo no sentido horário), curvatura (-100 a 100) e cor hexadecimal real da tinta.';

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
    res.json({ textos, modeloUsado: model });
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
  itens?: Array<{ id: string; texto: string }>;
  glossario?: GlossaryEntryPayload[];
  modelo?: string;
}

// 2. Traduzir textos detectados para português do Brasil respeitando o glossário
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
                  'Tradução natural para português do Brasil respeitando o glossário e mantendo caixa semelhante à original.',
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
      'Você é um tradutor profissional especializado em RPG de mesa (D&D, fantasia medieval e cartografia) para português do Brasil (pt-BR). ' +
      'Regras: ' +
      '1) Aplique RIGOROSAMENTE o glossário fornecido abaixo. Quando um termo estiver marcado como MANTER ORIGINAL, preserve-o intacto. ' +
      '2) Números de sala, coordenadas, siglas cardeais únicas (ex: "N" para Norte — mantenha "N") e códigos numéricos devem ser preservados. ' +
      '3) Respeite o estilo de maiúsculas/minúsculas do texto original (ex: se está tudo em MAIÚSCULAS, traduza em MAIÚSCULAS). ' +
      '4) Mantenha as traduções concisas para caberem bem no espaço visual do mapa. ' +
      '5) Não altere os IDs fornecidos.\n\n' +
      `Glossário:\n${glossaryRules}`;

    const promptPayload = JSON.stringify({ itens }, null, 2);

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input: `Traduza os seguintes rótulos de mapa do inglês para português do Brasil:\n${promptPayload}`,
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
    res.json({ traducoes, modeloUsado: model });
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

const STYLE_PROMPTS: Record<string, string> = {
  pergaminho:
    'Colorize strictly in a warm classic antique parchment cartography palette: aged ivory and soft ochre paper, muted forest sage greens for trees, dusty slate-blue for rivers and seas, gentle warm sepia-brown for mountains and roads, subtle sandstone tones for castles and villages.',
  aquarela:
    'Colorize strictly in delicate hand-painted watercolor washes: soft translucent cerulean blues for water, pale moss and olive greens for forests, gentle misty grey-violet and taupe for mountains, light creamy paper background, subtle organic pigment bleeding while keeping every line crisp.',
  realista:
    'Colorize strictly in grounded naturalistic satellite-inspired tabletop cartography colors: deep realistic ocean and river blues, varied pine and woodland greens, rocky grey-brown alpine mountain slopes with faint ridges, earthy dirt roads, subdued stone roofs.',
  masmorra:
    'Colorize strictly in atmospheric dark fantasy dungeon colors: cool charcoal-slate stone floors, weathered damp grey-blue walls, subtle torchlight amber warmth only near key chambers or entrances, deep moody shadows along outer borders.',
  neve:
    'Colorize strictly in a crisp winter frost cartography palette: pale glacial white and ice-blue terrain, frosty silver-grey mountains, muted evergreen pines dusted with snow, deep wintry slate-blue water and rivers.',
  deserto:
    'Colorize strictly in an arid desert cartography palette: sunlit golden dunes and warm ochre sands, terracotta and sandstone mesas and mountains, faint dry sage brush, deep oasis teal for any rivers or water.',
  vulcao:
    'Colorize strictly in a volcanic ashlands cartography palette: dark basalt charcoal and soot-grey terrain, muted smoky umber mountains, restrained ember-amber and crimson accents only inside craters, fissures, or molten zones, ash-tinted dark waters.',
};

interface ColorizeRequestBody {
  imagemBase64?: string;
  mimeType?: string;
  estilo?: string;
  largura?: number;
  altura?: number;
  modelo?: string;
}

// 3. Colorir mapa sem alterar desenho/geometria (preservando paredes, portas, rios, estradas e símbolos)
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
    const styleKey = body.estilo && STYLE_PROMPTS[body.estilo] ? body.estilo : 'pergaminho';
    const model = body.modelo?.trim() || 'gemini-3.1-flash-lite-image';
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = body.imagemBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const ai = getGeminiClient();
    const prompt =
      `${STYLE_PROMPTS[styleKey]} ` +
      'CRITICAL PRESERVATION RULES: Keep the exact same composition, framing, aspect ratio, scale, and pixel alignment. ' +
      'DO NOT move, erase, add, redraw, or reshape ANY walls, doors, rivers, roads, coastlines, mountains, forests, buildings, compass rose, borders, or symbols. ' +
      'DO NOT add any new text, letters, numbers, or labels. Keep every existing black ink line in its exact position.';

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
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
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
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});

interface EnhanceRequestBody {
  imagemBase64?: string;
  mimeType?: string;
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
    const model = body.modelo?.trim() || 'gemini-3.1-flash-lite-image';
    const aspectRatio = closestAspectRatio(Number(body.largura) || 4, Number(body.altura) || 3);
    const cleanBase64 = body.imagemBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');

    const ai = getGeminiClient();
    const prompt =
      'Restore and subtly clean this scanned tabletop RPG map: reduce scan grain and compression artifacts, crisp up existing fine ink linework, and even out minor smudges on the paper. ' +
      'CRITICAL PRESERVATION RULES: Keep the exact same composition, framing, aspect ratio, scale, and colors. ' +
      'DO NOT move, erase, add, redraw, or reshape ANY walls, doors, rivers, roads, coastlines, mountains, forests, buildings, compass rose, borders, or symbols. ' +
      'DO NOT invent new text or letters.';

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
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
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
