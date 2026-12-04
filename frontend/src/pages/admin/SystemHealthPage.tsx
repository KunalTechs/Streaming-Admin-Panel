import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, SearchCheck, Cpu } from 'lucide-react';
import { DeepHealthWidget } from '../../components/health/DeepHealthWidget';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { searchService } from '../../services/search.service';
import { videoService } from '../../services/video.service';
import { Video } from '../../types/video.types';

export const SystemHealthPage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'READY' | 'PENDING' | 'PROCESSING' | 'FAILED'>('ALL');
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    try {
      const res = await videoService.getVideos(1, 100, '');
      setVideos(res.videos || []);
    } catch (err) {
      console.error('Failed to load transcoding queue', err);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleSyncSearch = async () => {
    try {
      setSyncing(true);
      setSyncFeedback(null);
      const res = await searchService.syncIndex();
      setSyncFeedback(res.message || 'Elasticsearch catalog re-indexed successfully.');
    } catch (err: any) {
      setSyncFeedback(err.response?.data?.error || 'Failed to sync Elasticsearch');
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryTranscode = async (id: string) => {
    try {
      setRetryingId(id);
      await videoService.retryTranscode(id);
      await loadJobs();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to re-queue transcoding job');
    } finally {
      setRetryingId(null);
    }
  };

  const filteredVideos = videos.filter((v) =>
    statusFilter === 'ALL' ? true : (v.status || 'READY') === statusFilter
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">
          Infrastructure Health, Search Sync & Transcode Pipeline
        </h1>
        <p className="text-xs text-slate-400">
          Real-time microservice observability, Elasticsearch index controls, and FFmpeg worker jobs
        </p>
      </div>

      <DeepHealthWidget />

      {/* Search Index Synchronization Control */}
      <div className="glass-panel rounded-3xl p-6 border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#8B3DFF]/15 border border-purple-400/30 flex items-center justify-center text-purple-300">
            <SearchCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-white">Elasticsearch Search Synchronization</h3>
            <p className="text-xs text-slate-400">
              Trigger full database-to-Elasticsearch sync and invalidate stale Redis search caches
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {syncFeedback && (
            <span className="text-xs font-semibold text-emerald-400">{syncFeedback}</span>
          )}
          <Button
            variant="primary"
            icon={<SearchCheck className="w-4 h-4" />}
            isLoading={syncing}
            onClick={handleSyncSearch}
          >
            Re-Index Search Catalog
          </Button>
        </div>
      </div>

      {/* Transcoding Jobs Queue */}
      <div className="glass-panel rounded-3xl overflow-hidden border border-white/10">
        <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Cpu className="w-5 h-5 text-[#E11D48]" />
            <div>
              <h3 className="font-bold text-base text-white">Transcoding Pipeline Telemetry</h3>
              <p className="text-xs text-slate-400">
                FFprobe resolution, FPS, audio/subtitle tracks & failed job retry
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'READY', 'PROCESSING', 'PENDING', 'FAILED'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  statusFilter === st
                    ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white border-white/20'
                    : 'bg-white/[0.04] text-slate-300 border-white/10 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
            <button
              onClick={loadJobs}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Refresh Jobs"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/5 border-b border-white/10 text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="p-4">Title</th>
                <th className="p-4">Status</th>
                <th className="p-4">Quality / FPS</th>
                <th className="p-4">Audio Tracks</th>
                <th className="p-4">Subtitles</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredVideos.map((vid) => (
                <tr key={vid.id} className="hover:bg-white/[0.03]">
                  <td className="p-4 font-bold text-white max-w-xs truncate">{vid.title}</td>
                  <td className="p-4">
                    <Badge status={vid.status || 'READY'} />
                  </td>
                  <td className="p-4 text-slate-300">
                    {vid.maxResolution || '—'} {vid.fps ? `• ${vid.fps} FPS` : ''}
                  </td>
                  <td className="p-4 text-purple-300">
                    {Array.isArray(vid.audioLanguages) && vid.audioLanguages.length > 0
                      ? vid.audioLanguages.join(', ')
                      : 'Default'}
                  </td>
                  <td className="p-4 text-slate-300">
                    {Array.isArray(vid.subtitleLanguages) && vid.subtitleLanguages.length > 0
                      ? vid.subtitleLanguages.join(', ')
                      : 'None'}
                  </td>
                  <td className="p-4 text-right">
                    {(vid.status === 'FAILED' || vid.status === 'PENDING') && (
                      <button
                        onClick={() => handleRetryTranscode(vid.id)}
                        disabled={retryingId === vid.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 font-bold transition"
                      >
                        <RotateCcw className={`w-3.5 h-3.5 ${retryingId === vid.id ? 'animate-spin' : ''}`} />
                        Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
