import { apiClient } from './api.client';
import {
  ContinueWatchingResponse,
  EngagementAnalyticsResponse,
  ReactionEmojiKey,
  ReactionSummariesResponse,
  RecommendationFeedResponse,
  ResumeProgressResponse,
  VideoReactionsResponse,
  WatchlistResponse,
} from '../types/engagement.types';
import { DeepHealthResponse } from '../types/health.types';
import { Video } from '../types/video.types';

export const engagementService = {
  trackProgress: async (
    userId: string,
    videoId: string,
    seconds: number,
    durationSeconds?: number
  ): Promise<{ success: boolean }> => {
    const response = await apiClient.post('/engagement/progress', {
      userId,
      videoId,
      seconds,
      ...(durationSeconds && durationSeconds > 0 ? { durationSeconds: Math.round(durationSeconds) } : {}),
    });
    return response.data;
  },

  getContinueWatching: async (userId: string): Promise<ContinueWatchingResponse> => {
    const response = await apiClient.get<ContinueWatchingResponse>(`/engagement/continue-watching/${userId}`);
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

  getReactionSummaries: async (): Promise<ReactionSummariesResponse> => {
    const response = await apiClient.get<ReactionSummariesResponse>('/engagement/reactions/summary');
    return response.data;
  },

  getAnalytics: async (days: 7 | 30 = 7): Promise<EngagementAnalyticsResponse> => {
    const response = await apiClient.get<EngagementAnalyticsResponse>('/engagement/analytics', {
      params: { days },
    });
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

  getRecommendedFeed: async (profileId: string, limit = 15): Promise<RecommendationFeedResponse> => {
    const response = await apiClient.get<RecommendationFeedResponse>(
      `/engagement/recommendations/${encodeURIComponent(profileId)}`,
      { params: { limit } }
    );
    return response.data;
  },

  getRelatedRecommendations: async (videoId: string, limit = 12): Promise<{ success: boolean; items: Video[] }> => {
    const response = await apiClient.get<{ success: boolean; items: Video[] }>(
      `/engagement/recommendations/related/${encodeURIComponent(videoId)}`,
      { params: { limit } }
    );
    return response.data;
  },
};

export const healthService = {
  getDeepHealth: async (): Promise<DeepHealthResponse> => {
    const response = await apiClient.get<DeepHealthResponse>('/health/deep');
    return response.data;
  },
};
