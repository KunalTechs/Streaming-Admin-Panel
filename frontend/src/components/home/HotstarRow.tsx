import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Video } from '../../types/video.types';
import { VideoReactionSummary } from '../../types/engagement.types';
import { HotstarMovieCard } from './HotstarMovieCard';

interface HotstarRowProps {
  title: string;
  videos: Video[];
  landscape?: boolean;
  badge?: string;
  subtitle?: string;
  reactionSummaries?: Record<string, VideoReactionSummary>;
  progressMap?: Record<string, { progressPercent: number; progressLabel: string }>;
}

export const HotstarRow: React.FC<HotstarRowProps> = ({
  title,
  videos,
  landscape = false,
  badge,
  subtitle,
  reactionSummaries,
  progressMap,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const { scrollLeft, clientWidth } = scrollRef.current;
      const scrollAmount = clientWidth * 0.75;
      scrollRef.current.scrollTo({
        left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  if (!videos || videos.length === 0) return null;

  return (
    <div className="relative group/row space-y-2 py-2">
      {/* Row Header */}
      <div className="flex items-end justify-between px-6 sm:px-10">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-rose-200/60 mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>

      {/* Scrollable Container with Floating Arrow Buttons */}
      <div className="relative">
        {/* Left Scroll Button */}
        <button
          onClick={() => scroll('left')}
          className="absolute left-0 top-0 bottom-0 z-30 w-14 bg-gradient-to-r from-[#10030b] via-[#10030b]/85 to-transparent flex items-center justify-center text-rose-200 hover:text-white opacity-0 group-hover/row:opacity-100 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110"
          aria-label="Scroll Left"
        >
          <ChevronLeft className="w-8 h-8 drop-shadow-[0_0_12px_rgba(139,61,255,0.6)]" />
        </button>

        {/* Cards Carousel */}
        <div
          ref={scrollRef}
          className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto px-6 sm:px-10 py-4 scrollbar-none scroll-smooth"
        >
          {videos.map((video) => {
            const prog = progressMap?.[video.id];
            return (
              <HotstarMovieCard
                key={video.id}
                video={video}
                landscape={landscape}
                badge={badge}
                progressPercent={prog?.progressPercent}
                progressLabel={prog?.progressLabel}
                reactionSummary={reactionSummaries?.[video.id]}
              />
            );
          })}
        </div>

        {/* Right Scroll Button */}
        <button
          onClick={() => scroll('right')}
          className="absolute right-0 top-0 bottom-0 z-30 w-14 bg-gradient-to-l from-[#10030b] via-[#10030b]/85 to-transparent flex items-center justify-center text-rose-200 hover:text-white opacity-0 group-hover/row:opacity-100 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110"
          aria-label="Scroll Right"
        >
          <ChevronRight className="w-8 h-8 drop-shadow-[0_0_12px_rgba(139,61,255,0.6)]" />
        </button>
      </div>
    </div>
  );
};
