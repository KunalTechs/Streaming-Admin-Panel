import React, { useState } from 'react';
import { Upload, Film, Image as ImageIcon, CheckCircle2, AlertCircle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { uploadService } from '../../services/upload.service';
import { videoService } from '../../services/video.service';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Category } from '../../types/category.types';
import { TranscodeProgress } from './TranscodeProgress';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [createdVideoId, setCreatedVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { categories } = useCategoryStore();
  const { user } = useAuthStore();

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile || !title.trim()) {
      setError('Title and Video file are required.');
      return;
    }

    try {
      setUploading(true);
      setError(null);
      setUploadPercent(5);

      // 1. Upload Video Direct to MinIO S3 via Presigned URL
      const { uploadUrl, fileKey } = await uploadService.getPresignedUrl(videoFile.name, videoFile.type);
      setUploadPercent(15);

      await uploadService.uploadFileDirectToUrl(uploadUrl, videoFile, (percent) => {
        setUploadPercent(15 + Math.round((percent * 0.7)));
      });

      // 2. Upload Thumbnail (Optional)
      let thumbnailKey = '';
      if (thumbnailFile) {
        const thumbRes = await uploadService.getPresignedUrl(thumbnailFile.name, thumbnailFile.type);
        await uploadService.uploadFileDirectToUrl(thumbRes.uploadUrl, thumbnailFile);
        thumbnailKey = thumbRes.fileKey;
      }

      setUploadPercent(90);

      // 3. Post Metadata to Video Service (Triggers Atomic DB Transaction & Outbox Kafka Event)
      const res = await videoService.uploadMetadata({
        title,
        description,
        fileKey,
        thumbnailKey: thumbnailKey || undefined,
        categoryId: categoryId || undefined,
        adminId: user?.id || 'admin_1',
      });

      setUploadPercent(100);
      setCreatedVideoId(res.video.id);

      if (onSuccess) onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Upload New Video" maxWidth="xl">
      {createdVideoId ? (
        <div className="space-y-6 text-center py-4">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-lg font-bold text-white">Video Upload Complete!</h4>
            <p className="text-xs text-slate-400 mt-1">
              Your video metadata has been stored in MySQL & Transactional Outbox.
            </p>
          </div>

          {/* SSE Live Transcoding Stream Component */}
          <TranscodeProgress videoId={createdVideoId} onComplete={() => {}} />

          <Button
            variant="primary"
            className="w-full"
            onClick={() => {
              setCreatedVideoId(null);
              onClose();
            }}
          >
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleUpload} className="space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Input
            label="Video Title"
            placeholder="e.g. Cyberpunk 2077 Gameplay 4K ABR"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              className="w-full glass-input rounded-xl p-3 text-sm"
              placeholder="Provide video summary..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Category
            </label>
            <select
              className="w-full glass-input rounded-xl p-2.5 text-sm bg-slate-900"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Select Category...</option>
              {categories.map((cat: Category) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Video Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Video File (MP4, MKV, MOV)
            </label>
            <div className="border-2 border-dashed border-white/10 rounded-2xl p-6 text-center hover:border-indigo-500/50 transition cursor-pointer bg-white/5">
              <input
                type="file"
                accept="video/*"
                className="hidden"
                id="video-upload-input"
                onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
              />
              <label htmlFor="video-upload-input" className="cursor-pointer space-y-2 block">
                <Film className="w-8 h-8 text-indigo-400 mx-auto" />
                <span className="text-xs font-medium text-slate-300 block">
                  {videoFile ? videoFile.name : 'Click to select or drag video file'}
                </span>
              </label>
            </div>
          </div>

          {/* Thumbnail Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Poster Thumbnail (Optional)
            </label>
            <input
              type="file"
              accept="image/*"
              className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600/20 file:text-indigo-400 hover:file:bg-indigo-600/30"
              onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
            />
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Uploading direct to S3...</span>
                <span>{uploadPercent}%</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-200"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={onClose} type="button">
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={uploading} icon={<Upload className="w-4 h-4" />}>
              Start Ingestion
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
