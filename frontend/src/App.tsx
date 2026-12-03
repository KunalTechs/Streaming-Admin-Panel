import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { HomePage } from './pages/user/HomePage';
import { WatchPage } from './pages/user/WatchPage';
import { SearchPage } from './pages/user/SearchPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { VideoManagementPage } from './pages/admin/VideoManagementPage';
import { CategoryManagementPage } from './pages/admin/CategoryManagementPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { SystemHealthPage } from './pages/admin/SystemHealthPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        {/* User Cinema Portal */}
        <Route path="/" element={<UserLayout />}>
          <Route index element={<HomePage />} />
          <Route path="tv" element={<HomePage />} />
          <Route path="movies" element={<HomePage />} />
          <Route path="trailers" element={<HomePage />} />
          <Route path="categories" element={<HomePage />} />
          <Route path="watchlist" element={<HomePage />} />
          <Route path="watch/:id" element={<WatchPage />} />
          <Route path="search" element={<SearchPage />} />
        </Route>

        {/* Admin Login */}
        <Route path="/admin/login" element={<AdminLoginPage />} />

        {/* Protected Admin Control Panel */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="videos" element={<VideoManagementPage />} />
          <Route path="categories" element={<CategoryManagementPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="health" element={<SystemHealthPage />} />
        </Route>


        {/* 404 Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
