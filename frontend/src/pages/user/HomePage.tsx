import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Sparkles, Film, Eye } from 'lucide-react';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { Video } from '../../types/video.types';
import { Category } from '../../types/category.types';
import { Badge } from '../../components/common/Badge';

export const HomePage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [vRes, cRes] = await Promise.all([
          videoService.getVideos(1, 20, '', activeCategory),
          categoryService.getCategories(),
        ]);
        setVideos(vRes.videos || []);
        setCategories(cRes.categories || []);
      } catch (err) {
        console.error('Failed to load home content', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [activeCategory]);

  const heroVideo = videos[0];

  return (
    <div className="space-y-10 pb-12">
      {/* Netflix-Style Hero Banner */}
      {heroVideo && (
        <div className="relative w-full rounded-3xl overflow-hidden glass-panel border border-white/10 shadow-2xl group min-h-[380px] flex items-end p-8 sm:p-12">
          {/* Background Image Overlay */}
          <div
            className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
            style={{
              backgroundImage: `url(${heroVideo.thumbnailUrl || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1600&q=80'})`,
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />

          {/* Hero Content */}
          <div className="relative z-10 max-w-2xl space-y-4">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-indigo-600/80 backdrop-blur-md text-xs font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-300" /> Featured Stream
              </span>
              <Badge status={heroVideo.status || 'READY'} />
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              {heroVideo.title}
            </h1>

            <p className="text-sm text-slate-300 line-clamp-2">{heroVideo.description}</p>

            <div className="flex items-center gap-4 pt-2">
              <Link
                to={`/watch/${heroVideo.id}`}
                className="px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center gap-2.5 shadow-xl shadow-indigo-500/30 hover:scale-105 transition-all"
              >
                <Play className="w-4 h-4 fill-current" /> Watch Now (HLS ABR)
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Category Pill Filters */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
          <Film className="w-5 h-5 text-indigo-400" /> Browse Categories
        </h2>

        <div className="flex items-center gap-2.5 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => setActiveCategory('')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              activeCategory === ''
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/25'
                : 'glass-panel text-slate-300 hover:text-white hover:bg-white/10'
            }`}
          >
            All Videos
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                activeCategory === cat.id
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/25'
                  : 'glass-panel text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Video Cards Grid */}
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white tracking-wide">Stream Catalog</h2>

        {videos.length === 0 ? (
          <div className="glass-panel rounded-3xl p-12 text-center text-slate-400 space-y-3">
            <Film className="w-12 h-12 text-slate-600 mx-auto" />
            <p className="text-sm">No videos found for this category.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {videos.map((vid) => (
              <Link
                key={vid.id}
                to={`/watch/${vid.id}`}
                className="group glass-panel rounded-2xl overflow-hidden border border-white/10 glass-panel-hover flex flex-col"
              >
                {/* Thumbnail */}
                <div className="relative aspect-video bg-slate-900 overflow-hidden">
                  <img
                    src={vid.thumbnailUrl || 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=600&q=80'}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/50 transform group-hover:scale-110 transition-transform">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                  <div className="absolute top-2 right-2">
                    <Badge status={vid.status || 'READY'} />
                  </div>
                </div>

                {/* Card Info */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                  <h3 className="font-bold text-sm text-white group-hover:text-indigo-400 transition-colors line-clamp-1">
                    {vid.title}
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-2">{vid.description || 'No description'}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5 text-slate-400" /> {vid.views || 0} views
                    </span>
                    <span>{new Date(vid.createdAt || Date.now()).toLocaleDateString()}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
