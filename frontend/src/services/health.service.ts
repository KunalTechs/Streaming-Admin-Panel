import { apiClient } from './api.client';
import { DeepHealthResponse } from '../types/health.types';

export const healthService = {
  getDeepHealth: async (): Promise<DeepHealthResponse> => {
    const response = await apiClient.get<DeepHealthResponse>('/health/deep');
    return response.data;
  }
};
