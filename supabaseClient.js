import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

const isPlaceholder =
  !supabaseUrl ||
  !supabaseAnonKey ||
  supabaseUrl.includes("your-project-id") ||
  supabaseAnonKey.includes("your-supabase-anon");

/**
 * Public Supabase client initialized strictly with the public anon key.
 * Returns null when environment variables are not yet configured so the
 * frontend continues to render animations and static content gracefully.
 */
export const supabase = isPlaceholder
  ? null
  : createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });

export const isSupabaseConfigured = Boolean(supabase);
