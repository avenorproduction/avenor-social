import { generateText, estimateCost, assertBudget } from "@/lib/ai-gateway";
import { animateImageToVideo } from "@/lib/ai-gateway/adapters/fal";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { CAMERA_MOVES } from "@/lib/design/camera-moves";
import { videoProducerOutputSchema, type VideoProducerOutput } from "./types";
import type { CopywriterOutput } from "./types";

// docs/DESIGN_ENGINE.md § 2 "la regla que no se negocia" — se repite textual,
// no es un resumen: es la restricción anti-alucinación que protege la foto
// real (producto/propiedad/plato) de que Kling la reinterprete.
const ANTI_HALLUCINATION =
  "Treat the input photo as a locked background plate for everything that is not the explicitly requested change: the subject's real shape, proportions, logo, label text and color must remain pixel-identical — zero redraw, zero reinterpretation.";
const NEGATIVE_PROMPT = "static camera, no camera movement, distorted geometry, warped logo, warped text, hallucinated objects, morphing shapes, blurry, low quality";

const CAMERA_MOVE_GLOSS: Record<string, string> = {
  "push-in": "acercamiento lento y directo",
  "slide-left": "desplazamiento lateral suave hacia la izquierda",
  "slide-right": "desplazamiento lateral suave hacia la derecha",
  "parallax-left": "desplazamiento lateral con sensación de profundidad, hacia la izquierda",
  "parallax-right": "desplazamiento lateral con sensación de profundidad, hacia la derecha",
  "steadicam-walkthrough": "recorrido caminando, con el leve balanceo orgánico de un estabilizador",
  "gimbal-lateral-glide": "deslizamiento lateral muy estable, sin rebote vertical",
  "reveal-around-doorway": "revelado rodeando un obstáculo en primer plano",
  "window-approach-reveal": "acercamiento que agranda el punto focal progresivamente",
  "vertical-tilt-ceiling-to-floor": "barrido vertical de arriba a abajo",
  "slow-orbit": "órbita lenta alrededor de un punto central",
  "pullback-reveal": "alejamiento que revela la escena completa",
  "crane-jib-rise": "elevación de cámara combinada con avance",
  "low-angle-glide": "deslizamiento en ángulo bajo, resalta textura y materiales",
};

const SYSTEM_PROMPT = `Sos el Video Producer de Avenor Social. Te paso el copy de un post real (con una foto real ya cargada por el usuario, que vos no ves ni describís) y tenés que elegir qué movimiento de cámara acompaña mejor el tono del post — la foto en sí nunca se redibuja ni se reinterpreta, solo se le da movimiento.

Movimientos disponibles (elegí exactamente una clave, tal cual está escrita):
${Object.entries(CAMERA_MOVE_GLOSS)
  .map(([key, gloss]) => `- "${key}": ${gloss}`)
  .join("\n")}

Reglas:
- Elegí el movimiento que mejor acompañe el tono real del copy (ej: algo urgente/dinámico pide un movimiento más directo; algo reflexivo/elegante pide algo más lento).
- "reasoning": una oración corta explicando por qué.
- Respondé ÚNICAMENTE con JSON: {"cameraMove": string, "reasoning": string}`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

export async function runVideoProducer(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    organizationId: string;
    copy: CopywriterOutput;
    startImageUrl: string;
  },
): Promise<{ ok: true; data: VideoProducerOutput; videoUrl: string; costUsd: number } | { ok: false; error: string }> {
  const { data: run, error: runInsertError } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "video-producer", input: input.copy as never, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runInsertError || !run) return { ok: false, error: runInsertError?.message ?? "No se pudo registrar el agent_run" };

  const userMessage = [`Título: ${input.copy.title}`, `Caption completo: ${input.copy.caption}`, `CTA: ${input.copy.cta}`].join("\n");

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, input.organizationId),
      getCreditBalance(supabase, input.organizationId),
    ]);

    const llmResult = await generateText({
      task: "video-producer.shotlist",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 500,
      maxTokens: 300,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage }],
    });

    const parsed = videoProducerOutputSchema.safeParse(JSON.parse(stripCodeFence(llmResult.text)));
    if (!parsed.success || !(parsed.data.cameraMove in CAMERA_MOVES)) {
      await supabase
        .from("agent_runs")
        .update({ status: "failed", finished_at: new Date().toISOString(), output: { error: "respuesta no es JSON válido o la clave de movimiento no existe", raw: llmResult.text } })
        .eq("id", run.id);
      return { ok: false, error: "El modelo no eligió un movimiento de cámara válido" };
    }

    await recordUsage(supabase, {
      organizationId: input.organizationId,
      brandId: input.brandId,
      agentRunId: run.id,
      provider: llmResult.provider,
      model: llmResult.model,
      units: llmResult.inputTokens + llmResult.outputTokens,
      unitType: "token_in",
      costUsd: llmResult.costUsd,
    });

    // Chequeo de presupuesto REAL para el video (Kling cobra por segundo,
    // no por token — se vuelve a leer el saldo porque la llamada de arriba
    // ya lo descontó) antes de disparar el job real y potencialmente
    // esperar minutos para enterarse de que no alcanzaba.
    const videoBudget = await getCreditBalance(supabase, input.organizationId);
    const estimated = estimateCost({ task: "video.generate", planKey, remainingBudgetUsd: videoBudget, estimatedUnits: 5, unitType: "video_second" });
    assertBudget(estimated.estimatedCostUsd, videoBudget);

    const prompt = `${CAMERA_MOVES[parsed.data.cameraMove]}. ${ANTI_HALLUCINATION}`;
    const videoResult = await animateImageToVideo({
      startImageUrl: input.startImageUrl,
      prompt,
      negativePrompt: NEGATIVE_PROMPT,
      durationSeconds: "5",
    });

    await recordUsage(supabase, {
      organizationId: input.organizationId,
      brandId: input.brandId,
      agentRunId: run.id,
      provider: "fal",
      model: "fal-ai/kling-video/v3/pro/image-to-video",
      units: videoResult.durationSeconds,
      unitType: "video_second",
      costUsd: videoResult.costUsd,
    });

    await supabase
      .from("agent_runs")
      .update({
        status: "succeeded",
        finished_at: new Date().toISOString(),
        cost_usd: llmResult.costUsd + videoResult.costUsd,
        model_used: llmResult.model,
        output: { ...parsed.data, videoUrl: videoResult.videoUrl },
      })
      .eq("id", run.id);

    return { ok: true, data: parsed.data, videoUrl: videoResult.videoUrl, costUsd: llmResult.costUsd + videoResult.costUsd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), output: { error: message } }).eq("id", run.id);
    return { ok: false, error: message };
  }
}
