import { generateText } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { copywriterOutputSchema, type CopywriterInput, type CopywriterOutput } from "./types";
import { getLearnedPreferences } from "./preference-extractor";

const SYSTEM_PROMPT = `Sos el Copywriter de Avenor Social — generás copy para redes sociales de una marca real.

Reglas que no podés romper:
- Nunca inventes precios, características o disponibilidad que no te den explícitamente en "Datos reales del ítem". Si falta un dato, no lo menciones, no lo inventes.
- Respetá el tono de marca indicado.
- Nunca uses ninguna de las palabras prohibidas de la marca.
- Respondé ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, con esta forma exacta:
{"title": string, "caption": string, "hashtags": string[], "cta": string, "variants": [{"caption": string}]}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

export async function runCopywriter(
  supabase: AnySupabaseClient,
  input: CopywriterInput,
): Promise<{ ok: true; data: CopywriterOutput; costUsd: number } | { ok: false; error: string }> {
  const { data: brand } = await supabase
    .from("brands")
    .select("organization_id")
    .eq("id", input.brandId)
    .single();
  if (!brand) return { ok: false, error: "Marca no encontrada" };

  const { data: profile } = await supabase
    .from("brand_profiles")
    .select("data")
    .eq("brand_id", input.brandId)
    .maybeSingle();
  const tone = (profile?.data as { tone?: string } | null)?.tone ?? "profesional y cercano";
  const forbiddenWords = (profile?.data as { forbiddenWords?: string[] } | null)?.forbiddenWords ?? [];
  const learnedPreferences = await getLearnedPreferences(supabase, input.brandId);

  const { data: run, error: runInsertError } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "copywriter", input: input as never, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runInsertError || !run) return { ok: false, error: runInsertError?.message ?? "No se pudo registrar el agent_run" };

  const userMessage = [
    `Tono de marca: ${tone}`,
    forbiddenWords.length ? `Palabras prohibidas: ${forbiddenWords.join(", ")}` : null,
    `Tipo de contenido: ${input.kind}`,
    `Objetivo: ${input.objective}`,
    `Brief: ${input.brief}`,
    input.itemFacts ? `Datos reales del ítem (no inventar nada fuera de esto): ${JSON.stringify(input.itemFacts)}` : null,
    learnedPreferences.length ? `Preferencias que el dueño de la marca expresó en conversaciones anteriores (respetalas):\n- ${learnedPreferences.join("\n- ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, brand.organization_id),
      getCreditBalance(supabase, brand.organization_id),
    ]);
    const result = await generateText({
      task: "copywriter.generate",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 500,
      maxTokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage }],
    });

    const parsed = copywriterOutputSchema.safeParse(JSON.parse(stripCodeFence(result.text)));
    if (!parsed.success) {
      await supabase
        .from("agent_runs")
        .update({ status: "failed", finished_at: new Date().toISOString(), output: { error: "respuesta no es JSON válido", raw: result.text } })
        .eq("id", run.id);
      return { ok: false, error: "El modelo no devolvió un JSON con la forma esperada" };
    }

    await supabase
      .from("agent_runs")
      .update({
        status: "succeeded",
        finished_at: new Date().toISOString(),
        cost_usd: result.costUsd,
        model_used: result.model,
        output: parsed.data,
      })
      .eq("id", run.id);

    await recordUsage(supabase, {
      organizationId: brand.organization_id,
      brandId: input.brandId,
      agentRunId: run.id,
      provider: result.provider,
      model: result.model,
      units: result.inputTokens + result.outputTokens,
      unitType: "token_in",
      costUsd: result.costUsd,
    });

    return { ok: true, data: parsed.data, costUsd: result.costUsd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), output: { error: message } }).eq("id", run.id);
    return { ok: false, error: message };
  }
}
