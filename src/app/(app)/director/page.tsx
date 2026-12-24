import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { DirectorPlan } from "./director-plan";

export const instant = false;

export default async function Page() {
  const brand = await getCurrentBrand();
  let pendingBatches: { workflowRunId: string; count: number }[] = [];

  if (brand) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("content_items")
      .select("workflow_run_id")
      .eq("brand_id", brand.id)
      .eq("status", "pending_approval")
      .not("workflow_run_id", "is", null);
    const counts = new Map<string, number>();
    for (const row of data ?? []) {
      if (row.workflow_run_id) counts.set(row.workflow_run_id, (counts.get(row.workflow_run_id) ?? 0) + 1);
    }
    pendingBatches = [...counts.entries()].map(([workflowRunId, count]) => ({ workflowRunId, count }));
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Director de Marketing</h1>
        <p className="text-sm text-muted-foreground">
          Propone un plan de contenido a partir de tu BrandDNA real — qué tan solo corre depende del nivel de autonomía configurado en Brand DNA.
        </p>
      </div>
      <DirectorPlan pendingBatches={pendingBatches} />
    </div>
  );
}
