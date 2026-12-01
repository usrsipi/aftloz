import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {apiLogger} from './logger';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const missingVars: string[] = [];
if (!supabaseUrl || supabaseUrl.includes('your-project-id')) {
  missingVars.push('VITE_SUPABASE_URL');
}
if (!supabaseAnonKey || supabaseAnonKey === 'your-supabase-anon-key') {
  missingVars.push('VITE_SUPABASE_ANON_KEY');
}

export const isSupabaseConfigured = missingVars.length === 0;
export const missingSupabaseVars = missingVars;

if (!isSupabaseConfigured) {
  apiLogger.warn('Supabase', 'Missing or placeholder environment variables detected.', {
    missingVars,
  });
} else {
  apiLogger.info('Supabase', 'Supabase client initialized.', {
    urlHost: (() => {
      try {
        return new URL(supabaseUrl!).host;
      } catch {
        return 'invalid-url';
      }
    })(),
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      `Supabase is not configured. Missing: ${missingSupabaseVars.join(', ')}`,
    );
  }
  return supabase;
}
