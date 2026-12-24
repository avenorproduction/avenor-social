import { createClient } from "@/lib/supabase/server";

export type AgentRunRow = {
  id: string;
  agent_key: string;
  status: "queued" | "running" | "succeeded" | "failed";
  cost_usd: number | null;
  model_used: string | null;
  started_at: string | null;
  finished_at: string | null;
  output: unknown;
};

/** Activity Center — docs/PRODUCT_SPEC.md § 9 "qué hizo cada agente y por qué": lee agent_runs tal cual quedaron, sin resumir con otro LLM. */
export async function getRecentAgentRuns(brandId: string, limit: number): Promise<AgentRunRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("agent_runs")
    .select("id, agent_key, status, cost_usd, model_used, started_at, finished_at, output")
    .eq("brand_id", brandId)
    .order("started_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  return data ?? [];
}
