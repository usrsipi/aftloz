import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {buildMemberKey} from '../services/memberService';
import type {
  AuthProviderType,
  MemberProfile,
  ProfileSummary,
} from '../types/database';

export interface PopoverAnchorRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PopoverTarget {
  profile: ProfileSummary | MemberProfile;
  anchorRect: PopoverAnchorRect | null;
}

interface ProfilePopoverContextValue {
  target: PopoverTarget | null;
  membersByKey: Map<string, MemberProfile>;
  onlineKeys: Set<string>;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isCurrentUserOwner: boolean;
  openPopover: (
    profile: ProfileSummary | MemberProfile,
    el?: HTMLElement | null,
  ) => void;
  closePopover: () => void;
  onNavigateToProfile: (username: string) => void;
  onOpenDMWithProfile: (target: ProfileSummary) => void;
  onRequestTradeWithProfile?: (target: ProfileSummary) => void;
  onModerateUser?: (target: ProfileSummary | MemberProfile) => void;
  onRequireSignIn: (reason?: string) => void;
}

const ProfilePopoverContext = createContext<ProfilePopoverContextValue | null>(
  null,
);

interface ProfilePopoverProviderProps {
  children: ReactNode;
  members: MemberProfile[];
  onlineKeys: Set<string>;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isCurrentUserOwner?: boolean;
  onNavigateToProfile: (username: string) => void;
  onOpenDMWithProfile: (target: ProfileSummary) => void;
  onRequestTradeWithProfile?: (target: ProfileSummary) => void;
  onModerateUser?: (target: ProfileSummary | MemberProfile) => void;
  onRequireSignIn: (reason?: string) => void;
}

export function ProfilePopoverProvider({
  children,
  members,
  onlineKeys,
  currentUserId,
  currentProvider,
  isCurrentUserOwner = false,
  onNavigateToProfile,
  onOpenDMWithProfile,
  onRequestTradeWithProfile,
  onModerateUser,
  onRequireSignIn,
}: ProfilePopoverProviderProps) {
  const [target, setTarget] = useState<PopoverTarget | null>(null);

  const membersByKey = useMemo(() => {
    const map = new Map<string, MemberProfile>();
    for (const m of members) {
      map.set(buildMemberKey(m.id, m.provider), m);
    }
    return map;
  }, [members]);

  const openPopover = useCallback(
    (profile: ProfileSummary | MemberProfile, el?: HTMLElement | null) => {
      const rect = el ? el.getBoundingClientRect() : null;
      setTarget({
        profile,
        anchorRect: rect
          ? {
              top: rect.top,
              left: rect.left,
              right: rect.right,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
            }
          : null,
      });
    },
    [],
  );

  const closePopover = useCallback(() => {
    setTarget(null);
  }, []);

  const value = useMemo(
    () => ({
      target,
      membersByKey,
      onlineKeys,
      currentUserId,
      currentProvider,
      isCurrentUserOwner,
      openPopover,
      closePopover,
      onNavigateToProfile,
      onOpenDMWithProfile,
      onRequestTradeWithProfile,
      onModerateUser,
      onRequireSignIn,
    }),
    [
      target,
      membersByKey,
      onlineKeys,
      currentUserId,
      currentProvider,
      isCurrentUserOwner,
      openPopover,
      closePopover,
      onNavigateToProfile,
      onOpenDMWithProfile,
      onRequestTradeWithProfile,
      onModerateUser,
      onRequireSignIn,
    ],
  );

  return (
    <ProfilePopoverContext.Provider value={value}>
      {children}
    </ProfilePopoverContext.Provider>
  );
}

export function useProfilePopover(): ProfilePopoverContextValue | null {
  return useContext(ProfilePopoverContext);
}
