import {
  ArrowLeftRight,
  Bell,
  Bookmark,
  Disc3,
  Film,
  Home,
  MessageCircle,
  Music2,
  Play,
  Search,
  Settings,
  Shield,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useSavedTracks} from '../../context/SavedTracksContext';
import {getDisplayName} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import type {CrewSummary, MemberProfile, Profile, TrackWithDetails} from '../../types/database';
import {UserAvatar} from './UserAvatar';

interface QuickJumpModalProps {
  open: boolean;
  onClose: () => void;
  tracks: TrackWithDetails[];
  members: Array<Profile | MemberProfile>;
  crews: CrewSummary[];
  isSignedIn: boolean;
  isOwner: boolean;
  onNavigate: (route: AppRoute) => void;
  onJumpToTrack: (trackId: string) => void;
  onOpenSavedFeed: () => void;
  onOpenSignIn: (reason?: string) => void;
}

interface QuickDestination {
  id: string;
  label: string;
  hint: string;
  icon: typeof Home;
  run: () => void;
}

export function QuickJumpModal({
  open,
  onClose,
  tracks,
  members,
  crews,
  isSignedIn,
  isOwner,
  onNavigate,
  onJumpToTrack,
  onOpenSavedFeed,
  onOpenSignIn,
}: QuickJumpModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const {savedCount} = useSavedTracks();
  const {requestPlay} = useAudioPlayer();

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const destinations = useMemo<QuickDestination[]>(() => {
    const items: QuickDestination[] = [
      {
        id: 'home',
        label: 'Home',
        hint: 'Showcase & trending demos',
        icon: Home,
        run: () => onNavigate({kind: 'home'}),
      },
      {
        id: 'feed',
        label: 'Live Feed',
        hint: 'All audio and video demos',
        icon: Music2,
        run: () => onNavigate({kind: 'tradez', mediaTab: 'all'}),
      },
      {
        id: 'saved',
        label: savedCount > 0 ? `Saved Demos (${savedCount})` : 'Saved Demos',
        hint: 'Your bookmarked tracks',
        icon: Bookmark,
        run: () => onOpenSavedFeed(),
      },
      {
        id: 'trades',
        label: 'Trades',
        hint: 'Active rooms & requests',
        icon: ArrowLeftRight,
        run: () => onNavigate({kind: 'trades', initialSubTab: 'trades'}),
      },
      {
        id: 'want-list',
        label: 'Want List',
        hint: 'Open demo requests',
        icon: Target,
        run: () => onNavigate({kind: 'trades', initialSubTab: 'bounties'}),
      },
      {
        id: 'crews',
        label: 'Community Crews',
        hint: 'Browse & request crews',
        icon: Users,
        run: () => onNavigate({kind: 'crews'}),
      },
      {
        id: 'messages',
        label: 'Messages',
        hint: 'Direct chats',
        icon: MessageCircle,
        run: () => {
          if (!isSignedIn) {
            onOpenSignIn('Sign in with Discord or Google to send direct messages.');
            return;
          }
          onNavigate({kind: 'messages'});
        },
      },
      {
        id: 'notifications',
        label: 'Notifications',
        hint: 'Replies, trades & alerts',
        icon: Bell,
        run: () => {
          if (!isSignedIn) {
            onOpenSignIn('Sign in with Discord or Google to view notifications.');
            return;
          }
          onNavigate({kind: 'notifications'});
        },
      },
      {
        id: 'settings',
        label: 'Settings',
        hint: 'Theme, Lite Mode & account',
        icon: Settings,
        run: () => onNavigate({kind: 'settings'}),
      },
    ];

    if (isSignedIn) {
      items.push({
        id: 'profile',
        label: 'My Profile',
        hint: 'Your demos & trade stats',
        icon: User,
        run: () => onNavigate({kind: 'profile'}),
      });
    }

    if (isOwner) {
      items.push({
        id: 'owner',
        label: 'Owner Hub',
        hint: 'Moderation & live controls',
        icon: Shield,
        run: () => onNavigate({kind: 'owner'}),
      });
    }

    return items;
  }, [isSignedIn, isOwner, savedCount, onNavigate, onOpenSavedFeed, onOpenSignIn]);

  const q = query.trim().toLowerCase();

  const matchingDestinations = useMemo(() => {
    if (!q) return destinations.slice(0, 6);
    return destinations.filter(
      (d) => d.label.toLowerCase().includes(q) || d.hint.toLowerCase().includes(q),
    );
  }, [destinations, q]);

  const matchingTracks = useMemo(() => {
    const source = q
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            (t.genre?.toLowerCase().includes(q) ?? false) ||
            (t.profile?.username?.toLowerCase().includes(q) ?? false) ||
            (t.profile?.display_name?.toLowerCase().includes(q) ?? false),
        )
      : tracks.slice(0, 4);
    return source.slice(0, q ? 6 : 4);
  }, [tracks, q]);

  const matchingMembers = useMemo(() => {
    if (!q) return [];
    return members
      .filter(
        (m) =>
          Boolean(m.username) &&
          ((m.username?.toLowerCase().includes(q) ?? false) ||
            (m.display_name?.toLowerCase().includes(q) ?? false)),
      )
      .slice(0, 5);
  }, [members, q]);

  const matchingCrews = useMemo(() => {
    if (!q) return [];
    return crews
      .filter(
        (c) =>
          c.crew_name.toLowerCase().includes(q) ||
          (c.crew_type?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 4);
  }, [crews, q]);

  const hasResults =
    matchingDestinations.length > 0 ||
    matchingTracks.length > 0 ||
    matchingMembers.length > 0 ||
    matchingCrews.length > 0;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="quick-jump-backdrop"
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.14}}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-3 pt-16 sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search and jump"
        >
          <motion.div
            initial={{opacity: 0, y: -10, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -8, scale: 0.98}}
            transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
            onClick={(e) => e.stopPropagation()}
            className="aftloz-card w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200/80 shadow-2xl dark:border-white/[0.1]"
          >
            <div className="flex items-center gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07]">
              <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search demos, members, crews, or jump to a view..."
                className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[62vh] overflow-y-auto p-2">
              {!hasResults ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                    No matches for &ldquo;{query.trim()}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-zinc-400 dark:text-[#a1a1aa]">
                    Try a track title, genre, @handle, or crew name.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {matchingTracks.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-[#a1a1aa]">
                        Demos
                      </p>
                      <div className="space-y-0.5">
                        {matchingTracks.map((track) => {
                          const author = getDisplayName(track.profile, '@member');
                          return (
                            <div
                              key={track.id}
                              className="group flex items-center gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.05]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpToTrack(track.id);
                                  onClose();
                                }}
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400">
                                  {track.media_type === 'video' ? (
                                    <Film className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <Disc3 className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                    {track.title}
                                  </span>
                                  <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                                    {author}
                                    {track.genre ? ` · ${track.genre}` : ''}
                                  </span>
                                </span>
                              </button>

                              {track.media_type === 'audio' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onJumpToTrack(track.id);
                                    window.setTimeout(() => {
                                      requestPlay(track.id, {
                                        id: track.id,
                                        title: track.title,
                                        author,
                                        mediaType: track.media_type,
                                        coverUrl: track.cover_url,
                                        coverTheme: track.cover_theme,
                                        durationSeconds: track.duration_seconds,
                                      });
                                    }, 280);
                                    onClose();
                                  }}
                                  aria-label={`Play ${track.title}`}
                                  className="aftloz-accent-soft flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-transform active:scale-95"
                                >
                                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {matchingMembers.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-[#a1a1aa]">
                        Members
                      </p>
                      <div className="space-y-0.5">
                        {matchingMembers.map((member) => (
                          <button
                            key={`${member.id}:${member.provider ?? 'g'}`}
                            type="button"
                            onClick={() => {
                              if (member.username) {
                                onNavigate({kind: 'public-profile', username: member.username});
                              }
                              onClose();
                            }}
                            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.05]"
                          >
                            <UserAvatar
                              username={member.username}
                              avatarUrl={member.avatar_url}
                              isOwner={member.is_owner === true}
                              size="sm"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                {getDisplayName(member, `@${member.username}`)}
                              </span>
                              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                                @{member.username}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {matchingCrews.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-[#a1a1aa]">
                        Crews
                      </p>
                      <div className="space-y-0.5">
                        {matchingCrews.map((crew) => (
                          <button
                            key={crew.id}
                            type="button"
                            onClick={() => {
                              onNavigate({kind: 'crews'});
                              onClose();
                            }}
                            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.05]"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400">
                              <Users className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                {crew.crew_name}
                              </span>
                              {crew.crew_type ? (
                                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                                  {crew.crew_type}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {matchingDestinations.length > 0 ? (
                    <div>
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-[#a1a1aa]">
                        Navigate
                      </p>
                      <div className="space-y-0.5">
                        {matchingDestinations.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                item.run();
                                onClose();
                              }}
                              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.05]"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                  {item.label}
                                </span>
                                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                                  {item.hint}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div className="hidden items-center justify-between border-t border-zinc-200/70 px-4 py-2 text-[11px] text-zinc-400 sm:flex dark:border-white/[0.07] dark:text-[#a1a1aa]">
              <span>Quick jump across Aftloz</span>
              <span className="font-mono">Esc to close</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
