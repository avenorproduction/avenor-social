import { z } from "zod";

/**
 * Forma de `brand_profiles.data` — docs/DATABASE.md § Brand DNA.
 * Todo campo es opcional salvo `name`: el spec es explícito en que no hay
 * que inventar información faltante de la empresa (docs/PRODUCT_SPEC.md),
 * así que el onboarding puede guardar un perfil parcial sin forzar al
 * usuario a completar todo de una.
 */
export const brandVisualSchema = z.object({
  logoAssetId: z.string().uuid().nullable().default(null),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().default(null),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().default(null),
  fontPrimary: z.string().nullable().default(null),
  fontSecondary: z.string().nullable().default(null),
  referenceAssetIds: z.array(z.string().uuid()).default([]),
});

/**
 * Reglas de autonomía verificadas en código (docs/AI_AGENTS.md § "Niveles de
 * autonomía", Nivel 3: "presupuesto, frecuencia, horario, categorías
 * permitidas — todas verificadas en código, no 'confiando' en que el LLM las
 * respetó"). Todo opcional y sin default inventado: si la marca no configuró
 * un presupuesto mensual, ese chequeo específico simplemente no corre (no se
 * inventa un límite) — ver src/lib/agents/autonomy.ts.
 */
export const autonomyRulesSchema = z.object({
  monthlyBudgetUsd: z.number().positive().nullable().default(null),
  allowedContentKinds: z.array(z.enum(["post", "story", "carousel", "reel"])).nullable().default(null),
  autoScheduleHours: z
    .object({ startHour: z.number().int().min(0).max(23), endHour: z.number().int().min(0).max(23) })
    .nullable()
    .default(null),
  maxScheduledPostsPerWeek: z.number().int().positive().nullable().default(null),
});
export type AutonomyRules = z.infer<typeof autonomyRulesSchema>;

export const brandDnaSchema = z.object({
  name: z.string().min(1, "Falta el nombre de la empresa"),
  // Bug real encontrado en uso (2026-12-30): el usuario escribió el dominio
  // sin protocolo ("capistobienesraices.com.ar") y el formulario entero
  // quedaba invalidado sin ningún aviso útil (el mensaje de error estaba
  // hardcodeado a "Falta el nombre" sin importar cuál campo fallaba en
  // realidad). Se le agrega "https://" sola si falta, en vez de exigirle al
  // usuario que lo tipee él.
  website: z.preprocess((val) => {
    if (typeof val !== "string") return val;
    const trimmed = val.trim();
    if (!trimmed) return null;
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }, z.string().url("El sitio web no es una URL válida (ej: tusitio.com)").nullable().default(null)),
  // Texto libre, no un enum cerrado (decisión 2026-12-24: SaaS genérico por
  // rubro, no atado a "Industry Packs" previos) — ningún agente real tiene
  // lógica específica de inmobiliaria hardcodeada, así que no hace falta
  // restringir los valores válidos acá.
  industry: z.string().min(1).default("real_estate"),
  location: z.string().nullable().default(null),
  // Pie del flyer (docs/PROGRESS.md 2026-12-30 "banco de estilos") — ambos
  // opcionales a propósito: si la marca no los carga, esa línea no aparece
  // en el diseño, nunca se inventa un WhatsApp o una matrícula que no es real.
  contactChannel: z.string().nullable().default(null), // ej. "WhatsApp +54 9 11 1234-5678" o "@inmobiliaria"
  brokerLicense: z.string().nullable().default(null), // ej. "CUCICBA 1234" / "CMCPSI 5678"
  productsAndServices: z.string().nullable().default(null),
  targetAudience: z.string().nullable().default(null),
  competitors: z.array(z.string()).default([]),
  commercialGoals: z.array(z.string()).default([]),
  tone: z.string().nullable().default(null),
  valueProposition: z.string().nullable().default(null),
  differentiators: z.array(z.string()).default([]),
  recommendedWords: z.array(z.string()).default([]),
  forbiddenWords: z.array(z.string()).default([]),
  designRules: z.array(z.string()).default([]),
  restrictions: z.array(z.string()).default([]),
  visual: brandVisualSchema.optional(),
  autonomyRules: autonomyRulesSchema.optional(),
  // Campos que vinieron de análisis automático del sitio web, no confirmados
  // por el usuario todavía — ver docs/PRODUCT_SPEC.md "no inventar
  // información faltante": estos quedan marcados como borrador hasta que el
  // usuario los revise y los mueva a los campos de arriba.
  unconfirmedFromWebsiteAnalysis: z.record(z.string(), z.unknown()).default({}),
});

export type BrandDNA = z.infer<typeof brandDnaSchema>;
export type BrandVisual = z.infer<typeof brandVisualSchema>;
