import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente de service role — bypasea RLS por completo. Solo para el worker y
 * para jobs que ya validaron `brand_id`/`organization_id` contra la sesión
 * que encoló el trabajo (docs/SECURITY.md). Nunca usar esto para responder
 * directo a una request de un Server Action/Route Handler sin esa
 * validación explícita primero — es el mismo error de IDOR que se corrigió
 * en los Edge Functions de avenor-ai (stage-room, animate-room, etc.).
 */
export function createServiceRoleClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
