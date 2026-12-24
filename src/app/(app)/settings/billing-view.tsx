"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { changePlan } from "./actions";
import type { Plan } from "./actions";

const LIMIT_LABELS: Record<string, string> = {
  brands: "Marcas",
  posts_per_month: "Posts/mes",
  stories_per_month: "Historias/mes",
  reels_per_month: "Reels/mes",
  social_accounts: "Cuentas sociales",
};

const USAGE_KEY_BY_LIMIT: Record<string, "brands" | "posts" | "stories" | "reels"> = {
  brands: "brands",
  posts_per_month: "posts",
  stories_per_month: "stories",
  reels_per_month: "reels",
};

export function BillingView({
  currentPlan,
  billingStatus,
  subscription,
  allPlans,
  usage,
  creditBalance,
  recentTransactions,
}: {
  currentPlan: Plan | null;
  billingStatus: string;
  subscription: { status: string; current_period_end: string | null } | null;
  allPlans: Plan[];
  usage: { brands: number; posts: number; stories: number; reels: number; carousels: number };
  creditBalance: number;
  recentTransactions: { id: string; amount: number; reason: string; balance_after: number; created_at: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const [changingTo, setChangingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleChangePlan(planKey: string) {
    setError(null);
    setChangingTo(planKey);
    startTransition(async () => {
      const res = await changePlan(planKey);
      if (!res.ok) setError(res.error);
      setChangingTo(null);
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Plan actual</CardTitle>
            <Badge variant={billingStatus === "active" ? "secondary" : "outline"}>{billingStatus}</Badge>
          </div>
          <CardDescription>
            {currentPlan ? `${currentPlan.name} — $${currentPlan.price_usd}/mes` : "Sin plan asignado"}
            {subscription?.current_period_end ? ` · próximo vencimiento ${new Date(subscription.current_period_end).toLocaleDateString("es-AR")}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm font-medium text-muted-foreground">Uso real de este mes</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {currentPlan
              ? Object.entries(currentPlan.limits).map(([key, limit]) => {
                  const usageKey = USAGE_KEY_BY_LIMIT[key];
                  const used = usageKey ? usage[usageKey] : null;
                  return (
                    <div key={key} className="rounded-lg border border-border p-3">
                      <p className="text-xs text-muted-foreground">{LIMIT_LABELS[key] ?? key}</p>
                      <p className="text-lg font-semibold tabular-nums">
                        {used ?? "—"} <span className="text-sm font-normal text-muted-foreground">/ {limit}</span>
                      </p>
                    </div>
                  );
                })
              : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Planes disponibles</CardTitle>
          <CardDescription>Cambiar de plan acá no genera ningún cobro real todavía — solo actualiza el plan asignado.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {allPlans.map((plan) => {
              const isCurrent = plan.id === currentPlan?.id;
              return (
                <div key={plan.id} className={`rounded-lg border p-4 ${isCurrent ? "border-primary" : "border-border"}`}>
                  <p className="font-medium">{plan.name}</p>
                  <p className="text-2xl font-semibold">
                    ${plan.price_usd}
                    <span className="text-sm font-normal text-muted-foreground">/mes</span>
                  </p>
                  <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                    {Object.entries(plan.limits).map(([key, limit]) => (
                      <li key={key}>
                        {LIMIT_LABELS[key] ?? key}: {limit}
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant={isCurrent ? "outline" : "default"}
                    disabled={isCurrent || pending}
                    className="mt-3 w-full"
                    onClick={() => handleChangePlan(plan.key)}
                  >
                    {isCurrent ? "Plan actual" : changingTo === plan.key ? "Cambiando..." : `Elegir ${plan.name}`}
                  </Button>
                </div>
              );
            })}
          </div>
          {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Créditos de IA</CardTitle>
          <CardDescription>Cada llamada real a un modelo de IA descuenta de este saldo — si llega a $0, el sistema bloquea nuevas generaciones (no genera contenido gratis sin avisar).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-2xl font-semibold tabular-nums">${creditBalance.toFixed(4)}</p>
          {recentTransactions.length > 0 ? (
            <div className="space-y-1">
              {recentTransactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {tx.reason} {Number(tx.amount) >= 0 ? "+" : ""}
                    {Number(tx.amount).toFixed(4)}
                  </span>
                  <span>{new Date(tx.created_at).toLocaleString("es-AR")}</span>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
