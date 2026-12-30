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
  Download,
  TrendingUp,
  CheckCircle2,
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
  const [trendDays, setTrendDays] = useState<7 | 30>(7);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async (daysParam: 7 | 30 = trendDays) => {
    setLoading(true);
    const [aRes, rRes, vRes, sRes] = await Promise.all([
      engagementService.getAnalytics(daysParam).catch(() => null),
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
  }, [trendDays]);

  useEffect(() => {
    loadData(trendDays);
    const livePoll = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      sessionService
        .getActiveSessionsAdmin()
        .then((sRes) => {
          if (sRes?.success) {
            setActiveSessions(sRes.sessions || []);
            setMaxConcurrent(sRes.maxConcurrentPerAccount || 2);
          }
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(livePoll);
  }, [loadData, trendDays]);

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
  const overallCompletion = analytics?.progress.overallCompletionPercent;

  const completionMap = useMemo(() => {
    const map = new Map<string, NonNullable<NonNullable<EngagementAnalyticsResponse['progress']>['completionByVideo']>[number]>();
    for (const item of analytics?.progress.completionByVideo || []) {
      map.set(item.videoId, item);
    }
    return map;
  }, [analytics]);

  const dailyTrends = analytics?.dailyTrends || [];
  const maxTrendValue = useMemo(() => {
    let m = 1;
    for (const pt of dailyTrends) {
      const total = pt.plays + pt.reactions + pt.watchlistSaves;
      if (total > m) m = total;
    }
    return m;
  }, [dailyTrends]);

  const handleExportCsv = () => {
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Rank',
      'VideoId',
      'Title',
      'Section',
      'Views',
      'StartedWatchers',
      'CompletedWatchers',
      'CompletionRatePercent',
      'Reactions',
      'SentimentMatchPercent',
      'WatchlistSaves',
    ];
    const rows = rankedVideos.map((vid, idx) => {
      const sum = reactionSummaries[vid.id];
      const saves = watchlistCountMap.get(vid.id) || 0;
      const comp = completionMap.get(vid.id);
      return [
        idx + 1,
        vid.id,
        vid.title,
        vid.contentType || 'MOVIE',
        vid.views || 0,
        comp?.startedCount || 0,
        comp?.completedCount || 0,
        comp ? comp.completionRatePercent : 0,
        sum?.total || 0,
        sum?.matchPercent ?? '',
        saves,
      ]
        .map(escapeCell)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `velorix-engagement-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#8B3DFF]" /> Audience Engagement & Live Streams
          </h1>
          <p className="text-xs text-slate-400">
            Real-time Views, Completion Rates, {trendDays}-Day Trends, Emoji Sentiment & Live Sessions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white/[0.04] border border-white/10 p-1">
            {([7, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setTrendDays(d)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  trendDays === d
                    ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            icon={<Download className="w-4 h-4" />}
            onClick={handleExportCsv}
            disabled={rankedVideos.length === 0}
          >
            Export CSV
          </Button>

          <Button
            variant="secondary"
            icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => loadData(trendDays)}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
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
            <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" /> Completion Rate
          </span>
          <p className="text-2xl font-display font-extrabold text-sky-300">
            {overallCompletion !== null && overallCompletion !== undefined ? `${overallCompletion}%` : '—'}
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

      {/* 7D / 30D Daily Engagement Trend Chart */}
      <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#FDE7C8]" /> {trendDays}-Day Activity Trend
            </h2>
            <p className="text-[11px] text-slate-400">
              Daily playback heartbeats, emoji reactions, and watchlist saves
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#8B3DFF]" /> Playback
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E11D48]" /> Reactions
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#FDE7C8]" /> Watchlist
            </span>
          </div>
        </div>

        {dailyTrends.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No engagement activity recorded in this period.</p>
        ) : (
          <div className="flex items-end gap-1.5 h-44 pt-4 border-b border-white/10 pb-2 overflow-x-auto">
            {dailyTrends.map((pt) => {
              const totalDay = pt.plays + pt.reactions + pt.watchlistSaves;
              const playPct = Math.round((pt.plays / maxTrendValue) * 100);
              const reactPct = Math.round((pt.reactions / maxTrendValue) * 100);
              const wlPct = Math.round((pt.watchlistSaves / maxTrendValue) * 100);
              const shortLabel = pt.date.slice(5);
              return (
                <div
                  key={pt.date}
                  className="flex-1 min-w-[20px] h-full flex flex-col justify-end items-center gap-1 group relative"
                  title={`${pt.date}: ${pt.plays} plays, ${pt.reactions} reactions, ${pt.watchlistSaves} watchlist`}
                >
                  <div className="w-full max-w-[24px] h-32 flex flex-col justify-end rounded-t-lg overflow-hidden bg-white/[0.03]">
                    {pt.watchlistSaves > 0 && (
                      <div
                        className="w-full bg-[#FDE7C8] transition-all duration-300"
                        style={{ height: `${Math.max(4, wlPct)}%` }}
                      />
                    )}
                    {pt.reactions > 0 && (
                      <div
                        className="w-full bg-[#E11D48] transition-all duration-300"
                        style={{ height: `${Math.max(4, reactPct)}%` }}
                      />
                    )}
                    {pt.plays > 0 && (
                      <div
                        className="w-full bg-[#8B3DFF] transition-all duration-300"
                        style={{ height: `${Math.max(4, playPct)}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[9px] text-slate-400 font-mono">
                    {trendDays === 7 || Number(pt.date.slice(8)) % 3 === 0 ? shortLabel : ''}
                  </span>
                  {totalDay > 0 && (
                    <span className="text-[9px] font-bold text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity absolute -top-1">
                      {totalDay}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* First-Party Playback Retention Funnel (Start -> 25% -> 50% -> 75% -> 90%+ Completed) */}
      <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-sky-400" /> First-Party Playback Retention Funnel
            </h2>
            <p className="text-[11px] text-slate-400">
              Server-side drop-off curve across viewer sessions (immune to browser ad-blockers)
            </p>
          </div>
          <span className="text-xs text-sky-300 font-semibold">
            {analytics?.progress.retentionFunnel?.started || 0} Play Sessions
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            {
              label: 'Started (≥5s)',
              pct: analytics?.progress.retentionFunnel?.percentages.start ?? 0,
              count: analytics?.progress.retentionFunnel?.started ?? 0,
              gradient: 'from-violet-500 to-indigo-500',
            },
            {
              label: 'Reached 25%',
              pct: analytics?.progress.retentionFunnel?.percentages.p25 ?? 0,
              count: analytics?.progress.retentionFunnel?.reached25 ?? 0,
              gradient: 'from-indigo-500 to-sky-500',
            },
            {
              label: 'Reached 50%',
              pct: analytics?.progress.retentionFunnel?.percentages.p50 ?? 0,
              count: analytics?.progress.retentionFunnel?.reached50 ?? 0,
              gradient: 'from-sky-500 to-cyan-400',
            },
            {
              label: 'Reached 75%',
              pct: analytics?.progress.retentionFunnel?.percentages.p75 ?? 0,
              count: analytics?.progress.retentionFunnel?.reached75 ?? 0,
              gradient: 'from-cyan-400 to-emerald-400',
            },
            {
              label: 'Completed (90%+)',
              pct: analytics?.progress.retentionFunnel?.percentages.p90 ?? 0,
              count: analytics?.progress.retentionFunnel?.completed90 ?? 0,
              gradient: 'from-emerald-400 to-teal-300',
            },
          ].map((step) => (
            <div
              key={step.label}
              className="rounded-2xl p-3.5 bg-white/[0.03] border border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">{step.label}</span>
                <span className="font-extrabold text-white">{step.pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${step.gradient} transition-all duration-500`}
                  style={{ width: `${step.pct}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-400">{step.count} sessions</p>
            </div>
          ))}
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
                <th className="p-4">Completion Rate</th>
                <th className="p-4">Reactions</th>
                <th className="p-4">Sentiment</th>
                <th className="p-4">Watchlist Saves</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rankedVideos.slice(0, 15).map((vid, idx) => {
                const sum = reactionSummaries[vid.id];
                const saves = watchlistCountMap.get(vid.id) || 0;
                const comp = completionMap.get(vid.id);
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
                    <td className="p-4 text-xs">
                      {comp ? (
                        <div className="space-y-1 min-w-[110px]">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-sky-300">{comp.completionRatePercent}%</span>
                            <span className="text-slate-400">
                              {comp.completedCount}/{comp.startedCount}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400"
                              style={{ width: `${comp.completionRatePercent}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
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
