import { generateText } from "@/lib/ai-gateway";
import { animateImageToVideo, stageRoomImage } from "@/lib/ai-gateway/adapters/fal";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { getCreditBalance, recordUsage } from "@/lib/billing/credits";
import { getOrgPlanKey } from "@/lib/billing/plan";
import { CAMERA_MOVES } from "@/lib/design/camera-moves";
import { propertyVideoPlanSchema, type PropertyVideoPlan } from "./types";
import type { CopywriterOutput } from "./types";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

// docs/DESIGN_ENGINE.md § 2 "Virtual staging" — mismo mecanismo que
// avenor-ai supabase/functions/stage-room, mismo prompt (nunca inventa
// geometría, solo agrega muebles/decoración reales).
function buildStagingPrompt(stylePrompt: string): string {
  return `Virtually stage this room as a professional real-estate stylist would, furnishing it with ${stylePrompt}: place furniture, soft furnishings and decor at a scale and perspective that matches the existing lens and camera height exactly, grounding every piece with accurate contact shadows and soft ambient occlusion where it meets the floor, and rendering materials with real texture — visible wood grain, woven fabric, rug pile, matte versus satin finishes — lit consistently with the room's existing light direction and color temperature, with no mismatched shadow angles or color casts. Treat the input photograph as a locked background plate for everything that is not new furniture: every wall, window, door, wall corner, ceiling line, floor line, molding and camera angle must remain in the exact same pixel position as the input — zero redraw, zero reinterpretation of the room's geometry. Under no circumstances add, remove, resize or move any window, door or wall, and do not alter the floor plan, room shape, perspective or lens framing in any way. The only permitted addition is furniture and decor placed realistically within the existing, unaltered room shell. Deliver a photorealistic real-estate listing photograph — no people, no text overlays.`;
}

// Decisión 2026-12-29 (feedback real del usuario viendo el primer video:
// "se nota que es IA... sobre todo las transiciones"): se sacó el efecto de
// "la habitación se llena de muebles en cámara" que tenía la v1 (calcado de
// avenor-ai animate-room). Ese efecto es vistoso pero no existe en ningún
// video inmobiliario real — es el tell más obvio de IA. Ahora Kling anima
// la imagen YA AMUEBLADA (el resultado de Nano Banana Pro), con un simple
// recorrido de cámara — el mismo tipo de shot que graba un videomaker real.
// Esto también simplifica el pipeline: ya no hace falta que Claude describa
// el amoblado para guiar la animación (Kling ve los muebles reales en la
// imagen de partida), así que se sacó ese paso entero.
function buildWalkthroughPrompt(cameraMoveKey: string): string {
  const movePhrase = CAMERA_MOVES[cameraMoveKey] ?? CAMERA_MOVES["push-in"];
  return (
    `${movePhrase} through this fully furnished, professionally staged room, shot as a real-estate listing video with ` +
    "professional stabilized camera equipment (gimbal or steadicam rig) — never handheld. The camera moves " +
    "smoothly and continuously from the very first frame to the last, at a natural walking pace, completely free " +
    "of handheld shake, bounce, sway or wobble: a real-estate videographer's stabilized shot, not a phone held in " +
    "someone's hand. Never static, never pausing, never speeding up or slowing down abruptly. Every piece of " +
    "furniture, every wall, window, door, ceiling line and floor line stays exactly as shown, fixed in place — " +
    "nothing appears, disappears, moves, warps or changes shape or position during the shot; only the camera " +
    "moves through the space. Lighting, shadows and reflections stay physically consistent and stable throughout, " +
    "with no flicker. No people in frame, no text overlays, no watermark."
  );
}

const WALKTHROUGH_NEGATIVE_PROMPT =
  "static camera, locked-off shot, tripod lock, no camera movement, camera freezes partway through, frozen frame, still photo, camera stops moving before the end, handheld shake, handheld wobble, camera bounce, camera sway, shaky cam, unstable footage, amateur handheld video, jerky motion, sudden speed changes, jump cut, warped architecture, bending walls, melting geometry, changed room layout, changed floor plan, shifting perspective, morphing furniture, furniture appearing, furniture disappearing, flickering geometry, inconsistent reflections, mismatched shadow direction, blurry, low quality, people, text overlays, watermark, logo";

// docs/DESIGN_ENGINE.md § 2 "Tendencias reales de video inmobiliario" —
// investigación real con fuentes, no una estética genérica inventada.
const TREND_BRIEFING = `Tendencias reales de video inmobiliario (2026, con fuentes citadas en docs/DESIGN_ENGINE.md):
- Vertical 9:16 es el formato estándar para Reels/TikTok, no una opción — por eso cada foto ya se recorta a 9:16 antes de este paso.
- Ritmo rápido: preferí movimientos de cámara que transmitan avance/recorrido continuo (steadicam-walkthrough, push-in, slide, parallax) por sobre movimientos lentos y contemplativos (slow-orbit, pullback-reveal) salvo que el ambiente puntual lo pida (ej: un ambiente muy amplio puede justificar un orbit lento).
- Autenticidad por sobre producción pulida: el estilo de amoblado tiene que ser realista y vendible, no una fantasía — nunca algo que contradiga lo que la marca y el copy ya afirman.
- El recorrido completo (varios ambientes, cada uno con su propio movimiento) reemplaza a una visita presencial — por eso cada ambiente necesita un movimiento distinto al de sus vecinos en la lista, para que el recorrido completo no se sienta repetitivo.`;

function stripCodeFence(text: string): string {
  return text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

// Mínimo real de fal.ai (Nano Banana Pro y Kling rechazan con 422 por debajo
// de esto) — bug real encontrado en vivo (2026-12-28): una foto cuadrada o
// poco vertical, al recortarse a 9:16, puede perder ancho por debajo de este
// piso aunque la foto original fuera grande. Se valida ACÁ, con un mensaje
// claro, en vez de dejar que fal.ai lo rechace con un 422 críptico.
const FAL_MIN_DIMENSION_PX = 300;

/** Recorta (nunca deforma) una foto real a 9:16 — formato estándar de Reels/TikTok (docs/DESIGN_ENGINE.md § 2). */
async function cropTo9x16(buffer: Buffer, roomLabel: string): Promise<Buffer> {
  const image = sharp(buffer);
  const meta = await image.metadata();
  const width = meta.width ?? 1080;
  const height = meta.height ?? 1920;
  const targetRatio = 9 / 16;
  let cropWidth = width;
  let cropHeight = height;
  if (width / height > targetRatio) {
    cropWidth = Math.round(height * targetRatio);
  } else {
    cropHeight = Math.round(width / targetRatio);
  }
  if (cropWidth < FAL_MIN_DIMENSION_PX || cropHeight < FAL_MIN_DIMENSION_PX) {
    throw new Error(
      `La foto de "${roomLabel}" es muy chica para generar video: recortada a 9:16 queda en ${cropWidth}x${cropHeight}px, por debajo del mínimo de ${FAL_MIN_DIMENSION_PX}x${FAL_MIN_DIMENSION_PX}px que exige fal.ai. Subí una foto de mayor resolución para este ambiente.`,
    );
  }
  return image
    .extract({ left: Math.floor((width - cropWidth) / 2), top: Math.floor((height - cropHeight) / 2), width: cropWidth, height: cropHeight })
    .jpeg({ quality: 90 })
    .toBuffer();
}

function toDataUri(buffer: Buffer, contentType: string): string {
  return `data:${contentType};base64,${buffer.toString("base64")}`;
}

/** Concatena los clips de cada ambiente en un solo video final — FFmpeg, concat demuxer (stream copy, todos los clips salen del mismo modelo/resolución). */
async function concatenateClips(clipBuffers: Buffer[]): Promise<Buffer> {
  if (clipBuffers.length === 1) return clipBuffers[0];

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "avenor-video-"));
  try {
    const clipPaths: string[] = [];
    for (let i = 0; i < clipBuffers.length; i++) {
      const p = path.join(tmpDir, `clip-${i}.mp4`);
      await fs.writeFile(p, clipBuffers[i]);
      clipPaths.push(p);
    }
    const listPath = path.join(tmpDir, "list.txt");
    await fs.writeFile(listPath, clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
    const outPath = path.join(tmpDir, "final.mp4");
    await execFileAsync(ffmpegPath as string, ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outPath]);
    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

export type VideoProducerPhotoInput = { storageKey: string; label: string | null };

/**
 * Video Producer — docs/AI_AGENTS.md § 4. Para inmobiliarias/productos con
 * fotos reales por ambiente: amuebla virtualmente cada ambiente (Nano
 * Banana Pro) y anima un recorrido de cámara sobre la imagen YA amueblada
 * (Kling v3 Pro, guiado por un movimiento de cámara elegido según
 * tendencias reales de video inmobiliario) — no un efecto de "aparición"
 * de muebles, que se sacó por feedback real (se notaba como IA). Concatena
 * todos los ambientes en un solo video de propiedad completo (FFmpeg). Con
 * una sola foto, el resultado es un solo clip (sin concatenar) — mismo
 * mecanismo, un ambiente nada más.
 */
export async function runVideoProducer(
  supabase: AnySupabaseClient,
  input: {
    brandId: string;
    organizationId: string;
    copy: CopywriterOutput;
    photos: VideoProducerPhotoInput[];
  },
): Promise<{ ok: true; data: PropertyVideoPlan; videoBuffer: Buffer; costUsd: number } | { ok: false; error: string }> {
  if (input.photos.length === 0) return { ok: false, error: "No hay fotos reales para producir el video" };

  const { data: run, error: runInsertError } = await supabase
    .from("agent_runs")
    .insert({ brand_id: input.brandId, agent_key: "video-producer", input: input.copy as never, status: "running", started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runInsertError || !run) return { ok: false, error: runInsertError?.message ?? "No se pudo registrar el agent_run" };

  let totalCostUsd = 0;

  try {
    const [planKey, remainingBudgetUsd] = await Promise.all([
      getOrgPlanKey(supabase, input.organizationId),
      getCreditBalance(supabase, input.organizationId),
    ]);

    const roomLabels = input.photos.map((p, i) => p.label || `Ambiente ${i + 1}`);
    const systemPrompt = `Sos el Video Producer de Avenor Social. Te paso el copy de un post real de una propiedad y la lista de ambientes con foto real disponible. Tenés que decidir UN estilo de amoblado para toda la propiedad (consistente entre ambientes) y, para cada ambiente, un movimiento de cámara.

${TREND_BRIEFING}

Movimientos disponibles (elegí una clave exacta por ambiente, no se puede repetir el mismo movimiento en dos ambientes consecutivos de la lista):
${Object.keys(CAMERA_MOVES)
  .map((key) => `- "${key}"`)
  .join("\n")}

Ambientes de esta propiedad, en orden: ${roomLabels.join(", ")}.

Reglas:
- "stagingStyle": una frase en inglés describiendo el estilo de amoblado (ej: "warm minimalist style with light wood tones and neutral linen textures") — tiene que ser vendible y realista, acorde al copy.
- "rooms": un item por ambiente, en el mismo orden que la lista de arriba, con "label" (el mismo nombre de la lista), "cameraMove" (una clave válida) y "reasoning" (una oración corta).
- Respondé ÚNICAMENTE con JSON: {"stagingStyle": string, "rooms": [{"label": string, "cameraMove": string, "reasoning": string}]}`;

    const userMessage = `Título: ${input.copy.title}\nCaption completo: ${input.copy.caption}\nCTA: ${input.copy.cta}`;

    const planResult = await generateText({
      task: "video-producer.shotlist",
      planKey,
      remainingBudgetUsd,
      estimatedInputTokens: 600,
      maxTokens: 800,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
    });
    totalCostUsd += planResult.costUsd;
    await recordUsage(supabase, {
      organizationId: input.organizationId,
      brandId: input.brandId,
      agentRunId: run.id,
      provider: planResult.provider,
      model: planResult.model,
      units: planResult.inputTokens + planResult.outputTokens,
      unitType: "token_in",
      costUsd: planResult.costUsd,
    });

    const parsedPlan = propertyVideoPlanSchema.safeParse(JSON.parse(stripCodeFence(planResult.text)));
    if (!parsedPlan.success || parsedPlan.data.rooms.length !== input.photos.length) {
      await supabase
        .from("agent_runs")
        .update({ status: "failed", finished_at: new Date().toISOString(), cost_usd: totalCostUsd, output: { error: "el plan no es válido o no cubre todos los ambientes", raw: planResult.text } })
        .eq("id", run.id);
      return { ok: false, error: "El Video Producer no pudo armar un plan válido para esta propiedad" };
    }
    const plan = parsedPlan.data;
    const stagingPrompt = buildStagingPrompt(plan.stagingStyle);

    const clipBuffers: Buffer[] = [];
    for (let i = 0; i < input.photos.length; i++) {
      const photo = input.photos[i];
      const roomPlan = plan.rooms[i];
      const cameraMove = roomPlan.cameraMove in CAMERA_MOVES ? roomPlan.cameraMove : "push-in";

      const { data: originalBlob, error: downloadError } = await supabase.storage.from("brand-media").download(photo.storageKey);
      if (downloadError || !originalBlob) throw new Error(`No se pudo leer la foto real de "${roomPlan.label}": ${downloadError?.message ?? "sin datos"}`);
      const originalBuffer = Buffer.from(await originalBlob.arrayBuffer());
      const croppedBuffer = await cropTo9x16(originalBuffer, roomPlan.label);
      const croppedDataUri = toDataUri(croppedBuffer, "image/jpeg");

      const stageResult = await stageRoomImage({ imageUrl: croppedDataUri, prompt: stagingPrompt });
      totalCostUsd += stageResult.costUsd;
      await recordUsage(supabase, {
        organizationId: input.organizationId,
        brandId: input.brandId,
        agentRunId: run.id,
        provider: "fal",
        model: "fal-ai/nano-banana-pro/edit",
        units: 1,
        unitType: "image",
        costUsd: stageResult.costUsd,
      });

      const durationSeconds = input.photos.length > 1 ? "4" : "5"; // docs/DESIGN_ENGINE.md § 2: ritmo más rápido con varios ambientes
      const animateResult = await animateImageToVideo({
        startImageUrl: stageResult.imageUrl, // la imagen YA amueblada, no la original vacía — ver nota en buildWalkthroughPrompt
        prompt: buildWalkthroughPrompt(cameraMove),
        negativePrompt: WALKTHROUGH_NEGATIVE_PROMPT,
        durationSeconds,
        cfgScale: 0.7,
        generateAudio: false,
      });
      totalCostUsd += animateResult.costUsd;
      await recordUsage(supabase, {
        organizationId: input.organizationId,
        brandId: input.brandId,
        agentRunId: run.id,
        provider: "fal",
        model: "fal-ai/kling-video/v3/pro/image-to-video",
        units: animateResult.durationSeconds,
        unitType: "video_second",
        costUsd: animateResult.costUsd,
      });

      const clipBytes = await fetch(animateResult.videoUrl).then((r) => r.arrayBuffer());
      clipBuffers.push(Buffer.from(clipBytes));
    }

    const finalVideoBuffer = await concatenateClips(clipBuffers);

    await supabase
      .from("agent_runs")
      .update({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: totalCostUsd, model_used: planResult.model, output: plan })
      .eq("id", run.id);

    return { ok: true, data: plan, videoBuffer: finalVideoBuffer, costUsd: totalCostUsd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("agent_runs").update({ status: "failed", finished_at: new Date().toISOString(), cost_usd: totalCostUsd, output: { error: message } }).eq("id", run.id);
    return { ok: false, error: message };
  }
}
