import { createBrowserClient } from "@supabase/ssr";

/** Cliente de Supabase para componentes de cliente — respeta RLS, nunca usa service role. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
