import { generateText } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { directorOutputSchema, type DirectorOutput } from "./types";
import type { BrandDNA } from "@/lib/schemas/brand-dna";

// docs/AI_AGENTS.md § 1 — v1 honesto: sin `web_search` (no hay integración
// de búsqueda todavía) ni `brand_memory` (nada escribe ahí todavía, la
// tabla existe pero está vacía) ni cola para encadenar agentes
// automáticamente (no hay BullMQ corriendo todavía, docs/DECISIONS.md). El
// Director de hoy razona solo con la BrandDNA real guardada — nunca
// "research" inventado — y propone un plan que el usuario dispara a mano
// desde Content Studio, uno por uno, reusando el pipeline ya construido.
const SYSTEM_PROMPT = `Sos el AI Marketing Director de Avenor Social. Te paso la identidad de marca completa (BrandDNA) de una marca real y tenés que proponer un plan de contenido para las próximas 2 semanas.

Reglas que no podés romper:
- Nunca inventes información de la marca que no esté en la BrandDNA que te paso (productos, precios, promociones, ubicación) — si falta un dato, no lo asumas.
- El plan tiene que variar de "pillar" (eje temático: por ejemplo prueba social, educativo, producto, detrás de escena) — no repitas el mismo ángulo en todos los items.
- Las fechas sugeridas son a partir de hoy, en formato ISO (YYYY-MM-DD).
- Como mucho 6 items en "contentPlan", y cada "brief" tiene que ser 2-3 oraciones — es un brief para el Copywriter, no el copy final.
- "budgetAllocatedUsd" es tu estimación de costo de generación de IA para ejecutar este plan (copy + diseño por cada item), no presupuesto de pauta.
- "risks" son riesgos reales y específicos de este plan (ej: "sin fotos de producto reales, el diseño va a depender de texto solo"), no genéricos.
- Respondé ÚNICAMENTE con JSON: {"strategySummary": string, "contentPlan": [{"kind": "post"|"story"|"carousel"|"reel", "pillar": string, "objective": string, "suggestedDate": string, "brief": string}], "budgetAllocatedUsd": number, "risks": string[]}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

function describeBrandDna(dna: Partial<BrandDNA> | null): string {
  if (!dna) return "Todavía no hay BrandDNA cargada para esta marca.";
  return [
    `Nombre: ${dna.name ?? "(sin definir)"}`,
    dna.industry ? `Rubro: ${dna.industry}` : null,
    dna.location ? `Ubicación: ${dna.location}` : null,
    dna.productsAndServices ? `Productos/servicios: ${dna.productsAndServices}` : null,
    dna.targetAudience ? `Público objetivo: ${dna.targetAudience}` : null,
    dna.tone ? `Tono: ${dna.tone}` : null,
    dna.valueProposition ? `Propuesta de valor: ${dna.valueProposition}` : null,
    dna.differentiators?.length ? `Diferenciadores: ${dna.differentiators.join(", ")}` : null,
    dna.commercialGoals?.length ? `Objetivos comerciales: ${dna.commercialGoals.join(", ")}` : null,
    dna.forbiddenWords?.length ? `Palabras prohibidas: ${dna.forbiddenWords.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function runDirector(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    trigger?: "manual" | "cron";
  },
): Promise<{ ok: true; data: DirectorOutput; costUsd: number; workflowRunId: string } | { ok: false; error: string }> {
  const { data: brand } = await supabase.from("brands").select("organization_id").eq("id", input.brandId).single();
  if (!brand) return { ok: false, error: "Marca no encontrada" };

  const { data: profile } = await supabase.from("brand_profiles").select("data").eq("brand_id", input.brandId).maybeSingle();
  const dna = (profile?.data as Partial<BrandDNA> | null) ?? null;

  const { data: workflowRun, error: workflowInsertError } = await supabase
    .from("workflow_runs")
    .insert({ brand_id: input.brandId, workflow_key: "director.plan", status: "running", trigger: input.trigger ?? "manual", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (workflowInsertError || !workflowRun) return { ok: false, error: workflowInsertError?.message ?? "No se pudo registrar el workflow_run" };

  const { data: run, error: runInsertError } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "director", input: (dna ?? {}) as never, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runInsertError || !run) return { ok: false, error: runInsertError?.message ?? "No se pudo registrar el agent_run" };

  const userMessage = `Hoy es ${new Date().toISOString().slice(0, 10)}.\n\nBrandDNA:\n${describeBrandDna(dna)}`;

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, brand.organization_id),
      getCreditBalance(supabase, brand.organization_id),
    ]);
    const result = await generateText({
      task: "director.plan",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 500,
      // Un plan de hasta 10 items con brief detallado por item no entra en
      // 1536 tokens — se vio truncar la respuesta a mitad de un string JSON
      // en la primera corrida real del smoke test (scripts/test-director.mjs).
      // Con el prompt ya acotado a 6 items/brief corto, 4096 alcanza con
      // margen, pero se deja en 6144 como colchón real (medido, no a ojo).
      maxTokens: 6144,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage }],
    });

    const parsed = directorOutputSchema.safeParse(JSON.parse(stripCodeFence(result.text)));
    if (!parsed.success) {
      await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), output: { error: "respuesta no es JSON válido", raw: result.text } }).eq("id", run.id);
      await supabase.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString() }).eq("id", workflowRun.id);
      return { ok: false, error: "El modelo no devolvió un JSON con la forma esperada" };
    }

    await supabase
      .from("agent_runs")
      .update({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: result.costUsd, model_used: result.model, output: parsed.data })
      .eq("id", run.id);
    await supabase.from("workflow_runs").update({ status: "succeeded", finished_at: new Date().toISOString(), context: parsed.data }).eq("id", workflowRun.id);

    await recordUsage(supabase, {
      organizationId: brand.organization_id,
      brandId: input.brandId,
      agentRunId: run.id,
      workflowRunId: workflowRun.id,
      provider: result.provider,
      model: result.model,
      units: result.inputTokens + result.outputTokens,
      unitType: "token_in",
      costUsd: result.costUsd,
    });

    return { ok: true, data: parsed.data, costUsd: result.costUsd, workflowRunId: workflowRun.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), output: { error: message } }).eq("id", run.id);
    await supabase.from("workflow_runs").update({ status: "failed", finished_at: new Date().toISOString() }).eq("id", workflowRun.id);
    return { ok: false, error: message };
  }
}
