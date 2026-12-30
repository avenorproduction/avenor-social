import { generateText, type GenerateTextContentBlock } from "@/lib/ai-gateway";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { creativeDirectorOutputSchema, type CreativeDirectorOutput } from "./types";
import type { CopywriterOutput } from "./types";
import { getLearnedPreferences } from "./preference-extractor";

// docs/AI_AGENTS.md § 3 — traduce copy + BrandDNA.visual en instrucciones
// estructuradas; el render en sí no necesita LLM (docs/DESIGN_ENGINE.md § 1).
// El Creative Director ES el "diseñador gráfico" del sistema (pedido directo
// del usuario 2026-12-30) — cuando hay una foto real adjunta, la VE de
// verdad (bloque de imagen, Claude soporta visión) y decide él mismo si
// usarla tal cual o pedir una mejora, nunca un default fijo por código.
const SYSTEM_PROMPT = `Sos el Creative Director (el diseñador gráfico) de Avenor Social. Te paso el copy completo de un post y tenés que decidir qué texto corto va DENTRO de la imagen (1080x1080) — el caption completo nunca entra en una imagen, así que tu trabajo es condensar, no repetir todo.

Reglas:
- "headline": la idea central del post en una frase corta y potente, máximo ~90 caracteres, pensada para leerse en un segundo. Nunca inventes datos que no estén en el copy que te paso. Evitá frases genéricas que podrían ser de cualquier otra marca o rubro — si al leerla no queda claro de qué negocio puntual se trata, es demasiado genérica.
- "highlight": un tag/badge opcional de 1 a 3 palabras (ej: "NUEVO", "ÚLTIMAS UNIDADES", "OFERTA") solo si el copy realmente sugiere una urgencia o novedad real — si no hay base para eso, usá null, no inventes urgencia.
- "layoutFamily": elegí la composición que mejor sirve a ESTE copy puntual, una de:
  - "announcement": título a la izquierda + pill de highlight arriba. Para anuncios/novedades con un highlight real.
  - "quote-minimal": todo centrado, sin pill, más espacio en blanco. Para posts reflexivos, testimoniales o de marca (sin urgencia, sin highlight).
  - "cta-banner": título arriba + una barra de CTA fuerte abajo. Para posts que empujan una acción concreta (agendar, escribir, comprar) — usala cuando el CTA del copy es específico y accionable, no genérico.
- "photoTreatment" y "photoEnhancementStyle": SOLO si te adjunto una foto real (la vas a ver como imagen en este mismo mensaje) — si no hay foto, los dos van en null. Cuando SÍ hay foto: mirala de verdad y elegí "asIs" por defecto (usarla tal cual, sin tocar nada — es lo más seguro). Elegí "enhance" únicamente si la foto tiene un problema concreto y real que una mejora de iluminación/color/nitidez resolvería bien (mala luz, colores apagados, fondo desprolijo) Y el tono de la marca se beneficia de verse más editorial/profesional — nunca "mejores" una foto que ya está bien. Si elegís "enhance", "photoEnhancementStyle" es una frase corta EN INGLÉS describiendo SOLO tratamiento visual (luz, color grading, nitidez) — nunca pidas agregar, sacar o mover objetos reales, ni alterar la identidad de personas.
- Respondé ÚNICAMENTE con JSON: {"headline": string, "highlight": string | null, "layoutFamily": "announcement" | "quote-minimal" | "cta-banner", "photoTreatment": "asIs" | "enhance" | null, "photoEnhancementStyle": string | null}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

/**
 * Prompt de edición de la foto real — mismo patrón que `buildStagingPrompt`
 * en video-producer.ts: plantilla fija con el candado de "nunca inventar
 * geometría/objetos reales", el LLM (Creative Director) solo aporta la frase
 * de estilo. fal.ai nunca dibuja texto/logo encima — eso lo sigue haciendo
 * Satori/Sharp por separado (mismo motivo que video-producer.ts: "no people,
 * no text overlays").
 */
export function buildPhotoEnhancementPrompt(styleDescriptor: string): string {
  return `Enhance this real photograph as a professional photo retoucher would, applying only: ${styleDescriptor}. Treat the input photograph as a locked plate for every real object, person, product and background element in it — zero redraw, zero reinterpretation of content, zero added or removed objects, zero altered identity of any person. Under no circumstances add, remove, move or resize any real object, product, person or background element, and do not add any text, logo, watermark or UI element. The only permitted changes are lighting, color grading, sharpness and overall polish. Deliver a photorealistic result, no text overlays.`;
}

export async function runCreativeDirector(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    copy: CopywriterOutput;
    photoUrl?: string;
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
  const userMessageText = [
    `Título: ${input.copy.title}`,
    `Caption completo: ${input.copy.caption}`,
    `CTA: ${input.copy.cta}`,
    learnedPreferences.length ? `Preferencias que el dueño de la marca expresó en conversaciones anteriores (respetalas):\n- ${learnedPreferences.join("\n- ")}` : null,
    input.photoUrl ? "Te adjunto una foto real para este post (mirala antes de decidir photoTreatment)." : null,
  ]
    .filter(Boolean)
    .join("\n");

  const userContent: GenerateTextContentBlock[] = input.photoUrl
    ? [{ type: "text", text: userMessageText }, { type: "image", url: input.photoUrl }]
    : [{ type: "text", text: userMessageText }];

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, brand.organization_id),
      getCreditBalance(supabase, brand.organization_id),
    ]);
    const result = await generateText({
      task: "creative-director.brief",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: input.photoUrl ? 1800 : 400, // una imagen suma tokens reales de visión, margen conservador
      maxTokens: 500, // 400 alcanzaba sin los campos de foto; con 2 campos más se deja margen real, no a ojo
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userContent }],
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
