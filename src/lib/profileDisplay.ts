import type {ProfileSummary} from '../types/database';

type DisplayLike =
  | Pick<ProfileSummary, 'username' | 'display_name' | 'provider' | 'is_owner' | 'discord_accent_color'>
  | null
  | undefined;

export function getDisplayName(
  profile: DisplayLike,
  fallback = 'Community Member',
): string {
  const dn = profile?.display_name?.trim();
  if (dn && dn.length > 0) return dn;
  const un = profile?.username?.trim();
  if (un && un.length > 0) return `@${un}`;
  return fallback;
}

export function getHandleTag(profile: DisplayLike): string | null {
  const un = profile?.username?.trim();
  return un && un.length > 0 ? `@${un}` : null;
}

export function hasDistinctDisplayName(profile: DisplayLike): boolean {
  const dn = profile?.display_name?.trim();
  const un = profile?.username?.trim();
  if (!dn) return false;
  if (!un) return true;
  return dn.toLowerCase() !== un.toLowerCase();
}
