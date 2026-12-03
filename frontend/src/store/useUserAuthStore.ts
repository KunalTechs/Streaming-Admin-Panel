import { create } from 'zustand';
import { UserAuthState, ConsumerUser, UserProfile } from '../types/userAuth.types';

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80';

export function normalizeProfile(p: any): UserProfile {
  if (!p) return p;
  const avatar = p.avatar || p.avatarUrl || DEFAULT_AVATAR;
  return {
    ...p,
    avatar,
    avatarUrl: avatar,
  };
}

const initialUser: ConsumerUser | null = (() => {
  try {
    const raw = localStorage.getItem('consumer_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.profiles)) {
      parsed.profiles = parsed.profiles.map(normalizeProfile);
    }
    return parsed;
  } catch {
    return null;
  }
})();

const initialProfile: UserProfile | null = (() => {
  try {
    const raw = localStorage.getItem('active_profile');
    if (!raw) return initialUser?.profiles?.[0] || null;
    return normalizeProfile(JSON.parse(raw));
  } catch {
    return initialUser?.profiles?.[0] || null;
  }
})();

export const useUserAuthStore = create<UserAuthState>((set) => ({
  user: initialUser,
  activeProfile: initialProfile,
  userToken: localStorage.getItem('user_token'),
  isAuthenticated: !!localStorage.getItem('user_token') && !!initialUser,
  isLoading: false,

  login: (user: ConsumerUser, token?: string, profile?: UserProfile) => {
    if (token) {
      localStorage.setItem('user_token', token);
    }
    
    const normalizedProfiles = Array.isArray(user.profiles) ? user.profiles.map(normalizeProfile) : [];
    const normalizedUser: ConsumerUser = { ...user, profiles: normalizedProfiles };
    localStorage.setItem('consumer_user', JSON.stringify(normalizedUser));
    
    const rawProfile = profile || normalizedProfiles[0] || null;
    const selectedProfile = rawProfile ? normalizeProfile(rawProfile) : null;
    if (selectedProfile) {
      localStorage.setItem('active_profile', JSON.stringify(selectedProfile));
    }

    set({
      user: normalizedUser,
      userToken: token || localStorage.getItem('user_token'),
      isAuthenticated: true,
      activeProfile: selectedProfile
    });
  },

  logout: () => {
    localStorage.removeItem('user_token');
    localStorage.removeItem('consumer_user');
    localStorage.removeItem('active_profile');
    set({ user: null, activeProfile: null, userToken: null, isAuthenticated: false });
  },

  setActiveProfile: (profile: UserProfile) => {
    const normalized = normalizeProfile(profile);
    localStorage.setItem('active_profile', JSON.stringify(normalized));
    set({ activeProfile: normalized });
  },

  setProfiles: (profiles: UserProfile[]) => {
    set((state) => {
      if (!state.user) return state;
      const normalizedProfiles = profiles.map(normalizeProfile);
      const updatedUser = { ...state.user, profiles: normalizedProfiles };
      localStorage.setItem('consumer_user', JSON.stringify(updatedUser));
      return { user: updatedUser };
    });
  }
}));
