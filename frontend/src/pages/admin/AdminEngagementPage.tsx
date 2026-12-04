import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Eye,
  Heart,
  Radio,
  RefreshCw,
  Square,
  Users,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { engagementService } from '../../services/engagement.service';
import { videoService } from '../../services/video.service';
import { sessionService } from '../../services/session.service';
import {
  EngagementAnalyticsResponse,
  REACTION_OPTIONS,
  VideoReactionSummary,
} from '../../types/engagement.types';
import { Video } from '../../types/video.types';
import { AdminActiveSessionItem } from '../../types/userAuth.types';

export const AdminEngagementPage: React.FC = () => {
  const [analytics, setAnalytics] = useState<EngagementAnalyticsResponse | null>(null);
  const [reactionSummaries, setReactionSummaries] = useState<Record<string, VideoReactionSummary>>({});
  const [videos, setVideos] = useState<Video[]>([]);
  const [activeSessions, setActiveSessions] = useState<AdminActiveSessionItem[]>([]);
  const [maxConcurrent, setMaxConcurrent] = useState(2);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [aRes, rRes, vRes, sRes] = await Promise.all([
      engagementService.getAnalytics().catch(() => null),
      engagementService.getReactionSummaries().catch(() => ({ success: false, summaries: {} })),
      videoService.getVideos(1, 100, '').catch(() => ({ videos: [] })),
      sessionService.getActiveSessionsAdmin().catch(() => null),
    ]);

    if (aRes?.success) setAnalytics(aRes);
    if (rRes?.summaries) setReactionSummaries(rRes.summaries);
    setVideos(vRes.videos || []);
    if (sRes?.success) {
      setActiveSessions(sRes.sessions || []);
      setMaxConcurrent(sRes.maxConcurrentPerAccount || 2);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTerminateSession = async (userId: string, sessionId: string) => {
    try {
      await sessionService.terminateSessionAdmin(userId, sessionId);
      setActiveSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
    } catch (err) {
      console.error('Failed to terminate session', err);
    }
  };

  const videoMap = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);
  const watchlistCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of analytics?.watchlist.topWatchlisted || []) {
      map.set(item.videoId, item.saves);
    }
    return map;
  }, [analytics]);

  const rankedVideos = useMemo(
    () =>
      [...videos].sort(
        (a, b) =>
          (b.views || 0) - (a.views || 0) ||
          (reactionSummaries[b.id]?.total || 0) - (reactionSummaries[a.id]?.total || 0)
      ),
    [videos, reactionSummaries]
  );

  const totalViews = videos.reduce((sum, v) => sum + (v.views || 0), 0);
  const totalReactions = analytics?.reactions.totalReactions || 0;
  const overallMatch = analytics?.reactions.overallMatchPercent;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#8B3DFF]" /> Audience Engagement & Live Streams
          </h1>
          <p className="text-xs text-slate-400">
            Real-time Views, Emoji Sentiment, Watchlist Saves & Active Concurrent Playback Sessions
          </p>
        </div>

        <Button
          variant="secondary"
          icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
          onClick={loadData}
        >
          Refresh Analytics
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="glass-panel rounded-2xl p-5 border border-white/10 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-purple-400" /> Total Views
          </span>
          <p className="text-2xl font-display font-extrabold text-white">{totalViews}</p>
        </div>

        <div className="glass-panel rounded-2xl p-5 border border-white/10 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-400" /> Community Sentiment
          </span>
          <p className="text-2xl font-display font-extrabold text-emerald-400">
            {overallMatch !== null && overallMatch !== undefined ? `${overallMatch}% Positive` : 'No Votes'}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5 border border-white/10 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-[#FDE7C8]" /> Watchlist Saves
          </span>
          <p className="text-2xl font-display font-extrabold text-white">
            {analytics?.watchlist.totalSaves || 0}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5 border border-white/10 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-purple-300" /> Active Watchers
          </span>
          <p className="text-2xl font-display font-extrabold text-white">
            {analytics?.progress.uniqueWatchers || 0}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5 border border-white/10 space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-emerald-400" /> Live Screens Now
          </span>
          <p className="text-2xl font-display font-extrabold text-emerald-400">
            {activeSessions.length}
          </p>
        </div>
      </div>

      {/* Emoji Reaction Breakdown + Live Concurrent Streams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Emoji Distribution */}
        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-white">
              Emoji Reaction Breakdown
            </h2>
            <span className="text-xs text-purple-300 font-semibold">{totalReactions} Total Reactions</span>
          </div>

          <div className="space-y-3">
            {REACTION_OPTIONS.map((opt) => {
              const count = analytics?.reactions.emojiBreakdown?.[opt.key] || 0;
              const pct = totalReactions > 0 ? Math.round((count / totalReactions) * 100) : 0;
              return (
                <div key={opt.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-semibold text-white">
                      <span className="text-base">{opt.emoji}</span>
                      <span>{opt.label}</span>
                    </span>
                    <span className="text-slate-300 font-mono">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        opt.sentiment === 'negative'
                          ? 'bg-gradient-to-r from-rose-600 to-rose-400'
                          : opt.sentiment === 'neutral'
                          ? 'bg-gradient-to-r from-amber-500 to-amber-300'
                          : 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Playback Sessions Monitor */}
        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-bold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400 animate-pulse" /> Active Playback Sessions
              </h2>
              <p className="text-[11px] text-slate-400">
                Redis screen locks • Limit: {maxConcurrent} screens per account
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 rounded-lg">
              {activeSessions.length} Active
            </span>
          </div>

          {activeSessions.length === 0 ? (
            <div className="rounded-2xl p-8 text-center bg-white/[0.02] border border-white/[0.06] text-xs text-slate-400">
              No active viewer streams in the last 15 seconds.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {activeSessions.map((sess) => {
                const vid = videoMap.get(sess.videoId);
                return (
                  <div
                    key={sess.sessionId}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {vid?.title || sess.videoId}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono truncate">
                        Viewer: {sess.userId} • TTL {sess.ttlSeconds}s
                      </p>
                    </div>
                    <button
                      onClick={() => handleTerminateSession(sess.userId, sess.sessionId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 text-[11px] font-bold text-rose-300 transition shrink-0"
                      title="Force Stop Session"
                    >
                      <Square className="w-3 h-3 fill-current" /> Stop
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Top Performing Content Leaderboard */}
      <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-display font-bold text-white">
            Catalog Performance & Watchlist Leaderboard
          </h2>
          <span className="text-xs text-slate-400">Sorted by live views & reactions</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="p-4">Rank & Title</th>
                <th className="p-4">Section</th>
                <th className="p-4">Views</th>
                <th className="p-4">Reactions</th>
                <th className="p-4">Sentiment</th>
                <th className="p-4">Watchlist Saves</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rankedVideos.slice(0, 15).map((vid, idx) => {
                const sum = reactionSummaries[vid.id];
                const saves = watchlistCountMap.get(vid.id) || 0;
                return (
                  <tr key={vid.id} className="hover:bg-white/[0.04] transition-colors">
                    <td className="p-4 flex items-center gap-3">
                      <span className="w-6 text-xs font-extrabold text-[#FDE7C8]">#{idx + 1}</span>
                      <span className="font-bold text-white truncate max-w-xs">{vid.title}</span>
                    </td>
                    <td className="p-4 text-xs text-purple-300 font-semibold">
                      {vid.contentType || 'MOVIE'}
                    </td>
                    <td className="p-4 text-xs font-bold text-white">{vid.views || 0}</td>
                    <td className="p-4 text-xs text-slate-300">{sum?.total || 0}</td>
                    <td className="p-4 text-xs">
                      {sum && sum.total > 0 && sum.matchPercent !== null ? (
                        <span className="text-emerald-400 font-bold">{sum.matchPercent}% Match</span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="p-4 text-xs font-semibold text-[#FDE7C8]">{saves}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
