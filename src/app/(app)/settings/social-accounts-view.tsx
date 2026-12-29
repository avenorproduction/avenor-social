"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { connectInstagramAccount, disconnectSocialAccount } from "./actions";
import type { SocialAccount } from "./actions";

const STATUS_VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  connected: "secondary",
  expired: "outline",
  revoked: "destructive",
};

export function SocialAccountsView({ accounts }: { accounts: SocialAccount[] }) {
  const [externalAccountId, setExternalAccountId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(accounts.length === 0);

  function handleConnect() {
    setError(null);
    startTransition(async () => {
      const res = await connectInstagramAccount({ externalAccountId, accessToken });
      if (res.ok) {
        setExternalAccountId("");
        setAccessToken("");
        setShowForm(false);
      } else {
        setError(res.error);
      }
    });
  }

  function handleDisconnect(id: string) {
    startTransition(() => {
      void disconnectSocialAccount(id);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cuentas sociales</CardTitle>
        <CardDescription>
          Conectá tu cuenta de Instagram Business para publicar de verdad. Hoy la conexión es manual (pegando el token real) — la app de Meta
          todavía está en modo desarrollo, el botón de &ldquo;Conectar con Facebook&rdquo; va a estar disponible cuando se complete la revisión
          de Meta (App Review) para que cualquier cliente pueda autorizar sin pasos manuales.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {accounts.map((acc) => (
          <div key={acc.id} className="flex items-center justify-between rounded-lg border border-border p-3">
            <div>
              <p className="text-sm font-medium">Instagram Business</p>
              <p className="text-xs text-muted-foreground">ID: {acc.external_account_id}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={STATUS_VARIANT[acc.status] ?? "outline"}>{acc.status}</Badge>
              {acc.status === "connected" ? (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => handleDisconnect(acc.id)}>
                  Desconectar
                </Button>
              ) : null}
            </div>
          </div>
        ))}

        {showForm ? (
          <div className="space-y-3 rounded-lg border border-dashed border-border p-3">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="ID de la cuenta de Instagram Business"
              value={externalAccountId}
              onChange={(e) => setExternalAccountId(e.target.value)}
            />
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Token de acceso (de larga duración)"
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
            />
            <div className="flex gap-2">
              <Button onClick={handleConnect} disabled={pending || !externalAccountId.trim() || !accessToken.trim()} className="avenor-gradient text-white hover:opacity-90">
                {pending ? "Conectando..." : "Conectar"}
              </Button>
              {accounts.length > 0 ? (
                <Button variant="outline" onClick={() => setShowForm(false)}>
                  Cancelar
                </Button>
              ) : null}
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
            Conectar otra cuenta
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
