import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Plus, Check, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { Video } from '../../types/video.types';
import { VideoReactionSummary } from '../../types/engagement.types';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

interface HotstarHeroBannerProps {
  featuredVideos: Video[];
  reactionSummaries?: Record<string, VideoReactionSummary>;
}

export const HotstarHeroBanner: React.FC<HotstarHeroBannerProps> = ({
  featuredVideos,
  reactionSummaries = {},
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const navigate = useNavigate();
  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { videoIds, toggleWatchlist, fetchWatchlist } = useWatchlistStore();

  useEffect(() => {
    fetchWatchlist(viewerProfileId);
  }, [viewerProfileId, fetchWatchlist]);

  const total = featuredVideos.length;

  useEffect(() => {
    if (currentIndex >= total && total > 0) {
      setCurrentIndex(0);
    }
  }, [total, currentIndex]);

  useEffect(() => {
    if (total <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % total);
    }, 8000);
    return () => clearInterval(interval);
  }, [total]);

  if (!featuredVideos || featuredVideos.length === 0) return null;

  const currentVideo = featuredVideos[currentIndex] || featuredVideos[0];
  const inWatchlist = videoIds.includes(currentVideo.id);
  const summary = reactionSummaries[currentVideo.id];

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % total);
  };

  const heroImage =
    currentVideo.backdropUrl || currentVideo.thumbnailUrl || '/velorix-backdrop-fallback.svg';
  const releaseYear =
    currentVideo.releaseYear || new Date(currentVideo.createdAt || Date.now()).getFullYear();
  const maturityRating = currentVideo.maturityRating || 'U/A 13+';
  const resolutionLabel =
    currentVideo.maxResolution || (currentVideo.status === 'READY' ? 'HLS ABR' : currentVideo.status || 'Stream');
  const audioList =
    Array.isArray(currentVideo.audioLanguages) && currentVideo.audioLanguages.length > 0
      ? currentVideo.audioLanguages.join(', ')
      : null;

  const spotlightTag = currentVideo.isFeatured
    ? 'Featured Spotlight'
    : currentVideo.contentType === 'SERIES'
    ? 'Series Premiere'
    : currentVideo.contentType === 'TRAILER'
    ? 'Official Preview'
    : 'Trending on Velorix';

  return (
    <div className="relative w-full min-h-[540px] sm:min-h-[640px] xl:min-h-[700px] overflow-hidden select-none bg-[#10030b] flex flex-col justify-end">
      {/* Background Cinematic Backdrop Image with Smooth Crossfade */}
      <div
        key={currentVideo.id}
        className="absolute inset-0 bg-cover bg-center sm:bg-top transition-all duration-1000 scale-100 animate-fadeIn"
        style={{
          backgroundImage: `url(${heroImage})`,
        }}
      />

      {/* Multi-Stop Cinematic Vignette Overlays (Velorix Obsidian Velvet) */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#10030b] via-[#10030b]/85 to-transparent w-full lg:w-3/4" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#10030b] via-[#10030b]/60 to-transparent" />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#10030b]/90 to-transparent" />

      {/* Main Content Area */}
      <div className="relative z-20 w-full px-6 sm:px-12 pb-14 pt-24 max-w-7xl flex flex-col justify-end space-y-5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#8B3DFF]/30 via-[#E11D48]/25 to-[#6B0F2E]/40 border border-purple-400/35 backdrop-blur-md shadow-lg shadow-purple-950/60">
            <Sparkles className="w-3.5 h-3.5 text-[#FDE7C8] animate-pulse" />
            <span className="text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-white via-[#EBD9FF] to-[#FDE7C8] bg-clip-text text-transparent">
              Velorix
            </span>
          </div>

          <span className="text-xs font-bold text-[#FDE7C8] flex items-center gap-1.5">
            {spotlightTag}
            {typeof currentVideo.views === 'number' && currentVideo.views > 0
              ? ` • ${currentVideo.views} views`
              : ''}
          </span>
        </div>

        {/* Title */}
        <h1 className="text-4xl sm:text-6xl xl:text-7xl font-display font-black tracking-tight text-white leading-tight drop-shadow-2xl max-w-3xl">
          {currentVideo.title}
        </h1>

        {/* Real Dynamic Metadata Line */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-rose-100/80 font-semibold">
          <span>{releaseYear}</span>
          <span>•</span>
          <span className="px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-950/40 text-[10px] text-rose-200 uppercase font-bold">
            {maturityRating}
          </span>
          {summary && summary.total > 0 && summary.matchPercent !== null && (
            <>
              <span>•</span>
              <span className="text-emerald-400 font-extrabold tracking-wide">
                {summary.matchPercent}% Match ({summary.total})
              </span>
            </>
          )}
          <span>•</span>
          <span className="px-1.5 py-0.5 rounded border border-purple-400/40 bg-purple-950/40 text-[10px] text-purple-200 uppercase font-bold">
            {resolutionLabel}
          </span>
          {currentVideo.durationLabel && (
            <>
              <span>•</span>
              <span className="text-[#FDE7C8]">{currentVideo.durationLabel}</span>
            </>
          )}
          {audioList && (
            <>
              <span>•</span>
              <span className="text-purple-200">{audioList}</span>
            </>
          )}
        </div>

        {/* Synopsis */}
        {currentVideo.description && (
          <p className="text-sm sm:text-base text-rose-100/75 max-w-2xl line-clamp-3 leading-relaxed drop-shadow-md">
            {currentVideo.description}
          </p>
        )}

        {/* Tags */}
        {currentVideo.tags && currentVideo.tags.length > 0 && (
          <div className="text-xs sm:text-sm text-purple-300/80 font-medium">
            {currentVideo.tags.join(' | ')}
          </div>
        )}

        {/* Action Buttons & Miniature Strip */}
        <div className="flex flex-wrap items-center justify-between gap-6 pt-2">
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => navigate(`/watch/${currentVideo.id}`)}
              className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-[#8B3DFF] via-[#C026D3] to-[#E11D48] hover:brightness-110 text-white font-extrabold text-sm sm:text-base flex items-center gap-2.5 shadow-xl shadow-purple-950/80 hover:scale-105 active:scale-95 transition-all duration-200 border border-white/20"
            >
              <Play className="w-5 h-5 fill-current ml-0.5" /> Watch Now
            </button>

            <button
              onClick={() => toggleWatchlist(viewerProfileId, currentVideo)}
              className={`p-3.5 rounded-2xl glass-panel border transition-all duration-200 ${
                inWatchlist
                  ? 'bg-[#E11D48]/30 border-[#FDE7C8]/60 text-[#FDE7C8] shadow-lg shadow-rose-950/50'
                  : 'hover:bg-purple-900/30 border-purple-500/20 text-white'
              }`}
              title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            >
              {inWatchlist ? <Check className="w-5 h-5 text-[#FDE7C8]" /> : <Plus className="w-5 h-5" />}
            </button>
          </div>

          {total > 1 && (
            <div className="hidden sm:flex items-center gap-2 bg-[#140410]/85 backdrop-blur-md p-1.5 rounded-2xl border border-purple-900/30 shadow-lg shadow-black/80">
              <button
                onClick={handlePrev}
                className="w-7 h-7 rounded-lg hover:bg-purple-950/40 flex items-center justify-center text-rose-200 hover:text-white transition"
                aria-label="Previous Featured Stream"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5">
                {featuredVideos.map((vid, idx) => (
                  <button
                    key={vid.id}
                    onClick={() => setCurrentIndex(idx)}
                    className={`relative w-16 h-10 rounded-lg overflow-hidden border-2 transition-all duration-300 ${
                      idx === currentIndex
                        ? 'border-purple-400 scale-105 shadow-md shadow-purple-900/80 ring-2 ring-rose-500/50'
                        : 'border-transparent opacity-60 hover:opacity-90'
                    }`}
                  >
                    <img
                      src={vid.backdropUrl || vid.thumbnailUrl || '/velorix-backdrop-fallback.svg'}
                      alt={vid.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>

              <button
                onClick={handleNext}
                className="w-7 h-7 rounded-lg hover:bg-purple-950/40 flex items-center justify-center text-rose-200 hover:text-white transition"
                aria-label="Next Featured Stream"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
