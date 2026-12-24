import { createClient } from "@/lib/supabase/server";

/**
 * Super Admin básico (Fase 2 ítem 8) — todavía no existe un rol de
 * plataforma en la base (eso es Fase 4, "Super Admin completo"). Por ahora
 * es una allowlist por email vía env var — server-only, nunca se expone al
 * cliente. Ver docs/ROADMAP.md.
 */
export async function isSuperAdmin(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return false;

  const allowlist = (process.env.SUPER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(user.email.toLowerCase());
}
