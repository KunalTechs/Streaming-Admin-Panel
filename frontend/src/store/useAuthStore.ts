import { create } from 'zustand';
import { AuthState, AdminUser } from '../types/auth.types';

export const useAuthStore = create<AuthState>((set) => ({
  user: JSON.parse(localStorage.getItem('admin_user') || 'null'),
  token: localStorage.getItem('token'),
  isAuthenticated: !!localStorage.getItem('token'),
  isLoading: false,

  login: (user: AdminUser, token?: string) => {
    if (token) {
      localStorage.setItem('token', token);
    }
    localStorage.setItem('admin_user', JSON.stringify(user));
    set({ user, token: token || localStorage.getItem('token'), isAuthenticated: true });
  },

  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('admin_user');
    set({ user: null, token: null, isAuthenticated: false });
  },
}));
