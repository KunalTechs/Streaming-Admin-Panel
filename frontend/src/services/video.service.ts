import { apiClient } from './api.client';
import { Video, VideoListResponse } from '../types/video.types';

export const videoService = {
  getVideos: async (page = 1, limit = 10, search = '', categoryId = ''): Promise<VideoListResponse> => {
    const response = await apiClient.get<VideoListResponse>('/videos', {
      params: { page, limit, search, categoryId }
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
  }
};

