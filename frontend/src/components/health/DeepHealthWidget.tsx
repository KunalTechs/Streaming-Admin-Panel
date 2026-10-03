import React, { useEffect, useState } from 'react';
import { Activity, Server, Database, Search, HardDrive, RefreshCw } from 'lucide-react';
import { healthService } from '../../services/health.service';
import { DeepHealthResponse } from '../../types/health.types';
import { Badge } from '../common/Badge';

export const DeepHealthWidget: React.FC = () => {
  const [data, setData] = useState<DeepHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchHealth = async () => {
    try {
      setLoading(true);
      const res = await healthService.getDeepHealth();
      setData(res);
    } catch (err) {
      setData({
        status: 'DEGRADED',
        timestamp: new Date().toISOString(),
        checks: { redis: 'DOWN', elasticsearch: 'DOWN', minio: 'DOWN' }
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  return (
    <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-white">System Infrastructure Health</h3>
            <p className="text-xs text-slate-400">API Gateway Deep Aggregator (/health/deep)</p>
          </div>
        </div>

        <button
          onClick={fetchHealth}
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Redis Sentinel Status */}
        <div className="glass-panel rounded-2xl p-4 border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300 font-medium text-xs">
              <Database className="w-4 h-4 text-indigo-400" />
              Redis Sentinel
            </div>
            <Badge status={data?.checks.redis === 'HEALTHY' ? 'READY' : 'FAILED'}>
              {data?.checks.redis || 'CHECKING'}
            </Badge>
          </div>
          <p className="text-[11px] text-slate-400">Rate Limiter & Telemetry Write Cache</p>
        </div>

        {/* Elasticsearch Status */}
        <div className="glass-panel rounded-2xl p-4 border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300 font-medium text-xs">
              <Search className="w-4 h-4 text-violet-400" />
              Elasticsearch
            </div>
            <Badge status={data?.checks.elasticsearch === 'HEALTHY' ? 'READY' : 'FAILED'}>
              {data?.checks.elasticsearch || 'CHECKING'}
            </Badge>
          </div>
          <p className="text-[11px] text-slate-400">Fuzzy Search & Suggest Engine</p>
        </div>

        {/* MinIO S3 Storage Status */}
        <div className="glass-panel rounded-2xl p-4 border border-white/5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-300 font-medium text-xs">
              <HardDrive className="w-4 h-4 text-cyan-400" />
              MinIO S3 Bucket
            </div>
            <Badge status={data?.checks.minio === 'HEALTHY' ? 'READY' : 'FAILED'}>
              {data?.checks.minio || 'CHECKING'}
            </Badge>
          </div>
          <p className="text-[11px] text-slate-400">Direct Multipart Video Storage</p>
        </div>
      </div>
    </div>
  );
};
