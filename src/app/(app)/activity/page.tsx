import { History } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { getCurrentBrand } from "@/lib/brand";
import { getRecentAgentRuns } from "@/lib/activity";

export const instant = false;

function summarizeOutput(output: unknown): string | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;
  if (typeof o.reason === "string") return o.reason; // QC rechazado — "por qué"
  if (typeof o.error === "string") return o.error;
  if (typeof o.headline === "string") return o.headline; // Creative Director
  if (typeof o.title === "string") return o.title; // Copywriter
  if (typeof o.strategySummary === "string") return o.strategySummary; // Director
  return null;
}

export default async function ActivityPage() {
  const brand = await getCurrentBrand();
  const runs = brand ? await getRecentAgentRuns(brand.id, 50) : [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Activity Center</h1>
        <p className="text-sm text-muted-foreground">Qué hizo cada agente y por qué — directo de `agent_runs`, sin resumir con otro LLM.</p>
      </div>

      {runs.length === 0 ? (
        <EmptyState icon={History} title="Sin actividad todavía" description="Las corridas de Copywriter, QC, Creative Director y el Director de Marketing van a aparecer acá." />
      ) : (
        <div className="space-y-2">
          {runs.map((run) => {
            const summary = summarizeOutput(run.output);
            return (
              <Card key={run.id}>
                <CardContent className="space-y-1 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{run.agent_key}</Badge>
                      <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>{run.status}</Badge>
                      {run.model_used ? <span className="text-xs text-muted-foreground">{run.model_used}</span> : null}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {run.cost_usd != null ? <span>${Number(run.cost_usd).toFixed(4)}</span> : null}
                      <span>{run.started_at ? new Date(run.started_at).toLocaleString("es-AR") : ""}</span>
                    </div>
                  </div>
                  {summary ? <p className="line-clamp-2 text-sm text-muted-foreground">{summary}</p> : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
