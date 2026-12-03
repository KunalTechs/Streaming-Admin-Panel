import React, { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { 
  Home, 
  Search, 
  Tv, 
  Film, 
  Clapperboard, 
  LayoutGrid, 
  Bookmark,
  User, 
  ShieldAlert, 
  LogOut
} from 'lucide-react';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { resolveViewerProfileId, useWatchlistStore } from '../../store/useWatchlistStore';
import { UserAuthModal } from '../auth/UserAuthModal';
import { ProfileSelectorModal } from '../auth/ProfileSelectorModal';
import { VelorixLogo, VelorixWordmark } from '../common/VelorixLogo';

interface HotstarSidebarProps {
  onCategoryClick?: (categoryId: string) => void;
}

export const HotstarSidebar: React.FC<HotstarSidebarProps> = () => {
  const { isAuthenticated, user, activeProfile, logout } = useUserAuthStore();
  const viewerProfileId = resolveViewerProfileId(activeProfile?._id, user?.id);
  const { videoIds, fetchWatchlist } = useWatchlistStore();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const location = useLocation();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    fetchWatchlist(viewerProfileId);
  }, [viewerProfileId, fetchWatchlist]);

  // Active navigation determination
  const filterParam = searchParams.get('filter');
  const pathSegment = location.pathname.replace(/^\//, '');

  const currentTab = location.pathname === '/search'
    ? 'search'
    : filterParam || pathSegment || 'home';

  const navItems = [
    { id: 'home', name: 'Home', icon: Home, path: '/?filter=home' },
    { id: 'search', name: 'Search', icon: Search, path: '/search' },
    { id: 'tv', name: 'TV', icon: Tv, path: '/?filter=tv' },
    { id: 'movies', name: 'Movies', icon: Film, path: '/?filter=movies' },
    { id: 'trailers', name: 'Trailers', icon: Clapperboard, path: '/?filter=trailers' },
    { id: 'categories', name: 'Categories', icon: LayoutGrid, path: '/?filter=categories' },
    { id: 'watchlist', name: 'Watchlist', icon: Bookmark, path: '/?filter=watchlist', count: videoIds.length },
  ];

  const handleProfileClick = () => {
    if (!isAuthenticated) {
      setIsAuthModalOpen(true);
    } else {
      setIsProfileModalOpen(true);
    }
  };

  return (
    <>
      <aside 
        className="fixed top-0 bottom-0 left-0 w-[72px] hover:w-64 z-50 transition-all duration-300 ease-in-out bg-[#10030b]/92 hover:bg-[#140410]/98 backdrop-blur-2xl border-r border-purple-500/15 shadow-2xl shadow-black/80 flex flex-col justify-between py-6 px-3 group overflow-hidden select-none"
      >
        {/* Bespoke Velorix Brand Logo */}
        <div className="space-y-6">
          <Link to="/" className="flex items-center gap-3 px-0.5 py-1 text-white group/logo overflow-hidden">
            <VelorixLogo size="md" variant="badge" showText={false} />
            <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 whitespace-nowrap">
              <VelorixWordmark size="sm" showProgressLine={true} />
            </div>
          </Link>

          {/* Navigation Items */}
          <nav className="space-y-1.5 pt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id || (item.id === 'home' && (currentTab === '' || currentTab === 'home'));

              return (
                <Link
                  key={item.id}
                  to={item.path}
                  className={`flex items-center gap-4 px-3.5 py-3 rounded-2xl text-sm font-medium transition-all duration-200 group/nav ${
                    isActive
                      ? 'text-white bg-gradient-to-r from-purple-900/40 via-rose-950/40 to-purple-900/20 border border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.25)]'
                      : 'text-rose-100/60 hover:text-white hover:bg-purple-950/30 hover:border hover:border-purple-500/10'
                  }`}
                >
                  <Icon className={`w-5 h-5 shrink-0 transition-transform duration-200 ${isActive ? 'text-purple-300 scale-110 drop-shadow-[0_0_8px_rgba(192,132,252,0.8)]' : 'group-hover/nav:scale-110 text-rose-200/70 group-hover/nav:text-purple-300'}`} />
                  <span className={`opacity-0 group-hover:opacity-100 transition-opacity duration-300 whitespace-nowrap text-sm font-semibold tracking-wide flex-1 ${isActive ? 'text-white font-bold' : ''}`}>
                    {item.name}
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 px-2 py-0.5 rounded-full bg-gradient-to-r from-purple-700 to-rose-700 text-[10px] font-extrabold text-white">
                      {item.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Section: My Space / Account & Admin Switcher */}
        <div className="space-y-2 border-t border-purple-900/20 pt-4">
          {/* User Account / My Space */}
          <button
            onClick={handleProfileClick}
            className="w-full flex items-center gap-3.5 px-3 py-2.5 rounded-2xl text-rose-100/70 hover:text-white hover:bg-purple-950/30 transition duration-200 text-left border border-transparent hover:border-purple-500/20"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden bg-[#1c0822] border border-purple-500/30 flex items-center justify-center shrink-0 shadow-inner">
              {activeProfile?.avatar ? (
                <img 
                  src={activeProfile.avatar} 
                  alt={activeProfile.name || 'User'} 
                  className="w-full h-full object-cover" 
                />
              ) : (
                <User className="w-4 h-4 text-rose-200" />
              )}
            </div>
            <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 overflow-hidden whitespace-nowrap leading-tight">
              <div className="text-xs font-bold text-white truncate">
                {isAuthenticated ? activeProfile?.name || user?.email || 'My Space' : 'Sign In'}
              </div>
              <div className="text-[10px] text-rose-200/60 truncate">
                {isAuthenticated ? 'Manage Profiles' : 'Click to Login'}
              </div>
            </div>
          </button>

          {/* Admin Studio Portal Quick Link */}
          <Link
            to="/admin/dashboard"
            className="flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl text-rose-300/50 hover:text-purple-300 hover:bg-purple-950/40 transition duration-200 border border-transparent hover:border-purple-500/20"
            title="Switch to Admin Studio"
          >
            <ShieldAlert className="w-5 h-5 shrink-0 text-purple-400" />
            <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 whitespace-nowrap text-xs font-semibold">
              Admin Studio
            </span>
          </Link>
        </div>
      </aside>

      {/* Global Consumer Modals */}
      <UserAuthModal 
        isOpen={isAuthModalOpen} 
        onClose={() => setIsAuthModalOpen(false)} 
      />
      
      <ProfileSelectorModal 
        isOpen={isProfileModalOpen} 
        onClose={() => setIsProfileModalOpen(false)} 
      />
    </>
  );
};
