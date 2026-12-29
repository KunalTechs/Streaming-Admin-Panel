export type VideoStatus = 'PENDING' | 'TRANSCODING' | 'PROCESSING' | 'READY' | 'FAILED';

export type ContentType = 'MOVIE' | 'SERIES' | 'TRAILER';

export type PublishStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED';

export const MATURITY_RATING_OPTIONS = ['U', 'U/A 7+', 'U/A 13+', 'U/A 16+', 'A 18+'] as const;

export const KIDS_ALLOWED_RATINGS = new Set(['U', 'U/A 7+', 'U/A 13+']);

export interface ExternalSubtitleTrack {
  language: string;
  label?: string;
  fileKey: string;
  url: string;
}

export interface VideoAuthor {
  username?: string;
  email?: string;
}

export interface Series {
  id: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  backdropUrl?: string | null;
  releaseYear?: number | null;
  maturityRating?: string;
  tags?: string[];
  categoryId?: string | null;
  isFeatured?: boolean;
  heroOrder?: number | null;
  heroExpireAt?: string | null;
  publishStatus?: PublishStatus;
  publishAt?: string | null;
  expireAt?: string | null;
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
  backdropUrl?: string | null;

  contentType?: ContentType;
  isFeatured?: boolean;
  heroOrder?: number | null;
  heroExpireAt?: string | null;
  publishStatus?: PublishStatus;
  publishAt?: string | null;
  expireAt?: string | null;
  durationLabel?: string | null;
  releaseYear?: number | null;
  maturityRating?: string;
  introStartSec?: number | null;
  introEndSec?: number | null;
  creditsStartSec?: number | null;

  // Transcoder technical specs
  durationSeconds?: number | null;
  maxResolution?: string | null;
  fps?: number | null;
  audioLanguages?: string[] | null;
  subtitleLanguages?: string[] | null;
  externalSubtitles?: ExternalSubtitleTrack[] | null;
  isEncrypted?: boolean;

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

export interface HeroSlideAdminItem {
  kind: 'VIDEO' | 'SERIES';
  id: string;
  title: string;
  contentType: ContentType;
  thumbnailUrl?: string | null;
  heroOrder?: number | null;
  heroExpireAt?: string | null;
  publishStatus?: PublishStatus;
  publishAt?: string | null;
  expireAt?: string | null;
  status?: string;
}

export interface CollectionItemRecord {
  id: string;
  collectionId: string;
  videoId?: string | null;
  seriesId?: string | null;
  sortOrder: number;
}

export interface AdminCollection {
  id: string;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  layout: 'PORTRAIT' | 'LANDSCAPE';
  displayOrder: number;
  isActive: boolean;
  publishAt?: string | null;
  expireAt?: string | null;
  items: CollectionItemRecord[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PublicEditorialCollection {
  id: string;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  layout: 'PORTRAIT' | 'LANDSCAPE';
  displayOrder: number;
  videos: Video[];
}

export interface HomeMerchandisingResponse {
  success: boolean;
  heroSlides: Video[];
  collections: PublicEditorialCollection[];
}

export interface AdminMerchandisingResponse {
  success: boolean;
  heroSlides: HeroSlideAdminItem[];
  collections: AdminCollection[];
  videos: Video[];
  series: Series[];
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
