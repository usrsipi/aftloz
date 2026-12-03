import type {MediaType} from '../types/database';
import {isReservedUsername} from './validation';

export type FeedMediaFilter = 'all' | MediaType;

export type AppRoute =
  | {kind: 'home'}
  | {kind: 'tradez'; mediaTab?: FeedMediaFilter}
  | {kind: 'trades'; initialSubTab?: 'duels' | 'bounties' | 'clash'}
  | {kind: 'crews'}
  | {kind: 'notifications'}
  | {kind: 'messages'}
  | {kind: 'owner'}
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
  if (lower === 'tradez' || lower === 'feed') {
    return {kind: 'tradez', mediaTab: 'all'};
  }
  if (lower === 'audio' || lower === 'audio-demos') {
    return {kind: 'tradez', mediaTab: 'audio'};
  }
  if (lower === 'videos' || lower === 'video' || lower === 'video-demos') {
    return {kind: 'tradez', mediaTab: 'video'};
  }
  if (lower === 'trades' || lower === 'trade') return {kind: 'trades', initialSubTab: 'duels'};
  if (lower === 'want-list' || lower === 'bounties') {
    return {kind: 'trades', initialSubTab: 'bounties'};
  }
  if (lower === 'clash' || lower === 'friday-clash') {
    return {kind: 'trades', initialSubTab: 'clash'};
  }
  if (lower === 'crews' || lower === 'community-crew') return {kind: 'crews'};
  if (lower === 'notifications') return {kind: 'notifications'};
  if (lower === 'messages') return {kind: 'messages'};
  if (lower === 'owner' || lower === 'owner-hub') return {kind: 'owner'};
  if (lower === 'profile') return {kind: 'profile'};
  if (lower === 'settings') return {kind: 'settings'};
  if (lower === 'credits') return {kind: 'credits'};

  const handle = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;

  if (
    !isReservedUsername(handle) &&
    HANDLE_SEGMENT_REGEX.test(handle) &&
    !handle.startsWith('.') &&
    !handle.endsWith('.') &&
    !handle.includes('..')
  ) {
    return {kind: 'public-profile', username: handle};
  }

  return {kind: 'home'};
}

export function buildPathForRoute(route: AppRoute): string {
  switch (route.kind) {
    case 'home':
      return '/';
    case 'tradez':
      if (route.mediaTab === 'video') return '/videos';
      if (route.mediaTab === 'audio') return '/audio';
      return '/tradez';
    case 'trades':
      if (route.initialSubTab === 'bounties') return '/want-list';
      if (route.initialSubTab === 'clash') return '/clash';
      return '/trades';
    case 'crews':
      return '/crews';
    case 'notifications':
      return '/notifications';
    case 'messages':
      return '/messages';
    case 'owner':
      return '/owner';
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
