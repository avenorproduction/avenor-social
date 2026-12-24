import type { AnySupabaseClient } from "@/lib/supabase/types";

export type PlanKey = "essential" | "professional" | "business";

/**
 * Antes de esto, todos los agentes pasaban `planKey: "professional"`
 * hardcodeado al AI Gateway, sin importar el plan real de la organización
 * — `selectModel()` todavía no usa `planKey` para nada (es un hook para
 * reglas futuras, ver rules.ts), así que esto no cambiaba comportamiento
 * hasta ahora, pero sí era un dato falso viajando por el sistema. Esto lo
 * reemplaza por el plan real de `organizations.plan_id -> plans.key`.
 */
export async function getOrgPlanKey(supabase: AnySupabaseClient, organizationId: string): Promise<PlanKey> {
  const { data: org } = await supabase.from("organizations").select("plan_id").eq("id", organizationId).maybeSingle();
  if (!org?.plan_id) return "essential";
  const { data: plan } = await supabase.from("plans").select("key").eq("id", org.plan_id).maybeSingle();
  return (plan?.key as PlanKey) ?? "essential";
}
