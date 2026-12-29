import { getPrice } from "./pricing";
import { selectModel } from "./rules";
import { InsufficientBudgetError, type ModelSelectionInput } from "./types";
import { callAnthropic } from "./adapters/anthropic";

export { InsufficientBudgetError };
export type * from "./types";

/**
 * Calcula el costo estimado de una operación antes de ejecutarla —
 * docs/ARCHITECTURE.md § Módulo AI Gateway, paso 2. No hace la llamada al
 * proveedor; eso es responsabilidad de cada adaptador (ver adapters/*.ts,
 * todavía sin implementar — Fase 2).
 */
export function estimateCost(input: ModelSelectionInput & { estimatedUnits: number; unitType: Parameters<typeof getPrice>[2] }) {
  const { provider, model } = selectModel(input);
  const price = getPrice(provider, model, input.unitType);
  if (!price) {
    throw new Error(`No hay precio registrado para ${provider}/${model}/${input.unitType} — agregar a pricing.ts`);
  }
  return { provider, model, estimatedCostUsd: price.priceUsd * input.estimatedUnits };
}

/**
 * Verifica presupuesto y lanza InsufficientBudgetError si no alcanza —
 * nunca ejecuta una llamada cara sin este chequeo primero
 * (docs/COST_MODEL.md § Hard caps).
 */
export function assertBudget(estimatedCostUsd: number, remainingBudgetUsd: number) {
  if (estimatedCostUsd > remainingBudgetUsd) {
    throw new InsufficientBudgetError(estimatedCostUsd, remainingBudgetUsd);
  }
}

export type GenerateTextContentBlock = { type: "text"; text: string } | { type: "image"; url: string };

export type GenerateTextInput = ModelSelectionInput & {
  system: string;
  messages: { role: "user" | "assistant"; content: string | GenerateTextContentBlock[] }[];
  maxTokens: number;
  /** Estimación de tokens de entrada para el chequeo de presupuesto previo — no hace falta exacta, solo conservadora. */
  estimatedInputTokens: number;
};

export type GenerateTextResult = {
  text: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

/**
 * Único punto de llamada a un proveedor de texto — hoy solo Anthropic
 * (docs/ARCHITECTURE.md § AI Gateway). Calcula el costo MÁXIMO posible
 * (asumiendo que se usan todos los maxTokens de salida) antes de llamar, y
 * nunca ejecuta si eso excede el presupuesto — el costo real después
 * suele ser menor, nunca mayor, porque max_tokens es un tope.
 */
export async function generateText(input: GenerateTextInput): Promise<GenerateTextResult> {
  const { provider, model } = selectModel(input);
  if (provider !== "anthropic") {
    throw new Error(`generateText todavía solo soporta el proveedor "anthropic", no "${provider}"`);
  }

  const inPrice = getPrice(provider, model, "token_in");
  const outPrice = getPrice(provider, model, "token_out");
  if (!inPrice || !outPrice) {
    throw new Error(`No hay precio registrado para ${provider}/${model} — agregar a pricing.ts`);
  }
  const worstCaseCostUsd = input.estimatedInputTokens * inPrice.priceUsd + input.maxTokens * outPrice.priceUsd;
  assertBudget(worstCaseCostUsd, input.remainingBudgetUsd);

  const result = await callAnthropic({ model, system: input.system, messages: input.messages, maxTokens: input.maxTokens });

  return {
    text: result.text,
    provider,
    model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    costUsd: result.costUsd,
  };
}
