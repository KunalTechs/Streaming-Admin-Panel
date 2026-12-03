import React from 'react';
import { Outlet } from 'react-router-dom';
import { HotstarSidebar } from '../components/layout/HotstarSidebar';

export const UserLayout: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#10030b] text-slate-100 flex overflow-x-hidden font-sans relative selection:bg-purple-600 selection:text-white">
      {/* Ambient Velvet Lighting - Velorix Violet & Royal Maroon Aura */}
      <div className="fixed top-0 left-1/4 w-[620px] h-[620px] bg-[#8B3DFF]/12 rounded-full blur-[150px] pointer-events-none -z-10" />
      <div className="fixed bottom-1/4 right-10 w-[520px] h-[520px] bg-[#BE123C]/14 rounded-full blur-[160px] pointer-events-none -z-10" />

      {/* Velorix Interactive Left Sidebar Navigation Rail */}
      <HotstarSidebar />

      {/* Main Full-Bleed Content Area */}
      <div className="flex-1 w-full pl-[72px] min-h-screen flex flex-col bg-transparent">
        <main className="flex-1 w-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
