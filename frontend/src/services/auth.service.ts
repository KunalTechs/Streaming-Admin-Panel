import { apiClient } from './api.client';
import { AdminUser, AuditLogsResponse, LoginResponse, RegisterPayload, AdminListResponse } from '../types/auth.types';

export const authService = {
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const response = await apiClient.post<LoginResponse>('/auth/login', { email, password });
    return response.data;
  },

  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout');
  },

  getProfile: async (): Promise<AdminUser> => {
    const response = await apiClient.get<{ success: boolean; data: AdminUser }>('/auth/me');
    return response.data.data;
  },

  register: async (payload: RegisterPayload): Promise<{ message: string; admin: AdminUser }> => {
    const response = await apiClient.post('/auth/register', payload);
    return response.data;
  },

  getAllAdmins: async (): Promise<AdminListResponse> => {
    const response = await apiClient.get<AdminListResponse>('/auth/all-admins');
    return response.data;
  },

  updateAdminRole: async (id: string, role: string): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.patch(`/auth/update-role/${id}`, { role });
    return response.data;
  },

  getAuditLogs: async (limit = 50): Promise<AuditLogsResponse> => {
    const response = await apiClient.get<AuditLogsResponse>('/auth/audit-logs', {
      params: { limit },
    });
    return response.data;
  },

  deleteAdmin: async (id: string, transferToId?: string, reason?: string): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.delete(`/auth/delete-admin/${id}`, {
      data: { transferToId, reason }
    });
    return response.data;
  },

  updateProfile: async (name: string, email: string): Promise<{ success: boolean; data: AdminUser }> => {
    const response = await apiClient.put('/auth/update-me', { name, email });
    return response.data;
  },

  updatePassword: async (oldPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.put('/auth/update-my-password', { oldPassword, newPassword });
    return response.data;
  }
};

