const GRAPH_API_VERSION = "v27.0";
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 40; // ~2 minutos — un video de Reels suele procesar en bajo 1 minuto

/**
 * Adaptador real de publicación a Instagram — docs/ROADMAP.md Fase 3 ítem 1.
 * Mismo patrón de verificación que el resto del proyecto: cada endpoint y
 * parámetro acá fue confirmado contra una publicación real hecha a mano
 * (2026-12-29, post real en @avenorsocial) antes de escribir este código,
 * no adivinado de la documentación sola.
 */
export type PublishToInstagramInput = {
  igBusinessAccountId: string;
  accessToken: string;
  caption: string;
  /** URL pública HTTPS real — Instagram no acepta data URIs como fal.ai. Relación de aspecto 4:5 a 1.91:1 para "post"/"story". */
  imageUrl?: string;
  /** URL pública HTTPS real, formato vertical 9:16 — para "reel". */
  videoUrl?: string;
  mediaType: "post" | "story" | "reel";
};

export type PublishToInstagramResult = {
  externalPostId: string;
  permalink: string | null;
};

type MetaContainerStatus = { status_code: "IN_PROGRESS" | "FINISHED" | "ERROR" | "EXPIRED" };

async function graphRequest<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${path}?${new URLSearchParams(params)}`, { method: "POST" });
  const data = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok) {
    throw new Error(`Meta rechazó la llamada a ${path}: ${res.status} ${data.error?.message ?? JSON.stringify(data)}`);
  }
  return data;
}

async function waitForVideoContainer(containerId: string, accessToken: string): Promise<void> {
  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${containerId}?fields=status_code&access_token=${accessToken}`);
    const data = (await res.json()) as MetaContainerStatus;
    if (data.status_code === "FINISHED") return;
    if (data.status_code === "ERROR" || data.status_code === "EXPIRED") {
      throw new Error(`Meta no pudo procesar el video (status_code: ${data.status_code})`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Meta no terminó de procesar el video ${containerId} después de ${(MAX_POLL_ATTEMPTS * POLL_INTERVAL_MS) / 1000}s`);
}

/**
 * Publica un post/story/reel real en Instagram — 2 llamadas reales (crear
 * contenedor, publicar), con poll de estado solo para video (los posts de
 * imagen quedan listos de inmediato). `imageUrl`/`videoUrl` tienen que ser
 * URLs HTTPS reales y públicas — Meta las va a buscar él mismo, no acepta
 * un archivo adjunto ni una data URI.
 */
export async function publishToInstagram(input: PublishToInstagramInput): Promise<PublishToInstagramResult> {
  const createParams: Record<string, string> = { access_token: input.accessToken, caption: input.caption };
  if (input.mediaType === "reel") {
    if (!input.videoUrl) throw new Error("Un reel necesita videoUrl");
    createParams.video_url = input.videoUrl;
    createParams.media_type = "REELS";
  } else {
    if (!input.imageUrl) throw new Error(`Un ${input.mediaType} necesita imageUrl`);
    createParams.image_url = input.imageUrl;
    if (input.mediaType === "story") createParams.media_type = "STORIES";
  }

  const created = await graphRequest<{ id: string }>(`${input.igBusinessAccountId}/media`, createParams);

  if (input.mediaType === "reel") {
    await waitForVideoContainer(created.id, input.accessToken);
  }

  const published = await graphRequest<{ id: string }>(`${input.igBusinessAccountId}/media_publish`, {
    creation_id: created.id,
    access_token: input.accessToken,
  });

  const permalinkRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${published.id}?fields=permalink&access_token=${input.accessToken}`);
  const permalinkData = (await permalinkRes.json()) as { permalink?: string };

  return { externalPostId: published.id, permalink: permalinkData.permalink ?? null };
}
