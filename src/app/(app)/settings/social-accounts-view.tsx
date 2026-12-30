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
  const [showForm, setShowForm] = useState(false);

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
          Conectá tu cuenta de Instagram Business para publicar de verdad — inicio de sesión real, sin copiar ningún token a mano.
          Mientras la app de Meta esté en modo desarrollo, solo funciona para cuentas agregadas como Admin/Developer/Tester en el panel de Meta
          (vos mismo, o clientes piloto que agregues a mano) — para autoservicio público hace falta que la app pase la revisión de Meta (App Review).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <a href="/api/meta/connect">
            <Button className="avenor-gradient text-white hover:opacity-90">Conectar con Facebook</Button>
          </a>
          <a href="/api/meta/connect?via=instagram">
            <Button variant="outline">Conectar directo con Instagram (sin Página de Facebook)</Button>
          </a>
        </div>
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
            <p className="text-xs text-muted-foreground">Avanzado/respaldo — solo si el botón de arriba no funciona todavía (ej. falta registrar la URL de redirect en el panel de Meta).</p>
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
              <Button variant="outline" onClick={() => setShowForm(false)}>
                Cancelar
              </Button>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
        ) : (
          <button type="button" onClick={() => setShowForm(true)} className="block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
            Conectar pegando un token manualmente (avanzado)
          </button>
        )}
      </CardContent>
    </Card>
  );
}
