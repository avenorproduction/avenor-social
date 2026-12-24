import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Tipo compartido para inyectar el cliente de Supabase en agentes/pipelines
 * — permite que la misma lógica real corra tanto desde un Server Action
 * (cliente RLS-scoped por cookie, `createClient()`) como desde el worker de
 * BullMQ (`createServiceRoleClient()`, sin sesión HTTP) sin duplicar código.
 * Sin generic de `Database` en ningún lado del proyecto todavía, así que
 * este alias es compatible con ambos factories tal cual están hoy.
 */
export type AnySupabaseClient = SupabaseClient;
