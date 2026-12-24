import type { AnySupabaseClient } from "@/lib/supabase/types";

/**
 * Créditos reales (Fase 4 ítem 1, docs/COST_MODEL.md § "Límites y control
 * de gasto"): el saldo de una organización es el `balance_after` de su
 * última fila en `credit_transactions` — un ledger real, no un contador que
 * se pueda desincronizar. Antes de esto, cada agente pasaba un
 * `remainingBudgetUsd` hardcodeado (1, 0.1) al AI Gateway — un tope de
 * seguridad por llamada individual, pero sin ningún chequeo real contra lo
 * que la organización efectivamente puede gastar. Esto lo reemplaza.
 */
export async function getCreditBalance(supabase: AnySupabaseClient, organizationId: string): Promise<number> {
  const { data } = await supabase
    .from("credit_transactions")
    .select("balance_after")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? Number(data.balance_after) : 0;
}

export async function grantCredits(
  supabase: AnySupabaseClient,
  organizationId: string,
  amountUsd: number,
  reason: "plan_grant" | "purchase" | "refund",
): Promise<number> {
  const before = await getCreditBalance(supabase, organizationId);
  const after = before + amountUsd;
  const { error } = await supabase.from("credit_transactions").insert({ organization_id: organizationId, amount: amountUsd, reason, balance_after: after });
  if (error) throw new Error(`No se pudo registrar el crédito: ${error.message}`);
  return after;
}

/**
 * Registra el costo real de una llamada de IA en `cost_events` (como ya
 * hacían los agentes) Y descuenta ese mismo costo del ledger de créditos —
 * antes estos dos quedaban desincronizados porque `cost_events` se
 * insertaba pero nada tocaba `credit_transactions`. Un solo punto de
 * escritura para que no puedan volver a desalinearse.
 */
export async function recordUsage(
  supabase: AnySupabaseClient,
  input: {
    organizationId: string;
    brandId: string;
    agentRunId: string;
    workflowRunId?: string;
    provider: string;
    model: string;
    units: number;
    unitType: string;
    costUsd: number;
  },
): Promise<void> {
  const { error: costEventError } = await supabase.from("cost_events").insert({
    organization_id: input.organizationId,
    brand_id: input.brandId,
    agent_run_id: input.agentRunId,
    workflow_run_id: input.workflowRunId ?? null,
    provider: input.provider,
    model: input.model,
    units: input.units,
    unit_type: input.unitType,
    cost_usd: input.costUsd,
  });
  // Bug real encontrado en vivo (2026-12-24, scripts/test-credits.mjs): un
  // insert fallado acá (RLS, lo que sea) se tragaba en silencio y dejaba el
  // ledger de créditos desincronizado del gasto real sin ninguna señal. No
  // se tira la excepción (el agente ya generó contenido real, no tiene
  // sentido marcar la corrida entera como fallida por esto) pero sí queda
  // bien ruidoso en los logs del server/worker.
  if (costEventError) console.error(`[billing] no se pudo registrar cost_events para la organización ${input.organizationId}:`, costEventError.message);

  const before = await getCreditBalance(supabase, input.organizationId);
  const after = before - input.costUsd;
  const { error: creditError } = await supabase
    .from("credit_transactions")
    .insert({ organization_id: input.organizationId, amount: -input.costUsd, reason: "consumption", balance_after: after });
  if (creditError) console.error(`[billing] no se pudo descontar crédito para la organización ${input.organizationId}:`, creditError.message);
}
