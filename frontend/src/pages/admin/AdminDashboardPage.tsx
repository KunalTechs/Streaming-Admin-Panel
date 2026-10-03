import React, { useState } from 'react';
import { Video, FolderTree, Upload, Activity, Film } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { UploadModal } from '../../components/upload/UploadModal';
import { DeepHealthWidget } from '../../components/health/DeepHealthWidget';

export const AdminDashboardPage: React.FC = () => {
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  return (
    <div className="space-y-8">
      {/* Dashboard Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Dashboard Overview</h1>
          <p className="text-xs text-slate-400">Stream Processing & System Controls</p>
        </div>

        <Button
          variant="primary"
          icon={<Upload className="w-4 h-4" />}
          onClick={() => setIsUploadOpen(true)}
        >
          Upload New Video
        </Button>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Video Catalog</span>
            <Video className="w-5 h-5 text-indigo-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">124</p>
          <p className="text-[11px] text-emerald-400 font-medium">HLS ABR Streams active</p>
        </div>

        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Categories</span>
            <FolderTree className="w-5 h-5 text-violet-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">8</p>
          <p className="text-[11px] text-slate-400">Cached via Redis Sentinel</p>
        </div>

        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Gateway Latency</span>
            <Activity className="w-5 h-5 text-emerald-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">&lt; 1ms</p>
          <p className="text-[11px] text-emerald-400 font-medium">Fast-write telemetry pulse</p>
        </div>
      </div>

      {/* Deep System Observability Widget */}
      <DeepHealthWidget />

      {/* Upload Dialog */}
      <UploadModal isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} />
    </div>
  );
};
