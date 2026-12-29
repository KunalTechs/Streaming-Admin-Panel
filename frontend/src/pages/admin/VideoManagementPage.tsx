import React, { useEffect, useState } from 'react';
import {
  Upload,
  Trash2,
  Edit3,
  RefreshCw,
  RotateCcw,
  Eye,
  Save,
  Film,
  Tv,
  Clapperboard,
  Plus,
  Star,
  Layers,
  Subtitles,
  Image as ImageIcon,
} from 'lucide-react';
import { videoService } from '../../services/video.service';
import { uploadService } from '../../services/upload.service';
import { categoryService } from '../../services/category.service';
import { ContentType, MATURITY_RATING_OPTIONS, PublishStatus, Series, Video } from '../../types/video.types';
import { Category } from '../../types/category.types';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { Input } from '../../components/common/Input';
import { UploadModal } from '../../components/upload/UploadModal';
import { SeriesModal } from '../../components/upload/SeriesModal';
import { TranscodeProgress } from '../../components/upload/TranscodeProgress';
import { useCategoryStore } from '../../store/useCategoryStore';

type AdminCatalogTab = 'ALL' | 'MOVIE' | 'SERIES' | 'TRAILER' | 'MANAGE_SERIES';

const toLocalInputValue = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export const VideoManagementPage: React.FC = () => {
  const [videos, setVideos] = useState<Video[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [categories, setCategoriesState] = useState<Category[]>([]);
  const [activeTab, setActiveTab] = useState<AdminCatalogTab>('ALL');
  const [loading, setLoading] = useState(true);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadDefaultType, setUploadDefaultType] = useState<ContentType>('MOVIE');
  const [uploadDefaultSeriesId, setUploadDefaultSeriesId] = useState<string>('');

  // Series Create / Edit Modal state
  const [isSeriesModalOpen, setIsSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<Series | null>(null);

  // Edit Video Modal state
  const [editingVideo, setEditingVideo] = useState<Video | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editContentType, setEditContentType] = useState<ContentType>('MOVIE');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editIsFeatured, setEditIsFeatured] = useState(false);
  const [editHeroExpireAt, setEditHeroExpireAt] = useState('');
  const [editPublishStatus, setEditPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [editPublishAt, setEditPublishAt] = useState('');
  const [editExpireAt, setEditExpireAt] = useState('');
  const [editDurationLabel, setEditDurationLabel] = useState('');
  const [editReleaseYear, setEditReleaseYear] = useState('');
  const [editMaturityRating, setEditMaturityRating] = useState('U/A 13+');
  const [editSeriesId, setEditSeriesId] = useState('');
  const [editSeasonNumber, setEditSeasonNumber] = useState('');
  const [editEpisodeNumber, setEditEpisodeNumber] = useState('');
  const [editIntroStartSec, setEditIntroStartSec] = useState('');
  const [editIntroEndSec, setEditIntroEndSec] = useState('');
  const [editCreditsStartSec, setEditCreditsStartSec] = useState('');
  const [editThumbnailFile, setEditThumbnailFile] = useState<File | null>(null);
  const [editBackdropFile, setEditBackdropFile] = useState<File | null>(null);
  const [savingEditAssets, setSavingEditAssets] = useState(false);
  const [subFile, setSubFile] = useState<File | null>(null);
  const [subLanguage, setSubLanguage] = useState('English');
  const [addingSub, setAddingSub] = useState(false);

  const { setCategories } = useCategoryStore();

  const fetchCatalog = async () => {
    try {
      setLoading(true);
      const [vRes, sRes] = await Promise.all([
        videoService.getVideos(1, 100, ''),
        videoService.getSeriesList().catch(() => ({ series: [] })),
      ]);
      setVideos(vRes.videos || []);
      setSeriesList(sRes.series || []);
    } catch (err) {
      console.error('Failed to load catalog', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await categoryService.getCategories();
      const loaded = res.categories || [];
      setCategoriesState(loaded);
      setCategories(loaded);
    } catch (err) {
      console.error('Failed to load categories', err);
    }
  };

  useEffect(() => {
    fetchCatalog();
    fetchCategories();
  }, []);

  const handleDeleteVideo = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this video? This triggers DB deletion + Kafka event.')) return;
    try {
      await videoService.deleteVideo(id);
      fetchCatalog();
    } catch (err: any) {
      alert(err.response?.data?.error || err.response?.data?.message || 'Failed to delete video');
    }
  };

  const handleDeleteSeries = async (id: string) => {
    if (!window.confirm('Delete this Web Series container? Uploaded episode videos will remain in your catalog unlinked.')) return;
    try {
      await videoService.deleteSeries(id);
      fetchCatalog();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete series');
    }
  };

  const openUploadForContext = (defaultType: ContentType = 'MOVIE', seriesId = '') => {
    setUploadDefaultType(defaultType);
    setUploadDefaultSeriesId(seriesId);
    setIsUploadOpen(true);
  };

  const openEditModal = (vid: Video) => {
    setEditingVideo(vid);
    setEditTitle(vid.title);
    setEditDescription(vid.description || '');
    setEditContentType(vid.contentType || 'MOVIE');
    setEditCategoryId(vid.categoryId || '');
    setEditTags(vid.tags ? vid.tags.join(', ') : '');
    setEditIsFeatured(Boolean(vid.isFeatured));
    setEditHeroExpireAt(toLocalInputValue(vid.heroExpireAt));
    setEditPublishStatus((vid.publishStatus as PublishStatus) || 'PUBLISHED');
    setEditPublishAt(toLocalInputValue(vid.publishAt));
    setEditExpireAt(toLocalInputValue(vid.expireAt));
    setEditDurationLabel(vid.durationLabel || '');
    setEditReleaseYear(String(vid.releaseYear || new Date(vid.createdAt || Date.now()).getFullYear()));
    setEditMaturityRating(vid.maturityRating || 'U/A 13+');
    setEditSeriesId(vid.seriesId || '');
    setEditSeasonNumber(vid.seasonNumber ? String(vid.seasonNumber) : '');
    setEditEpisodeNumber(vid.episodeNumber ? String(vid.episodeNumber) : '');
    setEditIntroStartSec(
      vid.introStartSec !== undefined && vid.introStartSec !== null ? String(vid.introStartSec) : ''
    );
    setEditIntroEndSec(
      vid.introEndSec !== undefined && vid.introEndSec !== null ? String(vid.introEndSec) : ''
    );
    setEditCreditsStartSec(
      vid.creditsStartSec !== undefined && vid.creditsStartSec !== null ? String(vid.creditsStartSec) : ''
    );
    setEditThumbnailFile(null);
    setEditBackdropFile(null);
    setSubFile(null);
    setSubLanguage('English');
  };

  const handleUpdateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo) return;
    try {
      setSavingEditAssets(true);
      let thumbnailKey: string | undefined;
      let backdropKey: string | undefined;

      if (editThumbnailFile) {
        const upThumb = await uploadService.getPresignedUrl(
          editThumbnailFile.name,
          editThumbnailFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(upThumb.uploadUrl, editThumbnailFile);
        thumbnailKey = upThumb.fileKey;
      }

      if (editBackdropFile) {
        const upBackdrop = await uploadService.getPresignedUrl(
          editBackdropFile.name,
          editBackdropFile.type,
          'thumbnails'
        );
        await uploadService.uploadFileDirectToUrl(upBackdrop.uploadUrl, editBackdropFile);
        backdropKey = upBackdrop.fileKey;
      }

      const tagArray = editTags.split(',').map((t) => t.trim()).filter(Boolean);
      await videoService.updateVideo(editingVideo.id, {
        title: editTitle,
        description: editDescription,
        categoryId: editCategoryId || null,
        tags: tagArray,
        contentType: editContentType,
        isFeatured: editIsFeatured,
        heroExpireAt: editIsFeatured && editHeroExpireAt ? new Date(editHeroExpireAt).toISOString() : null,
        publishStatus: editPublishStatus,
        publishAt: editPublishStatus === 'SCHEDULED' && editPublishAt ? new Date(editPublishAt).toISOString() : null,
        expireAt: editExpireAt ? new Date(editExpireAt).toISOString() : null,
        durationLabel: editDurationLabel.trim() || null,
        releaseYear: parseInt(editReleaseYear, 10) || undefined,
        maturityRating: editMaturityRating,
        seriesId: editContentType === 'SERIES' && editSeriesId ? editSeriesId : null,
        seasonNumber:
          editContentType === 'SERIES' && editSeasonNumber ? parseInt(editSeasonNumber, 10) : null,
        episodeNumber:
          editContentType === 'SERIES' && editEpisodeNumber ? parseInt(editEpisodeNumber, 10) : null,
        introStartSec:
          editIntroStartSec.trim() !== '' ? Math.max(0, parseInt(editIntroStartSec, 10) || 0) : null,
        introEndSec:
          editIntroEndSec.trim() !== '' ? Math.max(0, parseInt(editIntroEndSec, 10) || 0) : null,
        creditsStartSec:
          editCreditsStartSec.trim() !== '' ? Math.max(0, parseInt(editCreditsStartSec, 10) || 0) : null,
        ...(thumbnailKey ? { thumbnailKey } : {}),
        ...(backdropKey ? { backdropKey } : {}),
      });
      setEditingVideo(null);
      fetchCatalog();
    } catch (err) {
      alert('Failed to update video');
    } finally {
      setSavingEditAssets(false);
    }
  };

  const handleUploadPostSubtitle = async () => {
    if (!editingVideo || !subFile || !subLanguage.trim()) return;
    try {
      setAddingSub(true);
      const upSub = await uploadService.getPresignedUrl(
        subFile.name,
        subFile.type,
        'subtitles'
      );
      await uploadService.uploadFileDirectToUrl(upSub.uploadUrl, subFile);
      const res = await videoService.addSubtitle(editingVideo.id, {
        fileKey: upSub.fileKey,
        language: subLanguage.trim(),
        label: subLanguage.trim(),
      });
      if (res?.video) {
        setEditingVideo(res.video);
      }
      setSubFile(null);
      fetchCatalog();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to upload subtitle track');
    } finally {
      setAddingSub(false);
    }
  };

  const handleDeletePostSubtitle = async (language: string) => {
    if (!editingVideo) return;
    try {
      const res = await videoService.deleteSubtitle(editingVideo.id, language);
      if (res?.video) {
        setEditingVideo(res.video);
      }
      fetchCatalog();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to remove subtitle track');
    }
  };

  const filteredVideos = videos.filter((vid) => {
    const type = vid.contentType || 'MOVIE';
    if (activeTab === 'ALL') return true;
    if (activeTab === 'MOVIE' || activeTab === 'SERIES' || activeTab === 'TRAILER') {
      return type === activeTab;
    }
    return true;
  });

  const renderTypePill = (vid: Video) => {
    const type = vid.contentType || 'MOVIE';
    if (type === 'SERIES') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold text-rose-200">
          <Tv className="w-3 h-3" />
          {vid.series?.title ? `${vid.series.title}` : 'Web Series'}
          {vid.seasonNumber || vid.episodeNumber
            ? ` • S${vid.seasonNumber || 1}·E${vid.episodeNumber || 1}`
            : ''}
        </span>
      );
    }
    if (type === 'TRAILER') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-[11px] font-bold text-[#FDE7C8]">
          <Clapperboard className="w-3 h-3" /> Trailer
          {vid.durationLabel ? ` • ${vid.durationLabel}` : ''}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-400/30 text-[11px] font-bold text-purple-200">
        <Film className="w-3 h-3" /> Movie
      </span>
    );
  };

  const counts = {
    ALL: videos.length,
    MOVIE: videos.filter((v) => (v.contentType || 'MOVIE') === 'MOVIE').length,
    SERIES: videos.filter((v) => v.contentType === 'SERIES').length,
    TRAILER: videos.filter((v) => v.contentType === 'TRAILER').length,
    MANAGE_SERIES: seriesList.length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Video & Series Catalog</h1>
          <p className="text-xs text-slate-400">
            Route Movies, Multi-Episode Web Series, and Trailers across Velorix Sections
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={fetchCatalog}>
            Refresh
          </Button>
          <Button
            variant="glass"
            icon={<Tv className="w-4 h-4" />}
            onClick={() => {
              setEditingSeries(null);
              setIsSeriesModalOpen(true);
            }}
          >
            New Web Series
          </Button>
          <Button
            variant="primary"
            icon={<Upload className="w-4 h-4" />}
            onClick={() =>
              openUploadForContext(
                activeTab === 'SERIES' || activeTab === 'MANAGE_SERIES'
                  ? 'SERIES'
                  : activeTab === 'TRAILER'
                  ? 'TRAILER'
                  : 'MOVIE'
              )
            }
          >
            Upload Video
          </Button>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'ALL', label: 'All Uploads', icon: Layers },
            { key: 'MOVIE', label: 'Movies', icon: Film },
            { key: 'SERIES', label: 'Series Episodes', icon: Tv },
            { key: 'TRAILER', label: 'Trailers & Clips', icon: Clapperboard },
            { key: 'MANAGE_SERIES', label: 'Web Series Manager', icon: Tv },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                active
                  ? 'bg-gradient-to-r from-[#8B3DFF]/85 to-[#E11D48]/80 text-white border-[#8B3DFF]/50 shadow-lg shadow-[#8B3DFF]/20'
                  : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">
                {counts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === 'MANAGE_SERIES' ? (
        /* Web Series & Seasons Manager Grid */
        <div className="space-y-4">
          {seriesList.length === 0 ? (
            <div className="glass-panel rounded-3xl p-12 text-center border border-white/10 space-y-3">
              <Tv className="w-10 h-10 text-purple-400 mx-auto" />
              <h3 className="text-lg font-bold text-white">No Web Series Created Yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Create a Web Series show container to group episodes into Seasons (e.g., Season 1, Episode 1–10) cleanly under the TV Shows & Series tab.
              </p>
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setEditingSeries(null);
                  setIsSeriesModalOpen(true);
                }}
              >
                Create First Web Series
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {seriesList.map((series) => {
                const episodes = series.episodes || [];
                const seasonsCount = new Set(episodes.map((e) => e.seasonNumber || 1)).size;
                return (
                  <div
                    key={series.id}
                    className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4 flex flex-col justify-between"
                  >
                    <div className="flex gap-4">
                      <img
                        src={
                          series.thumbnailUrl ||
                          episodes[0]?.thumbnailUrl ||
                          '/velorix-poster-fallback.svg'
                        }
                        alt={series.title}
                        className="w-24 h-32 rounded-2xl object-cover bg-slate-900 shrink-0 border border-white/10"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-lg font-display font-bold text-white flex items-center gap-2">
                              <span className="truncate">{series.title}</span>
                              {series.isFeatured && (
                                <Star className="w-4 h-4 text-[#FDE7C8] fill-current shrink-0" />
                              )}
                              {series.publishStatus && series.publishStatus !== 'PUBLISHED' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shrink-0 ${
                                    series.publishStatus === 'SCHEDULED'
                                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {series.publishStatus}
                                </span>
                              )}
                            </h3>
                            <p className="text-[11px] text-purple-300 font-semibold">
                              {episodes.length} Episode{episodes.length === 1 ? '' : 's'}
                              {seasonsCount > 0 ? ` • ${seasonsCount} Season${seasonsCount === 1 ? '' : 's'}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                setEditingSeries(series);
                                setIsSeriesModalOpen(true);
                              }}
                              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
                              title="Edit Series"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteSeries(series.id)}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                              title="Delete Series"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <p className="text-xs text-slate-400 line-clamp-2">
                          {series.description || 'No synopsis added yet.'}
                        </p>

                        <Button
                          variant="secondary"
                          icon={<Plus className="w-3.5 h-3.5" />}
                          onClick={() => openUploadForContext('SERIES', series.id)}
                        >
                          Upload Episode
                        </Button>
                      </div>
                    </div>

                    {/* Episodes Preview List */}
                    {episodes.length > 0 && (
                      <div className="pt-3 border-t border-white/10 space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {episodes.map((ep) => (
                          <div
                            key={ep.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-200 font-bold text-[10px] shrink-0">
                                S{ep.seasonNumber || 1}·E{ep.episodeNumber || 1}
                              </span>
                              <span className="text-white font-medium truncate">{ep.title}</span>
                            </div>
                            <Badge status={ep.status || 'READY'} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Video Table */
        <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="p-4">Video / Title</th>
                  <th className="p-4">Portal Section</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Views</th>
                  <th className="p-4">Date</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {loading && videos.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                      Loading catalog...
                    </td>
                  </tr>
                ) : filteredVideos.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                      No videos in this section yet.
                    </td>
                  </tr>
                ) : (
                  filteredVideos.map((vid) => (
                    <tr key={vid.id} className="hover:bg-white/5 transition-colors">
                      <td className="p-4 flex items-center gap-3">
                        <img
                          src={
                            vid.thumbnailUrl ||
                            '/velorix-poster-fallback.svg'
                          }
                          alt=""
                          className="w-12 h-8 rounded-lg object-cover bg-slate-800 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-white line-clamp-1">{vid.title}</p>
                            {vid.isFeatured && (
                              <span title="Featured in Hero Banner" className="shrink-0">
                                <Star className="w-3.5 h-3.5 text-[#FDE7C8] fill-current" />
                              </span>
                            )}
                            {vid.publishStatus && vid.publishStatus !== 'PUBLISHED' && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shrink-0 ${
                                  vid.publishStatus === 'SCHEDULED'
                                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                }`}
                              >
                                {vid.publishStatus}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 truncate max-w-xs">{vid.filename}</p>
                        </div>
                      </td>

                      <td className="p-4">
                        <div className="space-y-1">
                          {renderTypePill(vid)}
                          <div className="flex flex-wrap gap-1.5 text-[10px] text-slate-400">
                            <span>{vid.maturityRating || 'U/A 13+'}</span>
                            {vid.maxResolution && <span>• {vid.maxResolution}</span>}
                            {vid.durationLabel && <span>• {vid.durationLabel}</span>}
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        <div className="space-y-2 min-w-[140px]">
                          <Badge status={vid.status || 'READY'} />
                          {(vid.status === 'PENDING' ||
                            vid.status === 'PROCESSING' ||
                            vid.status === 'TRANSCODING') && (
                            <TranscodeProgress videoId={vid.id} onComplete={fetchCatalog} />
                          )}
                        </div>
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
                        {(vid.status === 'FAILED' || vid.status === 'PENDING') && (
                          <button
                            onClick={async () => {
                              try {
                                await videoService.retryTranscode(vid.id);
                                fetchCatalog();
                              } catch (err: any) {
                                alert(err.response?.data?.error || 'Failed to retry transcode');
                              }
                            }}
                            className="p-2 rounded-xl text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 transition"
                            title="Retry Transcode"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => openEditModal(vid)}
                          className="p-2 rounded-xl text-slate-400 hover:text-purple-300 hover:bg-purple-500/10 transition"
                          title="Edit Video Metadata"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteVideo(vid.id)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Delete Video"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Video Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="glass-panel w-full max-w-lg p-6 rounded-3xl border border-white/10 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-display font-bold text-white flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-purple-400" /> Edit Video & Section Routing
            </h3>
            <form onSubmit={handleUpdateVideo} className="space-y-4">
              <Input label="Title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Target Portal Section
                </label>
                <select
                  value={editContentType}
                  onChange={(e) => setEditContentType(e.target.value as ContentType)}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-2.5 outline-none focus:border-purple-500"
                >
                  <option value="MOVIE">Movie (Home + Movies tab)</option>
                  <option value="SERIES">Web Series / TV (Home + TV Shows tab)</option>
                  <option value="TRAILER">Trailer / Clip (Home + Trailers tab)</option>
                </select>
              </div>

              {editContentType === 'SERIES' && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-white/[0.04] border border-white/10">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Series</label>
                    <select
                      value={editSeriesId}
                      onChange={(e) => setEditSeriesId(e.target.value)}
                      className="w-full bg-slate-900 border border-white/10 text-xs text-white rounded-xl p-2 outline-none focus:border-purple-500"
                    >
                      <option value="">Standalone Episode</option>
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Season #</label>
                    <input
                      type="number"
                      min={1}
                      value={editSeasonNumber}
                      onChange={(e) => setEditSeasonNumber(e.target.value)}
                      className="w-full bg-slate-900 border border-white/10 text-xs text-white rounded-xl p-2 outline-none focus:border-purple-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">Episode #</label>
                    <input
                      type="number"
                      min={1}
                      value={editEpisodeNumber}
                      onChange={(e) => setEditEpisodeNumber(e.target.value)}
                      className="w-full bg-slate-900 border border-white/10 text-xs text-white rounded-xl p-2 outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-3 outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Category</label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-2.5 outline-none focus:border-purple-500"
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
                  label="Duration Label"
                  placeholder="e.g. 2m 45s or 44m"
                  value={editDurationLabel}
                  onChange={(e) => setEditDurationLabel(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Release Year"
                  type="number"
                  min={1950}
                  max={2035}
                  value={editReleaseYear}
                  onChange={(e) => setEditReleaseYear(e.target.value)}
                />
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Maturity Rating</label>
                  <select
                    value={editMaturityRating}
                    onChange={(e) => setEditMaturityRating(e.target.value)}
                    className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-2.5 outline-none focus:border-purple-500"
                  >
                    {MATURITY_RATING_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Input
                label="Tags (Comma separated)"
                placeholder="4k, action, trailer"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
              />

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input
                  label="Intro Start (sec)"
                  type="number"
                  min={0}
                  placeholder="e.g. 5"
                  value={editIntroStartSec}
                  onChange={(e) => setEditIntroStartSec(e.target.value)}
                />
                <Input
                  label="Intro End (sec)"
                  type="number"
                  min={0}
                  placeholder="e.g. 85"
                  value={editIntroEndSec}
                  onChange={(e) => setEditIntroEndSec(e.target.value)}
                />
                <Input
                  label="Credits Start (sec)"
                  type="number"
                  min={0}
                  placeholder="e.g. 2400"
                  value={editCreditsStartSec}
                  onChange={(e) => setEditCreditsStartSec(e.target.value)}
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsFeatured}
                  onChange={(e) => setEditIsFeatured(e.target.checked)}
                  className="rounded border-white/20 bg-slate-900 text-purple-500"
                />
                <Star className="w-4 h-4 text-[#FDE7C8]" />
                <span className="text-xs font-semibold text-white">Feature on Home Hero Banner</span>
              </label>

              {editIsFeatured && (
                <div className="p-3 rounded-xl bg-[#8B3DFF]/10 border border-[#8B3DFF]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#FDE7C8] block">Hero Banner Expire At</span>
                    <span className="text-[11px] text-slate-400">
                      Removes from Hero only; keeps title live in catalog
                    </span>
                  </div>
                  <input
                    type="datetime-local"
                    value={editHeroExpireAt}
                    onChange={(e) => setEditHeroExpireAt(e.target.value)}
                    className="px-3 py-1.5 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
              )}

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1">
                    Release Status
                  </label>
                  <select
                    value={editPublishStatus}
                    onChange={(e) => setEditPublishStatus(e.target.value as PublishStatus)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  >
                    <option value="PUBLISHED">Published</option>
                    <option value="SCHEDULED">Scheduled</option>
                    <option value="DRAFT">Draft</option>
                  </select>
                </div>
                {editPublishStatus === 'SCHEDULED' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1">
                      Publish At
                    </label>
                    <input
                      type="datetime-local"
                      value={editPublishAt}
                      onChange={(e) => setEditPublishAt(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 tracking-wider uppercase mb-1">
                    Catalog Expire At
                  </label>
                  <input
                    type="datetime-local"
                    value={editExpireAt}
                    onChange={(e) => setEditExpireAt(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
              </div>

              {/* Swap Poster & Backdrop Artwork */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <ImageIcon className="w-4 h-4 text-purple-300" />
                  <span>Artwork Replacement (Optional)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Replace Poster Thumbnail
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setEditThumbnailFile(e.target.files?.[0] || null)}
                      className="block w-full text-[11px] text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-purple-500/20 file:text-purple-200 hover:file:bg-purple-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Replace Hero Backdrop (16:9)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setEditBackdropFile(e.target.files?.[0] || null)}
                      className="block w-full text-[11px] text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-rose-500/20 file:text-rose-200 hover:file:bg-rose-500/30"
                    />
                  </div>
                </div>
              </div>

              {/* Post-Upload Subtitle Track Manager */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-2">
                    <Subtitles className="w-4 h-4 text-[#FDE7C8]" /> External Subtitles (.vtt / .srt)
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {Array.isArray(editingVideo.externalSubtitles) ? editingVideo.externalSubtitles.length : 0} attached
                  </span>
                </div>

                {Array.isArray(editingVideo.externalSubtitles) && editingVideo.externalSubtitles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {editingVideo.externalSubtitles.map((sub) => (
                      <span
                        key={sub.fileKey}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-400/30 text-[11px] font-semibold text-purple-200"
                      >
                        <span>{sub.label || sub.language}</span>
                        <button
                          type="button"
                          onClick={() => handleDeletePostSubtitle(sub.language)}
                          className="text-rose-300 hover:text-rose-200"
                          title="Remove subtitle"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Language (e.g. English)"
                    value={subLanguage}
                    onChange={(e) => setSubLanguage(e.target.value)}
                    className="px-3 py-1.5 bg-slate-950/70 border border-white/10 rounded-xl text-xs text-white"
                  />
                  <input
                    type="file"
                    accept=".vtt,.srt"
                    onChange={(e) => setSubFile(e.target.files?.[0] || null)}
                    className="block w-full text-[11px] text-slate-300 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-white/10 file:text-white"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    isLoading={addingSub}
                    disabled={!subFile || !subLanguage.trim()}
                    onClick={handleUploadPostSubtitle}
                  >
                    + Attach Track
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="glass" type="button" onClick={() => setEditingVideo(null)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" isLoading={savingEditAssets} icon={<Save className="w-4 h-4" />}>
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onSuccess={fetchCatalog}
        defaultContentType={uploadDefaultType}
        defaultSeriesId={uploadDefaultSeriesId}
      />

      <SeriesModal
        isOpen={isSeriesModalOpen}
        onClose={() => setIsSeriesModalOpen(false)}
        categories={categories}
        seriesToEdit={editingSeries}
        onSuccess={fetchCatalog}
      />
    </div>
  );
};
