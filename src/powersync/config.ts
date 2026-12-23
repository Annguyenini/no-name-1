function requireEnv(value: string | undefined, name: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return trimmed;
}

// PowerSync instance URL for synced local storage.
export const powersync_url = requireEnv(
  process.env.EXPO_PUBLIC_POWERSYNC_URL,
  'EXPO_PUBLIC_POWERSYNC_URL',
);

// Supabase HTTPS Project URL.
export const supabase_url = requireEnv(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  'EXPO_PUBLIC_SUPABASE_URL',
);

// Public Supabase anon key (safe for client use when RLS policies are enabled).
export const supabase_anon_key = requireEnv(
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
);

// Postgres schema in Supabase that holds the synced trip tables.
export const supabase_schema = 'trip';
