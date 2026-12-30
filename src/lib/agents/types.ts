import { z } from "zod";

export const copyVariantSchema = z.object({
  caption: z.string(),
});

/** Salida del Copywriter — docs/AI_AGENTS.md § 2. */
export const copywriterOutputSchema = z.object({
  title: z.string(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  cta: z.string(),
  variants: z.array(copyVariantSchema).default([]),
});
export type CopywriterOutput = z.infer<typeof copywriterOutputSchema>;

export type CopywriterInput = {
  brandId: string;
  kind: "post" | "story" | "carousel" | "reel";
  objective: string;
  brief: string;
  /** Datos reales del producto/propiedad referenciado — nunca inventados por el modelo, se inyectan como contexto de solo lectura (docs/AI_AGENTS.md § 2). */
  itemFacts?: Record<string, unknown>;
};

/** Salida del Creative Director — docs/AI_AGENTS.md § 3. No es el DesignDocument final: son las decisiones de contenido que el template determinista necesita para construirlo. */
export const creativeDirectorOutputSchema = z.object({
  headline: z.string(), // versión corta del copy para la imagen — el caption completo no entra en un post de 1080x1080
  highlight: z.string().nullable(), // tag/badge corto opcional (ej: "NUEVO", "OFERTA"), null si no aplica
  layoutFamily: z.enum(["announcement", "quote-minimal", "cta-banner"]), // familia de composición — docs/DESIGN_ENGINE.md § 1
  // Solo cuando se adjuntó una foto real (el CD la ve de verdad, bloque de
  // imagen en el mensaje) — decisión del usuario 2026-12-30: no es un default
  // fijo por código, lo decide el propio agente mirando la foto.
  photoTreatment: z.enum(["asIs", "enhance"]).nullable(),
  photoEnhancementStyle: z.string().nullable(), // frase corta en inglés, solo si photoTreatment === "enhance"
});
export type CreativeDirectorOutput = z.infer<typeof creativeDirectorOutputSchema>;

/** `ContentPlanItem` y salida del Director — docs/AI_AGENTS.md § 1. */
export const contentPlanItemSchema = z.object({
  kind: z.enum(["post", "story", "carousel", "reel"]),
  pillar: z.string(), // eje temático (ej: "prueba social", "educativo", "producto") — para variar el plan, no repetir lo mismo
  objective: z.string(),
  suggestedDate: z.string(), // fecha sugerida en formato ISO (YYYY-MM-DD) — sugerencia, no una publicación programada todavía
  brief: z.string(),
});
export type ContentPlanItem = z.infer<typeof contentPlanItemSchema>;

export const directorOutputSchema = z.object({
  strategySummary: z.string(),
  contentPlan: z.array(contentPlanItemSchema).min(1).max(10),
  budgetAllocatedUsd: z.number().nonnegative(),
  risks: z.array(z.string()),
});
export type DirectorOutput = z.infer<typeof directorOutputSchema>;

/**
 * Plan del Video Producer para una propiedad completa (varios ambientes) —
 * docs/AI_AGENTS.md § 4. `cameraMove` es una CLAVE de
 * `src/lib/design/camera-moves.ts`, nunca la frase en inglés armada por el
 * LLM — el texto real que llega a Kling lo arma el código a partir de esa
 * clave, para que sea exacto y no una paráfrasis.
 */
export const propertyVideoPlanSchema = z.object({
  stagingStyle: z.string(), // frase en inglés para Nano Banana Pro, consistente entre todos los ambientes de la propiedad
  rooms: z
    .array(
      z.object({
        label: z.string(),
        cameraMove: z.string(),
        reasoning: z.string(), // por qué ese movimiento encaja con este ambiente — auditable en Activity Center, no se le muestra al usuario final
      }),
    )
    .min(1),
});
export type PropertyVideoPlan = z.infer<typeof propertyVideoPlanSchema>;
