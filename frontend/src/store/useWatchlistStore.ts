import { create } from 'zustand';
import { engagementService } from '../services/engagement.service';
import { Video } from '../types/video.types';

const GUEST_ID_KEY = 'velorix_guest_id';
const LEGACY_GUEST_ID_KEY = 'streampulse_guest_id';

export function getOrCreateGuestViewerId(): string {
  try {
    let guestId = localStorage.getItem(GUEST_ID_KEY) || localStorage.getItem(LEGACY_GUEST_ID_KEY);
    if (!guestId) {
      guestId = `guest_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    }
    localStorage.setItem(GUEST_ID_KEY, guestId);
    return guestId;
  } catch {
    return 'guest_default_viewer';
  }
}

export function resolveViewerProfileId(
  activeProfileId?: string | null,
  userId?: string | null
): string {
  return activeProfileId || userId || getOrCreateGuestViewerId();
}

interface WatchlistState {
  items: Video[];
  videoIds: string[];
  loadedProfileId: string | null;
  loading: boolean;
  togglingIds: Record<string, boolean>;
  fetchWatchlist: (profileId: string, force?: boolean) => Promise<void>;
  toggleWatchlist: (profileId: string, video: Video) => Promise<boolean>;
  removeFromWatchlist: (profileId: string, videoId: string) => Promise<void>;
  isInWatchlist: (videoId: string) => boolean;
}

export const useWatchlistStore = create<WatchlistState>((set, get) => ({
  items: [],
  videoIds: [],
  loadedProfileId: null,
  loading: false,
  togglingIds: {},

  fetchWatchlist: async (profileId: string, force = false) => {
    if (!profileId) return;
    if (!force && get().loadedProfileId === profileId) return;

    try {
      set({ loading: true });
      const res = await engagementService.getWatchlist(profileId);
      if (res.success) {
        set({
          items: res.items || [],
          videoIds: res.videoIds || (res.items || []).map((v) => v.id),
          loadedProfileId: profileId,
        });
      }
    } catch (err) {
      console.error('Failed to fetch watchlist:', err);
    } finally {
      set({ loading: false });
    }
  },

  toggleWatchlist: async (profileId: string, video: Video) => {
    const prevItems = get().items;
    const prevIds = get().videoIds;
    const currentlyIn = prevIds.includes(video.id);

    // Optimistic update
    const nextIds = currentlyIn
      ? prevIds.filter((id) => id !== video.id)
      : [video.id, ...prevIds];
    const nextItems = currentlyIn
      ? prevItems.filter((item) => item.id !== video.id)
      : [video, ...prevItems];

    set((state) => ({
      items: nextItems,
      videoIds: nextIds,
      togglingIds: { ...state.togglingIds, [video.id]: true },
    }));

    try {
      const res = await engagementService.toggleWatchlist(profileId, video);
      if (res.success) {
        set((state) => ({
          items: res.items || nextItems,
          videoIds: res.videoIds || nextIds,
          loadedProfileId: profileId,
          togglingIds: { ...state.togglingIds, [video.id]: false },
        }));
        return !!res.inWatchlist;
      }
      throw new Error('Watchlist toggle rejected');
    } catch (err) {
      console.error('Watchlist toggle failed, rolling back:', err);
      set((state) => ({
        items: prevItems,
        videoIds: prevIds,
        togglingIds: { ...state.togglingIds, [video.id]: false },
      }));
      return currentlyIn;
    }
  },

  removeFromWatchlist: async (profileId: string, videoId: string) => {
    const prevItems = get().items;
    const prevIds = get().videoIds;

    set({
      items: prevItems.filter((item) => item.id !== videoId),
      videoIds: prevIds.filter((id) => id !== videoId),
    });

    try {
      const res = await engagementService.removeFromWatchlist(profileId, videoId);
      if (res.success) {
        set({
          items: res.items || [],
          videoIds: res.videoIds || [],
          loadedProfileId: profileId,
        });
      }
    } catch (err) {
      console.error('Failed to remove from watchlist:', err);
      set({ items: prevItems, videoIds: prevIds });
    }
  },

  isInWatchlist: (videoId: string) => get().videoIds.includes(videoId),
}));
