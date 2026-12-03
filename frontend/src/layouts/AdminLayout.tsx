import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminNavbar } from '../components/layout/AdminNavbar';

export const AdminLayout: React.FC = () => {
  const { isAuthenticated } = useAuthStore();

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <div className="min-h-screen flex bg-[#10030b] text-slate-100 overflow-x-hidden relative">
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-[18%] -left-[10%] w-[480px] h-[480px] rounded-full bg-[#8B3DFF]/10 blur-[150px]" />
        <div className="absolute -bottom-[18%] -right-[10%] w-[480px] h-[480px] rounded-full bg-[#E11D48]/10 blur-[150px]" />
      </div>
      <div className="relative z-10 flex w-full min-w-0">
        <AdminSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <AdminNavbar />
          <main className="flex-1 p-6 overflow-y-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
};
