import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, Film, Play } from 'lucide-react';
import { searchService } from '../../services/search.service';
import { SearchItem } from '../../types/search.types';

export const SearchPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!query) return;
    const fetchSearch = async () => {
      try {
        setLoading(true);
        const res = await searchService.searchVideos(query);
        setResults(res.results || []);
      } catch (err) {
        console.error('Search error', err);
      } finally {
        setLoading(false);
      }
    };
    fetchSearch();
  }, [query]);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
          <Search className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">Search Results</h1>
          <p className="text-xs text-slate-400">
            Elasticsearch query: <strong className="text-indigo-400">"{query}"</strong>
          </p>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="glass-panel rounded-3xl p-12 text-center text-slate-400 space-y-3">
          <Film className="w-12 h-12 text-slate-600 mx-auto" />
          <p className="text-sm">No videos found matching your search term.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {results.map((item) => (
            <Link
              key={item.id}
              to={`/watch/${item.id}`}
              className="group glass-panel rounded-2xl overflow-hidden border border-white/10 glass-panel-hover flex flex-col"
            >
              <div className="relative aspect-video bg-slate-900">
                <img
                  src={item.thumbnailUrl || 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=600&q=80'}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Play className="w-10 h-10 text-white fill-current" />
                </div>
              </div>
              <div className="p-4 space-y-1">
                <h3 className="font-bold text-sm text-white group-hover:text-indigo-400 transition-colors">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-400 line-clamp-2">{item.description}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
