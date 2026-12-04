import { apiClient } from './api.client';
import { SearchResponse } from '../types/search.types';

export const searchService = {
  searchVideos: async (q: string, category?: string): Promise<SearchResponse> => {
    const response = await apiClient.get<SearchResponse>('/search/videos', {
      params: { q, category }
    });
    return response.data;
  },

  getSuggestions: async (q: string): Promise<{ success: boolean; suggestions: string[] }> => {
    const response = await apiClient.get('/search/suggest', {
      params: { q }
    });
    return response.data;
  },

  syncIndex: async (): Promise<{ success: boolean; message?: string; indexedCount?: number }> => {
    const response = await apiClient.post('/search/sync');
    return response.data;
  }
};
