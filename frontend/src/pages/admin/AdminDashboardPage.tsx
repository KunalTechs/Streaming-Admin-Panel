import React, { useCallback, useEffect, useState } from 'react';
import {
  Video as VideoIcon,
  FolderTree,
  Upload,
  Activity,
  RefreshCw,
  Users,
  Radio,
  SearchCheck,
  Tv,
  Eye,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { UploadModal } from '../../components/upload/UploadModal';
import { DeepHealthWidget } from '../../components/health/DeepHealthWidget';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { engagementService, healthService } from '../../services/engagement.service';
import { sessionService } from '../../services/session.service';
import { userAuthService } from '../../services/userAuth.service';
import { searchService } from '../../services/search.service';
import { Video } from '../../types/video.types';

export const AdminDashboardPage: React.FC = () => {
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncingSearch, setSyncingSearch] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [videos, setVideos] = useState<Video[]>([]);
  const [seriesCount, setSeriesCount] = useState(0);
  const [categoriesCount, setCategoriesCount] = useState(0);
  const [totalWatchlistSaves, setTotalWatchlistSaves] = useState(0);
  const [totalReactions, setTotalReactions] = useState(0);
  const [activeStreamsCount, setActiveStreamsCount] = useState(0);
  const [consumerUsersCount, setConsumerUsersCount] = useState(0);
  const [consumerProfilesCount, setConsumerProfilesCount] = useState(0);
  const [gatewayLatencyMs, setGatewayLatencyMs] = useState<number | null>(null);
  const [healthStatus, setHealthStatus] = useState<'HEALTHY' | 'DEGRADED' | 'DOWN'>('HEALTHY');

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    const t0 = performance.now();
    const healthPromise = healthService
      .getDeepHealth()
      .then((res) => {
        setGatewayLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
        setHealthStatus(res.status);
      })
      .catch(() => {
        setGatewayLatencyMs(null);
        setHealthStatus('DOWN');
      });

    const [vRes, sRes, cRes, eRes, sessRes, uRes] = await Promise.all([
      videoService.getVideos(1, 100, '').catch(() => ({ videos: [], pagination: { total: 0, page: 1, pages: 1 } })),
      videoService.getSeriesList().catch(() => ({ series: [] })),
      categoryService.getCategories().catch(() => ({ categories: [] })),
      engagementService.getAnalytics().catch(() => null),
      sessionService.getActiveSessionsAdmin().catch(() => null),
      userAuthService.getAdminConsumerOverview().catch(() => null),
      healthPromise,
    ]);

    setVideos(vRes.videos || []);
    setSeriesCount((sRes.series || []).length);
    setCategoriesCount((cRes.categories || []).length);

    if (eRes?.success) {
      setTotalWatchlistSaves(eRes.watchlist?.totalSaves || 0);
      setTotalReactions(eRes.reactions?.totalReactions || 0);
    }
    if (sessRes?.success) {
      setActiveStreamsCount(sessRes.totalActiveStreams || 0);
    }
    if (uRes?.success) {
      setConsumerUsersCount(uRes.totalUsers || 0);
      setConsumerProfilesCount(uRes.totalProfiles || 0);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    fetchMetrics();
    const livePoll = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      sessionService
        .getActiveSessionsAdmin()
        .then((sessRes) => {
          if (sessRes?.success) {
            setActiveStreamsCount(sessRes.totalActiveStreams || 0);
          }
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(livePoll);
  }, [fetchMetrics]);

  const handleSyncSearch = async () => {
    try {
      setSyncingSearch(true);
      setSyncMessage(null);
      const res = await searchService.syncIndex();
      setSyncMessage(res.message || 'Elasticsearch catalog synced.');
    } catch (err: any) {
      setSyncMessage(err.response?.data?.error || 'Failed to sync Elasticsearch index');
    } finally {
      setSyncingSearch(false);
    }
  };

  const readyCount = videos.filter((v) => v.status === 'READY').length;
  const pendingOrProcessing = videos.filter((v) => v.status === 'PENDING' || v.status === 'PROCESSING').length;
  const failedCount = videos.filter((v) => v.status === 'FAILED').length;
  const totalViews = videos.reduce((sum, v) => sum + (v.views || 0), 0);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Velorix Operations Overview</h1>
          <p className="text-xs text-slate-400">
            Live Telemetry Across Catalog, Transcoding, Engagement, Identity & Infrastructure
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />} onClick={fetchMetrics}>
            Refresh
          </Button>
          <Button variant="glass" icon={<SearchCheck className="w-4 h-4" />} isLoading={syncingSearch} onClick={handleSyncSearch}>
            Sync Search Index
          </Button>
          <Button variant="primary" icon={<Upload className="w-4 h-4" />} onClick={() => setIsUploadOpen(true)}>
            Upload Video
          </Button>
        </div>
      </div>

      {syncMessage && (
        <div className="px-4 py-2.5 rounded-2xl bg-[#8B3DFF]/15 border border-purple-400/30 text-xs text-purple-200 font-medium">
          {syncMessage}
        </div>
      )}

      {/* Real KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Catalog & Series</span>
            <VideoIcon className="w-5 h-5 text-[#8B3DFF]" />
          </div>
          <p className="text-3xl font-display font-extrabold text-white">{videos.length}</p>
          <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-2">
            <span>{readyCount} Ready</span>
            <span className="text-white/30">•</span>
            <span className="text-purple-300 flex items-center gap-1">
              <Tv className="w-3 h-3" /> {seriesCount} Series
            </span>
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Audience Engagement</span>
            <Eye className="w-5 h-5 text-[#E11D48]" />
          </div>
          <p className="text-3xl font-display font-extrabold text-white">{totalViews}</p>
          <p className="text-[11px] text-rose-200/80 font-medium">
            {totalReactions} Reactions • {totalWatchlistSaves} Watchlist Saves
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Viewers & Live Screens</span>
            <Users className="w-5 h-5 text-[#FDE7C8]" />
          </div>
          <p className="text-3xl font-display font-extrabold text-white">{consumerUsersCount}</p>
          <p className="text-[11px] text-slate-300 flex items-center gap-2">
            <span>{consumerProfilesCount} Profiles</span>
            <span className="text-white/30">•</span>
            <span className="text-emerald-400 flex items-center gap-1 font-semibold">
              <Radio className="w-3 h-3" /> {activeStreamsCount} Live
            </span>
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Gateway & Categories</span>
            <Activity className="w-5 h-5 text-emerald-400" />
          </div>
          <p className="text-3xl font-display font-extrabold text-white">
            {gatewayLatencyMs !== null ? `${gatewayLatencyMs} ms` : 'Offline'}
          </p>
          <p className="text-[11px] text-slate-400 flex items-center gap-2">
            <span className={healthStatus === 'HEALTHY' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {healthStatus}
            </span>
            <span className="text-white/30">•</span>
            <span className="flex items-center gap-1">
              <FolderTree className="w-3 h-3 text-purple-300" /> {categoriesCount} Categories
            </span>
          </p>
        </div>
      </div>

      {/* Pipeline Status Summary Bar */}
      <div className="glass-panel rounded-2xl p-4 border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="font-bold text-slate-300 uppercase tracking-wider">Transcode Pipeline:</span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
            {readyCount} Ready
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 font-bold">
            {pendingOrProcessing} In Queue / Processing
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-300 font-bold">
            {failedCount} Failed
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Movies: {videos.filter((v) => (v.contentType || 'MOVIE') === 'MOVIE').length} • Series Ep:{' '}
          {videos.filter((v) => v.contentType === 'SERIES').length} • Trailers:{' '}
          {videos.filter((v) => v.contentType === 'TRAILER').length}
        </span>
      </div>

      {/* Deep System Observability Widget */}
      <DeepHealthWidget />

      {/* Upload Dialog */}
      <UploadModal isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} onSuccess={fetchMetrics} />
    </div>
  );
};
