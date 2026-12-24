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
