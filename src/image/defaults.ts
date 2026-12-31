import type { ImageAdjustments } from '../types/app';

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brilho: 0,
  contraste: 0,
  nivelPreto: 0,
  nivelGamma: 1,
  nivelBranco: 255,
  nitidez: 0,
  reducaoRuido: 0,
  pretoEBranco: false,
  limpezaAmarelado: 0,
};

export function cloneAdjustments(a: ImageAdjustments): ImageAdjustments {
  return {
    brilho: a.brilho,
    contraste: a.contraste,
    nivelPreto: a.nivelPreto,
    nivelGamma: a.nivelGamma,
    nivelBranco: a.nivelBranco,
    nitidez: a.nitidez,
    reducaoRuido: a.reducaoRuido,
    pretoEBranco: a.pretoEBranco,
    limpezaAmarelado: a.limpezaAmarelado,
  };
}

export function areAdjustmentsEqual(a: ImageAdjustments, b: ImageAdjustments): boolean {
  return (
    a.brilho === b.brilho &&
    a.contraste === b.contraste &&
    a.nivelPreto === b.nivelPreto &&
    Math.abs(a.nivelGamma - b.nivelGamma) < 0.001 &&
    a.nivelBranco === b.nivelBranco &&
    a.nitidez === b.nitidez &&
    a.reducaoRuido === b.reducaoRuido &&
    a.pretoEBranco === b.pretoEBranco &&
    a.limpezaAmarelado === b.limpezaAmarelado
  );
}

export function hasActiveAdjustments(a: ImageAdjustments): boolean {
  return !areAdjustmentsEqual(a, DEFAULT_ADJUSTMENTS);
}

export const MAX_RECOMMENDED_DIMENSION = 8000;
export const MAX_PREVIEW_DIMENSION = 1800;
