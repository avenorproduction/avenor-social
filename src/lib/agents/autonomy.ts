import type { AnySupabaseClient } from "@/lib/supabase/types";
import type { AutonomyRules } from "@/lib/schemas/brand-dna";
import type { CopywriterOutput } from "./types";

export type AutonomyGateResult = { requiresApproval: false } | { requiresApproval: true; reason: string };

// Patrones de precio reales (no una lista exhaustiva, pero sí concreta):
// moneda + número, o número seguido de "%"/"off"/"descuento" — lo que hace
// falta para distinguir "mencioné un precio/oferta" de "mencioné un número
// cualquiera" (ej: "3 cuadras del subte" no debería disparar esto).
const PRICE_PATTERN = /(\$|usd|ars|u\$s)\s?[\d.,]+|[\d.,]+\s?(usd|ars|%)\b|\bdescuento\b|\boferta\b/gi;

function extractPriceLikeTokens(text: string): string[] {
  // Bug real encontrado en vivo (scripts/test-autonomy-level3.mjs): [\d.,]+
  // es voraz y se come un punto final de oración ("USD 180.000." al final
  // de una frase) como si fuera parte del número, lo que después nunca
  // matchea contra el dato real guardado ("USD 180.000", sin el punto) y
  // fuerza una aprobación innecesaria. Se recorta esa puntuación de cierre.
  return [...text.matchAll(PRICE_PATTERN)].map((m) => m[0].toLowerCase().replace(/[.,]+$/, ""));
}

/**
 * Nivel de autonomía 3 (docs/AI_AGENTS.md § "Niveles de autonomía") — decide
 * si un content_item que YA PASÓ QC puede saltar la aprobación humana.
 * Checks deterministas, cada uno reales contra la base, nunca "confiando" en
 * que el LLM ya se portó bien:
 *
 * 1. Precio/oferta sin fundamento: cualquier mención de precio/oferta en el
 *    copy tiene que aparecer igual en los datos reales del brand_item — si
 *    no hay brand_item vinculado, o el precio no matchea, fuerza aprobación.
 * 2. Presupuesto mensual (si la marca configuró uno): costo de IA del mes
 *    en curso no puede superarlo.
 * 3. Frecuencia: no más de `maxScheduledPostsPerWeek` programados ya en la
 *    semana del `targetDate`.
 * 4. Horario: `targetDate` tiene que caer dentro de la ventana configurada.
 * 5. Categoría permitida: el `kind` del post tiene que estar en la lista
 *    configurada (si la marca configuró una).
 *
 * Cualquier chequeo que la marca no configuró (presupuesto/horario/
 * frecuencia/categorías null) simplemente no corre — no se inventa un valor
 * por defecto restrictivo ni permisivo que la marca no pidió.
 */
export async function evaluateAutonomyGate(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    organizationId: string;
    kind: "post" | "story" | "carousel" | "reel";
    copy: CopywriterOutput;
    brandItemAttributes: Record<string, unknown> | null;
    targetDate: Date;
    rules: AutonomyRules | undefined;
  },
): Promise<AutonomyGateResult> {
  const rules = input.rules;

  // 1) precio/oferta sin fundamento real
  const fullText = `${input.copy.title} ${input.copy.caption} ${input.copy.cta}`;
  const priceTokens = extractPriceLikeTokens(fullText);
  if (priceTokens.length > 0) {
    const groundingText = input.brandItemAttributes ? JSON.stringify(input.brandItemAttributes).toLowerCase() : "";
    const ungrounded = priceTokens.filter((t) => !groundingText.includes(t.replace(/\s/g, "")) && !groundingText.includes(t));
    if (ungrounded.length > 0) {
      return { requiresApproval: true, reason: `Menciona precio/oferta ("${ungrounded[0]}") que no está respaldado por los datos reales del ítem del catálogo` };
    }
  }

  // 2) presupuesto mensual
  if (rules?.monthlyBudgetUsd != null) {
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const { data: costRows } = await supabase
      .from("cost_events")
      .select("cost_usd")
      .eq("organization_id", input.organizationId)
      .gte("created_at", startOfMonth);
    const spent = (costRows ?? []).reduce((sum, row) => sum + Number(row.cost_usd), 0);
    if (spent >= rules.monthlyBudgetUsd) {
      return { requiresApproval: true, reason: `El presupuesto mensual de IA ($${rules.monthlyBudgetUsd}) ya está alcanzado (gastado: $${spent.toFixed(2)})` };
    }
  }

  // 3) frecuencia semanal
  if (rules?.maxScheduledPostsPerWeek != null) {
    const weekStart = new Date(input.targetDate);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const { count } = await supabase
      .from("scheduled_posts")
      .select("id, content_items!inner(brand_id)", { count: "exact", head: true })
      .eq("content_items.brand_id", input.brandId)
      .gte("scheduled_at", weekStart.toISOString())
      .lt("scheduled_at", weekEnd.toISOString());
    if ((count ?? 0) >= rules.maxScheduledPostsPerWeek) {
      return { requiresApproval: true, reason: `Ya hay ${count} publicaciones programadas esa semana — supera el máximo configurado (${rules.maxScheduledPostsPerWeek})` };
    }
  }

  // 4) horario permitido
  if (rules?.autoScheduleHours) {
    const hour = input.targetDate.getHours();
    const { startHour, endHour } = rules.autoScheduleHours;
    const inWindow = startHour <= endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
    if (!inWindow) {
      return { requiresApproval: true, reason: `La fecha sugerida (${hour}hs) cae fuera de la ventana horaria configurada (${startHour}-${endHour}hs)` };
    }
  }

  // 5) categoría permitida
  if (rules?.allowedContentKinds && !rules.allowedContentKinds.includes(input.kind)) {
    return { requiresApproval: true, reason: `El tipo de contenido "${input.kind}" no está en las categorías permitidas para autonomía automática` };
  }

  return { requiresApproval: false };
}
