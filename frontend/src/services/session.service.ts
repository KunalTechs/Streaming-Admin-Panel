import { apiClient } from './api.client';
import { AdminActiveSessionsResponse, PlaybackSessionResponse } from '../types/userAuth.types';

export const sessionService = {
  async startSession(videoId: string): Promise<PlaybackSessionResponse> {
    try {
      const res = await apiClient.post<PlaybackSessionResponse>('/sessions/start', { videoId });
      return res.data;
    } catch (err: any) {
      if (err.response && err.response.data) {
        return err.response.data;
      }
      return { success: false, error: 'Network or session start error' };
    }
  },

  async heartbeat(sessionId: string): Promise<PlaybackSessionResponse> {
    try {
      const res = await apiClient.post<PlaybackSessionResponse>('/sessions/heartbeat', { sessionId });
      return res.data;
    } catch (err: any) {
      return { success: false, error: 'Heartbeat failed' };
    }
  },

  async endSession(sessionId: string): Promise<PlaybackSessionResponse> {
    try {
      const res = await apiClient.post<PlaybackSessionResponse>('/sessions/end', { sessionId });
      return res.data;
    } catch (err: any) {
      return { success: false, error: 'End session failed' };
    }
  },

  async getActiveSessionsAdmin(): Promise<AdminActiveSessionsResponse> {
    const res = await apiClient.get<AdminActiveSessionsResponse>('/sessions/admin/active');
    return res.data;
  },

  async terminateSessionAdmin(userId: string, sessionId: string): Promise<{ success: boolean; message?: string }> {
    const res = await apiClient.delete(`/sessions/admin/${encodeURIComponent(userId)}/${encodeURIComponent(sessionId)}`);
    return res.data;
  }
};
