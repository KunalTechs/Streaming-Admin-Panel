import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Shield,
  Tag,
  Bookmark,
  Check,
  Clapperboard,
  Maximize2,
  SmilePlus,
  Tv,
  Play,
  SkipForward,
  X,
} from 'lucide-react';
import { HlsPlayer, AudioTrackItem, SubtitleTrackItem } from '../../components/player/HlsPlayer';
import { videoService } from '../../services/video.service';
import { engagementService } from '../../services/engagement.service';
import { KIDS_ALLOWED_RATINGS, Video } from '../../types/video.types';
import { REACTION_OPTIONS, ReactionEmojiKey } from '../../types/engagement.types';
import { HotstarRow } from '../../components/home/HotstarRow';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

export const WatchPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Video | null>(null);
  const [relatedVideos, setRelatedVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [theaterMode, setTheaterMode] = useState(false);
  const [availableAudioTracks, setAvailableAudioTracks] = useState<AudioTrackItem[]>([]);
  const [availableSubtitleTracks, setAvailableSubtitleTracks] = useState<SubtitleTrackItem[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);

  // Emoji Reactions State
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({});
  const [userReaction, setUserReaction] = useState<ReactionEmojiKey | null>(null);
  const [totalReactions, setTotalReactions] = useState<number>(0);
  const [burstEmojiKey, setBurstEmojiKey] = useState<ReactionEmojiKey | null>(null);
  const [reactionBusy, setReactionBusy] = useState(false);

  const navigate = useNavigate();
  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { videoIds, fetchWatchlist, toggleWatchlist, togglingIds } = useWatchlistStore();

  useEffect(() => {
    fetchWatchlist(viewerProfileId);
  }, [viewerProfileId, fetchWatchlist]);

  const isKidsProfile = Boolean(activeProfile?.isKids);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const fetchVideoAndEngagement = async () => {
      try {
        setLoading(true);
        const [fetchedVideo, reactionsRes, relatedRecRes] = await Promise.all([
          videoService.getVideoById(id),
          engagementService.getReactions(id, viewerProfileId).catch(() => null),
          engagementService.getRelatedRecommendations(id, 12).catch(() => null),
        ]);
        if (cancelled) return;

        setVideo(fetchedVideo);
        if (fetchedVideo?.seasonNumber) {
          setSelectedSeason(fetchedVideo.seasonNumber);
        } else if (fetchedVideo?.series?.episodes && fetchedVideo.series.episodes.length > 0) {
          setSelectedSeason(fetchedVideo.series.episodes[0].seasonNumber || 1);
        }
        setUpNextCountdown(null);

        const recItems = (relatedRecRes?.items || []).filter((v) => {
          if (v.id === id) return false;
          if (isKidsProfile && !KIDS_ALLOWED_RATINGS.has(v.maturityRating || 'U/A 13+')) return false;
          return true;
        });

        if (recItems.length > 0) {
          setRelatedVideos(recItems);
        } else {
          // Fallback to catalog query only if engagement recommendation engine returned empty
          const catalogRes = await videoService
            .getVideos(1, 12, '', '', { publishedOnly: true })
            .catch(() => ({ videos: [] }));
          if (cancelled) return;
          const videoTags = new Set((fetchedVideo?.tags || []).map((t) => t.toLowerCase()));
          const candidates = (catalogRes.videos || []).filter((v) => {
            if (v.id === id) return false;
            if (isKidsProfile && !KIDS_ALLOWED_RATINGS.has(v.maturityRating || 'U/A 13+')) return false;
            return true;
          });

          candidates.sort((a, b) => {
            const aCat = fetchedVideo?.categoryId && a.categoryId === fetchedVideo.categoryId ? 10 : 0;
            const bCat = fetchedVideo?.categoryId && b.categoryId === fetchedVideo.categoryId ? 10 : 0;
            const aTagMatches = (a.tags || []).filter((t) => videoTags.has(t.toLowerCase())).length;
            const bTagMatches = (b.tags || []).filter((t) => videoTags.has(t.toLowerCase())).length;
            return bCat + bTagMatches - (aCat + aTagMatches);
          });
          setRelatedVideos(candidates);
        }

        if (reactionsRes?.success) {
          setReactionCounts(reactionsRes.counts || {});
          setUserReaction(reactionsRes.userReaction || null);
          setTotalReactions(reactionsRes.total || 0);
        }
      } catch (err) {
        if (!cancelled) console.error('Error loading video', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchVideoAndEngagement();
    return () => {
      cancelled = true;
    };
  }, [id, viewerProfileId, isKidsProfile]);

  // Ordered Series Episodes & Next Episode calculation (computed safely before any early returns)
  const seriesEpisodes = (video?.series?.episodes || []).slice().sort((a, b) => {
    const sDiff = (a.seasonNumber || 1) - (b.seasonNumber || 1);
    if (sDiff !== 0) return sDiff;
    return (a.episodeNumber || 1) - (b.episodeNumber || 1);
  });
  const availableSeasons = Array.from(
    new Set(seriesEpisodes.map((ep) => ep.seasonNumber || 1))
  ).sort((a, b) => a - b);
  const currentEpisodeIndex = video ? seriesEpisodes.findIndex((ep) => ep.id === video.id) : -1;
  const nextEpisode =
    currentEpisodeIndex >= 0 && currentEpisodeIndex + 1 < seriesEpisodes.length
      ? seriesEpisodes[currentEpisodeIndex + 1]
      : null;

  useEffect(() => {
    if (upNextCountdown === null || !nextEpisode) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      navigate(`/watch/${nextEpisode.id}`);
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, nextEpisode, navigate]);

  const handleToggleReaction = async (emojiKey: ReactionEmojiKey) => {
    if (!video || reactionBusy) return;

    const prevCounts = { ...reactionCounts };
    const prevUserReaction = userReaction;
    const prevTotal = totalReactions;

    // Optimistic update
    const nextCounts = { ...reactionCounts };
    let nextReaction: ReactionEmojiKey | null = emojiKey;
    let nextTotal = prevTotal;

    if (prevUserReaction === emojiKey) {
      nextCounts[emojiKey] = Math.max((nextCounts[emojiKey] || 1) - 1, 0);
      nextReaction = null;
      nextTotal = Math.max(prevTotal - 1, 0);
    } else {
      if (prevUserReaction) {
        nextCounts[prevUserReaction] = Math.max((nextCounts[prevUserReaction] || 1) - 1, 0);
      } else {
        nextTotal = prevTotal + 1;
      }
      nextCounts[emojiKey] = (nextCounts[emojiKey] || 0) + 1;
      setBurstEmojiKey(emojiKey);
      setTimeout(() => setBurstEmojiKey(null), 650);
    }

    setReactionCounts(nextCounts);
    setUserReaction(nextReaction);
    setTotalReactions(nextTotal);
    setReactionBusy(true);

    try {
      const res = await engagementService.toggleReaction(video.id, viewerProfileId, emojiKey);
      if (res.success) {
        setReactionCounts(res.counts || {});
        setUserReaction(res.userReaction || null);
        setTotalReactions(res.total || 0);
      }
    } catch (err) {
      console.error('Failed to save reaction, rolling back:', err);
      setReactionCounts(prevCounts);
      setUserReaction(prevUserReaction);
      setTotalReactions(prevTotal);
    } finally {
      setReactionBusy(false);
    }
  };

  if (!video) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-purple-900/30 border border-purple-400/30 flex items-center justify-center text-purple-300 mb-4 animate-spin">
          <Clapperboard className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold font-display text-white">
          {loading ? 'Loading Cinema Experience...' : 'Stream Unavailable'}
        </h2>
        <p className="text-xs text-rose-200/60 mt-1">
          {loading
            ? 'Connecting to distributed HLS streaming pipeline'
            : 'This video could not be located.'}
        </p>
      </div>
    );
  }

  const releaseYear = video.releaseYear || new Date(video.createdAt || Date.now()).getFullYear();
  const maturityRating = video.maturityRating || 'U/A 13+';
  const maxResolution =
    video.maxResolution || (video.status === 'READY' ? 'HLS ABR' : video.status || 'Processing');
  const formatRuntime = (secs?: number | null): string | null => {
    if (!secs || secs <= 0) return video.durationLabel || null;
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m${s > 0 && m < 10 ? ` ${s}s` : ''}`;
    return `${s}s`;
  };
  const runtimeText = formatRuntime(video.durationSeconds);

  const positiveReactions = REACTION_OPTIONS.filter((o) => o.sentiment === 'positive').reduce(
    (sum, o) => sum + (reactionCounts[o.key] || 0),
    0
  );
  const matchPercent =
    totalReactions > 0 ? Math.round((positiveReactions / totalReactions) * 100) : null;

  const inWatchlist = videoIds.includes(video.id);
  const isTogglingWatchlist = !!togglingIds[video.id];
  const activeReactionOption = REACTION_OPTIONS.find((opt) => opt.key === userReaction);

  const playerCategoryLabel = video.series
    ? `${video.series.title} • S${video.seasonNumber || 1} E${video.episodeNumber || 1}`
    : video.contentType === 'TRAILER'
    ? 'Official Trailer'
    : 'Featured Stream';

  return (
    <div
      className={`py-6 space-y-8 pb-24 transition-all duration-300 ${
        theaterMode ? 'px-3 sm:px-6' : 'px-6 sm:px-12 max-w-7xl'
      }`}
    >
      {/* Top Breadcrumb & Theater Mode Bar */}
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#140719] hover:bg-purple-950/40 border border-purple-900/30 text-xs font-semibold text-rose-200/80 hover:text-white transition shadow-md group"
        >
          <ArrowLeft className="w-4 h-4 text-purple-400 group-hover:-translate-x-0.5 transition-transform" />
          <span>Browse All Streams</span>
        </Link>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setTheaterMode(!theaterMode)}
            className={`hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
              theaterMode
                ? 'bg-gradient-to-r from-purple-800 to-rose-900 border-purple-400/40 text-white shadow-md'
                : 'bg-[#140719] border-purple-900/30 text-rose-200/70 hover:text-white hover:bg-purple-950/40'
            }`}
            title="Toggle Theater Widescreen Mode"
          >
            <Maximize2 className="w-3.5 h-3.5 text-purple-400" />
            <span>{theaterMode ? 'Default Stage' : 'Theater Stage'}</span>
          </button>
        </div>
      </div>

      {/* Main Theatrical Video Player with Velvet Ambilight Reflection */}
      <div className="relative">
        <div className="absolute -inset-4 bg-gradient-to-tr from-purple-800/15 via-rose-800/10 to-purple-900/20 rounded-[36px] blur-2xl pointer-events-none -z-10" />

        {video.status === 'READY' &&
        (video.hlsUrl || video.url?.endsWith('.m3u8') || video.url?.endsWith('.mp4')) ? (
          <HlsPlayer
            src={video.hlsUrl || video.url}
            videoId={video.id}
            userId={viewerProfileId}
            title={video.title}
            categoryName={playerCategoryLabel}
            posterUrl={video.backdropUrl || video.thumbnailUrl || undefined}
            externalSubtitles={Array.isArray(video.externalSubtitles) ? video.externalSubtitles : []}
            isEncrypted={Boolean(video.isEncrypted)}
            introStartSec={video.introStartSec}
            introEndSec={video.introEndSec}
            creditsStartSec={video.creditsStartSec}
            onCreditsReached={() => {
              if (nextEpisode && upNextCountdown === null) {
                setUpNextCountdown(5);
              }
            }}
            onBack={() => navigate(-1)}
            onEnded={() => {
              if (nextEpisode) setUpNextCountdown(5);
            }}
            onViewRecorded={(newViews) => {
              setVideo((prev) => (prev ? { ...prev, views: newViews } : prev));
            }}
            onAudioTracksLoaded={setAvailableAudioTracks}
            onSubtitleTracksLoaded={setAvailableSubtitleTracks}
          />
        ) : (
          <div className="relative w-full aspect-video rounded-3xl overflow-hidden glass-panel border border-purple-500/20 flex flex-col items-center justify-center p-8 text-center bg-[#140719]/90 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-purple-900/30 border border-purple-400/30 flex items-center justify-center text-purple-300 mb-4 animate-pulse">
              <Shield className="w-8 h-8" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white mb-2">
              Video Transcoding in Progress
            </h2>
            <p className="text-xs text-rose-200/60 max-w-md leading-relaxed mb-6">
              This title is actively being converted into Multi-Bitrate HLS (1080p, 720p, 480p, 360p)
              with AES-128 security tokens.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-rose-700 hover:from-purple-600 hover:to-rose-600 text-white font-semibold text-xs transition shadow-lg shadow-purple-950/70 border border-purple-400/30"
            >
              Refresh Status
            </button>
          </div>
        )}

        {/* Up Next Auto-Play Countdown Toast Overlay */}
        {upNextCountdown !== null && nextEpisode && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#19071b]/95 border border-[#8B3DFF]/45 shadow-2xl">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] flex items-center justify-center text-white shrink-0">
                <SkipForward className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FDE7C8]">
                  Up Next in {upNextCountdown}s • S{nextEpisode.seasonNumber || 1} E{nextEpisode.episodeNumber || 1}
                </p>
                <p className="text-sm font-bold text-white truncate">{nextEpisode.title}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setUpNextCountdown(null)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 flex items-center gap-1 transition"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
              <button
                onClick={() => navigate(`/watch/${nextEpisode.id}`)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-xs font-extrabold text-white shadow-lg hover:scale-105 transition"
              >
                Play Next Now
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Seasons & Episodes Selector (for Multi-Episode Web Series) */}
      {video.series && seriesEpisodes.length > 0 && (
        <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-purple-500/20 space-y-5 shadow-2xl shadow-purple-950/30">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-900/25 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-purple-300">
                <Tv className="w-4 h-4 text-rose-400" />
                <span>{video.series.title}</span>
              </div>
              <h2 className="text-xl font-display font-extrabold text-white">
                Seasons & Episodes
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {availableSeasons.map((seasonNum) => {
                const isSelectedSeason = selectedSeason === seasonNum;
                return (
                  <button
                    key={seasonNum}
                    onClick={() => setSelectedSeason(seasonNum)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                      isSelectedSeason
                        ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white border-white/20 shadow-lg shadow-[#8B3DFF]/25'
                        : 'bg-[#170615] text-rose-200/70 border-purple-900/30 hover:text-white hover:border-purple-400/40'
                    }`}
                  >
                    Season {seasonNum}
                  </button>
                );
              })}

              {nextEpisode && (
                <button
                  onClick={() => navigate(`/watch/${nextEpisode.id}`)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FDE7C8]/15 border border-[#FDE7C8]/35 text-xs font-bold text-[#FDE7C8] hover:bg-[#FDE7C8]/25 transition"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Next Episode (E{nextEpisode.episodeNumber || 1})</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {seriesEpisodes
              .filter((ep) => (ep.seasonNumber || 1) === selectedSeason)
              .map((ep) => {
                const isCurrent = ep.id === video.id;
                const thumb =
                  ep.thumbnailUrl ||
                  video.series?.thumbnailUrl ||
                  '/velorix-backdrop-fallback.svg';
                return (
                  <Link
                    key={ep.id}
                    to={`/watch/${ep.id}`}
                    className={`group flex gap-3 p-3 rounded-2xl border transition-all duration-200 ${
                      isCurrent
                        ? 'bg-gradient-to-r from-[#8B3DFF]/25 to-[#E11D48]/20 border-[#8B3DFF] shadow-lg shadow-[#8B3DFF]/15'
                        : 'bg-[#170615]/80 border-purple-900/25 hover:border-purple-400/45 hover:bg-[#1e0820]'
                    }`}
                  >
                    <div className="relative w-28 aspect-video rounded-xl overflow-hidden bg-black/50 shrink-0">
                      <img
                        src={thumb}
                        alt={ep.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center ${
                            isCurrent
                              ? 'bg-[#E11D48] text-white'
                              : 'bg-black/60 text-white group-hover:bg-[#8B3DFF]'
                          } transition`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      </div>
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white">
                        E{ep.episodeNumber || 1}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-center space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider ${
                            isCurrent ? 'text-[#FDE7C8]' : 'text-purple-300'
                          }`}
                        >
                          {isCurrent ? 'Now Playing' : `Season ${ep.seasonNumber || 1} • Ep ${ep.episodeNumber || 1}`}
                        </span>
                        {ep.durationLabel && (
                          <span className="text-[10px] text-rose-200/60">{ep.durationLabel}</span>
                        )}
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                        {ep.title}
                      </h4>
                      {ep.description && (
                        <p className="text-[11px] text-rose-100/60 line-clamp-2 leading-snug">
                          {ep.description}
                        </p>
                      )}
                    </div>
                  </Link>
                );
              })}
          </div>
        </div>
      )}

      {/* Comprehensive Cinema Action & Metadata Details Section */}
      <div className="glass-panel rounded-3xl p-6 sm:p-9 border border-purple-500/20 space-y-6 shadow-2xl shadow-purple-950/40">
        {/* Header Row: Title & Watchlist Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-purple-900/20 pb-6">
          <div className="space-y-2">
            {/* Real Video Metadata Badges */}
            <div className="flex flex-wrap items-center gap-2.5">
              {matchPercent !== null ? (
                <span className="text-emerald-400 font-extrabold text-xs tracking-wide">
                  {matchPercent}% Match ({totalReactions})
                </span>
              ) : (
                <span className="text-purple-300 font-extrabold text-xs tracking-wide">
                  {typeof video.views === 'number' ? `${video.views} view${video.views === 1 ? '' : 's'}` : 'New Release'}
                </span>
              )}
              <span className="text-rose-200/40">•</span>
              <span className="text-xs font-semibold text-rose-200/80">{releaseYear}</span>
              <span className="text-rose-200/40">•</span>
              <span className="px-2 py-0.5 rounded border border-rose-500/30 bg-rose-950/30 text-[10px] text-rose-200 font-bold uppercase">
                {maturityRating}
              </span>
              <span className="text-rose-200/40">•</span>
              <span className="px-2 py-0.5 rounded border border-purple-400/30 bg-purple-950/30 text-[10px] text-purple-200 font-bold uppercase">
                {maxResolution}
              </span>
              {runtimeText && (
                <>
                  <span className="text-rose-200/40">•</span>
                  <span className="text-xs font-semibold text-[#FDE7C8]">{runtimeText}</span>
                </>
              )}
            </div>

            <h1 className="text-2xl sm:text-4xl font-display font-black text-white tracking-tight leading-tight">
              {video.title}
            </h1>
          </div>

          {/* Right Action Bar: Watchlist Button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => toggleWatchlist(viewerProfileId, video)}
              disabled={isTogglingWatchlist}
              className={`flex items-center gap-2 px-5 py-3 rounded-2xl border text-xs sm:text-sm font-bold transition-all duration-200 shadow-lg ${
                inWatchlist
                  ? 'bg-gradient-to-r from-purple-800/70 to-rose-900/70 border-rose-400 text-rose-100 shadow-rose-950/60 scale-[1.02]'
                  : 'bg-[#140719] border-purple-900/40 text-rose-200/80 hover:text-white hover:bg-purple-950/50 hover:border-purple-400/50'
              }`}
              title={inWatchlist ? 'Remove from your Watchlist' : 'Save to your Watchlist'}
            >
              {inWatchlist ? (
                <Check className="w-4 h-4 text-rose-300" />
              ) : (
                <Bookmark className="w-4 h-4 text-purple-300" />
              )}
              <span>{inWatchlist ? 'Saved in Watchlist' : 'Add to Watchlist'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Emoji Reactions Panel (Replaces Like/Dislike) */}
        <div className="rounded-2xl bg-[#140719]/85 border border-purple-900/30 p-4 sm:p-5 space-y-3 shadow-inner">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SmilePlus className="w-4 h-4 text-purple-400" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-rose-200/80">
                React to this Stream
              </span>
            </div>

            <span className="text-xs font-semibold text-rose-200/70">
              {activeReactionOption ? (
                <span>
                  You reacted{' '}
                  <strong className="text-white">
                    {activeReactionOption.emoji} {activeReactionOption.label}
                  </strong>
                  {totalReactions > 0 && (
                    <span className="text-purple-300">
                      {' '}
                      • {totalReactions} reaction{totalReactions === 1 ? '' : 's'}
                    </span>
                  )}
                </span>
              ) : totalReactions > 0 ? (
                <span className="text-purple-300">
                  {totalReactions} audience reaction{totalReactions === 1 ? '' : 's'}
                </span>
              ) : (
                <span>Pick an emoji to share how you feel</span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {REACTION_OPTIONS.map((option) => {
              const isSelected = userReaction === option.key;
              const count = reactionCounts[option.key] || 0;
              const isBursting = burstEmojiKey === option.key;

              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => handleToggleReaction(option.key)}
                  title={option.label}
                  className={`group/emoji relative flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-xs font-bold transition-all duration-200 ${
                    isSelected
                      ? option.sentiment === 'negative'
                        ? 'bg-gradient-to-r from-rose-900/80 to-maroon-900/90 border-rose-400 text-white shadow-lg shadow-rose-950/80 scale-105'
                        : 'bg-gradient-to-r from-purple-700/80 via-fuchsia-700/70 to-rose-700/80 border-purple-400 text-white shadow-lg shadow-purple-950/80 scale-105'
                      : 'bg-[#1b0a24]/80 border-purple-900/30 text-rose-200/80 hover:text-white hover:bg-purple-950/60 hover:border-purple-400/50 hover:-translate-y-0.5'
                  }`}
                >
                  {/* Floating Burst Pop Animation */}
                  {isBursting && (
                    <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-lg pointer-events-none animate-bounce">
                      {option.emoji}
                    </span>
                  )}

                  <span className="text-lg leading-none transition-transform duration-200 group-hover/emoji:scale-125">
                    {option.emoji}
                  </span>
                  <span className="hidden sm:inline">{option.label}</span>
                  {count > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                        isSelected
                          ? 'bg-black/35 text-white'
                          : 'bg-purple-950/80 text-purple-200 border border-purple-800/40'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Storyline & Description */}
        <div className="space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-rose-300/80">
            Storyline
          </h3>
          <p className="text-sm sm:text-base text-rose-100/80 leading-relaxed max-w-4xl">
            {video.description || 'No synopsis provided for this title.'}
          </p>
        </div>

        {/* Real Technical Telemetry Specs Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-purple-900/20">
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-rose-300/60 uppercase tracking-wider block">
              Audio Tracks
            </span>
            <p className="text-xs font-semibold text-rose-100">
              {availableAudioTracks.length > 0
                ? availableAudioTracks.map((track) => track.name).join(', ')
                : Array.isArray(video.audioLanguages) && video.audioLanguages.length > 0
                ? video.audioLanguages.join(', ')
                : 'Default Audio'}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-rose-300/60 uppercase tracking-wider block">
              Subtitles
            </span>
            <p className="text-xs font-semibold text-rose-100">
              {availableSubtitleTracks.length > 0
                ? availableSubtitleTracks.map((sub) => `${sub.name} [CC]`).join(', ')
                : Array.isArray(video.subtitleLanguages) && video.subtitleLanguages.length > 0
                ? video.subtitleLanguages.map((s) => `${s} [CC]`).join(', ')
                : 'None'}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-rose-300/60 uppercase tracking-wider block">
              Playback Specs
            </span>
            <p className="text-xs font-semibold text-purple-300">
              {maxResolution}
              {video.fps ? ` • ${video.fps} FPS` : ''}
              {video.hlsUrl ? ' • HLS ABR' : ''}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-rose-300/60 uppercase tracking-wider block">
              Views & Delivery
            </span>
            <p className="text-xs font-semibold text-rose-300 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-purple-400" />
              {video.isEncrypted ? 'AES-128 Encrypted' : 'Adaptive HLS'}
              {typeof video.views === 'number' ? ` • ${video.views} views` : ''}
            </p>
          </div>
        </div>

        {/* Tags / Genres */}
        {video.tags && video.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-purple-900/20">
            <Tag className="w-3.5 h-3.5 text-purple-400" />
            <div className="flex flex-wrap gap-2">
              {video.tags.map((tag, idx) => (
                <span
                  key={idx}
                  className="px-3 py-1 rounded-xl bg-[#140719] text-xs font-medium text-rose-200/80 border border-purple-900/30"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* "More Like This" Recommendations Carousel */}
      {relatedVideos.length > 0 && (
        <div className="pt-6 space-y-4">
          <HotstarRow
            title="More Like This & Recommended Streams"
            subtitle="Explore high-octane blockbusters and series available now"
            videos={relatedVideos}
            badge="RECOMMENDED"
          />
        </div>
      )}
    </div>
  );
};
