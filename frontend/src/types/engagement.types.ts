export interface ResumeProgressResponse {
  source: 'redis' | 'mysql' | 'none';
  seconds: number;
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
