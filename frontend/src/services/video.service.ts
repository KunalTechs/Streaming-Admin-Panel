import { apiClient } from './api.client';
import {
  AdminCollection,
  AdminMerchandisingResponse,
  ContentType,
  HomeMerchandisingResponse,
  PublishStatus,
  Series,
  Video,
  VideoListResponse,
} from '../types/video.types';

export const videoService = {
  getVideos: async (
    page = 1,
    limit = 10,
    search = '',
    categoryId = '',
    filters?: {
      contentType?: ContentType;
      seriesId?: string;
      featured?: boolean;
      sort?: 'latest' | 'trending';
      publishedOnly?: boolean;
    }
  ): Promise<VideoListResponse> => {
    const response = await apiClient.get<VideoListResponse>('/videos', {
      params: {
        page,
        limit,
        search,
        categoryId,
        ...(filters?.contentType ? { contentType: filters.contentType } : {}),
        ...(filters?.seriesId ? { seriesId: filters.seriesId } : {}),
        ...(filters?.featured !== undefined ? { featured: String(filters.featured) } : {}),
        ...(filters?.sort ? { sort: filters.sort } : {}),
        ...(filters?.publishedOnly ? { publishedOnly: 'true' } : {}),
      },
    });
    return response.data;
  },

  uploadMetadata: async (data: {
    title: string;
    description?: string;
    fileKey: string;
    thumbnailKey?: string;
    backdropKey?: string;
    releaseYear?: number;
    maturityRating?: string;
    categoryId?: string;
    adminId: string;
    tags?: string[];
    contentType?: ContentType;
    isFeatured?: boolean;
    heroOrder?: number;
    heroExpireAt?: string | null;
    publishStatus?: PublishStatus;
    publishAt?: string | null;
    expireAt?: string | null;
    durationLabel?: string;
    seriesId?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    subtitles?: { fileKey: string; language: string; label?: string }[];
  }): Promise<{ message: string; video: Video }> => {
    const response = await apiClient.post('/videos/upload', data);
    return response.data;
  },

  updateVideo: async (
    id: string,
    data: Partial<Video> & { backdropKey?: string; thumbnailKey?: string }
  ): Promise<{ message: string; updatedVideo: Video }> => {
    const response = await apiClient.put(`/videos/${id}`, data);
    return response.data;
  },

  getVideoById: async (id: string): Promise<Video> => {
    const response = await apiClient.get<{ video: Video }>(`/videos/detail/${id}`);
    return response.data.video;
  },

  recordView: async (id: string): Promise<{ success: boolean; views: number }> => {
    const response = await apiClient.post(`/videos/${id}/view`);
    return response.data;
  },

  retryTranscode: async (id: string): Promise<{ success: boolean; message: string; video: Video }> => {
    const response = await apiClient.post(`/videos/${id}/retry-transcode`);
    return response.data;
  },

  addSubtitle: async (
    videoId: string,
    payload: { fileKey: string; language: string; label?: string }
  ): Promise<{ success: boolean; video: Video }> => {
    const response = await apiClient.post(`/videos/${videoId}/subtitles`, payload);
    return response.data;
  },

  deleteSubtitle: async (videoId: string, language: string): Promise<{ success: boolean; video: Video }> => {
    const response = await apiClient.delete(`/videos/${videoId}/subtitles/${encodeURIComponent(language)}`);
    return response.data;
  },

  deleteVideo: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete(`/videos/${id}`);
    return response.data;
  },

  // Web Series & TV Shows Endpoints
  getSeriesList: async (params?: {
    categoryId?: string;
    search?: string;
    publishedOnly?: boolean;
  }): Promise<{ series: Series[] }> => {
    const response = await apiClient.get<{ series: Series[] }>('/videos/series', {
      params: {
        ...params,
        ...(params?.publishedOnly ? { publishedOnly: 'true' } : {}),
      },
    });
    return response.data;
  },

  getSeriesById: async (id: string): Promise<Series> => {
    const response = await apiClient.get<{ series: Series }>(`/videos/series/${id}`);
    return response.data.series;
  },

  createSeries: async (data: {
    title: string;
    description?: string;
    thumbnailKey?: string;
    thumbnailUrl?: string;
    backdropKey?: string;
    backdropUrl?: string;
    releaseYear?: number;
    maturityRating?: string;
    categoryId?: string;
    tags?: string[];
    isFeatured?: boolean;
    heroExpireAt?: string | null;
    publishStatus?: PublishStatus;
    publishAt?: string | null;
    expireAt?: string | null;
    adminId?: string;
    adminEmail?: string;
  }): Promise<{ message: string; series: Series }> => {
    const response = await apiClient.post('/videos/series', data);
    return response.data;
  },

  updateSeries: async (
    id: string,
    data: {
      title?: string;
      description?: string;
      thumbnailKey?: string;
      thumbnailUrl?: string;
      backdropKey?: string;
      backdropUrl?: string;
      releaseYear?: number;
      maturityRating?: string;
      categoryId?: string;
      tags?: string[];
      isFeatured?: boolean;
      heroExpireAt?: string | null;
      publishStatus?: PublishStatus;
      publishAt?: string | null;
      expireAt?: string | null;
    }
  ): Promise<{ message: string; series: Series }> => {
    const response = await apiClient.put(`/videos/series/${id}`, data);
    return response.data;
  },

  deleteSeries: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete(`/videos/series/${id}`);
    return response.data;
  },

  // Home Merchandising, Hero Ordering & Scheduled Publishing
  getHomeMerchandising: async (): Promise<HomeMerchandisingResponse> => {
    const response = await apiClient.get<HomeMerchandisingResponse>('/videos/merchandising/home');
    return response.data;
  },

  getAdminMerchandising: async (): Promise<AdminMerchandisingResponse> => {
    const response = await apiClient.get<AdminMerchandisingResponse>('/videos/merchandising/admin');
    return response.data;
  },

  updateHeroOrder: async (
    slides: { kind: 'VIDEO' | 'SERIES'; id: string; heroExpireAt?: string | null }[]
  ): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.put('/videos/merchandising/hero-order', { slides });
    return response.data;
  },

  updatePublishSchedule: async (payload: {
    kind: 'VIDEO' | 'SERIES';
    id: string;
    publishStatus: PublishStatus;
    publishAt?: string | null;
    expireAt?: string | null;
  }): Promise<{ success: boolean; message: string }> => {
    const response = await apiClient.put('/videos/merchandising/schedule', payload);
    return response.data;
  },

  createCollection: async (data: {
    title: string;
    subtitle?: string;
    badge?: string;
    layout: 'PORTRAIT' | 'LANDSCAPE';
    displayOrder?: number;
    isActive?: boolean;
    publishAt?: string | null;
    expireAt?: string | null;
    items: { kind: 'VIDEO' | 'SERIES'; id: string }[];
  }): Promise<{ success: boolean; collection: AdminCollection }> => {
    const response = await apiClient.post('/videos/merchandising/collections', data);
    return response.data;
  },

  updateCollection: async (
    id: string,
    data: {
      title?: string;
      subtitle?: string;
      badge?: string;
      layout?: 'PORTRAIT' | 'LANDSCAPE';
      displayOrder?: number;
      isActive?: boolean;
      publishAt?: string | null;
      expireAt?: string | null;
      items?: { kind: 'VIDEO' | 'SERIES'; id: string }[];
    }
  ): Promise<{ success: boolean; collection: AdminCollection }> => {
    const response = await apiClient.put(`/videos/merchandising/collections/${id}`, data);
    return response.data;
  },

  reorderCollections: async (orderedIds: string[]): Promise<{ success: boolean }> => {
    const response = await apiClient.put('/videos/merchandising/collections/reorder', { orderedIds });
    return response.data;
  },

  deleteCollection: async (id: string): Promise<{ success: boolean }> => {
    const response = await apiClient.delete(`/videos/merchandising/collections/${id}`);
    return response.data;
  },
};
