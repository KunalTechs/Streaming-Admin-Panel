export type VideoStatus = 'PENDING' | 'TRANSCODING' | 'READY' | 'FAILED';

export interface VideoAuthor {
  username?: string;
  email?: string;
}

export interface Video {
  id: string;
  title: string;
  description?: string;
  filename: string;
  url: string;
  hlsUrl?: string | null;
  thumbnailUrl?: string | null;

  categoryId?: string | null;
  tags?: string[];
  status?: VideoStatus;
  views?: number;
  authorId?: string;
  author?: VideoAuthor;
  createdAt?: string;
  updatedAt?: string;
}

export interface VideoListResponse {
  videos: Video[];
  pagination: {
    total: number;
    page: number;
    pages: number;
  };
}

export interface TranscodeProgressMessage {
  videoId: string;
  status: 'CONNECTED' | 'PROGRESS' | 'COMPLETED' | 'FAILED';
  percent?: number;
  resolution?: string;
  message?: string;
}
