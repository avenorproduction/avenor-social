"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { schedulePost } from "../calendar/actions";

export function ScheduleAction({ contentItemId }: { contentItemId: string }) {
  const [when, setWhen] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function handleSchedule() {
    setError(null);
    startTransition(async () => {
      const res = await schedulePost(contentItemId, when);
      if (res.ok) setDone(true);
      else setError(res.error);
    });
  }

  if (done) return <p className="text-xs text-muted-foreground">Programado — queda esperando el adaptador de Meta (Fase 3) para publicarse de verdad.</p>;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <input
        type="datetime-local"
        className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
      />
      <Button size="sm" disabled={pending || !when} onClick={handleSchedule}>
        {pending ? "Programando..." : "Programar"}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
