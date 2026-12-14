import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Cloud is configured only when both public env vars exist (Vercel env /
 *  .env.local). Without them the app stays honestly in guest mode. */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const cloudConfigured = Boolean(url && anon);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  if (!cloudConfigured) return null;
  if (!client) client = createClient(url!, anon!);
  return client;
}
