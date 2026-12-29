import { Video } from './video.types';

export interface ResumeProgressResponse {
  source: 'redis' | 'mysql' | 'none';
  seconds: number;
}

export interface ContinueWatchingItem {
  videoId: string;
  progressSeconds: number;
  durationSeconds: number;
  progressPercent: number;
  updatedAt: string;
}

export interface ContinueWatchingResponse {
  success: boolean;
  items: ContinueWatchingItem[];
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

export interface VideoReactionSummary {
  total: number;
  positiveCount: number;
  negativeCount: number;
  topEmoji: string | null;
  matchPercent: number | null;
}

export interface ReactionSummariesResponse {
  success: boolean;
  summaries: Record<string, VideoReactionSummary>;
}

export interface VideoCompletionMetric {
  videoId: string;
  startedCount: number;
  completedCount: number;
  completionRatePercent: number;
  reached25Percent?: number;
  reached50Percent?: number;
  reached75Percent?: number;
  avgProgressSeconds: number;
  avgWatchPercent: number | null;
}

export interface RetentionFunnelSummary {
  started: number;
  reached25: number;
  reached50: number;
  reached75: number;
  completed90: number;
  percentages: {
    start: number;
    p25: number;
    p50: number;
    p75: number;
    p90: number;
  };
}

export interface EngagementDailyTrendPoint {
  date: string;
  plays: number;
  watchlistSaves: number;
  reactions: number;
}

export interface EngagementAnalyticsResponse {
  success: boolean;
  days?: number;
  watchlist: {
    totalSaves: number;
    uniqueProfiles: number;
    topWatchlisted: {
      videoId: string;
      title: string;
      saves: number;
    }[];
  };
  progress: {
    activeProgressRecords: number;
    uniqueWatchers: number;
    overallCompletionPercent?: number | null;
    completionByVideo?: VideoCompletionMetric[];
    retentionFunnel?: RetentionFunnelSummary;
  };
  reactions: {
    totalReactions: number;
    positiveReactions: number;
    negativeReactions: number;
    overallMatchPercent: number | null;
    emojiBreakdown: Record<string, number>;
  };
  dailyTrends?: EngagementDailyTrendPoint[];
}

export interface RecommendationFeedResponse {
  success: boolean;
  mode: 'personalized' | 'cold_start';
  topInterests?: string[];
  items: Video[];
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
