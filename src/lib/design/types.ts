import { z } from "zod";

/**
 * `AvenorDesignDocument` — docs/DESIGN_ENGINE.md § 1. Una instrucción
 * estructurada que el renderer determinista ejecuta, nunca una imagen.
 */
export const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});
export type Rect = z.infer<typeof rectSchema>;

export const gradientStopSchema = z.object({
  color: z.string(),
  offset: z.number().min(0).max(1),
});

export const typographyTokenSchema = z.object({
  fontFamily: z.enum(["Inter"]), // única fuente soportada por el renderer hoy — docs/DESIGN_ENGINE.md § 1 "usesDefaultTypography"
  fontSize: z.number().positive(),
  fontWeight: z.union([z.literal(400), z.literal(700)]),
  color: z.string(),
  lineHeight: z.number().positive().default(1.15),
});
export type TypographyToken = z.infer<typeof typographyTokenSchema>;

const textLayerSchema = z.object({
  kind: z.literal("text"),
  content: z.string(),
  typography: typographyTokenSchema,
  position: rectSchema,
  align: z.enum(["left", "center", "right"]).default("left"),
  maxLines: z.number().int().positive().optional(),
});

const shapeLayerSchema = z.object({
  kind: z.literal("shape"),
  shape: z.enum(["rect", "ellipse"]),
  position: rectSchema,
  fill: z.string().optional(),
  stroke: z.string().optional(),
  borderRadius: z.number().nonnegative().optional(),
});

const gradientOverlayLayerSchema = z.object({
  kind: z.literal("gradient-overlay"),
  position: rectSchema,
  stops: z.array(gradientStopSchema).min(2),
  angleDeg: z.number().default(135),
});

export const layerSchema = z.discriminatedUnion("kind", [textLayerSchema, shapeLayerSchema, gradientOverlayLayerSchema]);
export type Layer = z.infer<typeof layerSchema>;

const gradientBackgroundSchema = z.object({
  kind: z.literal("gradient"),
  angleDeg: z.number().default(135),
  stops: z.array(gradientStopSchema).min(2),
});

const imageBackgroundSchema = z.object({
  kind: z.literal("image"),
  // Data URI (base64) — Satori necesita el buffer en el propio árbol, no una
  // URL que fetchee en el momento (mismo motivo que loadFonts() usa buffers
  // crudos para las fuentes, ver render.tsx).
  src: z.string(),
});

const backgroundSchema = z.discriminatedUnion("kind", [gradientBackgroundSchema, imageBackgroundSchema]);
export type Background = z.infer<typeof backgroundSchema>;

export const avenorDesignDocumentSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  format: z.enum(["1080x1080", "1080x1350", "1080x1920", "1920x1080"]),
  background: backgroundSchema,
  layers: z.array(layerSchema),
  safeZones: z.array(rectSchema).default([]),
  meta: z.object({
    usesDefaultPalette: z.boolean(),
    truncated: z.boolean().default(false),
  }),
});
export type AvenorDesignDocument = z.infer<typeof avenorDesignDocumentSchema>;

export const FORMAT_DIMENSIONS: Record<AvenorDesignDocument["format"], { width: number; height: number }> = {
  "1080x1080": { width: 1080, height: 1080 },
  "1080x1350": { width: 1080, height: 1350 },
  "1080x1920": { width: 1080, height: 1920 },
  "1920x1080": { width: 1920, height: 1080 },
};
