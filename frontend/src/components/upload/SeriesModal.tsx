import React, { useEffect, useState } from 'react';
import { Tv, Save, AlertCircle, Star } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { Category } from '../../types/category.types';
import { MATURITY_RATING_OPTIONS, PublishStatus, Series } from '../../types/video.types';
import { videoService } from '../../services/video.service';
import { uploadService } from '../../services/upload.service';
import { useAuthStore } from '../../store/useAuthStore';

const toLocalInputValue = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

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
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [maturityRating, setMaturityRating] = useState('U/A 13+');
  const [isFeatured, setIsFeatured] = useState(false);
  const [heroExpireAt, setHeroExpireAt] = useState('');
  const [publishStatus, setPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [publishAt, setPublishAt] = useState('');
  const [expireAt, setExpireAt] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [backdropFile, setBackdropFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setThumbnailFile(null);
    setBackdropFile(null);
    if (seriesToEdit) {
      setTitle(seriesToEdit.title || '');
      setDescription(seriesToEdit.description || '');
      setCategoryId(seriesToEdit.categoryId || '');
      setTagsText(Array.isArray(seriesToEdit.tags) ? seriesToEdit.tags.join(', ') : '');
      setReleaseYear(String(seriesToEdit.releaseYear || new Date().getFullYear()));
      setMaturityRating(seriesToEdit.maturityRating || 'U/A 13+');
      setIsFeatured(Boolean(seriesToEdit.isFeatured));
      setHeroExpireAt(toLocalInputValue(seriesToEdit.heroExpireAt));
      setPublishStatus((seriesToEdit.publishStatus as PublishStatus) || 'PUBLISHED');
      setPublishAt(toLocalInputValue(seriesToEdit.publishAt));
      setExpireAt(toLocalInputValue(seriesToEdit.expireAt));
    } else {
      setTitle('');
      setDescription('');
      setCategoryId('');
      setTagsText('Web Series');
      setReleaseYear(String(new Date().getFullYear()));
      setMaturityRating('U/A 13+');
      setIsFeatured(false);
      setHeroExpireAt('');
      setPublishStatus('PUBLISHED');
      setPublishAt('');
      setExpireAt('');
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

      let backdropKey: string | undefined;
      if (backdropFile) {
        const bgRes = await uploadService.getPresignedUrl(
          backdropFile.name,
          backdropFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(bgRes.uploadUrl, backdropFile);
        backdropKey = bgRes.fileKey;
      }

      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const parsedYear = parseInt(releaseYear, 10) || new Date().getFullYear();

      if (seriesToEdit) {
        const res = await videoService.updateSeries(seriesToEdit.id, {
          title: title.trim(),
          description,
          categoryId: categoryId || undefined,
          tags,
          releaseYear: parsedYear,
          maturityRating,
          isFeatured,
          heroExpireAt: isFeatured && heroExpireAt ? new Date(heroExpireAt).toISOString() : null,
          publishStatus,
          publishAt: publishStatus === 'SCHEDULED' && publishAt ? new Date(publishAt).toISOString() : null,
          expireAt: expireAt ? new Date(expireAt).toISOString() : null,
          ...(thumbnailKey ? { thumbnailKey } : {}),
          ...(backdropKey ? { backdropKey } : {}),
        });
        onSuccess(res.series);
      } else {
        const res = await videoService.createSeries({
          title: title.trim(),
          description,
          categoryId: categoryId || undefined,
          tags,
          releaseYear: parsedYear,
          maturityRating,
          isFeatured,
          heroExpireAt: isFeatured && heroExpireAt ? new Date(heroExpireAt).toISOString() : undefined,
          publishStatus,
          publishAt: publishStatus === 'SCHEDULED' && publishAt ? new Date(publishAt).toISOString() : undefined,
          expireAt: expireAt ? new Date(expireAt).toISOString() : undefined,
          thumbnailKey,
          backdropKey,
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Release Year"
            type="number"
            min={1950}
            max={2035}
            value={releaseYear}
            onChange={(e) => setReleaseYear(e.target.value)}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Maturity Rating
            </label>
            <select
              className="w-full glass-input rounded-xl p-2.5 text-sm bg-slate-900"
              value={maturityRating}
              onChange={(e) => setMaturityRating(e.target.value)}
            >
              {MATURITY_RATING_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Portrait Poster (2:3)
            </label>
            <input
              type="file"
              accept="image/*"
              className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-600/20 file:text-purple-300 hover:file:bg-purple-600/30"
              onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Widescreen Backdrop (16:9 Hero)
            </label>
            <input
              type="file"
              accept="image/*"
              className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-rose-600/20 file:text-rose-300 hover:file:bg-rose-600/30"
              onChange={(e) => setBackdropFile(e.target.files?.[0] || null)}
            />
          </div>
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

        {isFeatured && (
          <div className="p-3.5 rounded-xl bg-[#8B3DFF]/10 border border-[#8B3DFF]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#FDE7C8] block">Hero Banner Expire At (Optional)</span>
              <span className="text-[11px] text-slate-400">
                Stops featuring in Hero Banner after this date; series remains in TV & Search
              </span>
            </div>
            <input
              type="datetime-local"
              value={heroExpireAt}
              onChange={(e) => setHeroExpireAt(e.target.value)}
              className="px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Release Status
            </label>
            <select
              value={publishStatus}
              onChange={(e) => setPublishStatus(e.target.value as PublishStatus)}
              className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            >
              <option value="PUBLISHED">Published (Live Now)</option>
              <option value="SCHEDULED">Scheduled Release</option>
              <option value="DRAFT">Draft (Hidden)</option>
            </select>
          </div>
          {publishStatus === 'SCHEDULED' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
                Publish At
              </label>
              <input
                type="datetime-local"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </div>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Catalog Expire At (Optional)
            </label>
            <input
              type="datetime-local"
              value={expireAt}
              onChange={(e) => setExpireAt(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
            />
          </div>
        </div>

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
