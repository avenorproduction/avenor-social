import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { Building2 } from "lucide-react";
import { isSuperAdmin } from "@/lib/super-admin";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

export const instant = false;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Super Admin completo (Fase 4 ítem 2, docs/ROADMAP.md) — vista de
 * plataforma cross-tenant real. Usa el cliente de service role a propósito
 * (es el único lugar legítimo para leer todas las organizaciones a la vez),
 * pero gateado por isSuperAdmin() contra la sesión real ANTES de cualquier
 * query — el mismo tipo de validación que pide el comentario de
 * src/lib/supabase/service-role.ts, adaptada a "rol de plataforma" en vez
 * de "brand_id ya validado".
 *
 * MRR/ARR/churn son cálculos reales sobre `subscriptions`/`plans`, nunca
 * estimados — si no hay suscripciones activas todavía (cierto hoy: no hay
 * cobro real activado), MRR muestra $0 de verdad, no un número de ejemplo.
 * El simulador financiero (hipotético, docs/COST_MODEL.md) vive en una
 * pantalla separada (`/super-admin/simulator`) a propósito — el doc es
 * explícito en que nunca se mezcla con las métricas reales de esta misma
 * pantalla.
 */
export default async function SuperAdminPage() {
  if (!(await isSuperAdmin())) notFound();

  const supabase = createServiceRoleClient();

  const [{ data: organizations }, { data: brands }, { data: costRows }, { data: contentItems }, { data: subscriptions }] = await Promise.all([
    supabase.from("organizations").select("id, name, billing_status, created_at, plans(name)"),
    supabase.from("brands").select("id, organization_id, name"),
    supabase.from("cost_events").select("organization_id, cost_usd"),
    supabase.from("content_items").select("brand_id, status"),
    supabase.from("subscriptions").select("organization_id, status, created_at, plans(price_usd)"),
  ]);

  const activeSubscriptions = (subscriptions ?? []).filter((s) => s.status === "active");
  const mrr = activeSubscriptions.reduce((sum, s) => {
    const plan = s.plans as unknown as { price_usd: number } | { price_usd: number }[] | null;
    const price = Array.isArray(plan) ? (plan[0]?.price_usd ?? 0) : (plan?.price_usd ?? 0);
    return sum + Number(price);
  }, 0);
  const arr = mrr * 12;

  const nowMs = new Date().getTime();
  const eligibleForChurn = (subscriptions ?? []).filter((s) => nowMs - new Date(s.created_at).getTime() >= THIRTY_DAYS_MS);
  const churnedOfEligible = eligibleForChurn.filter((s) => s.status === "canceled").length;
  const churnRate = eligibleForChurn.length > 0 ? (churnedOfEligible / eligibleForChurn.length) * 100 : null;

  const brandsByOrg = new Map<string, { id: string; name: string }[]>();
  for (const brand of brands ?? []) {
    const list = brandsByOrg.get(brand.organization_id) ?? [];
    list.push({ id: brand.id, name: brand.name });
    brandsByOrg.set(brand.organization_id, list);
  }

  const costByOrg = new Map<string, number>();
  for (const row of costRows ?? []) {
    costByOrg.set(row.organization_id, (costByOrg.get(row.organization_id) ?? 0) + Number(row.cost_usd));
  }

  const brandIdToOrgId = new Map<string, string>();
  for (const brand of brands ?? []) brandIdToOrgId.set(brand.id, brand.organization_id);
  const contentCountByOrg = new Map<string, number>();
  for (const item of contentItems ?? []) {
    const orgId = brandIdToOrgId.get(item.brand_id);
    if (!orgId) continue;
    contentCountByOrg.set(orgId, (contentCountByOrg.get(orgId) ?? 0) + 1);
  }

  const totalCostUsd = [...costByOrg.values()].reduce((sum, v) => sum + v, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Super Admin</h1>
          <p className="text-sm text-muted-foreground">Vista de plataforma, cross-tenant — datos reales de todas las organizaciones.</p>
        </div>
        <Link href="/super-admin/simulator">
          <Button variant="outline" size="sm">
            Simulador financiero (hipotético)
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">MRR real</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">${mrr.toFixed(2)}</p>
            <p className="text-xs text-muted-foreground">{activeSubscriptions.length} suscripción(es) activa(s)</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">ARR real</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">${arr.toFixed(2)}</p>
            <p className="text-xs text-muted-foreground">MRR × 12</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Churn (30+ días)</CardTitle>
          </CardHeader>
          <CardContent>
            {churnRate !== null ? (
              <>
                <p className="text-2xl font-semibold tabular-nums">{churnRate.toFixed(1)}%</p>
                <p className="text-xs text-muted-foreground">
                  {churnedOfEligible} de {eligibleForChurn.length} suscripciones con 30+ días
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Sin datos suficientes todavía — ninguna suscripción tiene más de 30 días.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Organizaciones</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{organizations?.length ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Marcas</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{brands?.length ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Costo de IA total (histórico)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">${totalCostUsd.toFixed(2)}</p>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Organizaciones</h2>
        {!organizations || organizations.length === 0 ? (
          <EmptyState icon={Building2} title="Sin organizaciones todavía" description="Van a aparecer acá apenas alguien se registre." />
        ) : (
          <div className="space-y-2">
            {organizations.map((org) => {
              const orgBrands = brandsByOrg.get(org.id) ?? [];
              const plan = (org as unknown as { plans: { name: string } | { name: string }[] | null }).plans;
              const planName = Array.isArray(plan) ? plan[0]?.name : plan?.name;
              return (
                <Card key={org.id}>
                  <CardContent className="space-y-1 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">{org.name}</p>
                      <div className="flex items-center gap-2">
                        {planName ? <Badge variant="outline">{planName}</Badge> : null}
                        <Badge variant={org.billing_status === "active" ? "secondary" : "outline"}>{org.billing_status}</Badge>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {orgBrands.length} marca{orgBrands.length === 1 ? "" : "s"} · {contentCountByOrg.get(org.id) ?? 0} contenidos generados · costo de IA: $
                      {(costByOrg.get(org.id) ?? 0).toFixed(4)} · creada {new Date(org.created_at).toLocaleDateString("es-AR")}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
