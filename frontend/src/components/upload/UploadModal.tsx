import React, { useEffect, useState } from 'react';
import {
  Upload,
  Film,
  Tv,
  Clapperboard,
  CheckCircle2,
  AlertCircle,
  Subtitles,
  X,
  Plus,
  Star,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { uploadService } from '../../services/upload.service';
import { videoService } from '../../services/video.service';
import { categoryService } from '../../services/category.service';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Category } from '../../types/category.types';
import { ContentType, MATURITY_RATING_OPTIONS, PublishStatus, Series } from '../../types/video.types';
import { TranscodeProgress } from './TranscodeProgress';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultContentType?: ContentType;
  defaultSeriesId?: string;
}

interface SubtitleAttachment {
  id: string;
  file: File;
  language: string;
  label: string;
}

const SUBTITLE_LANGUAGES = [
  { code: 'eng', label: 'English' },
  { code: 'hin', label: 'Hindi' },
  { code: 'jpn', label: 'Japanese' },
  { code: 'tam', label: 'Tamil' },
  { code: 'tel', label: 'Telugu' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'kor', label: 'Korean' },
  { code: 'deu', label: 'German' },
];

const CONTENT_TYPE_OPTIONS: {
  value: ContentType;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { value: 'MOVIE', label: 'Movie', hint: 'Home + Movies tab', icon: Film },
  { value: 'SERIES', label: 'Web Series / TV', hint: 'Home + TV Shows tab', icon: Tv },
  { value: 'TRAILER', label: 'Trailer / Clip', hint: 'Home + Trailers tab', icon: Clapperboard },
];

function guessLanguageFromFileName(fileName: string): { code: string; label: string } {
  const lower = fileName.toLowerCase();
  if (lower.includes('hin') || lower.includes('hindi')) return { code: 'hin', label: 'Hindi' };
  if (lower.includes('jpn') || lower.includes('jap')) return { code: 'jpn', label: 'Japanese' };
  if (lower.includes('tam') || lower.includes('tamil')) return { code: 'tam', label: 'Tamil' };
  if (lower.includes('tel') || lower.includes('telugu')) return { code: 'tel', label: 'Telugu' };
  if (lower.includes('spa') || lower.includes('spanish')) return { code: 'spa', label: 'Spanish' };
  if (lower.includes('fre') || lower.includes('fra') || lower.includes('french')) return { code: 'fra', label: 'French' };
  if (lower.includes('kor') || lower.includes('korean')) return { code: 'kor', label: 'Korean' };
  if (lower.includes('ger') || lower.includes('deu')) return { code: 'deu', label: 'German' };
  return { code: 'eng', label: 'English' };
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  defaultContentType = 'MOVIE',
  defaultSeriesId = '',
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contentType, setContentType] = useState<ContentType>(defaultContentType);
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [maturityRating, setMaturityRating] = useState('U/A 13+');
  const [isFeatured, setIsFeatured] = useState(false);
  const [heroExpireAt, setHeroExpireAt] = useState('');
  const [publishStatus, setPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [publishAt, setPublishAt] = useState('');
  const [expireAt, setExpireAt] = useState('');
  const [durationLabel, setDurationLabel] = useState('');

  // Multi-Episode Series States
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [seriesId, setSeriesId] = useState(defaultSeriesId);
  const [seasonNumber, setSeasonNumber] = useState('1');
  const [episodeNumber, setEpisodeNumber] = useState('1');
  const [showInlineSeriesCreate, setShowInlineSeriesCreate] = useState(false);
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesDescription, setNewSeriesDescription] = useState('');
  const [creatingSeries, setCreatingSeries] = useState(false);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [backdropFile, setBackdropFile] = useState<File | null>(null);
  const [subtitleFiles, setSubtitleFiles] = useState<SubtitleAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [createdVideoId, setCreatedVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { categories, setCategories } = useCategoryStore();
  const { user } = useAuthStore();

  // Keep modal defaults synced and load fresh categories + series list when opened
  useEffect(() => {
    if (!isOpen) return;

    setError(null);
    setContentType(defaultSeriesId ? 'SERIES' : defaultContentType);
    setSeriesId(defaultSeriesId || '');

    const loadDropdownData = async () => {
      try {
        const [catRes, serRes] = await Promise.all([
          categoryService.getCategories().catch(() => null),
          videoService.getSeriesList().catch(() => null),
        ]);
        if (catRes?.categories) setCategories(catRes.categories);
        if (serRes?.series) setSeriesList(serRes.series);
      } catch {
        // Non-blocking fallback
      }
    };

    loadDropdownData();
  }, [isOpen, defaultContentType, defaultSeriesId, setCategories]);

  // Suggest next episode number automatically when choosing an existing series
  useEffect(() => {
    if (!seriesId || seriesList.length === 0) return;
    const selected = seriesList.find((s) => s.id === seriesId);
    if (selected?.episodes && selected.episodes.length > 0) {
      const maxSeason = Math.max(...selected.episodes.map((e) => e.seasonNumber || 1));
      const epsInSeason = selected.episodes.filter((e) => (e.seasonNumber || 1) === maxSeason);
      const maxEp = Math.max(...epsInSeason.map((e) => e.episodeNumber || 0));
      setSeasonNumber(String(maxSeason));
      setEpisodeNumber(String(maxEp + 1));
    } else {
      setSeasonNumber('1');
      setEpisodeNumber('1');
    }
  }, [seriesId, seriesList]);

  const handleCreateInlineSeries = async () => {
    if (!newSeriesTitle.trim()) {
      setError('Enter a name for the new Web Series.');
      return;
    }

    try {
      setCreatingSeries(true);
      setError(null);
      const parsedTags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await videoService.createSeries({
        title: newSeriesTitle.trim(),
        description: newSeriesDescription.trim(),
        categoryId: categoryId || undefined,
        tags: parsedTags.length > 0 ? parsedTags : ['Web Series'],
        adminId: user?.id || (user as any)?._id || 'admin_1',
        adminEmail: user?.email,
      });

      setSeriesList((prev) => [res.series, ...prev]);
      setSeriesId(res.series.id);
      setNewSeriesTitle('');
      setNewSeriesDescription('');
      setShowInlineSeriesCreate(false);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to create Web Series');
    } finally {
      setCreatingSeries(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setTagsText('');
    setDurationLabel('');
    setReleaseYear(String(new Date().getFullYear()));
    setMaturityRating('U/A 13+');
    setIsFeatured(false);
    setHeroExpireAt('');
    setPublishStatus('PUBLISHED');
    setPublishAt('');
    setExpireAt('');
    setVideoFile(null);
    setThumbnailFile(null);
    setBackdropFile(null);
    setSubtitleFiles([]);
    setUploadPercent(0);
    setShowInlineSeriesCreate(false);
  };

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
      const { uploadUrl, fileKey } = await uploadService.getPresignedUrl(
        videoFile.name,
        videoFile.type,
        'raw-videos'
      );
      setUploadPercent(15);

      await uploadService.uploadFileDirectToUrl(uploadUrl, videoFile, (percent) => {
        setUploadPercent(15 + Math.round(percent * 0.7));
      });

      // 2. Upload Portrait Thumbnail & Widescreen Backdrop (Optional)
      let thumbnailKey = '';
      if (thumbnailFile) {
        const thumbRes = await uploadService.getPresignedUrl(
          thumbnailFile.name,
          thumbnailFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(thumbRes.uploadUrl, thumbnailFile);
        thumbnailKey = thumbRes.fileKey;
      }

      let backdropKey = '';
      if (backdropFile) {
        const bgRes = await uploadService.getPresignedUrl(
          backdropFile.name,
          backdropFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(bgRes.uploadUrl, backdropFile);
        backdropKey = bgRes.fileKey;
      }

      // 3. Upload External Subtitles (Optional .srt / .vtt / .ass)
      const uploadedSubtitles: { fileKey: string; language: string; label?: string }[] = [];
      for (const sub of subtitleFiles) {
        const subRes = await uploadService.getPresignedUrl(sub.file.name, undefined, 'raw-subtitles');
        await uploadService.uploadFileDirectToUrl(subRes.uploadUrl, sub.file);
        uploadedSubtitles.push({
          fileKey: subRes.fileKey,
          language: sub.language,
          label: sub.label,
        });
      }

      setUploadPercent(90);

      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      // 4. Post Metadata to Video Service (Triggers Atomic DB Transaction & Outbox Kafka Event)
      const res = await videoService.uploadMetadata({
        title: title.trim(),
        description,
        fileKey,
        thumbnailKey: thumbnailKey || undefined,
        backdropKey: backdropKey || undefined,
        releaseYear: parseInt(releaseYear, 10) || new Date().getFullYear(),
        maturityRating,
        categoryId: categoryId || undefined,
        tags,
        contentType,
        isFeatured,
        heroExpireAt: isFeatured && heroExpireAt ? new Date(heroExpireAt).toISOString() : undefined,
        publishStatus,
        publishAt: publishStatus === 'SCHEDULED' && publishAt ? new Date(publishAt).toISOString() : undefined,
        expireAt: expireAt ? new Date(expireAt).toISOString() : undefined,
        durationLabel: durationLabel.trim() || undefined,
        seriesId: contentType === 'SERIES' && seriesId ? seriesId : undefined,
        seasonNumber:
          contentType === 'SERIES' && seasonNumber ? parseInt(seasonNumber, 10) : undefined,
        episodeNumber:
          contentType === 'SERIES' && episodeNumber ? parseInt(episodeNumber, 10) : undefined,
        adminId: user?.id || (user as any)?._id || 'admin_1',
        subtitles: uploadedSubtitles.length > 0 ? uploadedSubtitles : undefined,
      });

      setUploadPercent(100);
      setCreatedVideoId(res.video.id);
      resetForm();

      if (onSuccess) onSuccess();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Upload & Publish Content" maxWidth="xl">
      {createdVideoId ? (
        <div className="space-y-6 text-center py-4">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div>
            <h4 className="text-lg font-bold text-white">Video Upload Complete!</h4>
            <p className="text-xs text-slate-400 mt-1">
              Your stream has been routed to the selected section and queued for HLS transcoding.
            </p>
          </div>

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

          {/* Portal Section / Content Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase">
              Target Section / Content Type
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {CONTENT_TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = contentType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setContentType(opt.value)}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[#8B3DFF]/30 to-[#E11D48]/30 border-[#8B3DFF] text-white shadow-lg shadow-[#8B3DFF]/15'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-[#8B3DFF] text-white' : 'bg-white/5 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold block truncate">{opt.label}</span>
                      <span className="text-[10px] text-slate-400 block truncate">{opt.hint}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Series Assignment + Season / Episode Controls */}
          {contentType === 'SERIES' && (
            <div className="p-4 rounded-2xl bg-[#1a081d]/80 border border-purple-500/25 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
                  <Tv className="w-3.5 h-3.5 text-rose-400" /> Web Series / Season & Episode
                </label>
                <button
                  type="button"
                  onClick={() => setShowInlineSeriesCreate((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FDE7C8] hover:text-white px-2.5 py-1 rounded-lg bg-white/[0.06] border border-[#FDE7C8]/25 transition"
                >
                  <Plus className="w-3 h-3" />
                  {showInlineSeriesCreate ? 'Cancel New Series' : 'Create New Web Series'}
                </button>
              </div>

              {showInlineSeriesCreate ? (
                <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-2.5">
                  <Input
                    label="New Series Name"
                    placeholder="e.g. Mirzapur"
                    value={newSeriesTitle}
                    onChange={(e) => setNewSeriesTitle(e.target.value)}
                  />
                  <input
                    type="text"
                    placeholder="Optional short series description..."
                    value={newSeriesDescription}
                    onChange={(e) => setNewSeriesDescription(e.target.value)}
                    className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      isLoading={creatingSeries}
                      onClick={handleCreateInlineSeries}
                    >
                      Save & Select Series
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Assign to Web Series
                  </label>
                  <select
                    className="w-full glass-input rounded-xl p-2.5 text-xs bg-slate-900"
                    value={seriesId}
                    onChange={(e) => setSeriesId(e.target.value)}
                  >
                    <option value="">Standalone Episode / Single Show</option>
                    {seriesList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.episodes?.length || 0} ep)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Season #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={seasonNumber}
                    onChange={(e) => setSeasonNumber(e.target.value)}
                    className="w-full glass-input rounded-xl p-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Episode #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(e.target.value)}
                    className="w-full glass-input rounded-xl p-2.5 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <Input
            label={contentType === 'SERIES' ? 'Episode / Show Title' : contentType === 'TRAILER' ? 'Trailer Title' : 'Movie / Video Title'}
            placeholder={
              contentType === 'SERIES'
                ? 'e.g. Episode 1: Jhandu Balm'
                : contentType === 'TRAILER'
                ? 'e.g. Extraction 2 — Official 4K Theatrical Trailer'
                : 'e.g. Avengers Doomsday'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              className="w-full glass-input rounded-xl p-3 text-sm"
              placeholder="Provide summary or episode plot..."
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
                {categories.map((cat: Category) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Tags (Comma separated)"
              placeholder="Action, Thriller, 4K, Hindi"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            {(contentType === 'TRAILER' || contentType === 'SERIES') && (
              <Input
                label="Duration Badge (Optional)"
                placeholder={contentType === 'TRAILER' ? 'e.g. 2m 45s' : 'e.g. 44m'}
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
              />
            )}

            <label className={`flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer ${contentType === 'MOVIE' ? 'sm:col-span-2' : ''}`}>
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="rounded border-white/20 bg-slate-900 text-purple-500 focus:ring-purple-500"
              />
              <Star className="w-4 h-4 text-[#FDE7C8] shrink-0" />
              <div>
                <span className="text-xs font-bold text-white block">Feature on Home Hero Banner</span>
                <span className="text-[11px] text-slate-400">
                  Prioritize this release at the top of the streaming portal
                </span>
              </div>
            </label>
          </div>

          {isFeatured && (
            <div className="p-3.5 rounded-xl bg-[#8B3DFF]/10 border border-[#8B3DFF]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-[#FDE7C8] block">Hero Banner Expire At (Optional)</span>
                <span className="text-[11px] text-slate-400">
                  Removes from Hero Banner after this time; title stays live in Movies/Series/Search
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

          {/* Release Scheduling */}
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
          </div>

          {/* Video Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
              Video File (MP4, MKV, MOV)
            </label>
            <div className="border-2 border-dashed border-white/10 rounded-2xl p-5 text-center hover:border-[#8B3DFF]/60 transition cursor-pointer bg-white/5">
              <input
                type="file"
                accept="video/*"
                className="hidden"
                id="video-upload-input"
                onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
              />
              <label htmlFor="video-upload-input" className="cursor-pointer space-y-2 block">
                <Film className="w-8 h-8 text-[#8B3DFF] mx-auto" />
                <span className="text-xs font-medium text-slate-300 block">
                  {videoFile ? videoFile.name : 'Click to select or drag video file'}
                </span>
              </label>
            </div>
          </div>

          {/* Artwork Dropzones: Portrait Poster & Landscape Hero Backdrop */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
                Portrait Poster (2:3 Card)
              </label>
              <input
                type="file"
                accept="image/*"
                className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-600/20 file:text-purple-300 hover:file:bg-purple-600/30"
                onChange={(e) => setThumbnailFile(e.target.files?.[0] || null)}
              />
              <span className="text-[10px] text-slate-500 block mt-1">
                Optional — auto-captured from video frame if omitted
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase mb-1.5">
                16:9 Backdrop (Hero & Hover)
              </label>
              <input
                type="file"
                accept="image/*"
                className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-rose-600/20 file:text-rose-300 hover:file:bg-rose-600/30"
                onChange={(e) => setBackdropFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>

          {/* Multi-Subtitle Attachments */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-300 tracking-wider uppercase">
                Subtitles / Captions (SRT, VTT, ASS — Optional)
              </label>
              <span className="text-[11px] text-slate-400">
                Embedded MKV/MP4 subtitles are also extracted automatically
              </span>
            </div>

            <input
              type="file"
              accept=".srt,.vtt,.ass"
              multiple
              className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-purple-600/20 file:text-purple-300 hover:file:bg-purple-600/30"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length === 0) return;
                const mapped: SubtitleAttachment[] = picked.map((f, idx) => {
                  const guessed = guessLanguageFromFileName(f.name);
                  return {
                    id: `${Date.now()}-${idx}-${f.name}`,
                    file: f,
                    language: guessed.code,
                    label: guessed.label,
                  };
                });
                setSubtitleFiles((prev) => [...prev, ...mapped]);
                e.target.value = '';
              }}
            />

            {subtitleFiles.length > 0 && (
              <div className="space-y-2 pt-1">
                {subtitleFiles.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10"
                  >
                    <Subtitles className="w-4 h-4 text-purple-400 shrink-0" />
                    <span className="text-xs text-slate-200 truncate flex-1 min-w-[120px]">
                      {sub.file.name}
                    </span>

                    <select
                      value={sub.language}
                      onChange={(e) => {
                        const langCode = e.target.value;
                        const langObj = SUBTITLE_LANGUAGES.find((l) => l.code === langCode);
                        setSubtitleFiles((prev) =>
                          prev.map((item) =>
                            item.id === sub.id
                              ? { ...item, language: langCode, label: langObj?.label || item.label }
                              : item
                          )
                        );
                      }}
                      className="glass-input rounded-lg px-2 py-1 text-xs bg-slate-900"
                    >
                      {SUBTITLE_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        setSubtitleFiles((prev) => prev.filter((item) => item.id !== sub.id))
                      }
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Remove subtitle"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Uploading direct to S3...</span>
                <span>{uploadPercent}%</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] transition-all duration-200"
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
