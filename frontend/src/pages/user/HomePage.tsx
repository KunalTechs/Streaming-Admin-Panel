import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import {
  Film,
  Tv,
  Clapperboard,
  LayoutGrid,
  Play,
  Layers,
  ArrowRight,
  Bookmark,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { engagementService } from '../../services/engagement.service';
import { KIDS_ALLOWED_RATINGS, PublicEditorialCollection, Series, Video } from '../../types/video.types';
import { Category } from '../../types/category.types';
import { ContinueWatchingItem, VideoReactionSummary } from '../../types/engagement.types';
import { HotstarHeroBanner } from '../../components/home/HotstarHeroBanner';
import { HotstarTop10Row } from '../../components/home/HotstarTop10Row';
import { HotstarRow } from '../../components/home/HotstarRow';
import { HotstarClipsRow, ClipItem } from '../../components/home/HotstarClipsRow';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

const formatTimeMMSS = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const sortByViewsDesc = (items: Video[]): Video[] =>
  [...items].sort((a, b) => {
    const viewDiff = (b.views || 0) - (a.views || 0);
    if (viewDiff !== 0) return viewDiff;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

const isActiveHeroFeature = (item: { isFeatured?: boolean; heroExpireAt?: string | null }): boolean => {
  if (!item.isFeatured) return false;
  if (!item.heroExpireAt) return true;
  const exp = new Date(item.heroExpireAt).getTime();
  return Number.isNaN(exp) || exp > Date.now();
};

const prioritizeFeatured = (items: Video[]): Video[] => [
  ...items.filter(isActiveHeroFeature),
  ...items.filter((i) => !isActiveHeroFeature(i)),
];

export const HomePage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [continueWatching, setContinueWatching] = useState<ContinueWatchingItem[]>([]);
  const [reactionSummaries, setReactionSummaries] = useState<Record<string, VideoReactionSummary>>({});
  const [recommendedVideos, setRecommendedVideos] = useState<Video[]>([]);
  const [recommendationMeta, setRecommendationMeta] = useState<{
    mode: 'personalized' | 'cold_start';
    topInterests: string[];
  }>({ mode: 'cold_start', topInterests: [] });
  const [merchHeroSlides, setMerchHeroSlides] = useState<Video[]>([]);
  const [editorialCollections, setEditorialCollections] = useState<PublicEditorialCollection[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { items: watchlistItems, fetchWatchlist, removeFromWatchlist, loading: watchlistLoading } =
    useWatchlistStore();

  const location = useLocation();
  const [searchParams] = useSearchParams();

  const filterParam = searchParams.get('filter');
  const pathSegment = location.pathname.replace(/^\//, '');
  const activeTab =
    filterParam ||
    (['tv', 'movies', 'trailers', 'categories', 'watchlist'].includes(pathSegment)
      ? pathSegment
      : 'home');

  useEffect(() => {
    let cancelled = false;
    fetchWatchlist(viewerProfileId);
    engagementService
      .getContinueWatching(viewerProfileId)
      .then((res) => {
        if (!cancelled && res?.success) setContinueWatching(res.items || []);
      })
      .catch(() => {});
    engagementService
      .getRecommendedFeed(viewerProfileId, 15)
      .then((res) => {
        if (!cancelled && res?.success) {
          setRecommendedVideos(res.items || []);
          setRecommendationMeta({
            mode: res.mode,
            topInterests: res.topInterests || [],
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [viewerProfileId, fetchWatchlist]);

  useEffect(() => {
    const fetchCatalog = async () => {
      try {
        setLoading(true);
        const [vRes, cRes, sRes, rRes, mRes] = await Promise.all([
          videoService.getVideos(1, 100, '', '', { publishedOnly: true }),
          categoryService.getCategories(),
          videoService.getSeriesList({ publishedOnly: true }).catch(() => ({ series: [] })),
          engagementService.getReactionSummaries().catch(() => ({ success: false, summaries: {} })),
          videoService
            .getHomeMerchandising()
            .catch(() => ({ success: false, heroSlides: [], collections: [] })),
        ]);

        setVideos(vRes.videos || []);
        setCategories(cRes.categories || []);
        setSeriesList(sRes.series || []);
        if (rRes?.summaries) {
          setReactionSummaries(rRes.summaries);
        }
        if (mRes?.success) {
          setMerchHeroSlides(mRes.heroSlides || []);
          setEditorialCollections(mRes.collections || []);
        }
      } catch (err) {
        console.error('Failed to load streaming catalog', err);
      } finally {
        setLoading(false);
      }
    };

    fetchCatalog();
  }, []);

  const isKidsProfile = Boolean(activeProfile?.isKids);

  const isAllowedForProfile = (item: { maturityRating?: string }): boolean => {
    if (!isKidsProfile) return true;
    return KIDS_ALLOWED_RATINGS.has(item.maturityRating || 'U/A 13+');
  };

  const isVideoTrailer = (v: Video): boolean => {
    if (v.contentType === 'TRAILER') return true;
    if (v.contentType) return false;
    return Boolean(v.tags?.some((t) => ['trailer', 'teaser', 'clip'].includes(t.toLowerCase())));
  };

  const isVideoSeries = (v: Video): boolean => {
    if (v.contentType === 'SERIES' || Boolean(v.seriesId)) return true;
    if (v.contentType) return false;
    return Boolean(
      v.tags?.some((t) => ['series', 'tv', 'show', 'episode', 'web series'].includes(t.toLowerCase()))
    );
  };

  const isVideoMovie = (v: Video): boolean => !isVideoTrailer(v) && !isVideoSeries(v);

  // Enforce Kids profile maturity gate on all catalog videos
  const visibleVideos = useMemo(
    () => videos.filter(isAllowedForProfile),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [videos, isKidsProfile]
  );

  const filteredRecommendedVideos = useMemo(
    () => recommendedVideos.filter(isAllowedForProfile),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recommendedVideos, isKidsProfile]
  );

  // Convert grouped Web Series containers into flagship Series Cards pointing to Episode 1
  const seriesCards: Video[] = useMemo(() => {
    return seriesList
      .filter((s) => (s.episodes?.length || 0) > 0 && isAllowedForProfile(s))
      .map((s) => {
        const episodes = (s.episodes || []).filter(isAllowedForProfile);
        const leadEpisode = episodes.find((e) => e.status === 'READY') || episodes[0];
        if (!leadEpisode) return null;

        const epCount = episodes.length;
        const seasonsCount = new Set(episodes.map((e) => e.seasonNumber || 1)).size;
        const baseTags = Array.isArray(s.tags) && s.tags.length > 0 ? s.tags : ['Web Series'];

        return {
          id: leadEpisode.id,
          title: s.title,
          description: s.description || leadEpisode.description,
          filename: leadEpisode.filename,
          url: leadEpisode.hlsUrl || leadEpisode.url,
          hlsUrl: leadEpisode.hlsUrl,
          thumbnailUrl: s.thumbnailUrl || leadEpisode.thumbnailUrl,
          backdropUrl: s.backdropUrl || leadEpisode.backdropUrl,
          releaseYear: s.releaseYear || leadEpisode.releaseYear,
          maturityRating: s.maturityRating || leadEpisode.maturityRating,
          maxResolution: leadEpisode.maxResolution,
          audioLanguages: leadEpisode.audioLanguages,
          subtitleLanguages: leadEpisode.subtitleLanguages,
          durationLabel: `${seasonsCount} Season${seasonsCount > 1 ? 's' : ''} • ${epCount} Ep`,
          categoryId: s.categoryId || leadEpisode.categoryId,
          contentType: 'SERIES' as const,
          isFeatured: Boolean(s.isFeatured || leadEpisode.isFeatured),
          heroExpireAt: s.heroExpireAt || leadEpisode.heroExpireAt || null,
          seriesId: s.id,
          tags: baseTags,
          status: leadEpisode.status,
          views: episodes.reduce((acc, ep) => acc + (ep.views || 0), 0),
          createdAt: s.createdAt,
        } as Video;
      })
      .filter((card): card is Video => card !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesList, isKidsProfile]);

  const dbMovies = useMemo(() => visibleVideos.filter(isVideoMovie), [visibleVideos]);
  const standaloneSeriesVideos = useMemo(
    () => visibleVideos.filter((v) => isVideoSeries(v) && !v.seriesId),
    [visibleVideos]
  );
  const allSeriesItems = useMemo(
    () => [...seriesCards, ...standaloneSeriesVideos],
    [seriesCards, standaloneSeriesVideos]
  );
  const dbTrailers = useMemo(() => visibleVideos.filter(isVideoTrailer), [visibleVideos]);

  const trailerClips: ClipItem[] = useMemo(
    () =>
      dbTrailers.map((v) => ({
        id: `trailer-${v.id}`,
        title: v.title,
        duration: v.durationLabel || 'Trailer',
        thumbnailUrl: v.backdropUrl || v.thumbnailUrl || '/velorix-backdrop-fallback.svg',
        videoId: v.id,
      })),
    [dbTrailers]
  );

  // Real Top 10 Rankings (sorted strictly by views DESC, then newest)
  const allPlayableCatalog = useMemo(() => [...dbMovies, ...allSeriesItems], [dbMovies, allSeriesItems]);
  const top10Home = useMemo(() => sortByViewsDesc(allPlayableCatalog).slice(0, 10), [allPlayableCatalog]);
  const top10Movies = useMemo(() => sortByViewsDesc(dbMovies).slice(0, 10), [dbMovies]);
  const top10Series = useMemo(() => sortByViewsDesc(allSeriesItems).slice(0, 10), [allSeriesItems]);

  // Hero Billboards (featured first, real data only)
  const heroMovies = useMemo(() => prioritizeFeatured(dbMovies).slice(0, 5), [dbMovies]);
  const heroTv = useMemo(() => prioritizeFeatured(allSeriesItems).slice(0, 5), [allSeriesItems]);
  const heroGeneral = useMemo(() => {
    const curated = merchHeroSlides.filter(isAllowedForProfile);
    if (curated.length > 0) return curated;
    return prioritizeFeatured([...allPlayableCatalog, ...dbTrailers]).slice(0, 5);
  }, [merchHeroSlides, allPlayableCatalog, dbTrailers, isKidsProfile]);

  // Continue Watching resolved against visible catalog
  const { continueWatchingVideos, progressMap } = useMemo(() => {
    const videoById = new Map(visibleVideos.map((v) => [v.id, v]));
    const resolved: Video[] = [];
    const pMap: Record<string, { progressPercent: number; progressLabel: string }> = {};

    for (const entry of continueWatching) {
      const vid = videoById.get(entry.videoId);
      if (!vid) continue;
      resolved.push(vid);
      const durationSecs = entry.durationSeconds || vid.durationSeconds || 0;
      const pct =
        durationSecs > 0
          ? Math.min(99, Math.max(4, Math.round((entry.progressSeconds / durationSecs) * 100)))
          : entry.progressPercent || 15;
      pMap[vid.id] = {
        progressPercent: pct,
        progressLabel: `Resume at ${formatTimeMMSS(entry.progressSeconds)}`,
      };
    }

    return { continueWatchingVideos: resolved, progressMap: pMap };
  }, [continueWatching, visibleVideos]);

  const filterByCategory = (cat: Category, pool: Video[]) =>
    pool.filter(
      (v) =>
        v.categoryId === cat.id ||
        v.tags?.some(
          (t) =>
            t.toLowerCase() === cat.name.toLowerCase() || t.toLowerCase() === cat.slug.toLowerCase()
        )
    );

  const renderSectionEmptyState = (
    icon: React.ReactNode,
    heading: string,
    body: string,
    showHomeAction = true
  ) => (
    <div className="px-6 sm:px-10 py-10">
      <div className="rounded-3xl p-12 text-center bg-[#170515]/80 border border-purple-500/20 max-w-2xl mx-auto space-y-4 shadow-xl">
        <div className="w-14 h-14 rounded-2xl bg-[#8B3DFF]/15 border border-purple-400/30 flex items-center justify-center mx-auto text-purple-300">
          {icon}
        </div>
        <h3 className="text-xl font-display font-bold text-white">{heading}</h3>
        <p className="text-xs sm:text-sm text-rose-100/65 max-w-md mx-auto leading-relaxed">
          {body}
        </p>
        {showHomeAction && (
          <Link
            to="/?filter=home"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white font-bold text-xs shadow-lg hover:scale-105 transition"
          >
            Back to Home <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );

  // -------------------------------------------------------------
  // VIEW: CATEGORIES (Real Categories)
  // -------------------------------------------------------------
  if (activeTab === 'categories') {
    const categoryPool = [...visibleVideos, ...seriesCards];
    return (
      <div className="space-y-8 pb-24 overflow-x-hidden pt-8">
        <div className="px-6 sm:px-12 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/20 pb-6">
            <div>
              <div className="flex items-center gap-2 text-purple-400 font-extrabold text-xs uppercase tracking-widest mb-1.5">
                <LayoutGrid className="w-4 h-4 text-rose-400" /> Explore Genres
              </div>
              <h1 className="text-3xl sm:text-5xl font-display font-black text-white tracking-tight">
                Categories & Genres
              </h1>
              <p className="text-sm text-rose-200/60 mt-1 max-w-xl">
                Browse movies, series, and specials curated by genre on Velorix.
              </p>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#180820] border border-purple-500/20 text-xs font-semibold text-rose-200 w-fit shadow-md shadow-purple-950/40">
              <Layers className="w-4 h-4 text-rose-400" />
              <span>{categories.length} Categories Available</span>
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="px-6 sm:px-12 flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => setSelectedCategoryId('all')}
            className={`px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 ${
              selectedCategoryId === 'all'
                ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white shadow-lg border border-purple-400/40 scale-105'
                : 'bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30'
            }`}
          >
            All Categories ({categories.length})
          </button>
          {categories.map((cat) => {
            const count = filterByCategory(cat, categoryPool).length;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 flex items-center gap-1.5 ${
                  selectedCategoryId === cat.id
                    ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white shadow-lg border border-purple-400/40 scale-105'
                    : 'bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30'
                }`}
              >
                <span>{cat.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-black/40 text-[10px] font-bold text-rose-300">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {categories.length === 0 ? (
          renderSectionEmptyState(
            <LayoutGrid className="w-7 h-7" />,
            'No Categories Available Yet',
            'Genres and curated collections will appear here as new releases arrive.'
          )
        ) : (
          <div className="space-y-8">
            {categories
              .filter((cat) => selectedCategoryId === 'all' || cat.id === selectedCategoryId)
              .map((cat) => {
                const catVideos = filterByCategory(cat, categoryPool);
                if (catVideos.length === 0 && selectedCategoryId === 'all') {
                  return null;
                }
                return (
                  <div key={cat.id} className="border-b border-purple-900/20 pb-6">
                    {catVideos.length > 0 ? (
                      <HotstarRow
                        title={cat.name}
                        subtitle={
                          cat.description ||
                          `${catVideos.length} stream${catVideos.length === 1 ? '' : 's'} in ${cat.name}`
                        }
                        videos={catVideos}
                        badge={cat.name.toUpperCase()}
                        reactionSummaries={reactionSummaries}
                      />
                    ) : (
                      <div className="px-6 sm:px-12 py-6">
                        <h3 className="text-lg font-display font-bold text-white">{cat.name}</h3>
                        <p className="text-xs text-rose-200/60 mt-1">
                          No titles are available in {cat.name} right now.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}

            {visibleVideos.some((v) => !v.categoryId) && selectedCategoryId === 'all' && (
              <HotstarRow
                title="Uncategorized Uploads"
                subtitle="Catalog items without an assigned category"
                videos={visibleVideos.filter((v) => !v.categoryId)}
                badge="CATALOG"
                reactionSummaries={reactionSummaries}
              />
            )}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: MOVIES (100% Real Movie Uploads)
  // -------------------------------------------------------------
  if (activeTab === 'movies') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden">
        {heroMovies.length > 0 && (
          <HotstarHeroBanner featuredVideos={heroMovies} reactionSummaries={reactionSummaries} />
        )}

        <div className="px-6 sm:px-10 pt-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-purple-400" />
            <h2 className="text-xl font-display font-extrabold text-white">Movies</h2>
          </div>
          <span className="text-xs text-rose-200/60 font-semibold">
            {dbMovies.length} Movie{dbMovies.length === 1 ? '' : 's'} Available
          </span>
        </div>

        {dbMovies.length === 0 && !loading ? (
          renderSectionEmptyState(
            <Film className="w-7 h-7" />,
            'No Movies Available Yet',
            'Check back soon — new feature films are added to the Velorix catalog regularly.'
          )
        ) : (
          <>
            <HotstarTop10Row
              title="Top 10 Movies on Velorix"
              videos={top10Movies}
              reactionSummaries={reactionSummaries}
            />

            <HotstarRow
              title="All Feature Films"
              subtitle="Newest releases transcoded for adaptive HLS playback"
              videos={dbMovies}
              badge="MOVIE"
              reactionSummaries={reactionSummaries}
            />

            {categories.map((cat) => {
              const catMovies = filterByCategory(cat, dbMovies);
              if (catMovies.length === 0) return null;
              return (
                <HotstarRow
                  key={cat.id}
                  title={`${cat.name} Movies`}
                  videos={catMovies}
                  badge={cat.name.toUpperCase()}
                  reactionSummaries={reactionSummaries}
                />
              );
            })}
          </>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: TV & WEB SERIES (100% Real Series & Episodes)
  // -------------------------------------------------------------
  if (activeTab === 'tv') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden">
        {heroTv.length > 0 && (
          <HotstarHeroBanner featuredVideos={heroTv} reactionSummaries={reactionSummaries} />
        )}

        <div className="px-6 sm:px-10 pt-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tv className="w-5 h-5 text-rose-400" />
            <h2 className="text-xl font-display font-extrabold text-white">
              Web Series & Television Shows
            </h2>
          </div>
          <span className="text-xs text-rose-200/60 font-semibold">
            {allSeriesItems.length} Series Available
          </span>
        </div>

        {allSeriesItems.length === 0 && !loading ? (
          renderSectionEmptyState(
            <Tv className="w-7 h-7" />,
            'No Web Series Available Yet',
            'New binge-worthy originals and multi-season shows are coming soon to Velorix.'
          )
        ) : (
          <>
            <HotstarTop10Row
              title="Top 10 Web Series on Velorix"
              videos={top10Series}
              reactionSummaries={reactionSummaries}
            />

            <HotstarRow
              title="All Web Series & Shows"
              subtitle="Multi-season originals & episodic releases"
              videos={allSeriesItems}
              badge="SERIES"
              reactionSummaries={reactionSummaries}
            />

            {categories.map((cat) => {
              const catSeries = filterByCategory(cat, allSeriesItems);
              if (catSeries.length === 0) return null;
              return (
                <HotstarRow
                  key={cat.id}
                  title={`${cat.name} Series`}
                  videos={catSeries}
                  badge={cat.name.toUpperCase()}
                  reactionSummaries={reactionSummaries}
                />
              );
            })}
          </>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: TRAILERS (100% Real Trailer Uploads)
  // -------------------------------------------------------------
  if (activeTab === 'trailers') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden pt-6">
        <div className="px-6 sm:px-12 pt-4">
          <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-[#14061a] via-[#1c0824] to-[#280a32] border border-purple-500/25 p-8 sm:p-12 shadow-2xl shadow-purple-950/80">
            <div className="relative z-10 max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-purple-900/60 to-rose-900/60 border border-purple-400/30 text-rose-200 text-xs font-black uppercase tracking-widest shadow-md">
                <Clapperboard className="w-3.5 h-3.5 text-purple-300" /> Official Trailers & First Looks
              </div>
              <h1 className="text-3xl sm:text-5xl font-display font-black text-white leading-tight">
                Cinematic Trailers & Previews
              </h1>
              <p className="text-sm sm:text-base text-rose-100/70 leading-relaxed">
                Watch official theatrical trailers, teasers, and sneak peeks of releases on Velorix.
              </p>
            </div>
            <div className="absolute right-0 top-0 bottom-0 w-1/2 bg-gradient-to-l from-rose-700/15 via-purple-700/10 to-transparent pointer-events-none" />
          </div>
        </div>

        {trailerClips.length === 0 && !loading ? (
          renderSectionEmptyState(
            <Clapperboard className="w-7 h-7" />,
            'No Trailers Available Yet',
            'Official teasers and theatrical trailers for upcoming releases will appear here.'
          )
        ) : (
          <>
            <HotstarClipsRow title="Official Trailers & Clips" clips={trailerClips} />
            <HotstarRow
              title="All Uploaded Previews"
              videos={dbTrailers}
              landscape={true}
              badge="TRAILER"
              reactionSummaries={reactionSummaries}
            />
          </>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: WATCHLIST (Synced with Backend MySQL + Redis)
  // -------------------------------------------------------------
  if (activeTab === 'watchlist') {
    return (
      <div className="space-y-8 pb-24 overflow-x-hidden pt-8">
        <div className="px-6 sm:px-12 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/20 pb-6">
            <div>
              <div className="flex items-center gap-2 text-purple-400 font-extrabold text-xs uppercase tracking-widest mb-1.5">
                <Bookmark className="w-4 h-4 text-rose-400 fill-current" /> Personal Queue
              </div>
              <h1 className="text-3xl sm:text-5xl font-display font-black text-white tracking-tight">
                My Watchlist
              </h1>
              <p className="text-sm text-rose-200/60 mt-1 max-w-xl">
                {activeProfile?.name
                  ? `Saved movies & series for ${activeProfile.name}.`
                  : 'Your saved movies & series synced seamlessly across sessions.'}
              </p>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#180820] border border-purple-500/20 text-xs font-semibold text-rose-200 w-fit shadow-md shadow-purple-950/40">
              <Bookmark className="w-4 h-4 text-rose-400" />
              <span>
                {watchlistItems.length} Saved Title{watchlistItems.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>

        <div className="px-6 sm:px-12">
          {watchlistLoading && watchlistItems.length === 0 ? (
            <div className="rounded-3xl p-16 text-center bg-[#140719] border border-purple-900/20 text-rose-200/70">
              Loading your saved watchlist...
            </div>
          ) : watchlistItems.length === 0 ? (
            <div className="rounded-3xl p-14 text-center bg-[#140719] border border-purple-900/25 space-y-4 max-w-2xl shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center mx-auto text-rose-300">
                <Bookmark className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold font-display text-white">Your Watchlist is Empty</h3>
              <p className="text-xs sm:text-sm text-rose-200/60 max-w-md mx-auto leading-relaxed">
                Tap the <strong className="text-purple-300">+</strong> button on any movie, series card,
                or watch page to save titles here for later.
              </p>
              <Link
                to="/?filter=home"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white font-bold text-xs shadow-lg hover:scale-105 transition"
              >
                Explore Catalog <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {watchlistItems.map((item) => {
                const thumb =
                  item.backdropUrl || item.thumbnailUrl || '/velorix-backdrop-fallback.svg';
                return (
                  <div
                    key={item.id}
                    className="group rounded-2xl overflow-hidden bg-[#140719] border border-purple-900/25 hover:border-purple-400/50 shadow-lg hover:shadow-2xl hover:shadow-purple-950/70 transition-all duration-300 flex flex-col"
                  >
                    <Link
                      to={`/watch/${item.id}`}
                      className="relative aspect-video bg-[#10030b] overflow-hidden block"
                    >
                      <img
                        src={thumb}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#140719] via-black/20 to-transparent" />
                      <div className="absolute bottom-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white text-xs font-extrabold shadow-lg opacity-90 group-hover:opacity-100">
                        <Play className="w-3.5 h-3.5 fill-current" /> Watch Now
                      </div>
                    </Link>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <Link to={`/watch/${item.id}`} className="block">
                          <h3 className="text-base font-extrabold text-white group-hover:text-purple-300 transition truncate">
                            {item.title}
                          </h3>
                        </Link>
                        <p className="text-xs text-rose-100/60 line-clamp-2 leading-relaxed">
                          {item.description || 'Saved in your Velorix watchlist.'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-purple-900/20">
                        <span className="text-[11px] font-semibold text-purple-300/80 truncate max-w-[160px]">
                          {item.tags && item.tags.length > 0
                            ? item.tags.slice(0, 2).join(' • ')
                            : 'Saved Title'}
                        </span>

                        <button
                          onClick={() => removeFromWatchlist(viewerProfileId, item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/30 text-[11px] font-bold text-rose-200 hover:text-white transition"
                          title="Remove from Watchlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: HOME (100% Real Catalog + Personalization)
  // -------------------------------------------------------------
  return (
    <div className="space-y-8 pb-20 overflow-x-hidden">
      {heroGeneral.length > 0 && (
        <HotstarHeroBanner featuredVideos={heroGeneral} reactionSummaries={reactionSummaries} />
      )}

      {/* Quick Filter Navigation Bar */}
      <div className="px-6 sm:px-10 pt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
          <Link
            to="/?filter=home"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white shadow-lg border border-purple-400/40 scale-105"
          >
            All Streams
          </Link>
          <Link
            to="/?filter=movies"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30"
          >
            Movies
          </Link>
          <Link
            to="/?filter=tv"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30"
          >
            TV Shows & Series
          </Link>
          <Link
            to="/?filter=trailers"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30"
          >
            Trailers
          </Link>
          <Link
            to="/?filter=categories"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30"
          >
            Categories
          </Link>
          <Link
            to="/?filter=watchlist"
            className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30 flex items-center gap-1.5"
          >
            <Bookmark className="w-3.5 h-3.5 text-rose-400" />
            <span>My Watchlist</span>
            {watchlistItems.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-purple-700/70 text-[10px] text-white">
                {watchlistItems.length}
              </span>
            )}
          </Link>
        </div>

        {isKidsProfile && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" /> Kids Safe Mode Active (Up to U/A 13+)
          </div>
        )}
      </div>

      {visibleVideos.length === 0 && seriesCards.length === 0 && !loading ? (
        renderSectionEmptyState(
          <Film className="w-7 h-7" />,
          isKidsProfile ? 'No Kid-Friendly Titles Available Yet' : 'Catalog Coming Soon',
          isKidsProfile
            ? 'Titles rated U, U/A 7+, or U/A 13+ will appear here when added.'
            : 'New movies, web series, and trailers will appear here shortly.',
          false
        )
      ) : (
        <>
          {/* Continue Watching Row (Real Redis + MySQL Resume Progress) */}
          {continueWatchingVideos.length > 0 && (
            <HotstarRow
              title="Continue Watching"
              subtitle="Pick up right where you left off"
              videos={continueWatchingVideos}
              landscape={true}
              progressMap={progressMap}
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* My Watchlist Row */}
          {watchlistItems.length > 0 && (
            <HotstarRow
              title="My Watchlist"
              subtitle="Saved titles synced to your profile"
              videos={watchlistItems}
              badge="WATCHLIST"
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* Top 10 Ranked Dynamically by Views */}
          {top10Home.length > 0 && (
            <HotstarTop10Row
              title="Top 10 on Velorix"
              videos={top10Home}
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* Personalized 2-Stage Affinity Recommendations */}
          {filteredRecommendedVideos.length > 0 && (
            <HotstarRow
              title={
                recommendationMeta.mode === 'personalized'
                  ? 'Recommended For You'
                  : 'Trending Picks For You'
              }
              subtitle={
                recommendationMeta.topInterests.length > 0
                  ? `Tailored from your affinity for ${recommendationMeta.topInterests.slice(0, 3).join(', ')}`
                  : '2-stage relevance + recency ranked catalog'
              }
              videos={filteredRecommendedVideos}
              badge={recommendationMeta.mode === 'personalized' ? 'FOR YOU' : 'TRENDING'}
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* Editorial Merchandising Collections */}
          {editorialCollections.map((col) => {
            const visibleCollectionVideos = (col.videos || []).filter(isAllowedForProfile);
            if (visibleCollectionVideos.length === 0) return null;
            return (
              <HotstarRow
                key={col.id}
                title={col.title}
                subtitle={col.subtitle || undefined}
                videos={visibleCollectionVideos}
                landscape={col.layout === 'LANDSCAPE'}
                badge={col.badge || undefined}
                reactionSummaries={reactionSummaries}
              />
            );
          })}

          {/* Latest Releases Row */}
          {allPlayableCatalog.length > 0 && (
            <HotstarRow
              title="New on Velorix"
              subtitle="Latest high-definition adaptive HLS streams"
              videos={allPlayableCatalog}
              badge="NEW"
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* Uploaded Web Series Row */}
          {allSeriesItems.length > 0 && (
            <HotstarRow
              title="Popular Web Series & Shows"
              subtitle="Multi-season originals & episodic releases"
              videos={allSeriesItems}
              badge="SERIES"
              reactionSummaries={reactionSummaries}
            />
          )}

          {/* Uploaded Trailers Row */}
          {trailerClips.length > 0 && (
            <HotstarClipsRow title="Official Trailers & Previews" clips={trailerClips} />
          )}

          {/* Dynamic Database Category Carousels */}
          {categories.map((cat) => {
            const catItems = filterByCategory(cat, allPlayableCatalog);
            if (catItems.length === 0) return null;
            return (
              <HotstarRow
                key={cat.id}
                title={cat.name}
                subtitle={cat.description || undefined}
                videos={catItems}
                badge={cat.name.toUpperCase()}
                reactionSummaries={reactionSummaries}
              />
            );
          })}
        </>
      )}
    </div>
  );
};
