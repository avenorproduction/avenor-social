import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentBrand } from "@/lib/brand";
import { ConciergeChat, type ConciergeDisplayMessage } from "@/components/concierge-chat";

export const instant = false;

const PROACTIVE_STALE_MS = 6 * 60 * 60 * 1000;

type RichResultRow = { type: "image" | "video"; contentItemId: string; storageKey: string };

export default async function ChatPage() {
  const brand = await getCurrentBrand();
  if (!brand) redirect("/login");

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("concierge_messages")
    .select("id, role, content, rich_results, created_at")
    .eq("brand_id", brand.id)
    .order("created_at", { ascending: true })
    .limit(40);

  const initialMessages: ConciergeDisplayMessage[] = await Promise.all(
    (rows ?? []).map(async (row) => {
      const richRows = (row.rich_results as RichResultRow[] | null) ?? [];
      const richResults = await Promise.all(
        richRows.map(async (r) => {
          const { data: signed } = await supabase.storage.from("content-assets").createSignedUrl(r.storageKey, 60 * 60);
          return { type: r.type, contentItemId: r.contentItemId, url: signed?.signedUrl ?? null };
        }),
      );
      return {
        id: row.id,
        role: row.role as "user" | "assistant",
        content: row.content,
        richResults: richResults.filter((r): r is { type: "image" | "video"; contentItemId: string; url: string } => r.url !== null),
      };
    }),
  );

  const lastRow = rows?.[rows.length - 1];
  const shouldTriggerProactive = !lastRow || new Date().getTime() - new Date(lastRow.created_at).getTime() > PROACTIVE_STALE_MS;

  return <ConciergeChat brandName={brand.name} initialMessages={initialMessages} shouldTriggerProactive={shouldTriggerProactive} />;
}
