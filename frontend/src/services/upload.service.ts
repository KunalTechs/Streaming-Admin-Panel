import { apiClient } from './api.client';
import axios from 'axios';

function inferMimeType(filename: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback;
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.vtt')) return 'text/vtt';
  if (lower.endsWith('.srt')) return 'application/x-subrip';
  return 'application/octet-stream';
}

export const uploadService = {
  getPresignedUrl: async (filename: string, fileType?: string, folder?: string): Promise<{ uploadUrl: string; fileKey: string }> => {
    const resolvedType = inferMimeType(filename, fileType);
    const resolvedFolder = folder || (resolvedType.startsWith('image/') ? 'thumbnails' : 'raw-videos');

    const response = await apiClient.post('/files/presigned-url', {
      fileName: filename,
      filename: filename,
      fileType: resolvedType,
      folder: resolvedFolder,
    });
    return response.data;
  },

  initiateMultipart: async (fileName: string, fileType?: string, folder: string = 'raw-videos'): Promise<{ uploadId: string; fileKey: string }> => {
    const resolvedType = inferMimeType(fileName, fileType);
    const response = await apiClient.post('/files/initiate-multipart', {
      fileName,
      filename: fileName,
      fileType: resolvedType,
      folder,
    });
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

  uploadFileDirectToUrl: async (
    url: string,
    fileOrBlob: Blob,
    onProgress?: (percent: number) => void,
    explicitContentType?: string
  ): Promise<string> => {
    const resolvedType =
      explicitContentType ||
      (fileOrBlob instanceof File ? inferMimeType(fileOrBlob.name, fileOrBlob.type) : fileOrBlob.type) ||
      'application/octet-stream';
    const response = await axios.put(url, fileOrBlob, {
      headers: {
        'Content-Type': resolvedType,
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
  },

  listBucketObjects: async (prefix?: string): Promise<{
    success: boolean;
    objects: { key: string; size: number; lastModified: string | null }[];
    totalBytes: number;
    isTruncated?: boolean;
  }> => {
    const response = await apiClient.get('/files/list', {
      params: prefix ? { prefix } : undefined,
    });
    return response.data;
  },

  deleteBucketObjects: async (keys: string[]): Promise<{ success: boolean; deletedCount: number }> => {
    const response = await apiClient.delete('/files/objects', { data: { keys } });
    return response.data;
  },
};
