import { generateText } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";

const SYSTEM_PROMPT = `Sos un extractor de preferencias para Avenor Social. Te paso un mensaje real escrito por el dueño de una marca (un mensaje de chat, o un comentario al aprobar/rechazar un contenido). Tu trabajo es decidir si ese mensaje contiene una preferencia de estilo, tono, formato o contenido ACCIONABLE para generar piezas futuras (ej: "más corto", "sin emojis", "nunca mencionar el precio en el título", "me gusta que uses fotos reales").

Si la hay, resumila en una frase imperativa breve en español, sin inventar nada que el mensaje no diga.
Si el mensaje es neutro (un saludo, una pregunta, un pedido puntual que no generaliza, una aprobación sin ningún comentario de estilo), respondé null.

Respondé ÚNICAMENTE con JSON: {"preference": string | null}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

/**
 * Aprende de lo que el humano dice de verdad (chat, comentarios de
 * aprobación/rechazo) — nunca del booleano aprobado/rechazado solo. Guarda
 * en `brand_memory` (kind: "preference"), tabla que ya existía sin uso
 * (docs/DATABASE.md, docs/AI_AGENTS.md). Fire-and-forget por diseño: nunca
 * debe frenar ni romper el flujo que la dispara (ver callers).
 */
export async function extractBrandPreference(
  supabase: AnySupabaseClient,
  input: { brandId: string; organizationId: string; sourceText: string },
): Promise<void> {
  if (!input.sourceText.trim()) return;

  const { data: run } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "preference-extractor", input: { sourceText: input.sourceText }, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, input.organizationId),
      getCreditBalance(supabase, input.organizationId),
    ]);
    const result = await generateText({
      task: "preference-extraction.extract",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 200,
      maxTokens: 150,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: input.sourceText }],
    });

    const parsed = JSON.parse(stripCodeFence(result.text)) as { preference?: string | null };
    const preference = parsed.preference?.trim() || null;

    if (preference) {
      await supabase.from("brand_memory").insert({ brand_id: input.brandId, kind: "preference", content: preference });
    }

    if (run) {
      await supabase
        .from("agent_runs")
        .update({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: result.costUsd, model_used: result.model, output: { preference } })
        .eq("id", run.id);
      await recordUsage(supabase, {
        organizationId: input.organizationId,
        brandId: input.brandId,
        agentRunId: run.id,
        provider: result.provider,
        model: result.model,
        units: result.inputTokens + result.outputTokens,
        unitType: "token_in",
        costUsd: result.costUsd,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (run) await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), output: { error: message } }).eq("id", run.id);
  }
}

/** Últimas preferencias aprendidas de esta marca, para inyectar en prompts de generación. */
export async function getLearnedPreferences(supabase: AnySupabaseClient, brandId: string, limit = 20): Promise<string[]> {
  const { data } = await supabase
    .from("brand_memory")
    .select("content")
    .eq("brand_id", brandId)
    .eq("kind", "preference")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((row: { content: string }) => row.content);
}
