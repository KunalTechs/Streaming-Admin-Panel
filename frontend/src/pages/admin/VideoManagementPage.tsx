import React, { useEffect, useState } from 'react';
import { Upload, Trash2, Edit3, RefreshCw, Eye, Save } from 'lucide-react';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { Video } from '../../types/video.types';
import { Category } from '../../types/category.types';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { Input } from '../../components/common/Input';
import { UploadModal } from '../../components/upload/UploadModal';

export const VideoManagementPage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Edit Video Modal state
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editTags, setEditTags] = useState('');

  const fetchVideos = async () => {
    try {
      setLoading(true);
      const res = await videoService.getVideos(1, 50, '');
      setVideos(res.videos || []);
    } catch (err) {
      console.error('Failed to load videos', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await categoryService.getCategories();
      setCategories(res.categories || []);
    } catch (err) {
      console.error('Failed to load categories', err);
    }
  };

  useEffect(() => {
    fetchVideos();
    fetchCategories();
  }, []);

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this video? This triggers DB deletion + Kafka event.')) return;
    try {
      await videoService.deleteVideo(id);
      fetchVideos();
    } catch (err) {
      alert('Failed to delete video');
    }
  };

  const openEditModal = (vid: Video) => {
    setEditingVideo(vid);
    setEditTitle(vid.title);
    setEditDescription(vid.description || '');
    setEditCategoryId(vid.categoryId || '');
    setEditTags(vid.tags ? vid.tags.join(', ') : '');
  };

  const handleUpdateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo) return;
    try {
      const tagArray = editTags.split(',').map((t) => t.trim()).filter(Boolean);
      await videoService.updateVideo(editingVideo.id, {
        title: editTitle,
        description: editDescription,
        categoryId: editCategoryId || undefined,
        tags: tagArray,
      });
      setEditingVideo(null);
      fetchVideos();
    } catch (err) {
      alert('Failed to update video');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Video Catalog Management</h1>
          <p className="text-xs text-slate-400">Direct S3 Ingestion, Transcoding Status & Outbox Controls</p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={fetchVideos}>
            Refresh
          </Button>
          <Button variant="primary" icon={<Upload className="w-4 h-4" />} onClick={() => setIsUploadOpen(true)}>
            Upload Video
          </Button>
        </div>
      </div>

      {/* Video Table */}
      <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="p-4">Video / Title</th>
                <th className="p-4">Status</th>
                <th className="p-4">Views</th>
                <th className="p-4">Date</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {videos.map((vid) => (
                <tr key={vid.id} className="hover:bg-white/5 transition-colors">
                  <td className="p-4 flex items-center gap-3">
                    <img
                      src={vid.thumbnailUrl || 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=120&q=80'}
                      alt=""
                      className="w-12 h-8 rounded-lg object-cover bg-slate-800"
                    />
                    <div>
                      <p className="font-bold text-white line-clamp-1">{vid.title}</p>
                      <p className="text-xs text-slate-400 truncate max-w-xs">{vid.filename}</p>
                    </div>
                  </td>

                  <td className="p-4">
                    <Badge status={vid.status || 'READY'} />
                  </td>

                  <td className="p-4 text-xs text-slate-300">
                    <span className="flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5 text-slate-400" /> {vid.views || 0}
                    </span>
                  </td>

                  <td className="p-4 text-xs text-slate-400">
                    {new Date(vid.createdAt || Date.now()).toLocaleDateString()}
                  </td>

                  <td className="p-4 text-right space-x-2">
                    <button
                      onClick={() => openEditModal(vid)}
                      className="p-2 rounded-xl text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 transition"
                      title="Edit Video Metadata"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(vid.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Delete Video"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Video Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="glass-panel w-full max-w-lg p-6 rounded-3xl border border-white/10 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-indigo-400" /> Edit Video Metadata
            </h3>
            <form onSubmit={handleUpdateVideo} className="space-y-4">
              <Input label="Title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-3 outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Category</label>
                <select
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-3 outline-none focus:border-indigo-500"
                >
                  <option value="">No Category Selected</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Tags (Comma separated)"
                placeholder="4k, action, trailer"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
              />
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="glass" onClick={() => setEditingVideo(null)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" icon={<Save className="w-4 h-4" />}>
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UploadModal isOpen={isUploadOpen} onClose={() => setIsUploadOpen(false)} onSuccess={fetchVideos} />
    </div>
  );
};


