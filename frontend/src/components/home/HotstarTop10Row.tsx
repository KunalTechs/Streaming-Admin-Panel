import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Video } from '../../types/video.types';
import { VideoReactionSummary } from '../../types/engagement.types';
import { HotstarMovieCard } from './HotstarMovieCard';

interface HotstarTop10RowProps {
  title: string;
  videos: Video[];
  reactionSummaries?: Record<string, VideoReactionSummary>;
}

export const HotstarTop10Row: React.FC<HotstarTop10RowProps> = ({
  title,
  videos,
  reactionSummaries,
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
    <div className="relative group/row space-y-3 py-2">
      {/* Row Header */}
      <div className="flex items-center justify-between px-6 sm:px-10">
        <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white tracking-tight flex items-center gap-2">
          {title}
        </h2>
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

        {/* Top 10 Cards List */}
        <div
          ref={scrollRef}
          className="flex items-end gap-5 sm:gap-6 overflow-x-auto px-6 sm:px-10 py-4 scrollbar-none scroll-smooth"
        >
          {videos.slice(0, 10).map((video, index) => {
            const rank = index + 1;
            return (
              <div
                key={video.id}
                className="group/top10 relative flex items-end shrink-0 pl-2 hover:z-30 focus-within:z-30"
              >
                {/* Huge Stylized Rank Number Aligned to Card Baseline */}
                <div className="relative -mr-5 sm:-mr-7 z-10 select-none pointer-events-none pb-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/top10:-translate-x-1 group-hover/top10:scale-105">
                  <span
                    className="block text-[96px] sm:text-[132px] font-black leading-[0.82] tracking-tighter"
                    style={{
                      fontFamily: 'Sora, Outfit, sans-serif',
                      WebkitTextStroke: '2.5px #c084fc',
                      color: '#10030b',
                      textShadow: '0 8px 28px rgba(225, 29, 72, 0.5)',
                    }}
                  >
                    {rank}
                  </span>
                </div>

                {/* Movie Card */}
                <div className="relative z-20">
                  <HotstarMovieCard
                    video={video}
                    badge="TOP 10"
                    reactionSummary={reactionSummaries?.[video.id]}
                  />
                </div>
              </div>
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
