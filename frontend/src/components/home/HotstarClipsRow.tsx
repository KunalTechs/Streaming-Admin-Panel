import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface ClipItem {
  id: string;
  title: string;
  duration: string;
  thumbnailUrl: string;
  videoId: string;
}

interface HotstarClipsRowProps {
  title: string;
  clips: ClipItem[];
}

export const HotstarClipsRow: React.FC<HotstarClipsRowProps> = ({ title, clips }) => {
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

  if (!clips || clips.length === 0) return null;

  return (
    <div className="relative group/row space-y-3 py-2">
      <div className="flex items-center justify-between px-6 sm:px-10">
        <h2 className="text-xl sm:text-2xl font-display font-extrabold text-white tracking-tight">
          {title}
        </h2>
      </div>

      <div className="relative">
        <button
          onClick={() => scroll('left')}
          className="absolute left-0 top-0 bottom-0 z-30 w-14 bg-gradient-to-r from-[#10030b] via-[#10030b]/85 to-transparent flex items-center justify-center text-rose-200 hover:text-white opacity-0 group-hover/row:opacity-100 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-110"
          aria-label="Scroll Left"
        >
          <ChevronLeft className="w-8 h-8 drop-shadow-[0_0_12px_rgba(139,61,255,0.6)]" />
        </button>

        <div
          ref={scrollRef}
          className="flex items-start gap-4 sm:gap-5 overflow-x-auto px-6 sm:px-10 py-3 scrollbar-none scroll-smooth"
        >
          {clips.map((clip) => (
            <Link
              key={clip.id}
              to={`/watch/${clip.videoId}`}
              className="group/clip block shrink-0 w-[240px] sm:w-[280px] space-y-2 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1"
            >
              <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#170615] border border-purple-500/15 group-hover/clip:border-purple-400/45 shadow-md group-hover/clip:shadow-[0_16px_36px_rgba(139,61,255,0.22)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                <img
                  src={clip.thumbnailUrl || '/velorix-backdrop-fallback.svg'}
                  alt={clip.title}
                  className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/clip:scale-105"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-black/30 group-hover/clip:bg-black/10 transition-colors" />

                {/* Play Icon and Duration Pill */}
                <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#10030b]/85 backdrop-blur-md text-rose-100 border border-purple-400/30 text-[11px] font-bold shadow-md">
                  <Play className="w-3 h-3 fill-current text-[#FDE7C8]" />
                  <span>{clip.duration}</span>
                </div>
              </div>

              <h4 className="text-xs sm:text-sm font-semibold text-rose-100/90 group-hover/clip:text-purple-300 transition-colors line-clamp-2 leading-snug">
                {clip.title}
              </h4>
            </Link>
          ))}
        </div>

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
