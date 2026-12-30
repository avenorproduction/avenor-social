import type { AITask, ModelSelection, ModelSelectionInput } from "./types";

/**
 * Selección de modelo por reglas explícitas (docs/DECISIONS.md "AI Gateway:
 * selección de modelo basada en reglas, no en ML"). Cambiar de proveedor
 * para una tarea es cambiar una entrada acá, no tocar los agentes.
 */
const DEFAULT_MODEL_BY_TASK: Record<AITask, ModelSelection> = {
  "director.plan": { provider: "anthropic", model: "claude-sonnet-5-5" },
  "copywriter.generate": { provider: "anthropic", model: "claude-sonnet-5-5" },
  "creative-director.brief": { provider: "anthropic", model: "claude-sonnet-5-5" },
  "video-producer.shotlist": { provider: "anthropic", model: "claude-sonnet-5-5" },
  // Tareas de bajo riesgo / alto volumen -> el modelo más barato que alcanza.
  "qc.review": { provider: "anthropic", model: "claude-haiku-5-5" },
  "performance-analyst.report": { provider: "anthropic", model: "claude-sonnet-5-5" },
  "image.edit": { provider: "fal", model: "fal-ai/nano-banana-pro/edit" },
  "video.generate": { provider: "fal", model: "fal-ai/kling-video/v3/pro/image-to-video" },
  "concierge.chat": { provider: "anthropic", model: "claude-sonnet-5-5" },
  // Igual que qc.review — tarea liviana y de alto volumen, Haiku alcanza.
  "preference-extraction.extract": { provider: "anthropic", model: "claude-haiku-5-5" },
};

export function selectModel(input: ModelSelectionInput): ModelSelection {
  // Hook para reglas futuras por plan/presupuesto (ej: Essential nunca usa
  // Sonnet para QC) — por ahora el default alcanza para el MVP, no hay
  // volumen todavía para justificar reglas más finas (docs/DECISIONS.md).
  return DEFAULT_MODEL_BY_TASK[input.task];
}
