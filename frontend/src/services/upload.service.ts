import { apiClient } from './api.client';
import axios from 'axios';

export const uploadService = {
  getPresignedUrl: async (filename: string, fileType: string): Promise<{ uploadUrl: string; fileKey: string }> => {
    const response = await apiClient.post('/files/presigned-url', { filename, fileType });
    return response.data;
  },

  initiateMultipart: async (fileName: string, fileType: string): Promise<{ uploadId: string; fileKey: string }> => {
    const response = await apiClient.post('/files/initiate-multipart', { fileName, fileType });
    return response.data;
  },

  getUploadPartUrl: async (fileKey: string, uploadId: string, partNumber: number): Promise<{ url: string }> => {
    const response = await apiClient.post('/files/upload-part-url', { fileKey, uploadId, partNumber });
    return response.data;
  },

  completeMultipart: async (fileKey: string, uploadId: string, parts: { ETag: string; PartNumber: number }[]): Promise<any> => {
    const response = await apiClient.post('/files/complete-multipart', { fileKey, uploadId, parts });
    return response.data;
  },

  uploadFileDirectToUrl: async (url: string, fileOrBlob: Blob, onProgress?: (percent: number) => void): Promise<string> => {
    const response = await axios.put(url, fileOrBlob, {
      headers: {
        'Content-Type': fileOrBlob.type || 'application/octet-stream',
      },
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total && onProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      }
    });
    const etag = response.headers['etag'] || response.headers['ETag'] || '';
    return etag.replace(/"/g, '');
  }
};
