import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Plus, Check, Bookmark } from 'lucide-react';
import { Video } from '../../types/video.types';
import { VideoReactionSummary } from '../../types/engagement.types';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

interface HotstarMovieCardProps {
  video: Video;
  rank?: number;
  badge?: string;
  landscape?: boolean;
  progressPercent?: number;
  progressLabel?: string;
  reactionSummary?: VideoReactionSummary;
}

interface PopupCoords {
  left: number;
  top: number;
  width: number;
  origin: string;
}

export const HotstarMovieCard: React.FC<HotstarMovieCardProps> = ({
  video,
  badge,
  landscape = false,
  progressPercent,
  progressLabel,
  reactionSummary,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const [isMounted, setIsMounted] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [popupCoords, setPopupCoords] = useState<PopupCoords | null>(null);

  const navigate = useNavigate();
  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { videoIds, toggleWatchlist } = useWatchlistStore();
  const inWatchlist = videoIds.includes(video.id);

  const clearAllTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
  }, []);

  const computePopupCoords = useCallback((): PopupCoords | null => {
    if (!cardRef.current) return null;
    const rect = cardRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const popupWidth = landscape ? Math.min(340, vw - 32) : Math.min(308, vw - 32);
    const minLeft = vw >= 640 ? 92 : 16; // Keep clear of the 72px desktop left rail
    const maxLeft = Math.max(minLeft, vw - popupWidth - 20);
    const desiredLeft = rect.left + rect.width / 2 - popupWidth / 2;
    const left = Math.max(minLeft, Math.min(desiredLeft, maxLeft));

    let originX = 'center';
    if (desiredLeft < minLeft + 4) originX = 'left';
    else if (desiredLeft > maxLeft - 4) originX = 'right';

    const approxHeight = 320;
    const desiredTop = rect.top + rect.height / 2 - approxHeight / 2;
    const top = Math.max(16, Math.min(desiredTop, vh - approxHeight - 16));

    return {
      left,
      top,
      width: popupWidth,
      origin: `${originX} center`,
    };
  }, [landscape]);

  const handleMouseEnter = useCallback(() => {
    clearAllTimers();

    if (isMounted) {
      setIsVisible(true);
      return;
    }

    // Brief hover-intent delay avoids flashing popups when sweeping across cards
    openTimerRef.current = window.setTimeout(() => {
      const coords = computePopupCoords();
      if (!coords) return;

      setPopupCoords(coords);
      setIsMounted(true);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    }, 145);
  }, [clearAllTimers, computePopupCoords, isMounted]);

  const scheduleClose = useCallback(
    (delay = 75) => {
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }

      closeTimerRef.current = window.setTimeout(() => {
        setIsVisible(false);
        unmountTimerRef.current = window.setTimeout(() => {
          setIsMounted(false);
          setPopupCoords(null);
        }, 200);
      }, delay);
    },
    []
  );

  // Dismiss smoothly if the user scrolls a row or page while previewing
  useEffect(() => {
    if (!isMounted) return;

    const handleScrollOrResize = () => {
      scheduleClose(0);
    };

    window.addEventListener('scroll', handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, { capture: true });
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isMounted, scheduleClose]);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  const handleWatchlistClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await toggleWatchlist(viewerProfileId, video);
  };

  const defaultThumbnail = landscape
    ? '/velorix-backdrop-fallback.svg'
    : '/velorix-poster-fallback.svg';

  const posterImg = video.thumbnailUrl || defaultThumbnail;
  const hoverBannerImg = video.backdropUrl || video.thumbnailUrl || '/velorix-backdrop-fallback.svg';
  const displayYear = video.releaseYear || (video.createdAt ? new Date(video.createdAt).getFullYear() : null);
  const displayRating = video.maturityRating || 'U/A 13+';
  const displayResolution = video.maxResolution || (video.status === 'READY' ? 'HLS ABR' : video.status || 'Processing');
  const matchPercent = reactionSummary && reactionSummary.total > 0 ? reactionSummary.matchPercent : null;

  return (
    <div
      ref={cardRef}
      className={`relative shrink-0 ${
        landscape ? 'w-[260px] sm:w-[300px]' : 'w-[160px] sm:w-[190px] md:w-[210px]'
      }`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => scheduleClose(75)}
    >
      {/* Main Base Card */}
      <Link
        to={`/watch/${video.id}`}
        className="block group/card relative rounded-2xl overflow-hidden bg-[#170615] border border-purple-500/15 shadow-lg shadow-black/50 hover:shadow-[0_18px_40px_rgba(139,61,255,0.22)] hover:border-purple-400/45 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 will-change-transform"
      >
        <div className={`relative w-full ${landscape ? 'aspect-video' : 'aspect-[2/3]'}`}>
          <img
            src={posterImg}
            alt={video.title}
            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/card:scale-105 will-change-transform"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#10030b]/95 via-[#10030b]/25 to-transparent opacity-80 group-hover/card:opacity-55 transition-opacity duration-300" />

          {/* Badges: e.g. TOP 10 or FREE FOR YOU */}
          {badge && (
            <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#8B3DFF] via-[#C026D3] to-[#E11D48] text-white font-extrabold text-[10px] tracking-wider uppercase shadow-lg shadow-black/60 border border-white/15">
              {badge}
            </div>
          )}

          {/* Saved in Watchlist Indicator */}
          {inWatchlist && (
            <div
              className="absolute top-2.5 left-2.5 w-6 h-6 rounded-lg bg-[#140410]/90 backdrop-blur-md border border-[#FDE7C8]/40 flex items-center justify-center shadow-md"
              title="In Watchlist"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#FDE7C8] fill-current" />
            </div>
          )}

          {/* Bottom Title Bar for Base View */}
          <div className="absolute bottom-0 inset-x-0 p-3 bg-gradient-to-t from-[#10030b] via-[#10030b]/85 to-transparent space-y-1">
            <h3 className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-md">
              {video.title}
            </h3>
            {progressLabel ? (
              <p className="text-[10px] font-semibold text-[#FDE7C8] truncate">{progressLabel}</p>
            ) : video.tags && video.tags.length > 0 ? (
              <p className="text-[10px] text-rose-100/60 truncate">
                {video.tags.slice(0, 2).join(' • ')}
              </p>
            ) : displayYear ? (
              <p className="text-[10px] text-rose-100/50 truncate">{displayYear} • {displayRating}</p>
            ) : null}

            {typeof progressPercent === 'number' && progressPercent > 0 && (
              <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden mt-1">
                <div
                  className="h-full bg-gradient-to-r from-[#8B3DFF] via-[#E11D48] to-[#FDE7C8]"
                  style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </Link>

      {/* Portaled Interactive Preview Card (Escapes Row Clipping & Sibling Z-Index Traps) */}
      {isMounted &&
        popupCoords &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${popupCoords.left}px`,
              top: `${popupCoords.top}px`,
              width: `${popupCoords.width}px`,
              zIndex: 80,
            }}
            className={isVisible ? 'pointer-events-auto' : 'pointer-events-none'}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={() => scheduleClose(75)}
          >
            <div
              style={{
                transformOrigin: popupCoords.origin,
                transform: isVisible
                  ? 'scale(1) translate3d(0, 0, 0)'
                  : 'scale(0.92) translate3d(0, 10px, 0)',
                opacity: isVisible ? 1 : 0,
                transition:
                  'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="rounded-2xl overflow-hidden bg-[#170515]/95 backdrop-blur-2xl border border-purple-400/35 shadow-[0_24px_64px_rgba(0,0,0,0.92)] ring-1 ring-[#E11D48]/25 will-change-transform"
            >
              {/* Top Specular Velorix Rim */}
              <div className="h-[2px] w-full bg-gradient-to-r from-[#8B3DFF] via-[#E11D48] to-[#FDE7C8]" />

              {/* Top Preview Banner */}
              <div className="relative aspect-video w-full bg-[#10030b] overflow-hidden">
                <img
                  src={hoverBannerImg}
                  alt={video.title}
                  style={{
                    transform: isVisible ? 'scale(1.04)' : 'scale(1)',
                    transition: 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#170515] via-[#10030b]/30 to-transparent" />

                {badge && (
                  <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white font-extrabold text-[10px] tracking-wider uppercase shadow-md border border-white/15">
                    {badge}
                  </div>
                )}

                {/* Quick Action Overlay */}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                  <button
                    onClick={() => navigate(`/watch/${video.id}`)}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] hover:brightness-110 text-white font-extrabold text-xs shadow-lg shadow-black/70 transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] border border-white/20"
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" /> {progressLabel ? 'Resume' : 'Watch Now'}
                  </button>

                  <button
                    onClick={handleWatchlistClick}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all duration-200 hover:scale-105 active:scale-95 ${
                      inWatchlist
                        ? 'bg-[#E11D48]/30 border-[#FDE7C8]/60 text-[#FDE7C8] shadow-lg shadow-black/50'
                        : 'bg-[#10030b]/75 hover:bg-[#8B3DFF]/30 border-white/15 text-rose-100'
                    }`}
                    title={inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                  >
                    {inWatchlist ? <Check className="w-4 h-4 text-[#FDE7C8]" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Bottom Card Content */}
              <div className="p-4 space-y-2">
                <h4 className="text-sm font-display font-extrabold text-white leading-snug truncate">
                  {video.title}
                </h4>

                {/* Dynamic Metadata Badges */}
                <div className="flex items-center flex-wrap gap-2 text-[11px] text-rose-100/75 font-medium">
                  {matchPercent !== null ? (
                    <span className="text-emerald-400 font-extrabold">{matchPercent}% Match</span>
                  ) : (
                    <span className="text-purple-300 font-bold">
                      {video.views && video.views > 0 ? `${video.views} views` : 'New Release'}
                    </span>
                  )}
                  <span className="text-white/30">•</span>
                  <span className="px-1.5 py-0.5 rounded border border-rose-400/30 bg-rose-950/40 text-[10px] text-rose-200 font-bold">
                    {displayRating}
                  </span>
                  {displayYear && (
                    <>
                      <span className="text-white/30">•</span>
                      <span>{displayYear}</span>
                    </>
                  )}
                  <span className="text-white/30">•</span>
                  <span className="px-1.5 py-0.5 rounded border border-[#FDE7C8]/30 bg-[#FDE7C8]/10 text-[10px] text-[#FDE7C8] font-bold">
                    {displayResolution}
                  </span>
                </div>

                {/* Synopsis */}
                {video.description ? (
                  <p className="text-xs text-rose-100/65 line-clamp-2 leading-relaxed">
                    {video.description}
                  </p>
                ) : null}

                {/* Tags / Genres */}
                {video.tags && video.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {video.tags.slice(0, 3).map((tag, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] font-medium text-rose-100/80 bg-white/[0.05] border border-purple-400/20 px-2 py-0.5 rounded-md"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
