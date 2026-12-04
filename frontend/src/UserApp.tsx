import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { UserLayout } from './layouts/UserLayout';
import { HomePage } from './pages/user/HomePage';
import { WatchPage } from './pages/user/WatchPage';
import { SearchPage } from './pages/user/SearchPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const UserApp: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        {/* Consumer Cinema Portal */}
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

        {/* 404 Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
};

export default UserApp;
