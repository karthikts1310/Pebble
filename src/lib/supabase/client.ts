import { createBrowserClient } from "@supabase/ssr";
import {
  createClient as createSupabaseJsClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import type { Database } from "@/types/database";

let browserClient: SupabaseClient<Database> | null = null;

export function createClient(): SupabaseClient<Database> {
  if (!browserClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

    if (process.env.NEXT_PUBLIC_CAPACITOR === "1") {
      browserClient = createSupabaseJsClient<Database>(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      });
    } else {
      browserClient = createBrowserClient<Database>(
        url,
        key
      ) as unknown as SupabaseClient<Database>;
    }
  }
  return browserClient;
}
