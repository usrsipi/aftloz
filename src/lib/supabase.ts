import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {apiLogger} from './logger';

function cleanEnvString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeSupabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (
    raw.includes('your-project-id') ||
    raw.startsWith('MY_') ||
    raw === 'undefined' ||
    raw === 'null'
  ) {
    return undefined;
  }

  let candidate = raw;
  if (!/^https?:\/\//i.test(candidate) && candidate.includes('.supabase.co')) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

function validateAnonKey(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (
    raw === 'your-supabase-anon-key' ||
    raw.startsWith('MY_') ||
    raw === 'undefined' ||
    raw === 'null'
  ) {
    return undefined;
  }
  return raw;
}

const supabaseUrl = normalizeSupabaseUrl(
  cleanEnvString(import.meta.env.VITE_SUPABASE_URL),
);
const supabaseAnonKey = validateAnonKey(
  cleanEnvString(import.meta.env.VITE_SUPABASE_ANON_KEY),
);

const missingVars: string[] = [];
if (!supabaseUrl) {
  missingVars.push('VITE_SUPABASE_URL');
}
if (!supabaseAnonKey) {
  missingVars.push('VITE_SUPABASE_ANON_KEY');
}

export const isSupabaseConfigured = missingVars.length === 0;
export const missingSupabaseVars = missingVars;

if (!isSupabaseConfigured) {
  apiLogger.warn('Supabase', 'Missing or invalid environment variables detected.', {
    missingVars,
  });
} else {
  apiLogger.info('Supabase', 'Supabase client initialized.', {
    urlHost: new URL(supabaseUrl!).host,
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      `Supabase is not configured. Check: ${missingSupabaseVars.join(', ')}`,
    );
  }
  return supabase;
}
