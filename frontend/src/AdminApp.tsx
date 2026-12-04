import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AdminLayout } from './layouts/AdminLayout';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { VideoManagementPage } from './pages/admin/VideoManagementPage';
import { CategoryManagementPage } from './pages/admin/CategoryManagementPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { SystemHealthPage } from './pages/admin/SystemHealthPage';
import { AdminEngagementPage } from './pages/admin/AdminEngagementPage';
import { AdminMerchandisingPage } from './pages/admin/AdminMerchandisingPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const AdminApp: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        {/* Dedicated Admin Login */}
        <Route path="/login" element={<AdminLoginPage />} />
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />

        {/* Protected Admin Operations Studio */}
        <Route path="/" element={<AdminLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="videos" element={<VideoManagementPage />} />
          <Route path="merchandising" element={<AdminMerchandisingPage />} />
          <Route path="engagement" element={<AdminEngagementPage />} />
          <Route path="categories" element={<CategoryManagementPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="health" element={<SystemHealthPage />} />
        </Route>

        {/* Compatibility aliases for bookmarked /admin/* routes inside Admin Studio */}
        <Route path="/admin/*" element={<Navigate to="/dashboard" replace />} />

        {/* 404 Fallback */}
        <Route path="*" element={<NotFoundPage homeTo="/dashboard" />} />
      </Routes>
    </BrowserRouter>
  );
};

export default AdminApp;
