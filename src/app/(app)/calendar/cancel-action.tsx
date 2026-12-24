"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cancelScheduledPost } from "./actions";

export function CancelAction({ scheduledPostId, contentItemId }: { scheduledPostId: string; contentItemId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => startTransition(() => { void cancelScheduledPost(scheduledPostId, contentItemId); })}>
      {pending ? "Cancelando..." : "Cancelar programación"}
    </Button>
  );
}
