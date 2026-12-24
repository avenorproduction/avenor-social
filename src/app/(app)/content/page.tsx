import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { FolderOpen } from "lucide-react";
import { GenerateForm } from "./generate-form";
import { listRecentContent } from "./actions";
import { ApprovalActions } from "./approval-actions";
import { ScheduleAction } from "./schedule-action";
import { listBrandItems } from "../catalog/actions";

const STATUS_VARIANT: Record<string, "outline" | "secondary" | "destructive"> = {
  draft: "outline",
  pending_approval: "secondary",
  approved: "secondary",
  rejected: "destructive",
  scheduled: "secondary",
};

export const instant = false;

export default async function ContentStudioPage() {
  const [items, catalogItemsRaw] = await Promise.all([listRecentContent(), listBrandItems()]);
  const catalogItems = catalogItemsRaw
    .filter((item) => item.status === "active")
    .map((item) => ({ id: item.id, title: item.title, item_type: item.item_type }));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Content Studio</h1>
        <p className="text-sm text-muted-foreground">
          Biblioteca de publicaciones — copy real (Copywriter), diseño real (Creative Director) y aprobación humana antes de programar nada.
        </p>
      </div>

      <GenerateForm catalogItems={catalogItems} />

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Generado recientemente</h2>
        {items.length === 0 ? (
          <EmptyState icon={FolderOpen} title="Nada generado todavía" description="Usá el formulario de arriba para generar el primer post." />
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const versions = item.content_versions as unknown as { copy: { title?: string; caption?: string } }[] | null;
              const latest = versions?.[0];
              const imageUrl = (item as { imageUrl: string | null }).imageUrl;
              const videoUrl = (item as { videoUrl: string | null }).videoUrl;
              const brandItems = item.brand_items as unknown as { title: string }[] | { title: string } | null;
              const brandItem = Array.isArray(brandItems) ? brandItems[0] : brandItems;
              return (
                <Card key={item.id}>
                  <CardContent className="flex gap-4 py-4">
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next.
                      <img src={imageUrl} alt="" className="size-20 shrink-0 rounded-md border border-border object-cover" />
                    ) : videoUrl ? (
                      <video src={videoUrl} muted className="size-20 shrink-0 rounded-md border border-border object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">{latest?.copy?.title ?? "(sin título)"}</p>
                        <Badge variant={STATUS_VARIANT[item.status] ?? "outline"}>{item.status}</Badge>
                      </div>
                      <p className="line-clamp-2 text-sm text-muted-foreground">{latest?.copy?.caption}</p>
                      {brandItem ? <p className="text-xs text-muted-foreground">Catálogo: {brandItem.title}</p> : null}
                      {item.status === "pending_approval" && !item.workflow_run_id ? <ApprovalActions contentItemId={item.id} /> : null}
                      {item.status === "pending_approval" && item.workflow_run_id ? (
                        <p className="text-xs text-muted-foreground">Es parte de un lote del Director — aprobalo desde ahí (autonomía Nivel 2).</p>
                      ) : null}
                      {item.status === "approved" ? <ScheduleAction contentItemId={item.id} /> : null}
                    </div>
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
