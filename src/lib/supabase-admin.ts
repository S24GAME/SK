import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isPublicSupabaseKey(value: string): boolean {
  if (!value) return false;
  if (value.startsWith('sb_secret_')) return false;
  if (isValidHttpUrl(value)) return false;
  return true;
}

export function getSupabasePublicConfig(): {
  supabaseUrl: string;
  supabaseAnonKey: string;
  configured: boolean;
} {
  const urlCandidates = [
    process.env['SUPABASE_URL'],
    process.env['NEXT_PUBLIC_SUPABASE_URL'],
    process.env['VITE_SUPABASE_URL'],
  ]
    .map((v) => (v || '').trim())
    .filter(isValidHttpUrl);

  const keyCandidates = [
    process.env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
    process.env['VITE_SUPABASE_PUBLISHABLE_KEY'],
    process.env['SUPABASE_PUBLISHABLE_KEY'],
    process.env['SUPABASE_ANON_KEY'],
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'],
    process.env['VITE_SUPABASE_ANON_KEY'],
  ]
    .map((v) => (v || '').trim())
    .filter(isPublicSupabaseKey);

  const supabaseUrl = urlCandidates[0] || '';
  const supabaseAnonKey = keyCandidates[0] || '';
  return {
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

function getServerSupabaseClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseAnonKey } = getSupabasePublicConfig();
  const secretCandidate = [
    process.env['SUPABASE_SECRET_KEY'],
    process.env['SUPABASE_SERVICE_ROLE_KEY'],
    process.env['SUPABASE_ANON_KEY'],
    process.env['SUPABASE_PUBLISHABLE_KEY'],
  ]
    .map((v) => (v || '').trim())
    .find((v) => v.startsWith('sb_secret_') || Boolean(v));
  const serverKey = secretCandidate || supabaseAnonKey;
  if (!supabaseUrl || !serverKey) {
    return null;
  }
  const cacheSig = `${supabaseUrl}::${serverKey}`;
  if (!cachedClient || cachedKey !== cacheSig) {
    cachedClient = createClient(supabaseUrl, serverKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedKey = cacheSig;
  }
  return cachedClient;
}

export interface VerifiedSupabaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  avatarUrl?: string;
}

export async function verifySupabaseAccessToken(
  accessToken: string,
): Promise<VerifiedSupabaseUser | null> {
  const client = getServerSupabaseClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured on the server.');
  }
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data?.user) {
    return null;
  }
  const user = data.user;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const displayName =
    typeof meta['full_name'] === 'string'
      ? meta['full_name']
      : typeof meta['name'] === 'string'
        ? meta['name']
        : undefined;
  const avatarUrl =
    typeof meta['avatar_url'] === 'string'
      ? meta['avatar_url']
      : typeof meta['picture'] === 'string'
        ? meta['picture']
        : undefined;

  return {
    uid: user.id,
    email: user.email || '',
    emailVerified: Boolean(user.email_confirmed_at),
    displayName,
    avatarUrl,
  };
}
