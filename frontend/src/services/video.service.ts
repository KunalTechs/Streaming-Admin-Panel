import { apiClient } from './api.client';
import { ContentType, Series, Video, VideoListResponse } from '../types/video.types';

export const videoService = {
  getVideos: async (
    page = 1,
    limit = 10,
    search = '',
    categoryId = '',
    filters?: { contentType?: ContentType; seriesId?: string; featured?: boolean }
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
      },
    });
    return response.data;
  },

  uploadMetadata: async (data: {
    title: string;
    description?: string;
    fileKey: string;
    thumbnailKey?: string;
    categoryId?: string;
    adminId: string;
    tags?: string[];
    contentType?: ContentType;
    isFeatured?: boolean;
    durationLabel?: string;
    seriesId?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    subtitles?: { fileKey: string; language: string; label?: string }[];
  }): Promise<{ message: string; video: Video }> => {
    const response = await apiClient.post('/videos/upload', data);
    return response.data;
  },

  updateVideo: async (id: string, data: Partial<Video>): Promise<{ message: string; updatedVideo: Video }> => {
    const response = await apiClient.put(`/videos/${id}`, data);
    return response.data;
  },

  getVideoById: async (id: string): Promise<Video> => {
    const response = await apiClient.get<{ video: Video }>(`/videos/detail/${id}`);
    return response.data.video;
  },

  deleteVideo: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete(`/videos/${id}`);
    return response.data;
  },

  // Web Series & TV Shows Endpoints
  getSeriesList: async (params?: { categoryId?: string; search?: string }): Promise<{ series: Series[] }> => {
    const response = await apiClient.get<{ series: Series[] }>('/videos/series', { params });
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
    categoryId?: string;
    tags?: string[];
    isFeatured?: boolean;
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
      categoryId?: string;
      tags?: string[];
      isFeatured?: boolean;
    }
  ): Promise<{ message: string; series: Series }> => {
    const response = await apiClient.put(`/videos/series/${id}`, data);
    return response.data;
  },

  deleteSeries: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete(`/videos/series/${id}`);
    return response.data;
  },
};
