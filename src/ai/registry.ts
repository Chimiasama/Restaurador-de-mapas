import { isDesktop } from '../platform/detectPlatform';
import { GeminiProvider, type GeminiProviderConfig } from './GeminiProvider';
import { LocalProvider, type LocalProviderOptions } from './LocalProvider';
import type { AIProvider } from './types';

/**
 * Retorna os provedores de IA permitidos para a plataforma atual.
 * Na web, o provedor local nunca é instanciado nem retornado.
 */
export function createAvailableProviders(
  geminiConfig: GeminiProviderConfig,
  localOptions?: LocalProviderOptions
): AIProvider[] {
  const providers: AIProvider[] = [new GeminiProvider(geminiConfig)];
  if (isDesktop && localOptions) {
    providers.push(new LocalProvider(localOptions));
  }
  return providers;
}
