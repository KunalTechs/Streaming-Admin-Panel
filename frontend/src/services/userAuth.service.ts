import { apiClient } from './api.client';
import {
  AdminConsumerOverview,
  AdminConsumerUsersResponse,
  UserAuthResponse,
  UserProfile,
} from '../types/userAuth.types';

export const userAuthService = {
  async register(email: string, password: string): Promise<UserAuthResponse> {
    const res = await apiClient.post<UserAuthResponse>('/user-auth/register', { email, password });
    if (res.data.refreshToken) {
      localStorage.setItem('user_refresh_token', res.data.refreshToken);
    }
    return res.data;
  },

  async login(email: string, password: string): Promise<UserAuthResponse> {
    const res = await apiClient.post<UserAuthResponse>('/user-auth/login', { email, password });
    if (res.data.refreshToken) {
      localStorage.setItem('user_refresh_token', res.data.refreshToken);
    }
    return res.data;
  },

  async refreshToken(): Promise<UserAuthResponse> {
    const storedRefreshToken = localStorage.getItem('user_refresh_token');
    const res = await apiClient.post<UserAuthResponse>('/user-auth/refresh', { refreshToken: storedRefreshToken });
    if (res.data.token) {
      localStorage.setItem('user_token', res.data.token);
    }
    if (res.data.refreshToken) {
      localStorage.setItem('user_refresh_token', res.data.refreshToken);
    }
    return res.data;
  },

  async getMe(): Promise<UserAuthResponse> {
    const res = await apiClient.get<UserAuthResponse>('/user-auth/me');
    return res.data;
  },

  async createProfile(
    name: string,
    avatar: string,
    isKids: boolean = false,
    pinCode?: string
  ): Promise<{ success: boolean; profile?: UserProfile; profiles?: UserProfile[] }> {
    const res = await apiClient.post('/user-auth/profile', {
      name,
      avatar,
      isKids,
      ...(pinCode ? { pinCode } : {}),
    });
    return res.data;
  },

  async verifyProfilePin(
    profileId: string,
    pin: string
  ): Promise<{ success: boolean; verified: boolean; message?: string }> {
    const res = await apiClient.post(`/user-auth/profiles/${profileId}/verify-pin`, { pin });
    return res.data;
  },

  async deleteProfile(profileId: string): Promise<{ success: boolean; profiles?: UserProfile[] }> {
    const res = await apiClient.delete(`/user-auth/profile/${profileId}`);
    return res.data;
  },

  async logout(): Promise<void> {
    const storedRefreshToken = localStorage.getItem('user_refresh_token');
    await apiClient.post('/user-auth/logout', { refreshToken: storedRefreshToken });
    localStorage.removeItem('user_token');
    localStorage.removeItem('user_refresh_token');
  },

  async logoutAllDevices(): Promise<void> {
    await apiClient.post('/user-auth/logout-all');
    localStorage.removeItem('user_token');
    localStorage.removeItem('user_refresh_token');
  },

  async getAdminConsumerOverview(): Promise<AdminConsumerOverview> {
    const res = await apiClient.get<AdminConsumerOverview>('/user-auth/admin/overview');
    return res.data;
  },

  async getAdminConsumerUsers(params?: {
    search?: string;
    status?: 'ALL' | 'ACTIVE' | 'SUSPENDED';
    page?: number;
    limit?: number;
  }): Promise<AdminConsumerUsersResponse> {
    const res = await apiClient.get<AdminConsumerUsersResponse>('/user-auth/admin/users', { params });
    return res.data;
  },

  async updateConsumerStatus(
    userId: string,
    isSuspended: boolean,
    reason?: string
  ): Promise<{ success: boolean; message: string; revokedTokens: number }> {
    const res = await apiClient.patch(`/user-auth/admin/users/${userId}/status`, { isSuspended, reason });
    return res.data;
  },

  async forceLogoutConsumer(userId: string): Promise<{ success: boolean; message: string; revokedCount: number }> {
    const res = await apiClient.post(`/user-auth/admin/users/${userId}/logout-all`);
    return res.data;
  },
};
