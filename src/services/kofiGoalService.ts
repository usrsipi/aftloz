import {getSupabaseClient} from '../lib/supabase';

export interface KofiGoal {
  current: number;
  target: number;
  currency: string;
  label: string;
  url: string;
  updatedAt?: string;
}

const STORAGE_KEY = 'aftloz_kofi_goal_v1';

export const DEFAULT_KOFI_GOAL: KofiGoal = {
  current: 0,
  target: 25,
  currency: 'NZ$',
  label: 'aftloz.com domain',
  url: 'https://ko-fi.com/aftloz',
};

function sanitizeGoal(raw: unknown): KofiGoal {
  if (!raw || typeof raw !== 'object') return {...DEFAULT_KOFI_GOAL};
  const obj = raw as Record<string, unknown>;
  const targetNum = Number(obj.target);
  const currentNum = Number(obj.current);
  const target = Number.isFinite(targetNum) && targetNum > 0 ? Math.min(100000, Math.round(targetNum * 100) / 100) : DEFAULT_KOFI_GOAL.target;
  const current = Number.isFinite(currentNum) && currentNum >= 0 ? Math.min(target * 10, Math.round(currentNum * 100) / 100) : DEFAULT_KOFI_GOAL.current;
  const currency = typeof obj.currency === 'string' && obj.currency.trim().length > 0 && obj.currency.trim().length <= 8
    ? obj.currency.trim()
    : DEFAULT_KOFI_GOAL.currency;
  const label = typeof obj.label === 'string' && obj.label.trim().length > 0 && obj.label.trim().length <= 80
    ? obj.label.trim()
    : DEFAULT_KOFI_GOAL.label;
  let url = DEFAULT_KOFI_GOAL.url;
  if (typeof obj.url === 'string') {
    try {
      const parsed = new URL(obj.url.trim());
      if (parsed.protocol === 'https:' && parsed.hostname === 'ko-fi.com') {
        url = parsed.toString();
      }
    } catch {
      url = DEFAULT_KOFI_GOAL.url;
    }
  }
  return {
    current,
    target,
    currency,
    label,
    url,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

function readLocalGoal(): KofiGoal | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeGoal(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalGoal(goal: KofiGoal): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(goal));
  } catch {
    // Ignore storage quota errors
  }
}

export const kofiGoalService = {
  async fetchGoal(): Promise<KofiGoal> {
    try {
      const supabase = getSupabaseClient();
      const {data, error} = await supabase
        .from('site_settings')
        .select('kofi_goal')
        .eq('id', 'global')
        .maybeSingle();

      if (!error && data?.kofi_goal) {
        const goal = sanitizeGoal(data.kofi_goal);
        writeLocalGoal(goal);
        return goal;
      }
    } catch {
      // Column may not be created yet — fall back gracefully to local cache / default
    }

    return readLocalGoal() ?? {...DEFAULT_KOFI_GOAL};
  },

  async saveGoal(input: Partial<KofiGoal>): Promise<{goal: KofiGoal; persistedRemote: boolean}> {
    const next = sanitizeGoal({
      ...DEFAULT_KOFI_GOAL,
      ...readLocalGoal(),
      ...input,
      updatedAt: new Date().toISOString(),
    });
    writeLocalGoal(next);

    try {
      const supabase = getSupabaseClient();
      const {error} = await supabase
        .from('site_settings')
        .upsert(
          {
            id: 'global',
            kofi_goal: next,
            updated_at: next.updatedAt,
          },
          {onConflict: 'id'},
        );

      if (!error) {
        return {goal: next, persistedRemote: true};
      }
    } catch {
      // Fallback already persisted locally
    }

    return {goal: next, persistedRemote: false};
  },
};
