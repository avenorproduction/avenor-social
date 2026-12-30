import { generateText } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { creativeDirectorOutputSchema, type CreativeDirectorOutput } from "./types";
import type { CopywriterOutput } from "./types";
import { getLearnedPreferences } from "./preference-extractor";

// docs/AI_AGENTS.md § 3 — traduce copy + BrandDNA.visual en instrucciones
// estructuradas; el render en sí no necesita LLM (docs/DESIGN_ENGINE.md § 1).
const SYSTEM_PROMPT = `Sos el Creative Director de Avenor Social. Te paso el copy completo de un post y tenés que decidir qué texto corto va DENTRO de la imagen (1080x1080) — el caption completo nunca entra en una imagen, así que tu trabajo es condensar, no repetir todo.

Reglas:
- "headline": la idea central del post en una frase corta y potente, máximo ~90 caracteres, pensada para leerse en un segundo. Nunca inventes datos que no estén en el copy que te paso.
- "highlight": un tag/badge opcional de 1 a 3 palabras (ej: "NUEVO", "ÚLTIMAS UNIDADES", "OFERTA") solo si el copy realmente sugiere una urgencia o novedad real — si no hay base para eso, usá null, no inventes urgencia.
- "layoutFamily": elegí la composición que mejor sirve a ESTE copy puntual, una de:
  - "announcement": título a la izquierda + pill de highlight arriba. Para anuncios/novedades con un highlight real.
  - "quote-minimal": todo centrado, sin pill, más espacio en blanco. Para posts reflexivos, testimoniales o de marca (sin urgencia, sin highlight).
  - "cta-banner": título arriba + una barra de CTA fuerte abajo. Para posts que empujan una acción concreta (agendar, escribir, comprar) — usala cuando el CTA del copy es específico y accionable, no genérico.
- Respondé ÚNICAMENTE con JSON: {"headline": string, "highlight": string | null, "layoutFamily": "announcement" | "quote-minimal" | "cta-banner"}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

export async function runCreativeDirector(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    copy: CopywriterOutput;
  },
): Promise<{ ok: true; data: CreativeDirectorOutput; costUsd: number } | { ok: false; error: string }> {
  const { data: brand } = await supabase.from("brands").select("organization_id").eq("id", input.brandId).single();
  if (!brand) return { ok: false, error: "Marca no encontrada" };

  const { data: run, error: runInsertError } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "creative-director", input: input.copy as never, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runInsertError || !run) return { ok: false, error: runInsertError?.message ?? "No se pudo registrar el agent_run" };

  const learnedPreferences = await getLearnedPreferences(supabase, input.brandId);
  const userMessage = [
    `Título: ${input.copy.title}`,
    `Caption completo: ${input.copy.caption}`,
    `CTA: ${input.copy.cta}`,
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
      task: "creative-director.brief",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 400,
      maxTokens: 400, // 300 alcanzaba para headline+highlight; con layoutFamily sumado se deja margen real, no a ojo (mismo tipo de truncation que se vio en director.ts)
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage }],
    });

    const parsed = creativeDirectorOutputSchema.safeParse(JSON.parse(stripCodeFence(result.text)));
    if (!parsed.success) {
      await supabase
        .from("agent_runs")
        .update({ status: "failed", finished_at: new Date().toISOString(), output: { error: "respuesta no es JSON válido", raw: result.text } })
        .eq("id", run.id);
      return { ok: false, error: "El modelo no devolvió un JSON con la forma esperada" };
    }

    await supabase
      .from("agent_runs")
      .update({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: result.costUsd, model_used: result.model, output: parsed.data })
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
