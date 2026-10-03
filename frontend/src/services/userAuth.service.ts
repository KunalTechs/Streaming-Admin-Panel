import { apiClient } from './api.client';
import { UserAuthResponse, UserProfile } from '../types/userAuth.types';

export const userAuthService = {
  async register(email: string, password: string): Promise<UserAuthResponse> {
    const res = await apiClient.post<UserAuthResponse>('/user-auth/register', { email, password });
    return res.data;
  },

  async login(email: string, password: string): Promise<UserAuthResponse> {
    const res = await apiClient.post<UserAuthResponse>('/user-auth/login', { email, password });
    return res.data;
  },

  async getMe(): Promise<UserAuthResponse> {
    const res = await apiClient.get<UserAuthResponse>('/user-auth/me');
    return res.data;
  },

  async createProfile(name: string, avatar: string, isKids: boolean = false): Promise<{ success: boolean; profile?: UserProfile; profiles?: UserProfile[] }> {
    const res = await apiClient.post('/user-auth/profile', { name, avatar, isKids });
    return res.data;
  },

  async deleteProfile(profileId: string): Promise<{ success: boolean; profiles?: UserProfile[] }> {
    const res = await apiClient.delete(`/user-auth/profile/${profileId}`);
    return res.data;
  },

  async logout(): Promise<void> {
    await apiClient.post('/user-auth/logout');
  }
};
