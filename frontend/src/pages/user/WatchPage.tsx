import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Shield, Eye, Calendar, Tag } from 'lucide-react';
import { HlsPlayer } from '../../components/player/HlsPlayer';
import { videoService } from '../../services/video.service';
import { Video } from '../../types/video.types';
import { Badge } from '../../components/common/Badge';

export const WatchPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<Video | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    const fetchVideo = async () => {
      try {
        setLoading(true);
        const fetchedVideo = await videoService.getVideoById(id);
        setVideo(fetchedVideo);
      } catch (err) {
        console.error('Error loading video', err);
      } finally {
        setLoading(false);
      }
    };

    fetchVideo();
  }, [id]);

  if (!video) return null;

  return (
    <div className="space-y-6 pb-12">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Catalog
      </Link>

      {/* Enterprise Multi-Variant HLS Player */}
      <HlsPlayer
        src={video.hlsUrl || video.url}
        videoId={video.id}
        posterUrl={video.thumbnailUrl || undefined}
      />


      {/* Video Details */}
      <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge status={video.status || 'READY'} />
              <span className="text-xs font-semibold text-indigo-400 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" /> AES-128 DRM Encrypted
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{video.title}</h1>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <Eye className="w-4 h-4 text-slate-400" /> {video.views || 0} Views
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="w-4 h-4 text-slate-400" /> {new Date(video.createdAt || Date.now()).toLocaleDateString()}
            </span>
          </div>
        </div>

        <p className="text-sm text-slate-300 border-t border-white/5 pt-4 leading-relaxed">
          {video.description || 'No description provided.'}
        </p>

        {video.tags && video.tags.length > 0 && (
          <div className="flex items-center gap-2 pt-2">
            <Tag className="w-3.5 h-3.5 text-indigo-400" />
            <div className="flex flex-wrap gap-1.5">
              {video.tags.map((tag, idx) => (
                <span key={idx} className="px-2.5 py-0.5 rounded-full bg-white/5 text-[11px] text-slate-300 border border-white/5">
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
