import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Search, Sparkles, User, LogOut, Users, ChevronDown, UserPlus } from 'lucide-react';
import { searchService } from '../../services/search.service';
import { useDebounce } from '../../hooks/useDebounce';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { UserAuthModal } from '../auth/UserAuthModal';
import { ProfileSelectorModal } from '../auth/ProfileSelectorModal';
import { userAuthService } from '../../services/userAuth.service';

export const Navbar: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const debouncedQuery = useDebounce(searchQuery, 250);
  const navigate = useNavigate();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const { isAuthenticated, user, activeProfile, logout } = useUserAuthStore();

  useEffect(() => {
    if (debouncedQuery.trim().length >= 2) {
      searchService.getSuggestions(debouncedQuery).then((res) => {
        if (res.success) {
          setSuggestions(res.suggestions || []);
          setShowDropdown(true);
        }
      }).catch(() => {});
    } else {
      setSuggestions([]);
      setShowDropdown(false);
    }
  }, [debouncedQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setShowDropdown(false);
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleLogout = async () => {
    try {
      await userAuthService.logout();
    } catch (e) {}
    logout();
    setShowProfileMenu(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full glass-panel border-b border-white/10 backdrop-blur-xl bg-slate-950/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          
          {/* Brand Logo */}
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/30 group-hover:scale-105 transition-transform duration-200">
              <Play className="w-5 h-5 text-white fill-current ml-0.5" />
            </div>
            <span className="font-display font-extrabold text-xl tracking-tight bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-transparent">
              Stream<span className="text-indigo-400">Pulse</span>
            </span>
          </Link>

          {/* Instant Auto-Suggest Search Bar */}
          <div className="relative flex-1 max-w-xl" ref={dropdownRef}>
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search className="absolute left-3.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movies, series, titles..."
                className="w-full glass-input rounded-full pl-10 pr-4 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 text-white transition-all duration-200"
              />
            </form>

            {/* Auto-suggest Dropdown */}
            {showDropdown && suggestions.length > 0 && (
              <div className="absolute top-full mt-2 w-full glass-panel rounded-2xl border border-white/10 shadow-2xl overflow-hidden z-50 py-2 animate-fadeIn bg-slate-900/90 backdrop-blur-md">
                <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-white/5">
                  <Sparkles className="w-3 h-3 text-indigo-400" /> Instant Suggestions
                </div>
                {suggestions.map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSearchQuery(item);
                      setShowDropdown(false);
                      navigate(`/search?q=${encodeURIComponent(item)}`);
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-indigo-600/20 hover:text-white flex items-center gap-2 transition-colors"
                  >
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Consumer User Account Section */}
          <div className="flex items-center gap-3">
            {isAuthenticated && user ? (
              <div className="relative" ref={profileMenuRef}>
                <button
                  onClick={() => setShowProfileMenu(!showProfileMenu)}
                  className="flex items-center gap-2.5 p-1.5 pr-3 rounded-full glass-panel hover:bg-white/10 border border-white/10 transition duration-200"
                >
                  <img
                    src={activeProfile?.avatar || (activeProfile as any)?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'}
                    alt={activeProfile?.name || 'User'}
                    className="w-8 h-8 rounded-full object-cover border border-indigo-400/50"
                  />
                  <span className="text-xs font-semibold text-slate-200 max-w-[100px] truncate">
                    {activeProfile?.name || 'Profile'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {/* Consumer Profile Dropdown */}
                {showProfileMenu && (
                  <div className="absolute right-0 top-full mt-2 w-56 glass-panel rounded-2xl border border-white/10 shadow-2xl p-2 z-50 bg-slate-950/95 backdrop-blur-xl animate-fadeIn">
                    <div className="px-3 py-2 border-b border-white/5 mb-1">
                      <p className="text-xs font-bold text-white truncate">{user.email}</p>
                      <p className="text-[10px] text-indigo-400">Active Profile: {activeProfile?.name}</p>
                    </div>

                    <button
                      onClick={() => {
                        setShowProfileMenu(false);
                        setIsProfileModalOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-200 hover:bg-indigo-600/20 hover:text-white rounded-xl flex items-center gap-2 transition"
                    >
                      <Users className="w-4 h-4 text-indigo-400" />
                      <span>Switch Profile</span>
                    </button>

                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 rounded-xl flex items-center gap-2 transition mt-1"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition duration-200"
              >
                <User className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Auth Modal */}
      <UserAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={() => {
          setIsAuthModalOpen(false);
          setIsProfileModalOpen(true);
        }}
      />

      {/* Profile Selector Modal */}
      <ProfileSelectorModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </>
  );
};
