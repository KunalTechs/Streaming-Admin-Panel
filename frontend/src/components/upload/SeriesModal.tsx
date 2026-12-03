import React, { useEffect, useState } from 'react';
import { Tv, Save, AlertCircle, Star } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Category } from '../../types/category.types';
import { Series } from '../../types/video.types';
import { videoService } from '../../services/video.service';
import { uploadService } from '../../services/upload.service';
import { useAuthStore } from '../../store/useAuthStore';

interface SeriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  seriesToEdit?: Series | null;
  onSuccess: (series: Series) => void;
}

export const SeriesModal: React.FC<SeriesModalProps> = ({
  isOpen,
  onClose,
  categories,
  seriesToEdit,
  onSuccess,
}) => {
  const { user } = useAuthStore();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setThumbnailFile(null);
    if (seriesToEdit) {
      setTitle(seriesToEdit.title || '');
      setDescription(seriesToEdit.description || '');
      setCategoryId(seriesToEdit.categoryId || '');
      setTagsText(Array.isArray(seriesToEdit.tags) ? seriesToEdit.tags.join(', ') : '');
      setIsFeatured(Boolean(seriesToEdit.isFeatured));
    } else {
      setTitle('');
      setDescription('');
      setCategoryId('');
      setTagsText('Web Series');
      setIsFeatured(false);
    }
  }, [isOpen, seriesToEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Series title is required.');
      return;
    }

    try {
      setSaving(true);
      setError(null);

      let thumbnailKey: string | undefined;
      if (thumbnailFile) {
        const thumbRes = await uploadService.getPresignedUrl(
          thumbnailFile.name,
          thumbnailFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(thumbRes.uploadUrl, thumbnailFile);
        thumbnailKey = thumbRes.fileKey;
      }

      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      if (seriesToEdit) {
        const res = await videoService.updateSeries(seriesToEdit.id, {
          title: title.trim(),
          description,
          categoryId: categoryId || undefined,
          tags,
          isFeatured,
          ...(thumbnailKey ? { thumbnailKey } : {}),
        });
        onSuccess(res.series);
      } else {
        const res = await videoService.createSeries({
          title: title.trim(),
          description,
          categoryId: categoryId || undefined,
          tags,
          isFeatured,
          thumbnailKey,
          adminId: user?.id || (user as any)?._id || 'admin_1',
          adminEmail: user?.email,
        });
        onSuccess(res.series);
      }
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to save Web Series');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={seriesToEdit ? 'Edit Web Series' : 'Create Web Series / TV Show'}
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Input
          label="Series Title"
          placeholder="e.g. Mirzapur, Stranger Things"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <div>
          <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
            Synopsis / Description
          </label>
          <textarea
            rows={3}
            className="w-full glass-input rounded-xl p-3 text-sm"
            placeholder="Describe the storyline, cast, or seasons..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Tags (Comma separated)"
            placeholder="Crime, Thriller, Web Series"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
            Series Cover Poster (Optional)
          </label>
          <input
            type="file"
            accept="image/*"
            className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-600/20 file:text-purple-300 hover:file:bg-purple-600/30"
            onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
          />
        </div>

        <label className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer">
          <input
            type="checkbox"
            checked={isFeatured}
            onChange={(e) => setIsFeatured(e.target.checked)}
            className="rounded border-white/20 bg-slate-900 text-purple-500 focus:ring-purple-500"
          />
          <Star className="w-4 h-4 text-[#FDE7C8]" />
          <div>
            <span className="text-xs font-bold text-white block">Feature in Hero Banner</span>
            <span className="text-[11px] text-slate-400">
              Pin this series in the TV & Home spotlight banner
            </span>
          </div>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={saving} icon={seriesToEdit ? <Save className="w-4 h-4" /> : <Tv className="w-4 h-4" />}>
            {seriesToEdit ? 'Save Series' : 'Create Series'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
