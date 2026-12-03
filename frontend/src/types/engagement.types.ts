import { Video } from './video.types';

export interface ResumeProgressResponse {
  source: 'redis' | 'mysql' | 'none';
  seconds: number;
}

export interface WatchlistResponse {
  success: boolean;
  source?: 'redis' | 'mysql';
  inWatchlist?: boolean;
  items: Video[];
  videoIds: string[];
}

export type ReactionEmojiKey =
  | 'fire'
  | 'heart'
  | 'mindblown'
  | 'laugh'
  | 'clap'
  | 'sad'
  | 'meh'
  | 'thumbsdown';

export interface ReactionOption {
  key: ReactionEmojiKey;
  emoji: string;
  label: string;
  sentiment: 'positive' | 'neutral' | 'negative';
}

export const REACTION_OPTIONS: ReactionOption[] = [
  { key: 'fire', emoji: '🔥', label: 'Fire', sentiment: 'positive' },
  { key: 'heart', emoji: '❤️', label: 'Love', sentiment: 'positive' },
  { key: 'mindblown', emoji: '🤯', label: 'Mind Blown', sentiment: 'positive' },
  { key: 'laugh', emoji: '😂', label: 'Funny', sentiment: 'positive' },
  { key: 'clap', emoji: '👏', label: 'Masterpiece', sentiment: 'positive' },
  { key: 'sad', emoji: '😢', label: 'Emotional', sentiment: 'neutral' },
  { key: 'meh', emoji: '😐', label: 'Meh', sentiment: 'neutral' },
  { key: 'thumbsdown', emoji: '👎', label: 'Not For Me', sentiment: 'negative' },
];

export interface VideoReactionsResponse {
  success: boolean;
  videoId: string;
  counts: Record<string, number>;
  userReaction: ReactionEmojiKey | null;
  total: number;
}

export interface DeepHealthResponse {
  status: 'HEALTHY' | 'DEGRADED';
  timestamp: string;
  checks: {
    redis: 'HEALTHY' | 'UNHEALTHY' | 'DOWN';
    elasticsearch: 'HEALTHY' | 'UNHEALTHY' | 'DOWN' | 'TIMEOUT';
    minio: 'HEALTHY' | 'UNHEALTHY' | 'DOWN' | 'TIMEOUT';
  };
}
