"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvenorLogo } from "@/components/avenor-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "cn";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <AvenorLogo className="text-2xl" />
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4 py-6">
          <h1 className="text-lg font-semibold">Entrar</h1>
          <form className="space-y-3" onSubmit={handleSubmit}>
            <input
              type="email"
              required
              placeholder="Email"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              required
              placeholder="Contraseña"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button type="submit" disabled={loading} className="avenor-gradient w-full text-white hover:opacity-90">
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>
          <a href="/signup" className={cn(buttonVariants({ variant: "ghost" }), "w-full")}>
            ¿No tenés cuenta? Creala
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
