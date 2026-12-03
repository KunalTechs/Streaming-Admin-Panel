export type VideoStatus = 'PENDING' | 'TRANSCODING' | 'PROCESSING' | 'READY' | 'FAILED';

export type ContentType = 'MOVIE' | 'SERIES' | 'TRAILER';

export interface VideoAuthor {
  username?: string;
  email?: string;
}

export interface Series {
  id: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  tags?: string[];
  categoryId?: string | null;
  isFeatured?: boolean;
  authorId?: string;
  author?: VideoAuthor;
  episodes?: Video[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Video {
  id: string;
  title: string;
  description?: string;
  filename: string;
  url: string;
  hlsUrl?: string | null;
  thumbnailUrl?: string | null;

  contentType?: ContentType;
  isFeatured?: boolean;
  durationLabel?: string | null;
  seriesId?: string | null;
  series?: Series | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;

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
