import { createClient, type AuthChangeEvent, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

let supabaseClient: SupabaseClient | null = null;
let initializedKey = '';
let currentUser: User | null = null;
let authSubscription: { unsubscribe: () => void } | null = null;
const authListeners = new Set<(user: User | null, event: AuthChangeEvent | 'INIT') => void>();

let memoryTelegramSessionToken: string | null = null;

function notifyListeners(user: User | null, event: AuthChangeEvent | 'INIT') {
  currentUser = user;
  for (const listener of authListeners) {
    try {
      listener(user, event);
    } catch {
      // Ignore subscriber errors
    }
  }
}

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

export function initSupabaseClient(urlOverride?: string, anonKeyOverride?: string): SupabaseClient | null {
  const rawEnvUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim();
  const rawEnvKey = (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    ''
  ).trim();

  const candidateUrl = (urlOverride || '').trim();
  const url = isValidHttpUrl(candidateUrl)
    ? candidateUrl
    : isValidHttpUrl(rawEnvUrl)
      ? rawEnvUrl
      : '';

  const candidateKey = (anonKeyOverride || '').trim();
  const anonKey = isPublicSupabaseKey(candidateKey)
    ? candidateKey
    : isPublicSupabaseKey(rawEnvKey)
      ? rawEnvKey
      : '';

  if (!url || !anonKey) {
    return supabaseClient;
  }

  const sig = `${url}::${anonKey}`;
  if (supabaseClient && initializedKey === sig) {
    return supabaseClient;
  }

  try {
    authSubscription?.unsubscribe();
    supabaseClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    initializedKey = sig;

    const { data } = supabaseClient.auth.onAuthStateChange((event, session) => {
      notifyListeners(session?.user ?? null, event);
    });
    authSubscription = data.subscription;

    void supabaseClient.auth.getSession().then(({ data: sessionData }) => {
      notifyListeners(sessionData.session?.user ?? null, 'INIT');
    });

    return supabaseClient;
  } catch (err) {
    console.error('Supabase client initialization skipped:', err);
    return supabaseClient;
  }
}

// Initialize immediately if Vite env vars are available
initSupabaseClient();

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseClient);
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseClient;
}

export function getCurrentSupabaseUser(): User | null {
  return currentUser;
}

export function onSupabaseAuthChange(
  listener: (user: User | null, event: AuthChangeEvent | 'INIT') => void,
): () => void {
  authListeners.add(listener);
  if (supabaseClient) {
    void supabaseClient.auth.getSession().then(({ data }) => {
      listener(data.session?.user ?? null, 'INIT');
    });
  } else {
    listener(null, 'INIT');
  }
  return () => {
    authListeners.delete(listener);
  };
}

export async function signInWithGoogle(): Promise<void> {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY.');
  }
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) throw error;
}

export async function signInWithEmail(email: string, password: string): Promise<Session | null> {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY.');
  }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ session: Session | null; needsEmailConfirmation: boolean }> {
  const client = initSupabaseClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY.');
  }
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: displayName ? { full_name: displayName } : undefined,
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  return {
    session: data.session,
    needsEmailConfirmation: Boolean(data.user && !data.session),
  };
}

export async function logOut(): Promise<void> {
  if (supabaseClient) {
    await supabaseClient.auth.signOut();
  }
  currentUser = null;
}

export function setTelegramSessionToken(token: string | null) {
  memoryTelegramSessionToken = token;
}

export function getTelegramSessionToken(): string | null {
  return memoryTelegramSessionToken;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  if (supabaseClient) {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();
    if (session?.access_token) {
      headers.set('Authorization', `Bearer ${session.access_token}`);
    } else if (memoryTelegramSessionToken) {
      headers.set('Authorization', `Bearer tg:${memoryTelegramSessionToken}`);
    } else {
      throw new Error('User must be signed in.');
    }
  } else if (memoryTelegramSessionToken) {
    headers.set('Authorization', `Bearer tg:${memoryTelegramSessionToken}`);
  } else {
    throw new Error('User must be signed in.');
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
