import {isReservedUsername} from './validation';

export type AppRoute =
  | {kind: 'home'}
  | {kind: 'tradez'}
  | {kind: 'profile'}
  | {kind: 'settings'}
  | {kind: 'credits'}
  | {kind: 'public-profile'; username: string};

const STATIC_ASSET_EXT_REGEX =
  /\.(ico|png|jpg|jpeg|gif|webp|svg|json|txt|xml|js|css|map|woff2?)$/i;
const HANDLE_SEGMENT_REGEX = /^[a-zA-Z0-9_.-]{3,20}$/;

export function parsePathname(pathname: string): AppRoute {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '');
  if (!trimmed || trimmed.includes('/')) {
    return {kind: 'home'};
  }

  if (STATIC_ASSET_EXT_REGEX.test(trimmed)) {
    return {kind: 'home'};
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'tradez') return {kind: 'tradez'};
  if (lower === 'profile') return {kind: 'profile'};
  if (lower === 'settings') return {kind: 'settings'};
  if (lower === 'credits') return {kind: 'credits'};

  if (
    !isReservedUsername(trimmed) &&
    HANDLE_SEGMENT_REGEX.test(trimmed) &&
    !trimmed.startsWith('.') &&
    !trimmed.endsWith('.') &&
    !trimmed.includes('..')
  ) {
    return {kind: 'public-profile', username: trimmed};
  }

  return {kind: 'home'};
}

export function buildPathForRoute(route: AppRoute): string {
  switch (route.kind) {
    case 'home':
      return '/';
    case 'tradez':
      return '/tradez';
    case 'profile':
      return '/profile';
    case 'settings':
      return '/settings';
    case 'credits':
      return '/credits';
    case 'public-profile':
      return `/${encodeURIComponent(route.username)}`;
  }
}
