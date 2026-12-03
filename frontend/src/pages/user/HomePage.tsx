import React, { useEffect, useState } from 'react';
import { useLocation, useSearchParams, Link } from 'react-router-dom';
import { 
  Film, 
  Tv, 
  Clapperboard, 
  LayoutGrid, 
  Sparkles, 
  Play, 
  Plus, 
  Check, 
  Flame, 
  Layers,
  Compass,
  ArrowRight,
  Bookmark,
  Trash2
} from 'lucide-react';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { Series, Video } from '../../types/video.types';
import { Category } from '../../types/category.types';
import { HotstarHeroBanner } from '../../components/home/HotstarHeroBanner';
import { HotstarTop10Row } from '../../components/home/HotstarTop10Row';
import { HotstarRow } from '../../components/home/HotstarRow';
import { HotstarClipsRow, ClipItem } from '../../components/home/HotstarClipsRow';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';

export const HomePage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const { user, activeProfile } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { items: watchlistItems, fetchWatchlist, removeFromWatchlist, loading: watchlistLoading } = useWatchlistStore();

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Determine active view mode
  const filterParam = searchParams.get('filter');
  const pathSegment = location.pathname.replace(/^\//, '');
  const activeTab =
    filterParam ||
    (['tv', 'movies', 'trailers', 'categories', 'watchlist'].includes(pathSegment)
      ? pathSegment
      : 'home');

  useEffect(() => {
    fetchWatchlist(viewerProfileId);
  }, [viewerProfileId, fetchWatchlist]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [vRes, cRes, sRes] = await Promise.all([
          videoService.getVideos(1, 50, '', ''),
          categoryService.getCategories(),
          videoService.getSeriesList().catch(() => ({ series: [] })),
        ]);

        const dbVideos = vRes.videos || [];
        setVideos(dbVideos);
        setCategories(cRes.categories || []);
        setSeriesList(sRes.series || []);
      } catch (err) {
        console.error('Failed to load streaming catalog', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // -------------------------------------------------------------
  // Curated Content Matching User's Hotstar Screenshots
  // -------------------------------------------------------------

  // Curated TV Shows / Web Series (Matching Screenshot 1 & 4)
  const curatedTvShows: Video[] = [
    {
      id: 'tv-soty-after-dark',
      title: 'Student of the Year: After Dark',
      description: "The queen bee of St. Teresa's is found dead in a frozen lake, and the girl has also gone viral. Her twin is determined to uncover the truth, no matter the cost.",
      filename: 'soty_after_dark.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1200&q=80',
      tags: ['Hotstar Specials', 'Web Series', 'Thriller', 'Mystery', 'Young Adult'],
      status: 'READY',
      views: 148200,
      createdAt: '2026-01-15T00:00:00Z',
    },
    {
      id: 'tv-hanuman-s7',
      title: 'The Legend of Hanuman (Season 7)',
      description: 'The divine saga of Lord Hanuman continues as cosmic battles unfold against demonic warlords in defense of dharma.',
      filename: 'legend_of_hanuman.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
      tags: ['Animation', 'Mythology', 'Hotstar Specials', 'Season 7'],
      status: 'READY',
      views: 392100,
      createdAt: '2026-02-10T00:00:00Z',
    },
    {
      id: 'tv-jinn-ki-raat',
      title: 'Jinn Ki Raat',
      description: 'When night falls in an ancient mansion, restless supernatural forces break their ancient seals to claim revenge.',
      filename: 'jinn_ki_raat.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1509248961158-e54f6934749c?auto=format&fit=crop&w=1200&q=80',
      tags: ['Horror', 'Supernatural', 'Free For You', 'Web Series'],
      status: 'READY',
      views: 94000,
      createdAt: '2026-02-01T00:00:00Z',
    },
    {
      id: 'tv-andhi-vishwas-s2',
      title: 'Aandhi-Vishwas (Season 2)',
      description: 'A relentless investigative journalist uncovers a syndicate operating behind miraculous superstitions in northern India.',
      filename: 'andhi_vishwas.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=1200&q=80',
      tags: ['Crime', 'Investigation', 'Drama', 'Free For You'],
      status: 'READY',
      views: 210000,
      createdAt: '2026-01-20T00:00:00Z',
    },
    {
      id: 'tv-bigg-boss',
      title: 'Bigg Boss: All Stars Arena',
      description: 'Celebrities locked inside an ultra-modern monitored house with drama, mind games, and daily eliminations.',
      filename: 'bigg_boss.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1200&q=80',
      tags: ['Reality TV', 'Entertainment', 'Daily Episodes'],
      status: 'READY',
      views: 520000,
      createdAt: '2026-03-01T00:00:00Z',
    },
    {
      id: 'tv-roadies-rebirth',
      title: 'Roadies Rebirth',
      description: 'Gang leaders lead young contenders through extreme outdoor challenges, mental grit tests, and high-octane votes.',
      filename: 'roadies.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1200&q=80',
      tags: ['Adventure', 'Reality', 'Youth'],
      status: 'READY',
      views: 310000,
      createdAt: '2026-02-14T00:00:00Z',
    },
    {
      id: 'tv-dhamaal-pati-patni',
      title: 'Dhamaal Pati Patni Aur Panga',
      description: 'A hilarious comedy of errors as two eccentric suburban families clash over an inherited vacation resort.',
      filename: 'dhamaal_pati.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=1200&q=80',
      tags: ['Comedy', 'Family', 'Sitcom'],
      status: 'READY',
      views: 185000,
      createdAt: '2026-01-28T00:00:00Z',
    },
    {
      id: 'tv-alibaba',
      title: 'Ali Baba Aur 40 Bhoot',
      description: 'An adventurous modern fantasy where an ordinary mechanic discovers a mystical treasure guarded by paranormal apparitions.',
      filename: 'alibaba.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=1200&q=80',
      tags: ['Fantasy', 'Action', 'Mystery'],
      status: 'READY',
      views: 140000,
      createdAt: '2026-02-05T00:00:00Z',
    },
  ];

  // Curated Feature-Length Movies
  const curatedMovies: Video[] = [
    {
      id: 'mov-extraction-2',
      title: 'Extraction 2: Deadly Mission',
      description: 'Tyler Rake undertakes another deadly mission to rescue the battered family of a ruthless Georgian gangster from a high-security prison.',
      filename: 'extraction2.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1200&q=80',
      tags: ['Action', 'Thriller', 'Blockbuster', '4K Ultra HD'],
      status: 'READY',
      views: 890000,
      createdAt: '2026-02-20T00:00:00Z',
    },
    {
      id: 'mov-mugen-train',
      title: 'Demon Slayer: The Movie Mugen Train',
      description: "Tanjiro, Zenitsu, and Inosuke board the mysterious Infinity Train alongside Flame Hashira Kyojuro Rengoku to face Enmu and Upper Rank 3 Akaza.",
      filename: 'mugen_train.mp4',
      url: videos.find(v => v.title.toLowerCase().includes('demon slayer'))?.hlsUrl || videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=1200&q=80',
      tags: ['Anime', 'Action', 'Adventure', 'Dark Fantasy'],
      status: 'READY',
      views: 740000,
      createdAt: '2026-02-18T00:00:00Z',
    },
    {
      id: 'mov-avengers-encore',
      title: 'Avengers: Endgame Encore',
      description: 'The epic finale to the Infinity Saga. Earth’s mightiest heroes assemble one last time across the timeline to restore the universe.',
      filename: 'avengers_encore.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1635805737707-575885ab0820?auto=format&fit=crop&w=1200&q=80',
      tags: ['Marvel', 'Superhero', 'Blockbuster', 'Sci-Fi'],
      status: 'READY',
      views: 995000,
      createdAt: '2026-01-10T00:00:00Z',
    },
    {
      id: 'mov-koi-mil-gaya',
      title: 'Koi... Mil Gaya (Remastered 4K)',
      description: 'Rohit and Nisha discover an extraterrestrial being named Jadoo whose arrival turns their lives upside down with extraordinary powers.',
      filename: 'koi_mil_gaya.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=80',
      tags: ['Sci-Fi', 'Classic', 'Hindi Cinema', 'Family'],
      status: 'READY',
      views: 430000,
      createdAt: '2026-01-05T00:00:00Z',
    },
    {
      id: 'mov-queen',
      title: 'Queen of the Highway',
      description: 'A young spirited bride embarks on an unexpected solo honeymoon across Europe after her wedding is suddenly cancelled.',
      filename: 'queen.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
      tags: ['Drama', 'Comedy', 'Empowerment'],
      status: 'READY',
      views: 310000,
      createdAt: '2026-02-11T00:00:00Z',
    },
    {
      id: 'mov-sattendru',
      title: 'Sattendru Maarudhu Vaanilai',
      description: 'A poetic romantic saga set in the lush coastal towns of south India celebrating unrequited love and second chances.',
      filename: 'sattendru.mp4',
      url: videos[0]?.hlsUrl || videos[0]?.url || 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      thumbnailUrl: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1200&q=80',
      tags: ['Romance', 'Drama', 'Musical'],
      status: 'READY',
      views: 260000,
      createdAt: '2026-01-14T00:00:00Z',
    },
  ];

  // Curated High-Octane Clips & Trailers (Matching Screenshot 4: "The World of Ramayana")
  const ramayanaTrailers: ClipItem[] = [
    {
      id: 'clip-ram-1',
      title: 'Introducing the Cast of Ramayana: Epic Character Reveals',
      duration: '3m',
      thumbnailUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-mugen-train',
    },
    {
      id: 'clip-ram-2',
      title: 'Rama - Our Protector, Our Hero! Character Teaser',
      duration: '2m',
      thumbnailUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-mugen-train',
    },
    {
      id: 'clip-ram-3',
      title: "Namit Malhotra's Ramayana - Official Theatrical Trailer (Hindi)",
      duration: '4m',
      thumbnailUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-extraction-2',
    },
    {
      id: 'clip-ram-4',
      title: 'Ramayana: Jai Jai Ram (Official Anthem Song Video)',
      duration: '2m',
      thumbnailUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-avengers-encore',
    },
    {
      id: 'clip-ram-5',
      title: 'The Vision of Ramayana: Behind The Scenes 8K Virtual Production',
      duration: '6m',
      thumbnailUrl: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-mugen-train',
    },
  ];

  const blockbusterTrailers: ClipItem[] = [
    {
      id: 'clip-bb-1',
      title: 'Extraction 2: Behind The Scenes 21-Minute One-Shot Prison Break',
      duration: '4m 15s',
      thumbnailUrl: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-extraction-2',
    },
    {
      id: 'clip-bb-2',
      title: 'Avengers Doomsday: First Official Teaser Breakdown & Multiverse Incursions',
      duration: '3m 20s',
      thumbnailUrl: 'https://images.unsplash.com/photo-1635805737707-575885ab0820?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-avengers-encore',
    },
    {
      id: 'clip-bb-3',
      title: 'Demon Slayer: Mugen Train - Akaza vs Rengoku Full Battle Theme',
      duration: '5m 45s',
      thumbnailUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-mugen-train',
    },
    {
      id: 'clip-bb-4',
      title: 'The Making of Action Cinema: Visual Effects & Sound Design Masterclass',
      duration: '6m 10s',
      thumbnailUrl: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=800&q=80',
      videoId: videos[0]?.id || 'mov-extraction-2',
    },
  ];

  // -------------------------------------------------------------
  // Data Filtering by Section (Movies vs Web Series/TV vs Trailers)
  // -------------------------------------------------------------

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

  // Convert grouped Web Series containers into one flagship card pointing to Episode 1
  const seriesCards: Video[] = seriesList
    .filter((s) => (s.episodes?.length || 0) > 0)
    .map((s) => {
      const episodes = s.episodes || [];
      const leadEpisode = episodes.find((e) => e.status === 'READY') || episodes[0];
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
        categoryId: s.categoryId || leadEpisode.categoryId,
        contentType: 'SERIES' as const,
        isFeatured: Boolean(s.isFeatured || leadEpisode.isFeatured),
        seriesId: s.id,
        tags: [...baseTags, `${seasonsCount} Season${seasonsCount > 1 ? 's' : ''}`, `${epCount} Ep`],
        status: leadEpisode.status,
        views: episodes.reduce((acc, ep) => acc + (ep.views || 0), 0),
        createdAt: s.createdAt,
      };
    });

  const dbMovies = videos.filter(isVideoMovie);
  const standaloneSeriesVideos = videos.filter((v) => isVideoSeries(v) && !v.seriesId);
  const dbTrailers = videos.filter(isVideoTrailer);

  const uploadedTrailerClips: ClipItem[] = dbTrailers.map((v) => ({
    id: `db-trailer-${v.id}`,
    title: v.title,
    duration: v.durationLabel || 'Trailer',
    thumbnailUrl:
      v.thumbnailUrl ||
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
    videoId: v.id,
  }));

  const combinedMovies = [...dbMovies, ...curatedMovies];
  const combinedTvShows = [...seriesCards, ...standaloneSeriesVideos, ...curatedTvShows];

  // Prioritize admin-pinned "Featured" items in Hero Billboard Banners
  const sortFeaturedFirst = (items: Video[]) => [
    ...items.filter((i) => i.isFeatured),
    ...items.filter((i) => !i.isFeatured),
  ];

  const heroMovies = sortFeaturedFirst(combinedMovies).slice(0, 5);
  const heroTv = sortFeaturedFirst(combinedTvShows).slice(0, 5);
  const realHomeItems = sortFeaturedFirst([...dbMovies, ...seriesCards, ...standaloneSeriesVideos, ...dbTrailers]);
  const heroGeneral = (realHomeItems.length > 0 ? realHomeItems : combinedMovies).slice(0, 5);

  // -------------------------------------------------------------
  // VIEW: CATEGORIES (Real Category-Wise Display)
  // -------------------------------------------------------------
  if (activeTab === 'categories') {
    return (
      <div className="space-y-8 pb-24 overflow-x-hidden pt-8">
        {/* Categories Header Banner */}
        <div className="px-6 sm:px-12 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-purple-900/20 pb-6">
            <div>
              <div className="flex items-center gap-2 text-purple-400 font-extrabold text-xs uppercase tracking-widest mb-1.5">
                <LayoutGrid className="w-4 h-4 text-rose-400" /> Real Category Wise Showcase
              </div>
              <h1 className="text-3xl sm:text-5xl font-display font-black text-white tracking-tight">
                Categories & Genres
              </h1>
              <p className="text-sm text-rose-200/60 mt-1 max-w-xl">
                Browse our real catalog organized directly by categories configured in your system database.
              </p>
            </div>

            {/* Quick Summary Pill */}
            <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#180820] border border-purple-500/20 text-xs font-semibold text-rose-200 w-fit shadow-md shadow-purple-950/40">
              <Layers className="w-4 h-4 text-rose-400" />
              <span>{categories.length} Categories Registered</span>
            </div>
          </div>
        </div>

        {/* Category Pills Navigation */}
        <div className="px-6 sm:px-12 flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => setSelectedCategoryId('all')}
            className={`px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 ${
              selectedCategoryId === 'all'
                ? 'bg-gradient-to-r from-purple-700 via-fuchsia-700 to-rose-800 text-white shadow-lg shadow-purple-950/70 border border-purple-400/40 scale-105'
                : 'bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30'
            }`}
          >
            All Categories ({categories.length})
          </button>
          {categories.map((cat) => {
            const categoryCatalog = [...videos, ...seriesCards];
            const count = categoryCatalog.filter(
              (v) =>
                v.categoryId === cat.id ||
                v.tags?.some((t) => t.toLowerCase() === cat.name.toLowerCase() || t.toLowerCase() === cat.slug.toLowerCase())
            ).length;

            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 flex items-center gap-1.5 ${
                  selectedCategoryId === cat.id
                    ? 'bg-gradient-to-r from-purple-700 via-fuchsia-700 to-rose-800 text-white shadow-lg shadow-purple-950/70 border border-purple-400/40 scale-105'
                    : 'bg-[#180820] text-rose-200/70 hover:text-white hover:bg-purple-950/40 border border-purple-900/30'
                }`}
              >
                <span>{cat.name}</span>
                {count > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-black/40 text-[10px] font-bold text-rose-300">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Real Category-Wise Video Rows */}
        <div className="space-y-8">
          {categories
            .filter((cat) => selectedCategoryId === 'all' || cat.id === selectedCategoryId)
            .map((cat) => {
              // Real DB videos & series belonging to this category
              const realCategoryVideos = [...videos, ...seriesCards].filter(
                (v) =>
                  v.categoryId === cat.id ||
                  v.tags?.some(
                    (t) =>
                      t.toLowerCase() === cat.name.toLowerCase() ||
                      t.toLowerCase() === cat.slug.toLowerCase()
                  )
              );

              // Fallback matching to keep rows rich if 0 uploads in this specific category yet
              const catKeywords = cat.name.toLowerCase().split(/[\s&]+/);
              const fallbackMatches = combinedMovies.filter((m) =>
                m.tags?.some((t) => catKeywords.some((k) => t.toLowerCase().includes(k)))
              );

              const displayVideos =
                realCategoryVideos.length > 0
                  ? realCategoryVideos
                  : fallbackMatches.length > 0
                  ? fallbackMatches
                  : combinedMovies.slice(0, 4);

              return (
                <div key={cat.id} className="border-b border-purple-900/20 pb-6">
                  <HotstarRow
                    title={cat.name}
                    subtitle={
                      cat.description ||
                      (realCategoryVideos.length > 0
                        ? `${realCategoryVideos.length} uploaded stream${realCategoryVideos.length > 1 ? 's' : ''} in this database category`
                        : `Browse premier titles in ${cat.name}`)
                    }
                    videos={displayVideos}
                    badge={cat.name.toUpperCase()}
                  />
                </div>
              );
            })}

          {/* Uncategorized or Extra Videos row if applicable */}
          {videos.some((v) => !v.categoryId) && selectedCategoryId === 'all' && (
            <div className="border-b border-purple-900/20 pb-6">
              <HotstarRow
                title="General & Uploaded Catalog"
                subtitle="All titles currently indexed in your streaming cluster"
                videos={videos}
                badge="CATALOG"
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: MOVIES (Only Feature Films)
  // -------------------------------------------------------------
  if (activeTab === 'movies') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden">
        {/* Movies Hero Billboard */}
        {heroMovies.length > 0 && <HotstarHeroBanner featuredVideos={heroMovies} />}

        {/* Movies Section Badge */}
        <div className="px-6 sm:px-10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-purple-400" />
            <h2 className="text-xl font-display font-extrabold text-white">Feature Movies & Blockbusters</h2>
          </div>
          <span className="text-xs text-rose-200/60 font-semibold">
            {combinedMovies.length} Feature Films Available
          </span>
        </div>

        {/* Top 10 Movies in India Today (Big Numbers 1-10) */}
        <HotstarTop10Row
          title="Top 10 Movies in India Today"
          videos={combinedMovies}
        />

        {/* Uploaded Movies Catalog from Database */}
        {dbMovies.length > 0 && (
          <HotstarRow
            title="Uploaded Movies Catalog"
            subtitle="Feature films processed through the Velorix HLS pipeline"
            videos={dbMovies}
            badge="MOVIE"
          />
        )}

        {/* Action & Thriller Blockbusters */}
        <HotstarRow
          title="Action, Thrillers & Adrenaline"
          subtitle="Explosive missions, masterclass stunts, and high-stakes survival"
          videos={combinedMovies.filter(m => m.tags?.some(t => ['action', 'thriller', 'blockbuster'].includes(t.toLowerCase())))}
          badge="BLOCKBUSTER"
        />

        {/* Critically Acclaimed & Cult Cinema */}
        <HotstarRow
          title="Critically Acclaimed & Cinema Masterpieces"
          subtitle="Award-winning writing, timeless storylines, and unforgettable journeys"
          videos={combinedMovies.filter(m => m.tags?.some(t => ['drama', 'classic', 'sci-fi'].includes(t.toLowerCase())))}
          badge="MUST WATCH"
        />

        {/* Trailer Clips for Movies */}
        <HotstarClipsRow
          title="Official Movie Trailers & Behind The Scenes"
          clips={blockbusterTrailers}
        />
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: TV & WEB SERIES (All Web Series & Shows)
  // -------------------------------------------------------------
  if (activeTab === 'tv') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden">
        {/* TV Billboard Banner Featuring "Student of the Year: After Dark" */}
        {heroTv.length > 0 && <HotstarHeroBanner featuredVideos={heroTv} />}

        {/* TV Section Badge */}
        <div className="px-6 sm:px-10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tv className="w-5 h-5 text-rose-400" />
            <h2 className="text-xl font-display font-extrabold text-white">Web Series & Television Shows</h2>
          </div>
          <span className="text-xs text-rose-200/60 font-semibold">
            {combinedTvShows.length} Series & Seasons Available
          </span>
        </div>

        {/* Top 10 TV Shows & Series (Big Stylized Numbers 1-10 - Matching Image 4) */}
        <HotstarTop10Row
          title="Top 10 in India Today - Hindi Series"
          videos={combinedTvShows}
        />

        {/* Uploaded Web Series & Episodes from Database */}
        {(seriesCards.length > 0 || standaloneSeriesVideos.length > 0) && (
          <HotstarRow
            title="Uploaded Web Series & TV Shows"
            subtitle="Multi-season originals & episodes managed in Velorix Studio"
            videos={[...seriesCards, ...standaloneSeriesVideos]}
            badge="SERIES"
          />
        )}

        {/* Hotstar Specials & Premium Web Series (Matching Image 1 & 2) */}
        <HotstarRow
          title="Velorix Originals & Exclusives"
          subtitle="Original storytelling, star-studded casts, and binge-worthy arcs"
          videos={combinedTvShows.filter(s => s.tags?.some(t => t.toLowerCase().includes('specials') || t.toLowerCase().includes('series')))}
          badge="SPECIALS"
        />

        {/* Crime, Mystery & High-Voltage Drama */}
        <HotstarRow
          title="Crime, Mystery & Thriller Series"
          subtitle="Unravel gripping mysteries, courtroom showdowns, and psychological traps"
          videos={combinedTvShows.filter(s => s.tags?.some(t => ['crime', 'mystery', 'investigation', 'horror'].includes(t.toLowerCase())))}
          badge="THRILLER"
        />

        {/* Free For You Series (Matching Image 2) */}
        <HotstarRow
          title="Free For You - Full Seasons"
          subtitle="Stream high-definition episodes without extra subscription"
          videos={combinedTvShows}
          badge="FREE FOR YOU"
        />

        {/* Reality & Entertainment Shows */}
        <HotstarRow
          title="Reality TV & Entertainment"
          subtitle="Unfiltered emotions, dynamic challenges, and daily drama"
          videos={combinedTvShows.filter(s => s.tags?.some(t => ['reality', 'youth', 'comedy'].includes(t.toLowerCase())))}
          badge="REALITY"
        />
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: TRAILERS (16:9 Landscape Trailer & Teaser Showcase)
  // -------------------------------------------------------------
  if (activeTab === 'trailers') {
    return (
      <div className="space-y-8 pb-20 overflow-x-hidden pt-6">
        {/* Trailers Billboard Header */}
        <div className="px-6 sm:px-12 pt-4">
          <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-[#14061a] via-[#1c0824] to-[#280a32] border border-purple-500/25 p-8 sm:p-12 shadow-2xl shadow-purple-950/80">
            <div className="relative z-10 max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-purple-900/60 to-rose-900/60 border border-purple-400/30 text-rose-200 text-xs font-black uppercase tracking-widest shadow-md">
                <Clapperboard className="w-3.5 h-3.5 text-purple-300" /> Official Trailers & First Looks
              </div>
              <h1 className="text-3xl sm:text-5xl font-display font-black text-white leading-tight">
                Cinematic Trailers & Exclusive Clips
              </h1>
              <p className="text-sm sm:text-base text-rose-100/70 leading-relaxed">
                Watch official theatrical trailers, 4K teasers, behind-the-scenes masterclasses, and sneak peeks of upcoming blockbusters.
              </p>
            </div>
            <div className="absolute right-0 top-0 bottom-0 w-1/2 bg-gradient-to-l from-rose-700/15 via-purple-700/10 to-transparent pointer-events-none" />
          </div>
        </div>

        {/* Real Uploaded Trailers & Clips Row */}
        {uploadedTrailerClips.length > 0 && (
          <HotstarClipsRow
            title="Uploaded Official Trailers & Previews"
            clips={uploadedTrailerClips}
          />
        )}

        {/* Row 1: The World of Ramayana (Matching User's Uploaded Screenshot 4) */}
        <HotstarClipsRow
          title="The World of Ramayana: Official Trailers & Cast Exclusives"
          clips={ramayanaTrailers}
        />

        {/* Row 2: Upcoming Blockbusters & Teasers */}
        <HotstarClipsRow
          title="Upcoming Blockbusters: Official Teasers & Sneak Peeks"
          clips={blockbusterTrailers}
        />

        {/* Row 3: Making Of & Masterclass Featurettes */}
        <HotstarClipsRow
          title="Behind The Scenes, Sound Design & VFX Masterclass"
          clips={[
            {
              id: 'bts-1',
              title: 'Visual Effects Breakdown: Crafting Digital Worlds & Monsters',
              duration: '8m 30s',
              thumbnailUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80',
              videoId: videos[0]?.id || 'mov-avengers-encore',
            },
            {
              id: 'bts-2',
              title: 'Stunts & Wirework: How Action Directors Build 200 MPH Sequences',
              duration: '11m 45s',
              thumbnailUrl: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=800&q=80',
              videoId: videos[0]?.id || 'mov-extraction-2',
            },
            {
              id: 'bts-3',
              title: 'Director & Cast Roundtable: The Journey of Bringing Comic Icons to Life',
              duration: '14m 20s',
              thumbnailUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=80',
              videoId: videos[0]?.id || 'mov-mugen-train',
            },
          ]}
        />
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
              <span>{watchlistItems.length} Saved Title{watchlistItems.length === 1 ? '' : 's'}</span>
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
                Tap the <strong className="text-purple-300">+</strong> button on any movie, series card, or watch page to save titles here for later.
              </p>
              <Link
                to="/?filter=home"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-purple-700 via-fuchsia-700 to-rose-700 text-white font-bold text-xs shadow-lg shadow-purple-950/70 hover:scale-105 transition"
              >
                Explore Catalog <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {watchlistItems.map((item) => {
                const thumb =
                  item.thumbnailUrl ||
                  'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=800&q=80';
                return (
                  <div
                    key={item.id}
                    className="group rounded-2xl overflow-hidden bg-[#140719] border border-purple-900/25 hover:border-purple-400/50 shadow-lg hover:shadow-2xl hover:shadow-purple-950/70 transition-all duration-300 flex flex-col"
                  >
                    <Link to={`/watch/${item.id}`} className="relative aspect-video bg-[#0b040e] overflow-hidden block">
                      <img
                        src={thumb}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#140719] via-black/20 to-transparent" />
                      <div className="absolute bottom-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-700 to-rose-700 text-white text-xs font-extrabold shadow-lg opacity-90 group-hover:opacity-100">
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
                          {item.tags && item.tags.length > 0 ? item.tags.slice(0, 2).join(' • ') : 'Saved Title'}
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
  // VIEW: HOME (Default Full Streaming Portal)
  // -------------------------------------------------------------
  return (
    <div className="space-y-8 pb-20 overflow-x-hidden">
      {/* 1. Hotstar Full-Bleed Hero Billboard Banner */}
      {heroGeneral.length > 0 && <HotstarHeroBanner featuredVideos={heroGeneral} />}

      {/* 2. Interactive Category Filter Bar */}
      <div className="px-6 sm:px-10 flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
        <Link
          to="/?filter=home"
          className="px-5 py-2.5 rounded-full text-xs font-bold tracking-wide uppercase transition-all duration-200 shrink-0 bg-gradient-to-r from-purple-700 via-fuchsia-700 to-rose-800 text-white shadow-lg shadow-purple-950/70 border border-purple-400/40 scale-105"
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

      {/* My Watchlist Row on Home (when user has saved titles) */}
      {watchlistItems.length > 0 && (
        <HotstarRow
          title="My Watchlist"
          subtitle="Saved movies and series ready to watch anytime"
          videos={watchlistItems}
          badge="WATCHLIST"
        />
      )}

      {/* 3. Hotstar "Top 10 in India Today - Hindi" Row with Big Numbers */}
      <HotstarTop10Row
        title="Top 10 in India Today - Hindi"
        videos={realHomeItems.length > 0 ? realHomeItems : combinedMovies}
      />

      {/* 4. "New on Velorix" Carousel */}
      <HotstarRow
        title="New on Velorix"
        subtitle="Latest high-definition multi-bitrate HLS streams"
        videos={realHomeItems.length > 0 ? realHomeItems : combinedMovies}
        badge="NEW"
      />

      {/* Uploaded Web Series Row on Home (when created in Admin Studio) */}
      {(seriesCards.length > 0 || standaloneSeriesVideos.length > 0) && (
        <HotstarRow
          title="Popular Web Series & Shows"
          subtitle="Multi-season originals & episodes"
          videos={[...seriesCards, ...standaloneSeriesVideos]}
          badge="SERIES"
        />
      )}

      {/* Uploaded Trailers Row on Home (when uploaded as Trailer) */}
      {uploadedTrailerClips.length > 0 && (
        <HotstarClipsRow
          title="Latest Uploaded Trailers & Promos"
          clips={uploadedTrailerClips}
        />
      )}

      {/* 5. "Action Blockbusters & Adrenaline" Carousel */}
      <HotstarRow
        title="Action Blockbusters & Adrenaline"
        subtitle="Non-stop thrills, high-stakes missions, and explosive stunts"
        videos={combinedMovies.filter(v => v.tags?.some(t => t.toLowerCase().includes('action')))}
        badge="ACTION"
      />

      {/* 6. "The World of Cinema & Extras" Trailers Row (16:9 Landscape) */}
      <HotstarClipsRow
        title="The World of Ramayana: Official Trailers & Exclusives"
        clips={ramayanaTrailers}
      />

      {/* 7. "Free For You" Row (Matching Image 2) */}
      <HotstarRow
        title="Free For You"
        subtitle="Popular blockbusters available for complimentary streaming"
        videos={combinedMovies}
        badge="FREE FOR YOU"
      />

      {/* 8. "Marvel / Superhero Universe" */}
      <HotstarRow
        title="Superhero Universe & Multiverse Sagas"
        subtitle="Earth's mightiest heroes defending reality"
        videos={combinedMovies.filter(v => v.tags?.some(t => t.toLowerCase().includes('marvel') || t.toLowerCase().includes('superhero')))}
        badge="MARVEL"
      />
    </div>
  );
};
