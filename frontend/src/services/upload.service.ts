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
    const response = await apiClient.post('/files/multipart/initiate', {
      fileName,
      filename: fileName,
      fileType: resolvedType,
      folder,
    });
    return response.data;
  },

  getUploadPartUrl: async (fileKey: string, uploadId: string, partNumber: number): Promise<{ presignedUrl: string; partNumber: number }> => {
    const response = await apiClient.post('/files/multipart/presigned-url', { fileKey, uploadId, partNumber });
    return response.data;
  },

  completeMultipart: async (fileKey: string, uploadId: string, parts: { ETag: string; PartNumber: number }[]): Promise<any> => {
    const response = await apiClient.post('/files/multipart/complete', { fileKey, uploadId, parts });
    return response.data;
  },

  abortMultipart: async (fileKey: string, uploadId: string): Promise<void> => {
    await apiClient.post('/files/multipart/abort', { fileKey, uploadId });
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

    const controller = new AbortController();
    const STALL_TIMEOUT_MS = 45000;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        controller.abort(new Error('Upload stalled for 45s. Verify MinIO is running and storage bucket exists.'));
      }, STALL_TIMEOUT_MS);
    };

    resetStallTimer();
    try {
      const response = await axios.put(url, fileOrBlob, {
        signal: controller.signal,
        headers: {
          'Content-Type': resolvedType,
        },
        onUploadProgress: (progressEvent) => {
          resetStallTimer();
          if (progressEvent.total && onProgress) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            onProgress(percent);
          }
        },
      });
      const etag = response.headers['etag'] || response.headers['ETag'] || '';
      return etag.replace(/"/g, '');
    } catch (err: any) {
      if (controller.signal.aborted) {
        const reason = controller.signal.reason;
        throw reason instanceof Error
          ? reason
          : new Error('Direct storage upload stalled. Verify MinIO is running and accessible.');
      }
      throw err;
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
  },

  uploadVideoDirect: async (
    file: File,
    onProgress?: (percent: number) => void,
    folder: string = 'raw-videos'
  ): Promise<{ fileKey: string }> => {
    const MULTIPART_THRESHOLD_BYTES = 25 * 1024 * 1024;
    const PART_SIZE_BYTES = 10 * 1024 * 1024;

    if (file.size <= MULTIPART_THRESHOLD_BYTES) {
      const { uploadUrl, fileKey } = await uploadService.getPresignedUrl(file.name, file.type, folder);
      await uploadService.uploadFileDirectToUrl(uploadUrl, file, onProgress);
      return { fileKey };
    }

    const { uploadId, fileKey } = await uploadService.initiateMultipart(file.name, file.type, folder);
    const totalParts = Math.ceil(file.size / PART_SIZE_BYTES);
    const completedParts: { ETag: string; PartNumber: number }[] = [];
    let uploadedBytes = 0;

    try {
      for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
        const start = (partNumber - 1) * PART_SIZE_BYTES;
        const end = Math.min(start + PART_SIZE_BYTES, file.size);
        const chunk = file.slice(start, end);

        const { presignedUrl } = await uploadService.getUploadPartUrl(fileKey, uploadId, partNumber);
        const etag = await uploadService.uploadFileDirectToUrl(
          presignedUrl,
          chunk,
          (partPercent) => {
            if (onProgress) {
              const currentPartLoaded = (chunk.size * partPercent) / 100;
              const overall = Math.min(100, Math.round(((uploadedBytes + currentPartLoaded) * 100) / file.size));
              onProgress(overall);
            }
          },
          'application/octet-stream'
        );

        uploadedBytes += chunk.size;
        completedParts.push({ ETag: etag, PartNumber: partNumber });
      }

      await uploadService.completeMultipart(fileKey, uploadId, completedParts);
      if (onProgress) onProgress(100);
      return { fileKey };
    } catch (err) {
      await uploadService.abortMultipart(fileKey, uploadId).catch(() => {});
      throw err;
    }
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
