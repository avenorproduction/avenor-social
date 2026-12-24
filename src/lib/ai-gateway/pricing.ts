import type { ProviderPrice } from "./types";

/**
 * Seed de `provider_prices` (docs/DATABASE.md). Vive en código hasta que
 * exista el schema en Postgres — en Fase 2, este archivo pasa a ser el
 * script de seed de la tabla, no la fuente de verdad en runtime (la tabla sí
 * lo es, para poder actualizar precios sin deploy). Precios de referencia a
 * la fecha de este commit, no verificados contra la lista de precios oficial
 * vigente de cada proveedor — revisar antes de usar en producción real.
 */
// claude-sonnet-4-5/claude-haiku-4-5 fueron retirados el 2026-11-30 (se
// descubrió en vivo el 2026-12-23 — la API real rechazó el modelo viejo).
// Actualizado a la familia Claude 5 vigente: claude-sonnet-5-5 ($2/$10 por
// millón de tokens in/out) y claude-haiku-5-5 (tier de hasta 100k tokens de
// prompt: $0.10/$0.50 por millón — el tier largo, más caro, no se modela
// todavía, no hace falta para el volumen actual).
export const PROVIDER_PRICES: ProviderPrice[] = [
  { provider: "anthropic", model: "claude-haiku-5-5", unit: "token_in", priceUsd: 0.0000001, effectiveFrom: "2026-12-23" },
  { provider: "anthropic", model: "claude-haiku-5-5", unit: "token_out", priceUsd: 0.0000005, effectiveFrom: "2026-12-23" },
  { provider: "anthropic", model: "claude-sonnet-5-5", unit: "token_in", priceUsd: 0.000002, effectiveFrom: "2026-12-23" },
  { provider: "anthropic", model: "claude-sonnet-5-5", unit: "token_out", priceUsd: 0.00001, effectiveFrom: "2026-12-23" },
  { provider: "fal", model: "fal-ai/nano-banana-pro/edit", unit: "image", priceUsd: 0.05, effectiveFrom: "2026-12-21" },
  { provider: "fal", model: "fal-ai/kling-video/v3/pro/image-to-video", unit: "video_second", priceUsd: 0.112, effectiveFrom: "2026-12-21" },
];

export function getPrice(provider: string, model: string, unit: string): ProviderPrice | undefined {
  return PROVIDER_PRICES.find((p) => p.provider === provider && p.model === model && p.unit === unit);
}
