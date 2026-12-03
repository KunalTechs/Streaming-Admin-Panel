export interface SearchItem {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  category?: string;
  categoryName?: string;
  tags?: string[];
  score?: number;
  highlights?: Record<string, string[]>;
}

export interface SearchResponse {
  success: boolean;
  count: number;
  results: SearchItem[];
}
