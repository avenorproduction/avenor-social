import { getPrice } from "../pricing";

const KLING_V3_PRO_IMAGE_TO_VIDEO = "fal-ai/kling-video/v3/pro/image-to-video";
const NANO_BANANA_PRO_EDIT = "fal-ai/nano-banana-pro/edit";
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 100; // ~5 minutos — Kling v3 Pro suele tardar 1-3 min reales

function getFalKey(): string {
  const key = process.env.FAL_AI_API_KEY;
  if (!key) {
    throw new Error("FAL_AI_API_KEY no está configurada — el AI Gateway necesita esta variable de entorno para llamar a fal.ai de verdad.");
  }
  return key;
}

type FalSubmitResponse = { request_id: string; status_url: string; response_url: string };
type FalStatusResponse = { status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED"; error?: string };

/**
 * Patrón de cola real de fal.ai (verificado contra la documentación real
 * del modelo, no adivinado): se envía el job, se usan los `status_url`/
 * `response_url` que la propia respuesta de submit devuelve (nunca se
 * arman esas URLs a mano — fal no documenta el path exacto como estable),
 * y se poll-ea hasta `COMPLETED`.
 */
async function submitAndWaitForFalJob<TResult>(modelId: string, body: Record<string, unknown>): Promise<TResult> {
  const key = getFalKey();
  const submitRes = await fetch(`https://queue.fal.run/${modelId}`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!submitRes.ok) {
    throw new Error(`fal.ai rechazó el job (${modelId}): ${submitRes.status} ${await submitRes.text()}`);
  }
  const submitted = (await submitRes.json()) as FalSubmitResponse;

  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const statusRes = await fetch(submitted.status_url, { headers: { Authorization: `Key ${key}` } });
    const status = (await statusRes.json()) as FalStatusResponse;
    if (status.status === "COMPLETED") {
      const resultRes = await fetch(submitted.response_url, { headers: { Authorization: `Key ${key}` } });
      if (!resultRes.ok) throw new Error(`fal.ai completó el job pero no se pudo leer el resultado: ${resultRes.status} ${await resultRes.text()}`);
      return (await resultRes.json()) as TResult;
    }
    if (status.status !== "IN_QUEUE" && status.status !== "IN_PROGRESS") {
      throw new Error(`fal.ai devolvió un estado inesperado para el job ${modelId}: ${JSON.stringify(status)}`);
    }
  }
  throw new Error(`fal.ai no terminó el job ${modelId} después de ${(MAX_POLL_ATTEMPTS * POLL_INTERVAL_MS) / 1000}s`);
}

export type AnimateImageToVideoInput = {
  startImageUrl: string;
  prompt: string;
  negativePrompt?: string;
  durationSeconds?: "3" | "4" | "5" | "10";
  /** Default 0.5 en fal.ai — avenor-ai midió que 0.7 da más movimiento de cámara real y más fidelidad de arquitectura (docs/DESIGN_ENGINE.md § 2). */
  cfgScale?: number;
  /** avenor-ai lo deja en false — el audio ambiente generado por Kling no aporta nada sobre una foto de producto/ambiente y suma costo. */
  generateAudio?: boolean;
};

export type AnimateImageToVideoResult = {
  videoUrl: string;
  durationSeconds: number;
  costUsd: number;
};

/**
 * Kling v3 Pro, imagen a video — docs/DESIGN_ENGINE.md § 2. `durationSeconds`
 * es un valor fijo que fal.ai cobra exacto (no como los tokens de un LLM,
 * que varían) — el costo estimado y el real coinciden siempre que la
 * duración pedida sea la que efectivamente se generó.
 */
export async function animateImageToVideo(input: AnimateImageToVideoInput): Promise<AnimateImageToVideoResult> {
  const duration = input.durationSeconds ?? "5";
  const result = await submitAndWaitForFalJob<{ video: { url: string } }>(KLING_V3_PRO_IMAGE_TO_VIDEO, {
    start_image_url: input.startImageUrl,
    prompt: input.prompt,
    negative_prompt: input.negativePrompt,
    duration,
    cfg_scale: input.cfgScale ?? 0.7,
    generate_audio: input.generateAudio ?? false,
  });

  const price = getPrice("fal", KLING_V3_PRO_IMAGE_TO_VIDEO, "video_second");
  if (!price) throw new Error(`Falta precio registrado para fal/${KLING_V3_PRO_IMAGE_TO_VIDEO} en pricing.ts`);

  return {
    videoUrl: result.video.url,
    durationSeconds: Number(duration),
    costUsd: Number(duration) * price.priceUsd,
  };
}

export type StageRoomImageInput = {
  imageUrl: string;
  prompt: string;
};

export type StageRoomImageResult = {
  imageUrl: string;
  costUsd: number;
};

/**
 * Amoblado virtual — mismo mecanismo que avenor-ai `stage-room`:
 * fal-ai/nano-banana-pro/edit, nunca inventa geometría (ventanas/paredes
 * pixel-identical), solo agrega muebles/decoración reales.
 */
export async function stageRoomImage(input: StageRoomImageInput): Promise<StageRoomImageResult> {
  const result = await submitAndWaitForFalJob<{ images: { url: string }[] }>(NANO_BANANA_PRO_EDIT, {
    prompt: input.prompt,
    image_urls: [input.imageUrl],
    resolution: "2K",
    output_format: "jpeg",
    num_images: 1,
  });
  if (!result.images?.[0]?.url) throw new Error("fal.ai (nano-banana-pro/edit) no devolvió ninguna imagen");

  const price = getPrice("fal", NANO_BANANA_PRO_EDIT, "image");
  if (!price) throw new Error(`Falta precio registrado para fal/${NANO_BANANA_PRO_EDIT} en pricing.ts`);

  return { imageUrl: result.images[0].url, costUsd: price.priceUsd };
}
