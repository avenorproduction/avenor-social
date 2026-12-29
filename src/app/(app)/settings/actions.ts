"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { getCreditBalance } from "@/lib/billing/credits";

export type Plan = { id: string; key: string; name: string; price_usd: number; limits: Record<string, number> };

/**
 * Fase 4 ítem 1 — "Suscripciones y créditos" reales: plan actual +
 * suscripción real, uso real de este mes vs. los límites del plan (conteos
 * reales, no estimados), y saldo real de créditos + historial. "Cambiar de
 * plan" acá solo reescribe `organizations.plan_id`/`subscriptions.plan_id`
 * — no hay cobro real todavía (docs/ROADMAP.md: eso espera a elegir
 * proveedor de pago con el usuario).
 */
export async function getBillingOverview() {
  const brand = await getCurrentBrand();
  if (!brand) return null;

  const supabase = await createClient();

  const [{ data: org }, { data: subscription }, { data: allPlans }, { data: brandsCount }, { data: contentItems }, creditBalance, { data: recentTx }] = await Promise.all([
    supabase.from("organizations").select("plan_id, billing_status").eq("id", brand.organization_id).single(),
    supabase.from("subscriptions").select("status, current_period_end, plan_id").eq("organization_id", brand.organization_id).maybeSingle(),
    supabase.from("plans").select("id, key, name, price_usd, limits").order("price_usd", { ascending: true }),
    supabase.from("brands").select("id").eq("organization_id", brand.organization_id),
    supabase
      .from("content_items")
      .select("kind, brand_id, brands!inner(organization_id)")
      .eq("brands.organization_id", brand.organization_id)
      .gte("created_at", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
    getCreditBalance(supabase, brand.organization_id),
    supabase.from("credit_transactions").select("*").eq("organization_id", brand.organization_id).order("created_at", { ascending: false }).limit(10),
  ]);

  const currentPlan = (allPlans ?? []).find((p) => p.id === org?.plan_id) as Plan | undefined;
  const usageByKind = (contentItems ?? []).reduce<Record<string, number>>((acc, item) => {
    acc[item.kind] = (acc[item.kind] ?? 0) + 1;
    return acc;
  }, {});

  return {
    currentPlan: currentPlan ?? null,
    billingStatus: org?.billing_status ?? "trialing",
    subscription: subscription ?? null,
    allPlans: (allPlans ?? []) as Plan[],
    usage: {
      brands: brandsCount?.length ?? 0,
      posts: usageByKind.post ?? 0,
      stories: usageByKind.story ?? 0,
      reels: usageByKind.reel ?? 0,
      carousels: usageByKind.carousel ?? 0,
    },
    creditBalance,
    recentTransactions: recentTx ?? [],
  };
}

export type SocialAccount = { id: string; platform: string; external_account_id: string; status: string; connected_at: string };

/**
 * Conexión manual de cuenta de Instagram — Fase 3 ítem 1. El flujo OAuth
 * completo ("Conectar con Facebook" con botón, sin pegar tokens a mano)
 * necesita que la app de Meta pase App Review para que OTRAS cuentas
 * (clientes reales) puedan autorizar en modo Live — hoy la app está en
 * modo desarrollo, donde solo Admins/Testers de la app pueden usarla. Para
 * esa etapa (el dueño del negocio probando con su propia cuenta, o clientes
 * piloto agregados a mano como Testers), pegar el token real ya generado en
 * el Explorador de la API Graph es lo honesto: no hay nada más automático
 * posible todavía sin esa revisión.
 */
export async function connectInstagramAccount(input: { externalAccountId: string; accessToken: string }) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };
  if (!input.externalAccountId.trim() || !input.accessToken.trim()) {
    return { ok: false as const, error: "Faltan datos — se necesitan el ID de la cuenta de Instagram Business y el token de acceso" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("social_accounts").insert({
    brand_id: brand.id,
    platform: "instagram",
    external_account_id: input.externalAccountId.trim(),
    access_token_encrypted: input.accessToken.trim(),
    status: "connected",
  });
  if (error) return { ok: false as const, error: error.message };

  revalidatePath("/settings");
  return { ok: true as const };
}

export async function listSocialAccounts(): Promise<SocialAccount[]> {
  const brand = await getCurrentBrand();
  if (!brand) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("social_accounts")
    .select("id, platform, external_account_id, status, connected_at")
    .eq("brand_id", brand.id)
    .order("connected_at", { ascending: false });
  return data ?? [];
}

export async function disconnectSocialAccount(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("social_accounts").update({ status: "revoked" }).eq("id", id);
  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/settings");
  return { ok: true as const };
}

export async function changePlan(planKey: string) {
  const brand = await getCurrentBrand();
  if (!brand) return { ok: false as const, error: "No se encontró una marca para este usuario" };

  const supabase = await createClient();
  const { data: plan } = await supabase.from("plans").select("id").eq("key", planKey).maybeSingle();
  if (!plan) return { ok: false as const, error: "Plan no encontrado" };

  const { error: orgError } = await supabase.from("organizations").update({ plan_id: plan.id }).eq("id", brand.organization_id);
  if (orgError) return { ok: false as const, error: orgError.message };

  const { error: subError } = await supabase.from("subscriptions").update({ plan_id: plan.id }).eq("organization_id", brand.organization_id);
  if (subError) return { ok: false as const, error: subError.message };

  revalidatePath("/settings");
  return { ok: true as const };
}
