export type AIProvider = "anthropic" | "openai" | "gemini" | "fal";

export type AITask =
  | "director.plan"
  | "copywriter.generate"
  | "creative-director.brief"
  | "video-producer.shotlist"
  | "qc.review"
  | "performance-analyst.report"
  | "image.edit"
  | "video.generate"
  | "concierge.chat"
  | "preference-extraction.extract";

export type UnitType = "token_in" | "token_out" | "image" | "video_second";

/** Espejo en código de `provider_prices` (docs/DATABASE.md) — ver docs/ai-gateway/pricing.ts. */
export type ProviderPrice = {
  provider: AIProvider;
  model: string;
  unit: UnitType;
  priceUsd: number;
  effectiveFrom: string; // ISO date
};

export type ModelSelectionInput = {
  task: AITask;
  planKey: "essential" | "professional" | "business";
  remainingBudgetUsd: number;
};

export type ModelSelection = {
  provider: AIProvider;
  model: string;
};

export class InsufficientBudgetError extends Error {
  constructor(
    public readonly estimatedCostUsd: number,
    public readonly remainingBudgetUsd: number,
  ) {
    super(
      `Costo estimado ($${estimatedCostUsd.toFixed(4)}) excede el presupuesto restante ($${remainingBudgetUsd.toFixed(4)})`,
    );
    this.name = "InsufficientBudgetError";
  }
}
