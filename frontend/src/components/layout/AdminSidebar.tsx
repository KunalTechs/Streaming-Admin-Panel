import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Video, FolderTree, Activity, LogOut, Users, BarChart3, Sparkles } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { clsx } from 'clsx';
import { VelorixLogo, VelorixWordmark } from '../common/VelorixLogo';

export const AdminSidebar: React.FC = () => {
  const { logout, user } = useAuthStore();
  const navigate = useNavigate();

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/videos', label: 'Video & Series Catalog', icon: Video },
    { to: '/merchandising', label: 'Merchandising & Hero', icon: Sparkles },
    { to: '/engagement', label: 'Engagement & Live', icon: BarChart3 },
    { to: '/categories', label: 'Categories', icon: FolderTree },
    { to: '/users', label: 'Users & Audit Logs', icon: Users },
    { to: '/health', label: 'Health, Search & Jobs', icon: Activity },
  ];


  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className="w-64 bg-[#140410]/95 backdrop-blur-2xl border-r border-white/[0.08] min-h-screen flex flex-col justify-between p-4 shrink-0">
      <div className="space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2 py-3 border-b border-white/[0.08]">
          <VelorixLogo size="sm" variant="badge" showText={false} />
          <div className="min-w-0">
            <VelorixWordmark size="sm" showProgressLine={false} subtitle="Operations Studio" />
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200',
                    isActive
                      ? 'bg-gradient-to-r from-[#8B3DFF]/85 to-[#E11D48]/80 text-white shadow-lg shadow-[#8B3DFF]/25 border border-[#8B3DFF]/40'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  )
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Admin User Info & Logout */}
      <div className="pt-4 border-t border-white/[0.08] space-y-3">
        {user && (
          <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <p className="text-xs font-semibold text-white truncate">{user.username || user.email}</p>
            <p className="text-[10px] text-[#FDE7C8]/85 capitalize">{user.role} Account</p>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-rose-400 hover:text-white hover:bg-rose-500/10 transition-colors border border-transparent hover:border-rose-500/20"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};
