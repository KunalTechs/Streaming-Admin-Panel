import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Edit3,
  Save,
  CalendarClock,
  Layers,
  GripVertical,
  RefreshCw,
  Film,
  Tv,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Modal } from '../../components/common/Modal';
import { videoService } from '../../services/video.service';
import {
  AdminCollection,
  HeroSlideAdminItem,
  PublishStatus,
  Series,
  Video,
} from '../../types/video.types';

type MerchTab = 'hero' | 'collections' | 'schedule';

const toLocalInputValue = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
};

const toIsoOrNull = (localVal: string): string | null => {
  if (!localVal) return null;
  const d = new Date(localVal);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const publishBadgeClass = (status?: PublishStatus) => {
  if (status === 'DRAFT') {
    return 'bg-slate-700/40 border-slate-500/40 text-slate-300';
  }
  if (status === 'SCHEDULED') {
    return 'bg-amber-500/15 border-amber-400/40 text-amber-300';
  }
  return 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
};

export const AdminMerchandisingPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MerchTab>('hero');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<string | null>(null);

  const [heroSlides, setHeroSlides] = useState<HeroSlideAdminItem[]>([]);
  const [collections, setCollections] = useState<AdminCollection[]>([]);
  const [allVideos, setAllVideos] = useState<Video[]>([]);
  const [allSeries, setAllSeries] = useState<Series[]>([]);

  // Hero drag state
  const [dragHeroIdx, setDragHeroIdx] = useState<number | null>(null);
  const [savingHero, setSavingHero] = useState(false);
  const [heroSearch, setHeroSearch] = useState('');

  // Collection Modal state
  const [isCollectionModalOpen, setIsCollectionModalOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<AdminCollection | null>(null);
  const [colTitle, setColTitle] = useState('');
  const [colSubtitle, setColSubtitle] = useState('');
  const [colBadge, setColBadge] = useState('');
  const [colLayout, setColLayout] = useState<'PORTRAIT' | 'LANDSCAPE'>('PORTRAIT');
  const [colIsActive, setColIsActive] = useState(true);
  const [colPublishAt, setColPublishAt] = useState('');
  const [colExpireAt, setColExpireAt] = useState('');
  const [colItems, setColItems] = useState<{ kind: 'VIDEO' | 'SERIES'; id: string; title: string }[]>([]);
  const [colItemSearch, setColItemSearch] = useState('');
  const [savingCollection, setSavingCollection] = useState(false);

  // Schedule tab state
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | PublishStatus>('ALL');
  const [scheduleDrafts, setScheduleDrafts] = useState<
    Record<string, { publishStatus: PublishStatus; publishAt: string; expireAt: string }>
  >({});
  const [savingScheduleKey, setSavingScheduleKey] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setBannerFeedback(msg);
    window.setTimeout(() => setBannerFeedback(null), 4000);
  };

  const loadMerchandising = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await videoService.getAdminMerchandising();
      setHeroSlides(res.heroSlides || []);
      setCollections(res.collections || []);
      setAllVideos(res.videos || []);
      setAllSeries(res.series || []);

      const nextDrafts: Record<
        string,
        { publishStatus: PublishStatus; publishAt: string; expireAt: string }
      > = {};
      for (const s of res.series || []) {
        nextDrafts[`SERIES:${s.id}`] = {
          publishStatus: s.publishStatus || 'PUBLISHED',
          publishAt: toLocalInputValue(s.publishAt),
          expireAt: toLocalInputValue(s.expireAt),
        };
      }
      for (const v of res.videos || []) {
        nextDrafts[`VIDEO:${v.id}`] = {
          publishStatus: v.publishStatus || 'PUBLISHED',
          publishAt: toLocalInputValue(v.publishAt),
          expireAt: toLocalInputValue(v.expireAt),
        };
      }
      setScheduleDrafts(nextDrafts);
    } catch (err: any) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.error || err?.message || 'Failed to load merchandising data';
      setLoadError(
        status === 401 || status === 403
          ? `Session unauthorized (${status}): ${serverMsg}. Please sign out and sign back in on the left sidebar.`
          : serverMsg
      );
      console.error('Failed to load merchandising data', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMerchandising();
  }, [loadMerchandising]);

  // Combined pickable items (Videos + Series)
  const catalogPicklist = useMemo(() => {
    const items: {
      kind: 'VIDEO' | 'SERIES';
      id: string;
      title: string;
      contentType: 'MOVIE' | 'SERIES' | 'TRAILER';
      thumbnailUrl?: string | null;
      publishStatus?: PublishStatus;
      heroExpireAt?: string | null;
    }[] = [
      ...allSeries.map((s) => ({
        kind: 'SERIES' as const,
        id: s.id,
        title: s.title,
        contentType: 'SERIES' as const,
        thumbnailUrl: s.backdropUrl || s.thumbnailUrl || s.episodes?.[0]?.thumbnailUrl || null,
        publishStatus: s.publishStatus || 'PUBLISHED',
        heroExpireAt: s.heroExpireAt || null,
      })),
      ...allVideos.map((v) => ({
        kind: 'VIDEO' as const,
        id: v.id,
        title: v.series?.title && v.seasonNumber ? `${v.series.title} S${v.seasonNumber}E${v.episodeNumber || 1}: ${v.title}` : v.title,
        contentType: v.contentType || 'MOVIE',
        thumbnailUrl: v.backdropUrl || v.thumbnailUrl || null,
        publishStatus: v.publishStatus || 'PUBLISHED',
        heroExpireAt: v.heroExpireAt || null,
      })),
    ];
    return items;
  }, [allVideos, allSeries]);

  const catalogMap = useMemo(
    () => new Map(catalogPicklist.map((i) => [`${i.kind}:${i.id}`, i])),
    [catalogPicklist]
  );

  // -------------------------------------------------------------
  // HERO ORDER HANDLERS
  // -------------------------------------------------------------
  const moveHeroSlide = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= heroSlides.length) return;
    const next = [...heroSlides];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setHeroSlides(next);
  };

  const handleHeroDrop = (dropIdx: number) => {
    if (dragHeroIdx === null || dragHeroIdx === dropIdx) {
      setDragHeroIdx(null);
      return;
    }
    const next = [...heroSlides];
    const [dragged] = next.splice(dragHeroIdx, 1);
    next.splice(dropIdx, 0, dragged);
    setHeroSlides(next);
    setDragHeroIdx(null);
  };

  const addHeroSlide = (item: (typeof catalogPicklist)[number]) => {
    if (heroSlides.some((h) => h.kind === item.kind && h.id === item.id)) return;
    setHeroSlides((prev) => [
      ...prev,
      {
        kind: item.kind,
        id: item.id,
        title: item.title,
        contentType: item.contentType,
        thumbnailUrl: item.thumbnailUrl,
        publishStatus: item.publishStatus,
        heroExpireAt: item.heroExpireAt || null,
        heroOrder: prev.length + 1,
      },
    ]);
  };

  const updateHeroSlideExpiry = (kind: 'VIDEO' | 'SERIES', id: string, localVal: string) => {
    const nextIso = toIsoOrNull(localVal);
    setHeroSlides((prev) =>
      prev.map((s) => (s.kind === kind && s.id === id ? { ...s, heroExpireAt: nextIso } : s))
    );
  };

  const removeHeroSlide = (kind: 'VIDEO' | 'SERIES', id: string) => {
    setHeroSlides((prev) => prev.filter((s) => !(s.kind === kind && s.id === id)));
  };

  const saveHeroOrder = async () => {
    try {
      setSavingHero(true);
      await videoService.updateHeroOrder(
        heroSlides.map((s) => ({
          kind: s.kind,
          id: s.id,
          heroExpireAt: s.heroExpireAt ?? null,
        }))
      );
      showToast('Hero Spotlight order saved cleanly.');
      loadMerchandising();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to save Hero order');
    } finally {
      setSavingHero(false);
    }
  };

  // -------------------------------------------------------------
  // EDITORIAL COLLECTIONS HANDLERS
  // -------------------------------------------------------------
  const openCreateCollection = () => {
    setEditingCollection(null);
    setColTitle('');
    setColSubtitle('');
    setColBadge('CURATED');
    setColLayout('PORTRAIT');
    setColIsActive(true);
    setColPublishAt('');
    setColExpireAt('');
    setColItems([]);
    setColItemSearch('');
    setIsCollectionModalOpen(true);
  };

  const openEditCollection = (col: AdminCollection) => {
    setEditingCollection(col);
    setColTitle(col.title);
    setColSubtitle(col.subtitle || '');
    setColBadge(col.badge || '');
    setColLayout(col.layout || 'PORTRAIT');
    setColIsActive(col.isActive);
    setColPublishAt(toLocalInputValue(col.publishAt));
    setColExpireAt(toLocalInputValue(col.expireAt));
    const mappedItems = col.items
      .map((it) => {
        const kind: 'VIDEO' | 'SERIES' = it.seriesId ? 'SERIES' : 'VIDEO';
        const id = it.seriesId || it.videoId || '';
        const info = catalogMap.get(`${kind}:${id}`);
        return id ? { kind, id, title: info?.title || id } : null;
      })
      .filter((x): x is { kind: 'VIDEO' | 'SERIES'; id: string; title: string } => x !== null);
    setColItems(mappedItems);
    setColItemSearch('');
    setIsCollectionModalOpen(true);
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;

    try {
      setSavingCollection(true);
      const payload = {
        title: colTitle.trim(),
        subtitle: colSubtitle.trim(),
        badge: colBadge.trim(),
        layout: colLayout,
        displayOrder: editingCollection ? editingCollection.displayOrder : collections.length + 1,
        isActive: colIsActive,
        publishAt: toIsoOrNull(colPublishAt),
        expireAt: toIsoOrNull(colExpireAt),
        items: colItems.map((it) => ({ kind: it.kind, id: it.id })),
      };

      if (editingCollection) {
        await videoService.updateCollection(editingCollection.id, payload);
        showToast(`Collection "${colTitle}" updated.`);
      } else {
        await videoService.createCollection(payload);
        showToast(`Collection "${colTitle}" created.`);
      }
      setIsCollectionModalOpen(false);
      loadMerchandising();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to save collection');
    } finally {
      setSavingCollection(false);
    }
  };

  const moveCollectionOrder = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= collections.length) return;
    const next = [...collections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setCollections(next);
    try {
      await videoService.reorderCollections(next.map((c) => c.id));
      showToast('Collection display order updated.');
    } catch {
      loadMerchandising();
    }
  };

  const handleDeleteCollection = async (col: AdminCollection) => {
    if (!window.confirm(`Delete collection "${col.title}"? Videos/Series inside it stay safe.`)) return;
    try {
      await videoService.deleteCollection(col.id);
      showToast(`Deleted "${col.title}".`);
      loadMerchandising();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete collection');
    }
  };

  // -------------------------------------------------------------
  // RELEASE SCHEDULING HANDLERS
  // -------------------------------------------------------------
  const handleSaveSchedule = async (kind: 'VIDEO' | 'SERIES', id: string) => {
    const key = `${kind}:${id}`;
    const draft = scheduleDrafts[key];
    if (!draft) return;

    try {
      setSavingScheduleKey(key);
      await videoService.updatePublishSchedule({
        kind,
        id,
        publishStatus: draft.publishStatus,
        publishAt: toIsoOrNull(draft.publishAt),
        expireAt: toIsoOrNull(draft.expireAt),
      });
      showToast('Release schedule saved.');
      loadMerchandising();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to save schedule');
    } finally {
      setSavingScheduleKey(null);
    }
  };

  const scheduleRows = useMemo(() => {
    return catalogPicklist.filter((item) => {
      const draft = scheduleDrafts[`${item.kind}:${item.id}`];
      const st = draft?.publishStatus || item.publishStatus || 'PUBLISHED';
      return scheduleFilter === 'ALL' ? true : st === scheduleFilter;
    });
  }, [catalogPicklist, scheduleDrafts, scheduleFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-[#FDE7C8]" /> Home Merchandising & Banner Manager
          </h1>
          <p className="text-xs text-slate-400">
            Order Hero Spotlight slides, curate Editorial Collections, and schedule release windows
          </p>
        </div>

        <Button
          variant="secondary"
          icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
          onClick={loadMerchandising}
        >
          Refresh
        </Button>
      </div>

      {bannerFeedback && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerFeedback}</span>
        </div>
      )}

      {loadError && (
        <div className="px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{loadError}</span>
          </div>
          <Button variant="secondary" onClick={loadMerchandising}>
            Retry
          </Button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'hero', label: `Hero Spotlight Order (${heroSlides.length})`, icon: Sparkles },
            { key: 'collections', label: `Editorial Collections (${collections.length})`, icon: Layers },
            { key: 'schedule', label: `Scheduled Publishing (${catalogPicklist.length})`, icon: CalendarClock },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#8B3DFF]/85 to-[#E11D48]/80 text-white border-[#8B3DFF]/50 shadow-lg shadow-[#8B3DFF]/20'
                  : 'bg-white/[0.04] text-slate-300 border-white/10 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: HERO BANNER ORDERING */}
      {activeTab === 'hero' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Active Ordered Slides */}
          <div className="lg:col-span-7 glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-base font-display font-bold text-white">
                  Hero Banner Slide Order
                </h2>
                <p className="text-xs text-slate-400">
                  Drag slides or use arrows to set the exact order viewers see on Home
                </p>
              </div>
              <Button
                variant="primary"
                icon={<Save className="w-4 h-4" />}
                isLoading={savingHero}
                onClick={saveHeroOrder}
              >
                Save Hero Order
              </Button>
            </div>

            {heroSlides.length === 0 ? (
              <div className="rounded-2xl p-10 text-center bg-white/[0.02] border border-white/10 text-xs text-slate-400">
                No titles pinned to the Hero Banner yet. Add items from the right panel.
              </div>
            ) : (
              <div className="space-y-2.5">
                {heroSlides.map((slide, idx) => {
                  const isHeroExpired =
                    Boolean(slide.heroExpireAt) &&
                    new Date(slide.heroExpireAt as string).getTime() <= Date.now();
                  return (
                    <div
                      key={`${slide.kind}:${slide.id}`}
                      draggable
                      onDragStart={() => setDragHeroIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleHeroDrop(idx)}
                      className={`p-3 rounded-2xl border transition cursor-grab active:cursor-grabbing space-y-2.5 ${
                        dragHeroIdx === idx
                          ? 'bg-[#8B3DFF]/20 border-[#8B3DFF]'
                          : 'bg-white/[0.04] border-white/10 hover:border-purple-400/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />
                          <span className="w-6 h-6 rounded-lg bg-[#8B3DFF]/25 text-[#FDE7C8] font-extrabold text-xs flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <img
                            src={slide.thumbnailUrl || '/velorix-backdrop-fallback.svg'}
                            alt=""
                            className="w-16 h-10 rounded-lg object-cover bg-black/40 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{slide.title}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-[10px] text-purple-300 font-semibold">
                                {slide.kind === 'SERIES' ? 'WEB SERIES' : slide.contentType}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.2 rounded border font-bold ${publishBadgeClass(
                                  slide.publishStatus
                                )}`}
                              >
                                {slide.publishStatus || 'PUBLISHED'}
                              </span>
                              {isHeroExpired && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded border font-bold bg-rose-500/15 border-rose-400/40 text-rose-300">
                                  HERO EXPIRED
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveHeroSlide(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                            title="Move Up"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveHeroSlide(idx, 1)}
                            disabled={idx === heroSlides.length - 1}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                            title="Move Down"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeHeroSlide(slide.kind, slide.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Remove from Hero"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pl-9 pt-2 border-t border-white/[0.06]">
                        <span className="text-[11px] font-semibold text-slate-400">
                          Hero Banner Expires At:
                        </span>
                        <input
                          type="datetime-local"
                          value={toLocalInputValue(slide.heroExpireAt)}
                          onChange={(e) => updateHeroSlideExpiry(slide.kind, slide.id, e.target.value)}
                          className="glass-input rounded-lg px-2.5 py-1 text-[11px]"
                        />
                        {slide.heroExpireAt && (
                          <button
                            type="button"
                            onClick={() => updateHeroSlideExpiry(slide.kind, slide.id, '')}
                            className="text-[11px] text-slate-400 hover:text-white px-2 py-0.5 rounded bg-white/5"
                          >
                            Clear
                          </button>
                        )}
                        <span className="text-[10px] text-slate-500">
                          Stops featuring in Hero Banner only (stays live in Movies, Series & Search)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add to Hero Picker */}
          <div className="lg:col-span-5 glass-panel rounded-3xl p-6 border border-white/10 space-y-4">
            <div>
              <h3 className="text-base font-display font-bold text-white">Add Titles to Hero</h3>
              <p className="text-xs text-slate-400">Pin any Movie, Web Series, or Trailer to spotlight</p>
            </div>

            <input
              type="text"
              placeholder="Filter catalog titles..."
              value={heroSearch}
              onChange={(e) => setHeroSearch(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            />

            <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
              {catalogPicklist
                .filter((it) => it.title.toLowerCase().includes(heroSearch.toLowerCase()))
                .map((item) => {
                  const alreadyInHero = heroSlides.some(
                    (h) => h.kind === item.kind && h.id === item.id
                  );
                  return (
                    <div
                      key={`${item.kind}:${item.id}`}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.08]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.kind === 'SERIES' ? (
                          <Tv className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : (
                          <Film className="w-4 h-4 text-purple-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                          <p className="text-[10px] text-slate-400">
                            {item.kind} • {item.publishStatus}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyInHero}
                        onClick={() => addHeroSlide(item)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#8B3DFF]/25 hover:bg-[#8B3DFF]/45 text-white border border-purple-400/30 disabled:opacity-40 shrink-0"
                      >
                        {alreadyInHero ? 'In Hero' : '+ Add'}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EDITORIAL COLLECTIONS */}
      {activeTab === 'collections' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-400">
              Curated rails (e.g., "Weekend Picks", "Editor Choice") rendered dynamically on Consumer Home
            </p>
            <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={openCreateCollection}>
              Create Collection
            </Button>
          </div>

          {collections.length === 0 ? (
            <div className="glass-panel rounded-3xl p-12 text-center border border-white/10 space-y-3">
              <Layers className="w-10 h-10 text-purple-400 mx-auto" />
              <h3 className="text-lg font-bold text-white">No Editorial Collections Yet</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Build custom curated rows like "Weekend Picks" or "Award Winners" with mixed Movies & Web Series and optional schedule windows.
              </p>
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={openCreateCollection}>
                Create First Collection
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {collections.map((col, idx) => {
                const nowMs = Date.now();
                const isScheduledFuture = Boolean(
                  col.isActive && col.publishAt && new Date(col.publishAt).getTime() > nowMs
                );
                const isExpired = Boolean(
                  col.isActive && col.expireAt && new Date(col.expireAt).getTime() <= nowMs
                );
                const statusLabel = !col.isActive
                  ? 'PAUSED'
                  : isExpired
                  ? 'EXPIRED'
                  : isScheduledFuture
                  ? 'SCHEDULED'
                  : 'LIVE';
                const statusClass = !col.isActive
                  ? 'bg-slate-700/40 border-slate-500/40 text-slate-400'
                  : isExpired
                  ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                  : isScheduledFuture
                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300';

                return (
                <div
                  key={col.id}
                  className="glass-panel rounded-3xl p-5 border border-white/10 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-[#FDE7C8]">#{idx + 1}</span>
                      <h3 className="text-base font-display font-bold text-white">{col.title}</h3>
                      {col.badge && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-400/30 text-[10px] font-bold text-purple-200 uppercase">
                          {col.badge}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-slate-300 font-semibold">
                        {col.layout}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {col.subtitle && <p className="text-xs text-slate-400">{col.subtitle}</p>}

                    <p className="text-[11px] text-rose-200/75">
                      {col.items.length} Title{col.items.length === 1 ? '' : 's'}
                      {col.publishAt ? ` • Starts ${new Date(col.publishAt).toLocaleString()}` : ''}
                      {col.expireAt ? ` • Expires ${new Date(col.expireAt).toLocaleString()}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => moveCollectionOrder(idx, -1)}
                      disabled={idx === 0}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                      title="Move Collection Up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => moveCollectionOrder(idx, 1)}
                      disabled={idx === collections.length - 1}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
                      title="Move Collection Down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openEditCollection(col)}
                      className="p-2 rounded-xl text-slate-400 hover:text-purple-300 hover:bg-purple-500/10"
                      title="Edit Collection"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteCollection(col)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete Collection"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SCHEDULED PUBLISHING */}
      {activeTab === 'schedule' && (
        <div className="glass-panel rounded-3xl overflow-hidden border border-white/10">
          <div className="p-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-bold text-white">
                Content Release Windows (DRAFT / SCHEDULED / PUBLISHED)
              </h2>
              <p className="text-xs text-slate-400">
                Draft and future-scheduled items stay hidden from the Consumer Portal until Publish At
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['ALL', 'PUBLISHED', 'SCHEDULED', 'DRAFT'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setScheduleFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    scheduleFilter === st
                      ? 'bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-white border-white/20'
                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 border-b border-white/10 text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="p-4">Title</th>
                  <th className="p-4">Publish Status</th>
                  <th className="p-4">Publish At (Go Live)</th>
                  <th className="p-4">Expire At (Auto Hide)</th>
                  <th className="p-4 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {scheduleRows.map((item) => {
                  const key = `${item.kind}:${item.id}`;
                  const draft = scheduleDrafts[key] || {
                    publishStatus: item.publishStatus || 'PUBLISHED',
                    publishAt: '',
                    expireAt: '',
                  };
                  return (
                    <tr key={key} className="hover:bg-white/[0.03]">
                      <td className="p-4">
                        <p className="font-bold text-white truncate max-w-xs">{item.title}</p>
                        <span className="text-[10px] text-purple-300">
                          {item.kind === 'SERIES' ? 'WEB SERIES' : item.contentType}
                        </span>
                      </td>
                      <td className="p-4">
                        <select
                          value={draft.publishStatus}
                          onChange={(e) =>
                            setScheduleDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, publishStatus: e.target.value as PublishStatus },
                            }))
                          }
                          className={`rounded-lg px-2.5 py-1.5 font-bold border bg-slate-900 outline-none ${publishBadgeClass(
                            draft.publishStatus
                          )}`}
                        >
                          <option value="PUBLISHED">PUBLISHED</option>
                          <option value="SCHEDULED">SCHEDULED</option>
                          <option value="DRAFT">DRAFT</option>
                        </select>
                      </td>
                      <td className="p-4">
                        <input
                          type="datetime-local"
                          value={draft.publishAt}
                          onChange={(e) =>
                            setScheduleDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, publishAt: e.target.value },
                            }))
                          }
                          className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="p-4">
                        <input
                          type="datetime-local"
                          value={draft.expireAt}
                          onChange={(e) =>
                            setScheduleDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, expireAt: e.target.value },
                            }))
                          }
                          className="glass-input rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="p-4 text-right">
                        <Button
                          variant="primary"
                          isLoading={savingScheduleKey === key}
                          onClick={() => handleSaveSchedule(item.kind, item.id)}
                          icon={<Save className="w-3.5 h-3.5" />}
                        >
                          Save
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE / EDIT COLLECTION MODAL */}
      <Modal
        isOpen={isCollectionModalOpen}
        onClose={() => setIsCollectionModalOpen(false)}
        title={editingCollection ? `Edit Collection: ${editingCollection.title}` : 'Create Editorial Collection'}
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveCollection} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Collection Title"
              placeholder="e.g. Weekend Picks"
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              required
            />
            <Input
              label="Badge Pill (Optional)"
              placeholder="e.g. EDITORS PICK"
              value={colBadge}
              onChange={(e) => setColBadge(e.target.value)}
            />
          </div>

          <Input
            label="Subtitle (Optional)"
            placeholder="Hand-picked blockbusters for your weekend watchlist"
            value={colSubtitle}
            onChange={(e) => setColSubtitle(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Card Layout</label>
              <select
                value={colLayout}
                onChange={(e) => setColLayout(e.target.value as 'PORTRAIT' | 'LANDSCAPE')}
                className="w-full glass-input rounded-xl p-2.5 text-xs bg-slate-900"
              >
                <option value="PORTRAIT">Portrait (2:3)</option>
                <option value="LANDSCAPE">Landscape (16:9)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Publish At (Optional)</label>
              <input
                type="datetime-local"
                value={colPublishAt}
                onChange={(e) => setColPublishAt(e.target.value)}
                className="w-full glass-input rounded-xl p-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Expire At (Optional)</label>
              <input
                type="datetime-local"
                value={colExpireAt}
                onChange={(e) => setColExpireAt(e.target.value)}
                className="w-full glass-input rounded-xl p-2 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white/[0.04] border border-white/10 cursor-pointer self-end">
              <input
                type="checkbox"
                checked={colIsActive}
                onChange={(e) => setColIsActive(e.target.checked)}
                className="rounded border-white/20 bg-slate-900 text-purple-500"
              />
              <span className="text-xs font-bold text-white">Active on Home</span>
            </label>
          </div>

          {/* Dual Picker for Collection Items */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Add Titles from Catalog
              </label>
              <input
                type="text"
                placeholder="Search titles..."
                value={colItemSearch}
                onChange={(e) => setColItemSearch(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {catalogPicklist
                  .filter((i) => i.title.toLowerCase().includes(colItemSearch.toLowerCase()))
                  .map((item) => {
                    const exists = colItems.some((c) => c.kind === item.kind && c.id === item.id);
                    return (
                      <div
                        key={`${item.kind}:${item.id}`}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/10 text-xs"
                      >
                        <span className="truncate text-white">{item.title}</span>
                        <button
                          type="button"
                          disabled={exists}
                          onClick={() =>
                            setColItems((prev) => [
                              ...prev,
                              { kind: item.kind, id: item.id, title: item.title },
                            ])
                          }
                          className="px-2 py-1 rounded-lg bg-[#8B3DFF]/30 text-white font-bold text-[10px] disabled:opacity-35 shrink-0"
                        >
                          {exists ? 'Added' : '+ Add'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Ordered Collection Items ({colItems.length})
              </label>
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {colItems.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl bg-white/[0.02] border border-white/10 text-center">
                    Add movies or series from the left column.
                  </p>
                ) : (
                  colItems.map((it, idx) => (
                    <div
                      key={`${it.kind}:${it.id}`}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#8B3DFF]/15 border border-purple-400/25 text-xs"
                    >
                      <span className="truncate text-white font-semibold">
                        {idx + 1}. {it.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...colItems];
                            const [m] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, m);
                            setColItems(next);
                          }}
                          className="p-1 text-slate-300 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === colItems.length - 1}
                          onClick={() => {
                            const next = [...colItems];
                            const [m] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, m);
                            setColItems(next);
                          }}
                          className="p-1 text-slate-300 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setColItems((prev) =>
                              prev.filter((c) => !(c.kind === it.kind && c.id === it.id))
                            )
                          }
                          className="p-1 text-rose-400 hover:text-rose-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setIsCollectionModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={savingCollection} icon={<Save className="w-4 h-4" />}>
              Save Collection
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
