import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTranslations } from '../src/image/translationValidator.ts';
import {
  mergeGlossaries,
  parseGlossaryFromJson,
  serializeGlossaryToJson,
} from '../src/storage/glossaryStorage.ts';
import { evaluateEdgeAlignment } from '../src/image/alignmentCheck.ts';
import { modelSupportsImageSize } from '../src/config/geminiConfig.ts';
import { buildMergedCropRegions } from '../src/image/cropRegions.ts';
import {
  buildSvgMultiPointCurvePath,
  createDefaultCurvePoints,
  sampleCatmullRomCurve,
} from '../src/image/textRenderer.ts';
import type { TranslationItem } from '../src/types/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Validação do arquivo compartilhado de prompts e regras por tipo de mapa
const promptsPath = path.join(rootDir, 'shared', 'mapPrompts.json');
const prompts = JSON.parse(fs.readFileSync(promptsPath, 'utf-8'));
for (const mapType of ['mundo', 'geopolitico', 'cidade', 'dungeon', 'hexcrawl']) {
  assert.ok(prompts.mapTypes?.[mapType], `Tipo de mapa ausente: ${mapType}`);
  assert.ok(prompts.mapTypes[mapType].ocrRules?.length > 10);
  assert.ok(prompts.mapTypes[mapType].translationRules?.length > 10);
  assert.ok(prompts.mapTypes[mapType].preservationRules?.length > 10);
}
for (const style of ['pergaminho', 'aquarela', 'realista', 'masmorra', 'neve', 'deserto', 'vulcao']) {
  assert.ok(prompts.stylePrompts?.[style], `Estilo ausente: ${style}`);
}
for (const cat of ['oceano', 'mar', 'rio', 'montanha', 'floresta', 'reino', 'cidade']) {
  assert.ok(prompts.labelCategories?.[cat], `Categoria ausente: ${cat}`);
}
assert.ok(prompts.blankMapCreationTail?.includes('NO text'), 'Regra sem-texto ausente');
console.log('✓ shared/mapPrompts.json validado');

// 2. Validação dos workflows ComfyUI (RX 7800 XT)
for (const wfName of ['upscale-4x-fiel.json', 'colorir-controlnet-fiel.json']) {
  const wfPath = path.join(rootDir, 'workflows', wfName);
  const wf = JSON.parse(fs.readFileSync(wfPath, 'utf-8'));
  const classes = Object.values(wf).map((n: any) => n?.class_type);
  assert.ok(classes.includes('LoadImage'), `${wfName} precisa de LoadImage`);
  assert.ok(classes.includes('SaveImage'), `${wfName} precisa de SaveImage`);
}
console.log('✓ workflows ComfyUI validados');

// 3. Detecção de suporte a image_size nos modelos Gemini / Nano Banana
assert.equal(modelSupportsImageSize('gemini-3.1-flash-lite-image'), false);
assert.equal(modelSupportsImageSize('gemini-nano-banana-3'), true);
assert.equal(modelSupportsImageSize('gemini-nano-banana-2.1'), true);
assert.equal(modelSupportsImageSize('gemini-3-pro-image'), true);
assert.equal(modelSupportsImageSize(''), false);
console.log('✓ modelSupportsImageSize validado');

// 4. Mesclagem de glossário (glossário do projeto sobrescreve o global)
const merged = mergeGlossaries(
  [
    { id: 'g-1', original: 'River', traducao: 'Rio', manterOriginal: false },
    { id: 'g-2', original: 'Sea', traducao: 'Mar', manterOriginal: false },
  ],
  [
    { id: 'p-1', original: 'river', traducao: 'Ribeiro', manterOriginal: false },
    { id: 'p-2', original: 'Valen', traducao: 'Valen', manterOriginal: true },
  ]
);
assert.equal(merged.length, 3);
assert.equal(merged.find((g) => g.original.toLowerCase() === 'river')?.traducao, 'Ribeiro');
assert.equal(merged.find((g) => g.original === 'Valen')?.manterOriginal, true);
console.log('✓ mergeGlossaries validado');

// 5. Round-trip de exportação e importação JSON do glossário
const serialized = serializeGlossaryToJson(merged);
const parsed = parseGlossaryFromJson(serialized);
assert.equal(parsed.length, merged.length);
assert.equal(parsed.find((g) => g.original === 'Valen')?.manterOriginal, true);
assert.throws(() => parseGlossaryFromJson('{"invalido": true}'));
console.log('✓ serialize/parseGlossary JSON validado');

// 6. Validador determinístico pós-tradução
const baseItem: Omit<TranslationItem, 'id' | 'textoOriginal' | 'textoTraduzido'> = {
  x: 0,
  y: 0,
  largura: 120,
  altura: 32,
  angulo: 0,
  tamanho: 18,
  cor: '#1c1712',
  curvatura: 0,
  fonte: 'cinzel',
  ajusteAutomatico: true,
  escalaManual: 1,
  negrito: false,
  maiusculas: false,
  espacamento: 0.02,
  contornoCor: '#f5ebd6',
  contornoEspessura: 6,
  apagarOriginal: true,
  status: 'pendente',
  manual: false,
};

const warnings = validateTranslations(
  [
    { ...baseItem, id: 'ok', textoOriginal: 'Green River', textoTraduzido: 'Rio Verde' },
    { ...baseItem, id: 'miss-gloss', textoOriginal: 'Red River', textoTraduzido: 'Red Agua' },
    { ...baseItem, id: 'keep-broken', textoOriginal: 'Silverwood', textoTraduzido: 'Bosque Prateado' },
    { ...baseItem, id: 'num-miss', textoOriginal: 'Room 12', textoTraduzido: 'Sala' },
    { ...baseItem, id: 'inc-1', textoOriginal: 'Oakwood', textoTraduzido: 'Bosque do Carvalho' },
    { ...baseItem, id: 'inc-2', textoOriginal: 'Oakwood', textoTraduzido: 'Mata do Carvalho' },
    { ...baseItem, id: 'len', textoOriginal: 'Black Bay', textoTraduzido: 'Baía Escura das Profundezas Eternas e Perdidas' },
  ],
  [
    { id: 'r1', original: 'River', traducao: 'Rio', manterOriginal: false },
    { id: 'r2', original: 'Silverwood', traducao: 'Silverwood', manterOriginal: true },
  ]
);

assert.equal(warnings.get('ok'), undefined);
assert.ok(warnings.get('miss-gloss')?.some((w) => w.codigo === 'glossario'));
assert.ok(warnings.get('keep-broken')?.some((w) => w.codigo === 'glossario'));
assert.ok(warnings.get('num-miss')?.some((w) => w.codigo === 'numero'));
assert.ok(warnings.get('inc-1')?.some((w) => w.codigo === 'inconsistencia'));
assert.ok(warnings.get('inc-2')?.some((w) => w.codigo === 'inconsistencia'));
assert.ok(warnings.get('len')?.some((w) => w.codigo === 'comprimento'));
console.log('✓ validateTranslations validado');

// 7. Recortes com margem inteligente para LaMa em mapas grandes
const crops = buildMergedCropRegions(
  [
    { x: 100, y: 100, largura: 80, altura: 24 },
    { x: 130, y: 120, largura: 90, altura: 24 }, // próximo -> deve fundir
    { x: 3000, y: 2000, largura: 120, altura: 30 }, // distante -> recorte separado
  ],
  4000,
  3000,
  { minMargin: 48, marginRatio: 0.45, maxCropSide: 1280 }
);
assert.equal(crops.length, 2);
assert.deepEqual(crops[0].indices.sort(), [0, 1]);
assert.deepEqual(crops[1].indices, [2]);
console.log('✓ buildMergedCropRegions (LaMa) validado');

// 8. Curva livre multi-ponto (Catmull-Rom -> Bézier)
const defaultPts = createDefaultCurvePoints({ x: 100, y: 200, largura: 200, altura: 40, angulo: 0 });
assert.equal(defaultPts.length, 3);
const svgPath = buildSvgMultiPointCurvePath(defaultPts);
assert.ok(svgPath.startsWith('M ') && svgPath.includes(' C '));
const sampled = sampleCatmullRomCurve(defaultPts, 16);
assert.ok(sampled.length >= 30 && sampled[sampled.length - 1].dist > 150);
console.log('✓ curvas multi-ponto Catmull-Rom validadas');

// 9. Verificação estrutural regional 4x4 (pega alteração localizada com média global alta)
const cw = 32;
const ch = 32;
const e1 = new Float32Array(cw * ch);
const e2 = new Float32Array(cw * ch);
for (let y = 0; y < ch; y++) {
  for (let x = 0; x < cw; x++) {
    const i = y * cw + x;
    const v = (x * 7 + y * 13) % 100;
    e1[i] = v;
    e2[i] = x >= 24 && y >= 24 ? 100 - v : v;
  }
}
const alignment = evaluateEdgeAlignment(e1, e2, cw, ch, 4);
assert.ok(alignment.correlacao > 0.7, 'média global deve continuar alta');
assert.equal(alignment.quadrantesDivergentes, 1);
assert.equal(alignment.piorCelula?.linha, 4);
assert.equal(alignment.piorCelula?.coluna, 4);
console.log(
  `✓ evaluateEdgeAlignment validado (média global=${alignment.correlacao.toFixed(3)}, pior=L${alignment.piorCelula?.linha}·C${alignment.piorCelula?.coluna})`
);

console.log('\nTodos os testes de núcleo passaram com sucesso.');
