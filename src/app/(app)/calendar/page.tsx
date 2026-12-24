import { CalendarDays } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { listScheduledPosts } from "./actions";
import { CancelAction } from "./cancel-action";

export const instant = false;

export default async function CalendarPage() {
  const posts = await listScheduledPosts();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
        <p className="text-sm text-muted-foreground">
          Programación interna real — las fechas quedan guardadas en la base, pero la publicación a una red real todavía no existe (depende del adaptador de Meta, Fase 3).
        </p>
      </div>

      {posts.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nada programado todavía"
          description="Aprobá un post en Content Studio y vas a poder elegirle una fecha desde ahí."
        />
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <Card key={post.id}>
              <CardContent className="flex items-center gap-4 py-4">
                {post.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next.
                  <img src={post.imageUrl} alt="" className="size-16 shrink-0 rounded-md border border-border object-cover" />
                ) : null}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{post.title}</p>
                    <Badge variant="secondary">{post.status === "pending_integration" ? "esperando integración" : post.status}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{new Date(post.scheduledAt).toLocaleString("es-AR")}</p>
                  <CancelAction scheduledPostId={post.id} contentItemId={post.contentItemId} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
