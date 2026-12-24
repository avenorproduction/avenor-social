"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";
import { submitApproval } from "./actions";

export function ApprovalActions({ contentItemId }: { contentItemId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function decide(decision: "approved" | "rejected") {
    setError(null);
    startTransition(async () => {
      const res = await submitApproval(contentItemId, decision);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("approved")} className="gap-1.5">
        <Check className="size-3.5" /> Aprobar
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("rejected")} className="gap-1.5 text-destructive hover:text-destructive">
        <X className="size-3.5" /> Rechazar
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
