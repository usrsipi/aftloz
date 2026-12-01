import {AlertTriangle, Moon, Sun} from 'lucide-react';
import {useTheme} from '../context/ThemeContext';
import {missingSupabaseVars} from '../lib/supabase';

export function MissingEnvScreen() {
  const {theme, toggleTheme} = useTheme();

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#0B0D10] dark:text-zinc-100">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <span className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          AFTLOZ
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className="mx-auto flex max-w-2xl flex-col px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-[#14181F]">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                Supabase environment configuration required
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                AFTLOZ connects directly to your Supabase project for Discord &amp; Google
                sign-in, Tradez feed data, and signed audio uploads. Configure the
                following public Vite environment variables and reload:
              </p>

              <ul className="mt-4 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-200">
                {missingSupabaseVars.map((envName) => (
                  <li key={envName} className="flex items-center justify-between gap-2">
                    <span>{envName}</span>
                    <span className="text-rose-600 dark:text-rose-400">Missing</span>
                  </li>
                ))}
              </ul>

              <p className="mt-4 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Only use your public anon key in <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
                Keep your Supabase service role key and Cloudinary API secret strictly inside
                your Supabase Edge Function environment.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
