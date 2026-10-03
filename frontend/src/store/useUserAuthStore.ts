import { create } from 'zustand';
import { UserAuthState, ConsumerUser, UserProfile } from '../types/userAuth.types';

export const useUserAuthStore = create<UserAuthState>((set) => ({
  user: JSON.parse(localStorage.getItem('consumer_user') || 'null'),
  activeProfile: JSON.parse(localStorage.getItem('active_profile') || 'null'),
  userToken: localStorage.getItem('user_token'),
  isAuthenticated: !!localStorage.getItem('user_token'),
  isLoading: false,

  login: (user: ConsumerUser, token?: string, profile?: UserProfile) => {
    if (token) {
      localStorage.setItem('user_token', token);
    }
    localStorage.setItem('consumer_user', JSON.stringify(user));
    
    // Default active profile to first profile if not provided
    const selectedProfile = profile || (user.profiles && user.profiles.length > 0 ? user.profiles[0] : null);
    if (selectedProfile) {
      localStorage.setItem('active_profile', JSON.stringify(selectedProfile));
    }

    set({
      user,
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
    localStorage.setItem('active_profile', JSON.stringify(profile));
    set({ activeProfile: profile });
  },

  setProfiles: (profiles: UserProfile[]) => {
    set((state) => {
      if (!state.user) return state;
      const updatedUser = { ...state.user, profiles };
      localStorage.setItem('consumer_user', JSON.stringify(updatedUser));
      return { user: updatedUser };
    });
  }
}));
