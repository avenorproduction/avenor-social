import sharp from "sharp";
import type { AnySupabaseClient } from "@/lib/supabase/types";
import { runCopywriter } from "@/lib/agents/copywriter";
import { runQualityControl } from "@/lib/agents/qc";
import { runCreativeDirector, buildPhotoEnhancementPrompt } from "@/lib/agents/creative-director";
import { runVideoProducer } from "@/lib/agents/video-producer";
import { stageRoomImage } from "@/lib/ai-gateway/adapters/fal";
import { recordUsage } from "@/lib/billing/credits";
import { buildDesignDocument } from "@/lib/design/templates";
import { renderDesignDocument } from "@/lib/design/render";
import { evaluateAutonomyGate } from "@/lib/agents/autonomy";
import { resolveConnectedSocialAccountId } from "@/lib/social/accounts";
import { getPublicAssetUrl } from "@/lib/social/public-url";
import type { BrandVisual, AutonomyRules } from "@/lib/schemas/brand-dna";

export type ContentPipelineBrand = { id: string; organization_id: string; autonomy_level: number };

export type ContentPipelineInput = {
  objective: string;
  brief: string;
  brandItemId?: string;
  kind?: "post" | "story" | "carousel" | "reel";
  workflowRunId?: string;
  suggestedDate?: string;
  /** Foto real adjuntada en el chat (tabla chat_attachments), para posts estáticos — nunca para reels. */
  attachmentId?: string;
};

function toDataUri(buffer: Buffer, contentType: string): string {
  return `data:${contentType};base64,${buffer.toString("base64")}`;
}

function defaultTargetDate(suggestedDate: string | undefined, rules: AutonomyRules | undefined): Date {
  const hour = rules?.autoScheduleHours?.startHour ?? 10;
  if (suggestedDate) {
    const d = new Date(suggestedDate);
    d.setHours(hour, 0, 0, 0);
    // Si la fecha sugerida ya pasó (el plan del Director se generó hace
    // unos días y no se actuó de inmediato), no tiene sentido programar
    // "en el pasado" — se corre al próximo día a partir de ahora.
    if (d.getTime() > Date.now()) return d;
  }
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/**
 * El pipeline real Copywriter → QC → Creative Director → render → gate de
 * autonomía, extraído de `src/app/(app)/content/actions.ts` para que el
 * mismo código corra tanto desde ese Server Action (cliente RLS-scoped por
 * sesión) como desde el worker de BullMQ (`createServiceRoleClient()`, sin
 * sesión HTTP — ver `src/worker/`). `brand` se recibe ya resuelto porque
 * cada llamador lo obtiene de una fuente distinta (sesión vs. una fila real
 * de `brands` leída por el worker).
 */
export async function runContentPipeline(supabase: AnySupabaseClient, brand: ContentPipelineBrand, input: ContentPipelineInput) {
  const { objective, brief, brandItemId, workflowRunId, attachmentId } = input;
  const kind = input.kind ?? "post";

  // Fase 2 ítem 4: si viene de un ítem real del catálogo, se traen sus datos
  // reales ANTES de llamar al Copywriter (itemFacts) — nunca se le pasa un
  // brand_item_id que no exista o no pertenezca a esta marca (RLS lo filtra,
  // pero igual se valida acá para no crear un content_item huérfano).
  let itemFacts: Record<string, unknown> | undefined;
  if (brandItemId) {
    const { data: brandItem } = await supabase
      .from("brand_items")
      .select("id, title, item_type, attributes, status")
      .eq("id", brandItemId)
      .eq("brand_id", brand.id)
      .maybeSingle();
    if (!brandItem) return { ok: false as const, error: "El ítem del catálogo no existe o no pertenece a esta marca" };
    itemFacts = { title: brandItem.title, itemType: brandItem.item_type, status: brandItem.status, ...(brandItem.attributes as Record<string, unknown>) };
  }

  const { data: contentItem, error: itemError } = await supabase
    .from("content_items")
    .insert({ brand_id: brand.id, kind, status: "draft", brand_item_id: brandItemId ?? null, workflow_run_id: workflowRunId ?? null })
    .select("id")
    .single();
  if (itemError || !contentItem) return { ok: false as const, error: itemError?.message ?? "No se pudo crear el content_item" };

  const result = await runCopywriter(supabase, { brandId: brand.id, kind, objective, brief, itemFacts });
  if (!result.ok) return { ok: false as const, error: result.error, contentItemId: contentItem.id };

  const { data: version, error: versionError } = await supabase
    .from("content_versions")
    .insert({ content_item_id: contentItem.id, version_number: 1, copy: result.data })
    .select("id")
    .single();
  if (versionError || !version) return { ok: false as const, error: versionError?.message ?? "No se pudo crear la content_version" };

  const qc = await runQualityControl(supabase, { brandId: brand.id, contentItemId: contentItem.id, copy: result.data });

  let autonomyInfo: { level: number; autoScheduled: boolean; gateReason?: string } | undefined;
  if (!qc.approved) {
    await supabase.from("content_items").update({ status: "rejected" }).eq("id", contentItem.id);
  } else if (brand.autonomy_level === 3) {
    // Nivel 3 (docs/AI_AGENTS.md § niveles): scheduled_posts se crea sin
    // aprobación humana SI el gate determinista pasa — nunca "confiando" en
    // el LLM. Si el gate frena algo, cae al mismo camino que Nivel 1.
    const { data: profile } = await supabase.from("brand_profiles").select("data").eq("brand_id", brand.id).maybeSingle();
    const rules = (profile?.data as { autonomyRules?: AutonomyRules } | null)?.autonomyRules;
    const targetDate = defaultTargetDate(input.suggestedDate, rules);

    const gate = await evaluateAutonomyGate(supabase, {
      brandId: brand.id,
      organizationId: brand.organization_id,
      kind,
      copy: result.data,
      brandItemAttributes: itemFacts ?? null,
      targetDate,
      rules,
    });

    await supabase.from("agent_runs").insert({
      brand_id: brand.id,
      agent_key: "autonomy-gate",
      input: { contentItemId: contentItem.id },
      status: gate.requiresApproval ? "failed" : "succeeded",
      started_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
      output: gate.requiresApproval ? { approved: false, reason: gate.reason } : { approved: true, reason: "Todas las reglas de autonomía Nivel 3 verificadas en código pasaron" },
    });

    if (gate.requiresApproval) {
      await supabase.from("content_items").update({ status: "pending_approval" }).eq("id", contentItem.id);
      autonomyInfo = { level: 3, autoScheduled: false, gateReason: gate.reason };
    } else {
      await supabase.from("approvals").insert({
        content_item_id: contentItem.id,
        reviewer_id: null,
        decision: "approved",
        comment: "Auto-aprobado por autonomía Nivel 3 — presupuesto/frecuencia/horario/categoría/precio verificados en código.",
      });
      await supabase.from("content_items").update({ status: "approved" }).eq("id", contentItem.id);
      const socialAccountId = await resolveConnectedSocialAccountId(supabase, brand.id);
      const { error: scheduleError } = await supabase.from("scheduled_posts").insert({
        content_item_id: contentItem.id,
        social_account_id: socialAccountId,
        scheduled_at: targetDate.toISOString(),
        status: socialAccountId ? "scheduled" : "pending_integration",
      });
      if (!scheduleError) {
        await supabase.from("content_items").update({ status: "scheduled" }).eq("id", contentItem.id);
      }
      autonomyInfo = { level: 3, autoScheduled: !scheduleError };
    }
  } else {
    // Nivel 1 y 2 (docs/AI_AGENTS.md § niveles): nunca pasa a scheduled sin
    // aprobación humana — individual en Nivel 1, agregada por lote en Nivel
    // 2 (ver content/actions.ts submitBatchApproval).
    await supabase.from("content_items").update({ status: "pending_approval" }).eq("id", contentItem.id);
    autonomyInfo = { level: brand.autonomy_level, autoScheduled: false };
  }

  // El diseño/video solo se genera si el copy pasó QC — no tiene sentido
  // gastar un render (ni la corrida del Creative Director/Video Producer)
  // en algo que ya se rechazó.
  let designImageUrl: string | null = null;
  let designVideoUrl: string | null = null;
  let designError: string | null = null;

  if (qc.approved && kind === "reel") {
    // Video Producer (docs/AI_AGENTS.md § 4) — amoblado virtual + video
    // completo de la propiedad, una foto real por ambiente (docs/DESIGN_ENGINE.md
    // § 2). Sin brand_item_id o sin fotos cargadas, no hay nada real que
    // animar — se falla con un mensaje claro en vez de simular con un placeholder.
    if (!brandItemId) {
      designError = "No se puede generar un reel sin un ítem del catálogo vinculado — el Video Producer necesita al menos una foto real para animar.";
    } else {
      const { data: media } = await supabase
        .from("brand_item_media")
        .select("storage_key, label")
        .eq("brand_item_id", brandItemId)
        .eq("kind", "photo")
        .order("created_at", { ascending: true });
      if (!media || media.length === 0) {
        designError = "Este ítem del catálogo todavía no tiene ninguna foto real cargada — subí al menos una en Catálogo antes de generar un reel.";
      } else {
        const vpResult = await runVideoProducer(supabase, {
          brandId: brand.id,
          organizationId: brand.organization_id,
          copy: result.data,
          photos: media.map((m) => ({ storageKey: m.storage_key, label: m.label })),
        });
        if (!vpResult.ok) {
          designError = vpResult.error;
        } else {
          try {
            const storagePath = `${brand.id}/${version.id}.mp4`;
            const { error: uploadError } = await supabase.storage
              .from("content-assets")
              .upload(storagePath, vpResult.videoBuffer, { contentType: "video/mp4", upsert: true });
            if (uploadError) {
              designError = uploadError.message;
            } else {
              await supabase.from("content_assets").insert({ content_version_id: version.id, kind: "video", storage_key: storagePath });
              const { data: signed } = await supabase.storage.from("content-assets").createSignedUrl(storagePath, 60 * 60);
              designVideoUrl = signed?.signedUrl ?? null;
            }
          } catch (err) {
            designError = err instanceof Error ? err.message : String(err);
          }
        }
      }
    }
  } else if (qc.approved) {
    // Foto real adjuntada en el chat (nunca para reels, que ya tienen su
    // propio camino con brand_item_media) — el Creative Director la ve de
    // verdad (visión) y decide él mismo si usarla tal cual o pedir una
    // mejora, antes de que el render final la componga (docs/PROGRESS.md
    // 2026-12-30 "Creative Director como Diseñador Gráfico").
    let originalPhotoBuffer: Buffer | null = null;
    let photoUrl: string | undefined;
    if (attachmentId) {
      const { data: attachment } = await supabase.from("chat_attachments").select("storage_key").eq("id", attachmentId).eq("brand_id", brand.id).maybeSingle();
      if (attachment) {
        const { data: blob } = await supabase.storage.from("brand-media").download(attachment.storage_key);
        if (blob) {
          originalPhotoBuffer = Buffer.from(await blob.arrayBuffer());
          photoUrl = await getPublicAssetUrl(supabase, "brand-media", attachment.storage_key);
        }
      }
    }

    const cdResult = await runCreativeDirector(supabase, { brandId: brand.id, copy: result.data, photoUrl });
    if (cdResult.ok) {
      const { data: profile } = await supabase.from("brand_profiles").select("data").eq("brand_id", brand.id).maybeSingle();
      const visual = (profile?.data as { visual?: BrandVisual } | null)?.visual;

      // Logo real, si la marca subió uno (brand-dna/actions.ts "uploadBrandLogo")
      // — nunca inventado, si no hay logoAssetId simplemente no se dibuja esa capa.
      let logo: { dataUri: string } | undefined;
      if (visual?.logoAssetId) {
        const { data: logoAsset } = await supabase.from("brand_assets").select("storage_key").eq("id", visual.logoAssetId).maybeSingle();
        if (logoAsset) {
          const { data: logoBlob } = await supabase.storage.from("brand-media").download(logoAsset.storage_key);
          if (logoBlob) {
            const contentType = logoBlob.type || "image/png";
            logo = { dataUri: toDataUri(Buffer.from(await logoBlob.arrayBuffer()), contentType) };
          }
        }
      }

      let backgroundPhoto: { dataUri: string } | undefined;
      if (originalPhotoBuffer) {
        let finalPhotoBuffer = originalPhotoBuffer;
        if (cdResult.data.photoTreatment === "enhance" && cdResult.data.photoEnhancementStyle) {
          const { data: enhanceRun } = await supabase
            .from("agent_runs")
            .insert({ brand_id: brand.id, agent_key: "photo-enhancer", input: { photoEnhancementStyle: cdResult.data.photoEnhancementStyle }, status: "running", started_at: new Date().toISOString() })
            .select("id")
            .single();
          const prompt = buildPhotoEnhancementPrompt(cdResult.data.photoEnhancementStyle);
          const enhanceResult = await stageRoomImage({ imageUrl: toDataUri(originalPhotoBuffer, "image/jpeg"), prompt });
          const enhancedRes = await fetch(enhanceResult.imageUrl);
          finalPhotoBuffer = Buffer.from(await enhancedRes.arrayBuffer());
          if (enhanceRun) {
            await supabase
              .from("agent_runs")
              .update({ status: "succeeded", finished_at: new Date().toISOString(), cost_usd: enhanceResult.costUsd, model_used: "fal-ai/nano-banana-pro/edit" })
              .eq("id", enhanceRun.id);
            await recordUsage(supabase, {
              organizationId: brand.organization_id,
              brandId: brand.id,
              agentRunId: enhanceRun.id,
              provider: "fal",
              model: "fal-ai/nano-banana-pro/edit",
              units: 1,
              unitType: "image",
              costUsd: enhanceResult.costUsd,
            });
          }
        }
        const fittedBuffer = await sharp(finalPhotoBuffer).resize(1080, 1080, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer();
        backgroundPhoto = { dataUri: toDataUri(fittedBuffer, "image/jpeg") };
      }

      const doc = buildDesignDocument({
        id: version.id,
        creative: cdResult.data,
        copy: result.data,
        primaryColor: visual?.primaryColor ?? null,
        secondaryColor: visual?.secondaryColor ?? null,
        backgroundPhoto,
        logo,
      });

      try {
        const { jpeg, width, height } = await renderDesignDocument(doc);
        const storagePath = `${brand.id}/${version.id}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from("content-assets")
          .upload(storagePath, jpeg, { contentType: "image/jpeg", upsert: true });

        if (uploadError) {
          designError = uploadError.message;
        } else {
          await supabase.from("content_versions").update({ design_document: doc }).eq("id", version.id);
          await supabase.from("content_assets").insert({ content_version_id: version.id, kind: "image", storage_key: storagePath, width, height });
          const { data: signed } = await supabase.storage.from("content-assets").createSignedUrl(storagePath, 60 * 60);
          designImageUrl = signed?.signedUrl ?? null;
        }
      } catch (err) {
        designError = err instanceof Error ? err.message : String(err);
      }
    } else {
      designError = cdResult.error;
    }
  }

  return {
    ok: true as const,
    contentItemId: contentItem.id,
    copy: result.data,
    costUsd: result.costUsd,
    qc: qc.approved ? { approved: true as const } : { approved: false as const, reason: qc.reason },
    design: designImageUrl ? { imageUrl: designImageUrl } : designVideoUrl ? { videoUrl: designVideoUrl } : designError ? { error: designError } : null,
    autonomy: autonomyInfo,
  };
}
