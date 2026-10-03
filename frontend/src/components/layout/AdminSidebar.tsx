import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Video, FolderTree, Activity, LogOut, Shield, Users } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { clsx } from 'clsx';

export const AdminSidebar: React.FC = () => {
  const { logout, user } = useAuthStore();
  const navigate = useNavigate();

  const navItems = [
    { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/admin/videos', label: 'Video Catalog', icon: Video },
    { to: '/admin/categories', label: 'Categories', icon: FolderTree },
    { to: '/admin/users', label: 'Admin Accounts', icon: Users },
    { to: '/admin/health', label: 'System Health', icon: Activity },
  ];


  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  return (
    <aside className="w-64 glass-panel border-r border-white/10 min-h-screen flex flex-col justify-between p-4 shrink-0">
      <div className="space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2 py-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-white leading-none">Admin Studio</h2>
            <span className="text-[10px] font-medium text-indigo-400 uppercase tracking-wider">Enterprise Ops</span>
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
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/25 border border-indigo-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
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
      <div className="pt-4 border-t border-white/10 space-y-3">
        {user && (
          <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/5">
            <p className="text-xs font-semibold text-white truncate">{user.username || user.email}</p>
            <p className="text-[10px] text-indigo-400 capitalize">{user.role} Account</p>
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
