import { apiClient } from './api.client';
import { ResumeProgressResponse } from '../types/engagement.types';
import { DeepHealthResponse } from '../types/health.types';

export const engagementService = {
  trackProgress: async (userId: string, videoId: string, seconds: number): Promise<{ success: boolean }> => {
    const response = await apiClient.post('/engagement/progress', { userId, videoId, seconds });
    return response.data;
  },

  getResumeProgress: async (userId: string, videoId: string): Promise<ResumeProgressResponse> => {
    const response = await apiClient.get<ResumeProgressResponse>(`/engagement/resume/${userId}/${videoId}`);
    return response.data;
  }
};

export const healthService = {
  getDeepHealth: async (): Promise<DeepHealthResponse> => {
    const response = await apiClient.get<DeepHealthResponse>('/health/deep');
    return response.data;
  }
};
