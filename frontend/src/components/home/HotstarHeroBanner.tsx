import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Plus, Check, Volume2, VolumeX, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { Video } from '../../types/video.types';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

interface HotstarHeroBannerProps {
  featuredVideos: Video[];
}

export const HotstarHeroBanner: React.FC<HotstarHeroBannerProps> = ({ featuredVideos }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const navigate = useNavigate();
  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { videoIds, toggleWatchlist, fetchWatchlist } = useWatchlistStore();

  useEffect(() => {
    fetchWatchlist(viewerProfileId);
  }, [viewerProfileId, fetchWatchlist]);

  const total = featuredVideos.length;

  // Auto-advance banner every 8 seconds if not interacted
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

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % total);
  };

  const defaultHeroBg =
    'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=2000&q=80';

  const heroImage = currentVideo.thumbnailUrl || defaultHeroBg;

  return (
    <div className="relative w-full min-h-[580px] sm:min-h-[660px] xl:min-h-[720px] overflow-hidden select-none bg-slate-950 flex flex-col justify-end">
      {/* Background Cinematic Backdrop Image with Smooth Crossfade */}
      <div
        key={currentVideo.id}
        className="absolute inset-0 bg-cover bg-center sm:bg-top transition-all duration-1000 scale-100 animate-fadeIn"
        style={{
          backgroundImage: `url(${heroImage})`,
        }}
      />

      {/* Multi-Stop Cinematic Vignette Overlays (Velorix Obsidian Velvet) */}
      {/* 1. Left Heavy Gradient for Text Legibility */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#10030b] via-[#10030b]/85 to-transparent w-full lg:w-3/4" />
      {/* 2. Bottom Deep Gradient connecting to content rows */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#10030b] via-[#10030b]/60 to-transparent" />
      {/* 3. Top subtle shadow */}
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#10030b]/90 to-transparent" />

      {/* Main Content Area */}
      <div className="relative z-20 w-full px-6 sm:px-12 pb-14 pt-24 max-w-7xl flex flex-col justify-end space-y-5">
        {/* Special Tag / Category Banner */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#8B3DFF]/30 via-[#E11D48]/25 to-[#6B0F2E]/40 border border-purple-400/35 backdrop-blur-md shadow-lg shadow-purple-950/60">
            <Sparkles className="w-3.5 h-3.5 text-[#FDE7C8] animate-pulse" />
            <span className="text-[11px] font-black tracking-widest uppercase bg-gradient-to-r from-white via-[#EBD9FF] to-[#FDE7C8] bg-clip-text text-transparent">
              Velorix Specials
            </span>
          </div>

          <span className="text-xs font-bold text-[#FDE7C8] flex items-center gap-1.5">
            #1 in Trending Today • Blockbuster
          </span>
        </div>

        {/* Big Stylized Movie Title */}
        <h1 className="text-4xl sm:text-6xl xl:text-7xl font-display font-black tracking-tight text-white leading-tight drop-shadow-2xl max-w-3xl">
          {currentVideo.title}
        </h1>

        {/* Metadata Line: Year • Rating • Quality • Languages (Netflix & Prime Hybrid) */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-rose-100/80 font-semibold">
          <span>{new Date(currentVideo.createdAt || Date.now()).getFullYear()}</span>
          <span>•</span>
          <span className="px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-950/40 text-[10px] text-rose-200 uppercase font-bold">
            U/A 16+
          </span>
          <span>•</span>
          <span className="text-emerald-400 font-extrabold tracking-wide">98% Match</span>
          <span>•</span>
          <span className="text-purple-300 font-bold">HLS Multi-Bitrate</span>
          <span>•</span>
          <span className="px-1.5 py-0.5 rounded border border-purple-400/40 bg-purple-950/40 text-[10px] text-purple-200 uppercase font-bold">
            4K Ultra HD
          </span>
          <span>•</span>
          <span>English, Hindi & 6 Languages</span>
        </div>

        {/* Synopsis / Description */}
        <p className="text-sm sm:text-base text-rose-100/70 max-w-2xl line-clamp-3 leading-relaxed drop-shadow-md">
          {currentVideo.description ||
            'Experience this pulse-pounding streaming release in ultra-crisp adaptive bitrate HLS with spatial audio on Velorix.'}
        </p>

        {/* Pipe-separated Genres */}
        <div className="text-xs sm:text-sm text-purple-300/70 font-medium">
          {currentVideo.tags && currentVideo.tags.length > 0 ? (
            currentVideo.tags.join(' | ')
          ) : (
            <>Action | Thriller | Adventure | Mystery</>
          )}
        </div>

        {/* Action Buttons & Bottom Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-6 pt-2">
          {/* Main Action CTAs */}
          <div className="flex items-center gap-3.5">
            <button
              onClick={() => navigate(`/watch/${currentVideo.id}`)}
              className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-purple-700 via-rose-700 to-maroon-800 hover:from-purple-600 hover:via-rose-600 hover:to-rose-700 text-white font-extrabold text-sm sm:text-base flex items-center gap-2.5 shadow-xl shadow-purple-950/80 hover:shadow-rose-950/90 hover:scale-105 active:scale-95 transition-all duration-200 border border-purple-400/30"
            >
              <Play className="w-5 h-5 fill-current ml-0.5" /> Watch Now
            </button>

            <button
              onClick={() => toggleWatchlist(viewerProfileId, currentVideo)}
              className={`p-3.5 rounded-2xl glass-panel border transition-all duration-200 ${
                inWatchlist
                  ? 'bg-rose-900/40 border-rose-400 text-rose-200 shadow-lg shadow-rose-950/50'
                  : 'hover:bg-purple-900/30 border-purple-500/20 text-white'
              }`}
              title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            >
              {inWatchlist ? <Check className="w-5 h-5 text-rose-400" /> : <Plus className="w-5 h-5" />}
            </button>
          </div>

          {/* Right Controls: Audio Toggle & Miniature Carousel Strip */}
          <div className="flex items-center gap-4">
            {/* Audio Mute/Unmute */}
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="w-10 h-10 rounded-full glass-panel border border-purple-500/20 flex items-center justify-center text-rose-100 hover:text-white hover:bg-purple-900/30 transition shadow-md"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {/* Hotstar Miniature Thumbnail Preview Strip */}
            {total > 1 && (
              <div className="hidden sm:flex items-center gap-2 bg-[#120618]/80 backdrop-blur-md p-1.5 rounded-2xl border border-purple-900/30 shadow-lg shadow-black/80">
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
                        src={
                          vid.thumbnailUrl ||
                          'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=200&q=80'
                        }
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
    </div>
  );
};
