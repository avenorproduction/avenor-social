import { Sparkles, CalendarClock, FolderOpen, TrendingUp, DollarSign } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { cn } from "cn";
import { getCurrentBrand } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { getRecentAgentRuns } from "@/lib/activity";

export const instant = false;

const STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  pending_approval: "Pendiente de aprobación",
  approved: "Aprobado",
  rejected: "Rechazado",
  scheduled: "Programado",
  published: "Publicado",
};

export default async function DashboardPage() {
  const brand = await getCurrentBrand();

  if (!brand) {
    return (
      <div className="space-y-8">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Hola 👋</h1>
          <p className="text-sm text-muted-foreground">Todavía no tenés una marca configurada.</p>
        </div>
        <EmptyState
          icon={Sparkles}
          title="Sin marca todavía"
          description="Configurá tu Brand DNA para que el Director de Marketing pueda empezar a trabajar."
          action={
            <a href="/brand-dna" className={cn(buttonVariants({ size: "sm" }), "avenor-gradient text-white hover:opacity-90")}>
              Configurar Brand DNA
            </a>
          }
        />
      </div>
    );
  }

  const supabase = await createClient();

  const [{ data: contentItems }, { data: costRows }, recentRuns] = await Promise.all([
    supabase.from("content_items").select("status").eq("brand_id", brand.id),
    supabase
      .from("cost_events")
      .select("cost_usd")
      .eq("brand_id", brand.id)
      .gte("created_at", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
    getRecentAgentRuns(brand.id, 5),
  ]);

  const statusCounts = (contentItems ?? []).reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});
  const pendingApproval = statusCounts["pending_approval"] ?? 0;
  const monthlyCostUsd = (costRows ?? []).reduce((sum, row) => sum + Number(row.cost_usd), 0);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Hola 👋</h1>
        <p className="text-sm text-muted-foreground">Resumen real de {brand.name} — sin números inventados: lo que no hay todavía, se muestra vacío.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <FolderOpen className="size-4" /> Pendientes de aprobación
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{pendingApproval}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <CalendarClock className="size-4" /> Programadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{statusCounts["scheduled"] ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <DollarSign className="size-4" /> Costo de IA este mes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">${monthlyCostUsd.toFixed(2)}</p>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Actividad reciente de los agentes</h2>
        {recentRuns.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="Sin actividad todavía"
            description="Cuando generes contenido o un plan del Director, las corridas de cada agente van a aparecer acá."
            action={
              <a href="/director" className={cn(buttonVariants({ size: "sm" }), "avenor-gradient text-white hover:opacity-90")}>
                Ir al Director de Marketing
              </a>
            }
          />
        ) : (
          <div className="space-y-2">
            {recentRuns.map((run) => (
              <Card key={run.id}>
                <CardContent className="flex items-center justify-between gap-4 py-3">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">{run.agent_key}</Badge>
                    <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>{run.status}</Badge>
                    {run.model_used ? <span className="text-xs text-muted-foreground">{run.model_used}</span> : null}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    {run.cost_usd != null ? <span>${Number(run.cost_usd).toFixed(4)}</span> : null}
                    <span>{run.started_at ? new Date(run.started_at).toLocaleString("es-AR") : ""}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Contenido por estado</h2>
        {Object.keys(statusCounts).length === 0 ? (
          <EmptyState icon={FolderOpen} title="Nada generado todavía" description="Usá Content Studio o el Director de Marketing para generar el primer post." />
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(statusCounts).map(([status, count]) => (
              <Badge key={status} variant="outline" className="gap-1.5">
                {STATUS_LABEL[status] ?? status}
                <span className="tabular-nums">{count}</span>
              </Badge>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Rendimiento</h2>
        <EmptyState
          icon={TrendingUp}
          title="Todavía no hay publicaciones para medir"
          description="Las métricas reales de alcance, interacciones y crecimiento van a aparecer acá apenas se publique el primer contenido (requiere el adaptador de Meta, Fase 3)."
        />
      </section>
    </div>
  );
}
