import { apiClient } from './api.client';
import {
  ReactionEmojiKey,
  ResumeProgressResponse,
  VideoReactionsResponse,
  WatchlistResponse,
} from '../types/engagement.types';
import { DeepHealthResponse } from '../types/health.types';
import { Video } from '../types/video.types';

export const engagementService = {
  trackProgress: async (userId: string, videoId: string, seconds: number): Promise<{ success: boolean }> => {
    const response = await apiClient.post('/engagement/progress', { userId, videoId, seconds });
    return response.data;
  },

  getResumeProgress: async (userId: string, videoId: string): Promise<ResumeProgressResponse> => {
    const response = await apiClient.get<ResumeProgressResponse>(`/engagement/resume/${userId}/${videoId}`);
    return response.data;
  },

  getWatchlist: async (profileId: string): Promise<WatchlistResponse> => {
    const response = await apiClient.get<WatchlistResponse>(`/engagement/watchlist/${profileId}`);
    return response.data;
  },

  toggleWatchlist: async (profileId: string, video: Video): Promise<WatchlistResponse> => {
    const response = await apiClient.post<WatchlistResponse>('/engagement/watchlist/toggle', {
      profileId,
      videoId: video.id,
      video: {
        id: video.id,
        title: video.title,
        description: video.description || '',
        thumbnailUrl: video.thumbnailUrl || null,
        hlsUrl: video.hlsUrl || null,
        url: video.url || '',
        tags: video.tags || [],
      },
    });
    return response.data;
  },

  removeFromWatchlist: async (profileId: string, videoId: string): Promise<WatchlistResponse> => {
    const response = await apiClient.delete<WatchlistResponse>(`/engagement/watchlist/${profileId}/${videoId}`);
    return response.data;
  },

  getReactions: async (videoId: string, profileId?: string): Promise<VideoReactionsResponse> => {
    const response = await apiClient.get<VideoReactionsResponse>(`/engagement/reactions/${videoId}`, {
      params: profileId ? { profileId } : undefined,
    });
    return response.data;
  },

  toggleReaction: async (
    videoId: string,
    profileId: string,
    emojiKey: ReactionEmojiKey
  ): Promise<VideoReactionsResponse> => {
    const response = await apiClient.post<VideoReactionsResponse>('/engagement/reactions/toggle', {
      videoId,
      profileId,
      emojiKey,
    });
    return response.data;
  },
};

export const healthService = {
  getDeepHealth: async (): Promise<DeepHealthResponse> => {
    const response = await apiClient.get<DeepHealthResponse>('/health/deep');
    return response.data;
  },
};
