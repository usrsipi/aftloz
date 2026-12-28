import type {MediaType} from '../types/database';
import {isReservedUsername} from './validation';

export type FeedMediaFilter = 'all' | MediaType;

export type LegalSection = 'terms' | 'privacy' | 'dmca';

export type AppRoute =
  | {kind: 'home'}
  | {kind: 'tradez'; mediaTab?: FeedMediaFilter}
  | {kind: 'trades'; initialSubTab?: 'trades' | 'bounties'}
  | {kind: 'sirens'; roomCode?: string}
  | {kind: 'crews'}
  | {kind: 'notifications'}
  | {kind: 'messages'}
  | {kind: 'owner'}
  | {kind: 'profile'}
  | {kind: 'settings'}
  | {kind: 'credits'}
  | {kind: 'terms'; section?: LegalSection}
  | {kind: 'public-profile'; username: string};

const STATIC_ASSET_EXT_REGEX =
  /\.(ico|png|jpg|jpeg|gif|webp|svg|json|txt|xml|js|css|map|woff2?)$/i;
const HANDLE_SEGMENT_REGEX = /^[a-zA-Z0-9_.-]{3,20}$/;

export function parsePathname(pathname: string): AppRoute {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return {kind: 'home'};
  }

  if (STATIC_ASSET_EXT_REGEX.test(trimmed)) {
    return {kind: 'home'};
  }

  if (trimmed.includes('/')) {
    const [head, code, ...rest] = trimmed.split('/');
    const headLower = head.toLowerCase();
    if (
      (headLower === 'sirens' || headLower === 'siren-battles') &&
      code &&
      rest.length === 0 &&
      /^[a-zA-Z0-9_-]{4,16}$/.test(code)
    ) {
      return {kind: 'sirens', roomCode: code.toUpperCase()};
    }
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
  if (lower === 'youtube' || lower === 'yt') {
    return {kind: 'tradez', mediaTab: 'youtube'};
  }
  if (lower === 'spotify') {
    return {kind: 'tradez', mediaTab: 'spotify'};
  }
  if (lower === 'tiktok') {
    return {kind: 'tradez', mediaTab: 'tiktok'};
  }
  if (lower === 'trades' || lower === 'trade') return {kind: 'trades', initialSubTab: 'trades'};
  if (lower === 'want-list' || lower === 'bounties') {
    return {kind: 'trades', initialSubTab: 'bounties'};
  }
  if (lower === 'sirens' || lower === 'siren-battles') {
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const roomParam = params?.get('room')?.trim();
    return roomParam && /^[a-zA-Z0-9_-]{4,16}$/.test(roomParam)
      ? {kind: 'sirens', roomCode: roomParam.toUpperCase()}
      : {kind: 'sirens'};
  }
  if (lower === 'crews' || lower === 'community-crew') return {kind: 'crews'};
  if (lower === 'notifications') return {kind: 'notifications'};
  if (lower === 'messages') return {kind: 'messages'};
  if (lower === 'owner' || lower === 'owner-hub') return {kind: 'owner'};
  if (lower === 'profile') return {kind: 'profile'};
  if (lower === 'settings') return {kind: 'settings'};
  if (lower === 'credits') return {kind: 'credits'};
  if (lower === 'terms' || lower === 'tos' || lower === 'legal') {
    return {kind: 'terms', section: 'terms'};
  }
  if (lower === 'privacy' || lower === 'privacy-policy') {
    return {kind: 'terms', section: 'privacy'};
  }
  if (lower === 'dmca' || lower === 'copyright') {
    return {kind: 'terms', section: 'dmca'};
  }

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
      if (route.mediaTab === 'youtube') return '/youtube';
      if (route.mediaTab === 'spotify') return '/spotify';
      if (route.mediaTab === 'tiktok') return '/tiktok';
      return '/tradez';
    case 'trades':
      if (route.initialSubTab === 'bounties') return '/want-list';
      return '/trades';
    case 'sirens':
      return route.roomCode ? `/sirens/${encodeURIComponent(route.roomCode)}` : '/sirens';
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
    case 'terms':
      if (route.section === 'privacy') return '/privacy';
      if (route.section === 'dmca') return '/dmca';
      return '/terms';
    case 'public-profile':
      return `/${encodeURIComponent(route.username)}`;
  }
}
