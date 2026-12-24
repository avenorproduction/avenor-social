import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { runDirectorPipeline } from "@/lib/pipelines/director-pipeline";

const SIX_DAYS_MS = 6 * 24 * 60 * 60 * 1000;

/**
 * Workflow semanal real (Fase 3 ítem 5, docs/ROADMAP.md) — corre el
 * Director para cada marca que ya configuró su BrandDNA (join real contra
 * `brand_profiles`, no todas las marcas: una recién creada sin perfil
 * generaría un plan genérico y gastaría costo de IA real sin valor). Evita
 * duplicar el plan de la semana si el cron ya corrió hace menos de 6 días
 * para esa marca (reinicio del worker, reintento, etc.) — chequeo real
 * contra `workflow_runs`, no una suposición.
 *
 * Límite honesto: corre en un horario fijo en UTC (ver src/worker/index.ts)
 * sin ajustar por el `timezone` de cada marca — Fase 3 no pedía eso y
 * agregarlo bien (cron por marca) es trabajo real para otro día.
 */
export async function runDirectorWeeklyJob() {
  const supabase = createServiceRoleClient();

  const { data: brands, error } = await supabase
    .from("brands")
    .select("id, organization_id, autonomy_level, brand_profiles!inner(brand_id)");
  if (error) {
    console.error("[director-weekly] no se pudo leer brands:", error.message);
    return { ranFor: 0, skipped: 0, failed: 0 };
  }

  let ranFor = 0;
  let skipped = 0;
  let failed = 0;

  for (const brand of brands ?? []) {
    const { data: recentRuns } = await supabase
      .from("workflow_runs")
      .select("id, started_at")
      .eq("brand_id", brand.id)
      .eq("workflow_key", "director.plan")
      .order("started_at", { ascending: false })
      .limit(1);
    const lastRun = recentRuns?.[0];
    if (lastRun?.started_at && Date.now() - new Date(lastRun.started_at).getTime() < SIX_DAYS_MS) {
      console.log(`[director-weekly] brand ${brand.id}: ya corrió hace menos de 6 días, se saltea`);
      skipped++;
      continue;
    }

    const result = await runDirectorPipeline(supabase, brand, "cron");
    if (result.ok) {
      console.log(`[director-weekly] brand ${brand.id}: plan generado (workflow_run ${result.workflowRunId}, ${result.plan.contentPlan.length} items, nivel ${result.autonomyLevel})`);
      ranFor++;
    } else {
      console.error(`[director-weekly] brand ${brand.id}: FALLÓ — ${result.error}`);
      failed++;
    }
  }

  console.log(`[director-weekly] listo: ${ranFor} corridas, ${skipped} salteadas, ${failed} fallidas`);
  return { ranFor, skipped, failed };
}
