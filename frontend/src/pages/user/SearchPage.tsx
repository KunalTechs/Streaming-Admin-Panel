import React, { useEffect, useState, useRef } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { Search, Film, Play, Sparkles, X } from 'lucide-react';
import { searchService } from '../../services/search.service';
import { SearchItem } from '../../types/search.types';
import { useDebounce } from '../../hooks/useDebounce';

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [inputVal, setInputVal] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const debouncedQuery = useDebounce(inputVal, 250);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync state with URL params
  useEffect(() => {
    setInputVal(initialQuery);
  }, [initialQuery]);

  // Suggestions fetching
  useEffect(() => {
    if (debouncedQuery.trim().length >= 2) {
      searchService
        .getSuggestions(debouncedQuery)
        .then((res) => {
          if (res.success) {
            setSuggestions(res.suggestions || []);
            setShowSuggestions(true);
          }
        })
        .catch(() => {});
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [debouncedQuery]);

  // Search results execution
  useEffect(() => {
    if (!initialQuery.trim()) {
      setResults([]);
      return;
    }

    const fetchSearch = async () => {
      try {
        setLoading(true);
        const res = await searchService.searchVideos(initialQuery);
        setResults(res.results || []);
      } catch (err) {
        console.error('Search error', err);
      } finally {
        setLoading(false);
      }
    };
    fetchSearch();
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputVal.trim()) {
      setShowSuggestions(false);
      setSearchParams({ q: inputVal.trim() });
    }
  };

  const handleSuggestionClick = (item: string) => {
    setInputVal(item);
    setShowSuggestions(false);
    setSearchParams({ q: item });
  };

  return (
    <div className="px-6 sm:px-12 py-10 space-y-8 max-w-7xl">
      {/* Search Bar Input Container */}
      <div className="relative max-w-3xl">
        <form onSubmit={handleSubmit} className="relative flex items-center">
          <Search className="absolute left-5 w-5 h-5 text-rose-300/50" />
          <input
            ref={inputRef}
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder="Movies, shows, actors, categories (e.g. Superhero, Extraction)..."
            className="w-full h-14 pl-14 pr-12 rounded-2xl bg-[#140719] border border-purple-900/30 text-rose-100 placeholder-rose-200/40 text-base focus:border-purple-400 focus:bg-[#190822] focus:ring-4 focus:ring-rose-900/30 transition-all outline-none shadow-lg shadow-black/60"
            autoFocus
          />
          {inputVal && (
            <button
              type="button"
              onClick={() => {
                setInputVal('');
                setSearchParams({});
              }}
              className="absolute right-4 w-7 h-7 rounded-full bg-purple-950/50 hover:bg-rose-900/50 flex items-center justify-center text-rose-200 border border-purple-500/20"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>

        {/* Suggestion Dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full mt-2 inset-x-0 rounded-2xl bg-[#190822] border border-purple-500/30 shadow-2xl p-2 z-50 animate-fadeIn backdrop-blur-xl ring-1 ring-purple-950">
            <div className="px-3 py-1.5 text-[10px] font-bold text-rose-300/70 uppercase tracking-wider flex items-center gap-1.5 border-b border-purple-900/20">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Top Matches
            </div>
            {suggestions.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSuggestionClick(item)}
                className="w-full text-left px-4 py-2.5 rounded-xl text-sm text-rose-100/90 hover:bg-purple-950/60 hover:text-white flex items-center gap-2.5 transition"
              >
                <Search className="w-3.5 h-3.5 text-purple-400" />
                <span>{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Query Status / Header */}
      {initialQuery && (
        <div className="space-y-1">
          <h1 className="text-2xl font-bold font-display text-white">
            Results for <span className="bg-gradient-to-r from-purple-400 via-fuchsia-300 to-rose-400 bg-clip-text text-transparent font-extrabold">"{initialQuery}"</span>
          </h1>
          <p className="text-xs text-rose-200/60">
            {loading ? 'Searching Elasticsearch catalog...' : `${results.length} titles found`}
          </p>
        </div>
      )}

      {/* Results Grid or Empty State */}
      {results.length === 0 && initialQuery && !loading ? (
        <div className="rounded-3xl p-16 text-center text-rose-200/60 space-y-4 bg-[#140719] border border-purple-900/20 max-w-3xl shadow-xl">
          <Film className="w-16 h-16 text-purple-900/60 mx-auto" />
          <h3 className="text-lg font-bold text-white">No videos found</h3>
          <p className="text-xs text-rose-200/60 max-w-sm mx-auto">
            Try searching for another title, category like <strong className="text-purple-300">Superhero</strong>, or actor name.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
          {results.map((item) => (
            <Link
              key={item.id}
              to={`/watch/${item.id}`}
              className="group/item block rounded-2xl overflow-hidden bg-[#140719] border border-purple-900/20 hover:border-purple-400/50 shadow-md hover:shadow-2xl hover:shadow-purple-950/70 transition-all duration-300 hover:scale-105"
            >
              <div className="relative aspect-[2/3] bg-[#0b040e]">
                <img
                  src={
                    item.thumbnailUrl ||
                    'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=600&q=80'
                  }
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-600 to-rose-700 text-white flex items-center justify-center shadow-xl shadow-purple-950/80 border border-purple-400/40">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                </div>

                {item.categoryName && (
                  <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-purple-800 to-rose-900 backdrop-blur-md text-rose-100 text-[10px] font-extrabold tracking-wider uppercase border border-purple-400/30 shadow-md">
                    {item.categoryName}
                  </div>
                )}
              </div>

              <div className="p-3 space-y-1">
                <h3 className="font-bold text-xs sm:text-sm text-white group-hover/item:text-purple-300 transition-colors truncate">
                  {item.title}
                </h3>
                <p className="text-[11px] text-rose-200/50 line-clamp-1">
                  {item.description || 'Watch now on Velorix'}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
