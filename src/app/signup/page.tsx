"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvenorLogo } from "@/components/avenor-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const router = useRouter();
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    // company_name viaja en los metadatos del usuario — el trigger
    // handle_new_user() (ver supabase/migrations) lo usa para nombrar la
    // organización y la marca que crea automáticamente al registrarse.
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { company_name: companyName } },
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.replace("/onboarding");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <AvenorLogo className="text-2xl" />
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4 py-6">
          <h1 className="text-lg font-semibold">Creá tu cuenta</h1>
          <form className="space-y-3" onSubmit={handleSubmit}>
            <input
              required
              placeholder="Nombre de tu empresa"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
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
              minLength={6}
              placeholder="Contraseña"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button type="submit" disabled={loading} className="avenor-gradient w-full text-white hover:opacity-90">
              {loading ? "Creando cuenta..." : "Crear cuenta"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
