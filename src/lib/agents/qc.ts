import { generateText } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import type { CopywriterOutput } from "./types";

export type QcResult = { approved: true } | { approved: false; reason: string };

const INSTAGRAM_CAPTION_HARD_LIMIT = 2200;

/**
 * Quality Controller — docs/AI_AGENTS.md § 5. Paso determinista primero
 * (barato, sin LLM); el paso de LLM (segunda opinión, Haiku por ser barato)
 * solo corre si el determinista ya pasó — nunca aprueba automáticamente lo
 * que el determinista ya rechazó.
 *
 * Alcance real de hoy: el esquema todavía no linkea content_items a un
 * brand_item concreto, así que el chequeo de "el precio en el copy matchea
 * el ítem real" (docs/AI_AGENTS.md lo menciona) no se puede hacer todavía de
 * forma estructurada — se deja para cuando exista esa relación. Lo que sí
 * corre: palabras prohibidas de la marca, y un límite duro de longitud.
 */
export async function runQualityControl(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    contentItemId: string;
    copy: CopywriterOutput;
  },
): Promise<QcResult> {
  const { data: run } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "qc", input: { contentItemId: input.contentItemId }, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();

  const { data: profile } = await supabase.from("brand_profiles").select("data").eq("brand_id", input.brandId).maybeSingle();
  const brandData = profile?.data as { name?: string; forbiddenWords?: string[] } | null;
  const brandName = brandData?.name ?? "la marca";
  const forbiddenWords = brandData?.forbiddenWords ?? [];

  const deterministic = runDeterministicChecks(input.copy, forbiddenWords);
  if (!deterministic.approved) {
    if (run) await finishRun(supabase, run.id, "failed", { approved: false, reason: deterministic.reason, step: "deterministic" });
    return deterministic;
  }

  let llmVerdict: QcResult;
  try {
    const result = await generateText({
      task: "qc.review",
      planKey: "professional",
      remainingBudgetUsd: 0.1,
      estimatedInputTokens: 300,
      // Bug real encontrado en vivo (no por build/lint): claude-haiku-5-5
      // emite un bloque de "extended thinking" ANTES del JSON de respuesta
      // (~110 tokens en pruebas reales) — con maxTokens: 200 ese thinking
      // se comía casi todo el presupuesto y cortaba el JSON a mitad de
      // string, lo que el catch de abajo interpretaba como "no aprobado"
      // (fail-safe) aunque el copy nunca había sido juzgado de verdad.
      // 500 deja margen real medido (127 tokens totales en la prueba que
      // encontró el bug), no puesto a ojo.
      maxTokens: 500,
      system:
        `Sos un control de calidad de marketing. Te paso un copy generado para "${brandName}". ` +
        `Juzgá solo dos cosas: (1) ¿es coherente con una comunicación de marca profesional? (2) ¿promete o insinúa algo que suene engañoso o no verificable? ` +
        `Respondé ÚNICAMENTE con JSON: {"approved": boolean, "reason": string (en español, breve, solo si approved es false)}`,
      messages: [{ role: "user", content: JSON.stringify(input.copy) }],
    });
    const parsed = JSON.parse(result.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    llmVerdict = parsed.approved === true ? { approved: true } : { approved: false, reason: parsed.reason || "El control de calidad no aprobó el contenido" };
  } catch (err) {
    // Fail-safe: si el paso de LLM falla (no parsea, error de red, etc.) no
    // se aprueba en automático — mejor un falso rechazo que dejar pasar algo
    // sin revisar.
    llmVerdict = { approved: false, reason: `El control de calidad no pudo evaluar el contenido: ${err instanceof Error ? err.message : String(err)}` };
  }

  if (run) await finishRun(supabase, run.id, llmVerdict.approved ? "succeeded" : "failed", { step: "llm", ...llmVerdict });
  return llmVerdict;
}

function runDeterministicChecks(copy: CopywriterOutput, forbiddenWords: string[]): QcResult {
  if (!copy.title.trim() || !copy.caption.trim()) {
    return { approved: false, reason: "Falta título o caption" };
  }
  if (copy.caption.length > INSTAGRAM_CAPTION_HARD_LIMIT) {
    return { approved: false, reason: `El caption supera el límite de Instagram (${copy.caption.length}/${INSTAGRAM_CAPTION_HARD_LIMIT} caracteres)` };
  }

  const fullText = `${copy.title} ${copy.caption} ${copy.hashtags.join(" ")} ${copy.cta}`.toLowerCase();
  for (const word of forbiddenWords) {
    if (word.trim() && fullText.includes(word.trim().toLowerCase())) {
      return { approved: false, reason: `Contiene una palabra prohibida de la marca: "${word}"` };
    }
  }

  return { approved: true };
}

async function finishRun(
  supabase: AnySupabaseClient,
  runId: string,
  status: "succeeded" | "failed",
  output: Record<string, unknown>,
) {
  await supabase.from("agent_runs").update({ status, finished_at: new Date().toISOString(), output }).eq("id", runId);
}
