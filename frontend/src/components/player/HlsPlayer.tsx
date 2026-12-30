import React, { useEffect, useRef, useState, useCallback } from 'react';
import Hls from 'hls.js';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  RotateCw, 
  Maximize, 
  Minimize, 
  Settings, 
  PictureInPicture2,
  Tv, 
  Check, 
  Shield, 
  Activity, 
  Sparkles,
  ArrowLeft,
  Gauge,
  Languages,
  Subtitles
} from 'lucide-react';
import { engagementService } from '../../services/engagement.service';
import { sessionService } from '../../services/session.service';
import { videoService } from '../../services/video.service';
import { API_BASE_URL } from '../../services/api.client';
import { ExternalSubtitleTrack } from '../../types/video.types';
import { useUserAuthStore } from '../../store/useUserAuthStore';

export interface AudioTrackItem {
  id: number;
  name: string;
  lang?: string;
  isDefault?: boolean;
}

export interface SubtitleTrackItem {
  id: number;
  name: string;
  lang?: string;
  isDefault?: boolean;
}

interface ThumbnailCue {
  start: number;
  end: number;
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const parseVttTimestamp = (raw: string): number => {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
};

const parseThumbnailVtt = (vttText: string, vttUrl: string): ThumbnailCue[] => {
  const baseDir = vttUrl.replace(/[^/?#]+(\?.*)?$/, "");
  const lines = vttText.replace(/\r/g, "").split("\n");
  const cues: ThumbnailCue[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.includes("-->")) continue;
    const [startRaw, endRaw] = line.split("-->");
    const start = parseVttTimestamp(startRaw);
    const end = parseVttTimestamp(endRaw.split(/\s+/)[0] || "0");

    let targetLine = "";
    for (let j = i + 1; j < lines.length; j++) {
      const candidate = lines[j].trim();
      if (!candidate) break;
      if (candidate.includes("#xywh=")) {
        targetLine = candidate;
        i = j;
        break;
      }
    }
    if (!targetLine) continue;

    const [pathPart, xywhPart] = targetLine.split("#xywh=");
    const [x, y, w, h] = (xywhPart || "").split(",").map((n) => parseInt(n, 10));
    if ([x, y, w, h].some((n) => Number.isNaN(n))) continue;

    const resolvedSrc = /^https?:\/\//i.test(pathPart) || pathPart.startsWith("/")
      ? pathPart
      : `${baseDir}${pathPart.replace(/^\.\//, "")}`;

    cues.push({ start, end, src: resolvedSrc, x, y, w, h });
  }
  return cues;
};

interface HlsPlayerProps {
  src: string;
  videoId: string;
  title?: string;
  categoryName?: string;
  userId?: string;
  posterUrl?: string;
  thumbnailsVttUrl?: string;
  externalSubtitles?: ExternalSubtitleTrack[];
  isEncrypted?: boolean;
  introStartSec?: number | null;
  introEndSec?: number | null;
  creditsStartSec?: number | null;
  onCreditsReached?: () => void;
  onBack?: () => void;
  onEnded?: () => void;
  onViewRecorded?: (views: number) => void;
  onAudioTracksLoaded?: (tracks: AudioTrackItem[]) => void;
  onSubtitleTracksLoaded?: (tracks: SubtitleTrackItem[]) => void;
}

export const HlsPlayer: React.FC<HlsPlayerProps> = ({
  src,
  videoId,
  title = 'Now Streaming',
  categoryName = 'Streaming Now',
  userId = 'guest',
  posterUrl,
  thumbnailsVttUrl,
  externalSubtitles = [],
  isEncrypted = false,
  introStartSec = null,
  introEndSec = null,
  creditsStartSec = null,
  onCreditsReached,
  onBack,
  onEnded,
  onViewRecorded,
  onAudioTracksLoaded,
  onSubtitleTracksLoaded,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement>(null);
  const speedMenuRef = useRef<HTMLDivElement>(null);
  const audioMenuRef = useRef<HTMLDivElement>(null);
  const subtitleMenuRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const volumeBarRef = useRef<HTMLDivElement>(null);
  const volumeOsdTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const playBurstTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const skipFeedbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(0.85);

  // Playback States
  const [isPlaying, setIsPlaying] = useState(false);
  const [playBurst, setPlayBurst] = useState<{ action: 'play' | 'pause'; key: number } | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isVolumeHovered, setIsVolumeHovered] = useState(false);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [showVolumeOsd, setShowVolumeOsd] = useState(false);
  const [muteAnimKey, setMuteAnimKey] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showRemainingTime, setShowRemainingTime] = useState(false);

  // Quality & HLS Levels
  const [levels, setLevels] = useState<{ id: number; name: string }[]>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1);
  const [activeAutoLevel, setActiveAutoLevel] = useState<number | null>(null);
  const [qualityToast, setQualityToast] = useState<string | null>(null);

  // Audio Tracks (Multi-Audio HLS)
  const [audioTracks, setAudioTracks] = useState<AudioTrackItem[]>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState<number>(0);

  // Subtitle Tracks (Multi-Subtitle HLS)
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackItem[]>([]);
  const [currentSubtitleTrack, setCurrentSubtitleTrack] = useState<number>(-1);

  // UI Interactive States
  const [showControls, setShowControls] = useState(true);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState<number>(0);
  const [dragSeekTime, setDragSeekTime] = useState<number | null>(null);
  const [thumbnailCues, setThumbnailCues] = useState<ThumbnailCue[]>([]);
  const dragSeekTimeRef = useRef<number | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<{ dir: 'left' | 'right'; key: number } | null>(null);
  const [rewindAnimKey, setRewindAnimKey] = useState(0);
  const [forwardAnimKey, setForwardAnimKey] = useState(0);

  // Sessions & Resuming
  const [hasResumed, setHasResumed] = useState(false);
  const [screenLimitError, setScreenLimitError] = useState<string | null>(null);
  const [authRequiredError, setAuthRequiredError] = useState<string | null>(null);
  const [bufferHealth, setBufferHealth] = useState<string>('Good');

  // Load Trick-Play Sprite VTT Index (completely decoupled from HLS stream)
  useEffect(() => {
    const resolvedVttUrl =
      thumbnailsVttUrl ||
      (src && /\.m3u8(\?.*)?$/i.test(src) ? src.replace(/[^/?#]+(\?.*)?$/, 'thumbnails.vtt') : '');

    if (!resolvedVttUrl) {
      setThumbnailCues([]);
      return;
    }

    let cancelled = false;
    fetch(resolvedVttUrl)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error('No VTT'))))
      .then((text) => {
        if (cancelled) return;
        const parsed = parseThumbnailVtt(text, resolvedVttUrl);
        setThumbnailCues(parsed);
        // Preload first sprite sheet so initial hover preview appears instantaneously
        if (parsed.length > 0) {
          const preload = new Image();
          preload.src = parsed[0].src;
        }
      })
      .catch(() => {
        if (!cancelled) setThumbnailCues([]);
      });

    return () => {
      cancelled = true;
    };
  }, [src, thumbnailsVttUrl]);

  const hlsRef = useRef<Hls | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const startingSessionRef = useRef<boolean>(false);
  const viewRecordedForIdRef = useRef<string | null>(null);
  const creditsTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    creditsTriggeredRef.current = false;
  }, [videoId]);

  useEffect(() => {
    if (
      creditsStartSec != null &&
      creditsStartSec > 0 &&
      currentTime >= creditsStartSec &&
      !creditsTriggeredRef.current
    ) {
      creditsTriggeredRef.current = true;
      onCreditsReached?.();
    }
  }, [currentTime, creditsStartSec, onCreditsReached]);

  const { activeProfile, userToken } = useUserAuthStore();
  const effectiveUserId = activeProfile?._id || userId;

  // Speeds supported
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

  // -------------------------------------------------------------
  // Controls Auto-Hide Timer on Inactivity (Netflix / Prime Video)
  // -------------------------------------------------------------
  const resetControlsTimeout = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        if (!showQualityMenu && !showSpeedMenu && !showAudioMenu && !showSubtitleMenu && !isDraggingVolume && !isDraggingSeek) {
          setShowControls(false);
        }
      }, 2800);
    }
  }, [isPlaying, showQualityMenu, showSpeedMenu, showAudioMenu, showSubtitleMenu, isDraggingVolume, isDraggingSeek]);

  useEffect(() => {
    resetControlsTimeout();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [resetControlsTimeout]);

  useEffect(() => {
    return () => {
      if (volumeOsdTimeoutRef.current) clearTimeout(volumeOsdTimeoutRef.current);
      if (playBurstTimeoutRef.current) clearTimeout(playBurstTimeoutRef.current);
      if (skipFeedbackTimeoutRef.current) clearTimeout(skipFeedbackTimeoutRef.current);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Click outside menus to close
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(e.target as Node)) {
        setShowQualityMenu(false);
      }
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setShowSpeedMenu(false);
      }
      if (audioMenuRef.current && !audioMenuRef.current.contains(e.target as Node)) {
        setShowAudioMenu(false);
      }
      if (subtitleMenuRef.current && !subtitleMenuRef.current.contains(e.target as Node)) {
        setShowSubtitleMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // -------------------------------------------------------------
  // Keyboard Shortcuts (Space, F, M, Left, Right, Up, Down)
  // -------------------------------------------------------------
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      const video = videoRef.current;
      if (!video) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlay();
          resetControlsTimeout();
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 'm':
          e.preventDefault();
          toggleMute();
          resetControlsTimeout();
          break;
        case 'c':
          if (subtitleTracks.length > 0) {
            e.preventDefault();
            changeSubtitleTrack(currentSubtitleTrack === -1 ? subtitleTracks[0].id : -1);
            resetControlsTimeout();
          }
          break;
        case 'arrowleft':
        case 'j':
          e.preventDefault();
          skip(-10);
          resetControlsTimeout();
          break;
        case 'arrowright':
        case 'l':
          e.preventDefault();
          skip(10);
          resetControlsTimeout();
          break;
        case 'arrowup':
          e.preventDefault();
          adjustVolume(0.1);
          resetControlsTimeout();
          break;
        case 'arrowdown':
          e.preventDefault();
          adjustVolume(-0.1);
          resetControlsTimeout();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, volume, isMuted, subtitleTracks, currentSubtitleTrack]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // -------------------------------------------------------------
  // HLS.js Initialization & ABR Engine
  // -------------------------------------------------------------
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    setScreenLimitError(null);
    setAuthRequiredError(null);
    const isHls = src.includes('.m3u8') || src.includes('m3u8');

    if (isHls && Hls.isSupported()) {
      const savedBw = Number(localStorage.getItem('velorix_abr_bw_bps') || 0);
      const hls = new Hls({
        debug: false,
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 60,
        ...(Number.isFinite(savedBw) && savedBw >= 250000
          ? { abrEwmaDefaultEstimate: savedBw }
          : {}),
        xhrSetup: (xhr, reqUrl) => {
          if (reqUrl.includes('/api/videos/hls-key/') || reqUrl.includes('/videos/hls-key/')) {
            xhr.withCredentials = true;
            const authToken =
              import.meta.env.MODE === 'admin'
                ? localStorage.getItem('token')
                : userToken || localStorage.getItem('user_token');
            if (authToken) {
              xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
            }
            if (activeProfile?._id) {
              xhr.setRequestHeader('X-Profile-Id', activeProfile._id);
            }
          }
        },
      });

      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      const syncAudioTracks = (rawTracks: Array<{ id: number; name?: string; lang?: string; default?: boolean }>) => {
        const formatted: AudioTrackItem[] = rawTracks.map((track, idx) => ({
          id: track.id ?? idx,
          name: track.name || track.lang?.toUpperCase() || `Audio ${idx + 1}`,
          lang: track.lang,
          isDefault: track.default,
        }));
        setAudioTracks(formatted);
        if (hls.audioTrack >= 0) {
          setCurrentAudioTrack(hls.audioTrack);
        } else if (formatted.length > 0) {
          const def = formatted.find((t) => t.isDefault) || formatted[0];
          setCurrentAudioTrack(def.id);
        }
        onAudioTracksLoaded?.(formatted);
      };

      const extFormatted: SubtitleTrackItem[] = externalSubtitles.map((s, idx) => ({
        id: 1000 + idx,
        name: s.label || s.language,
        lang: s.language,
        isDefault: false,
      }));

      const syncSubtitleTracks = (rawSubs: Array<{ id: number; name?: string; lang?: string; default?: boolean }>) => {
        const formattedHls: SubtitleTrackItem[] = rawSubs.map((sub, idx) => ({
          id: sub.id ?? idx,
          name: sub.name || sub.lang?.toUpperCase() || `Subtitle ${idx + 1}`,
          lang: sub.lang,
          isDefault: sub.default,
        }));
        const combined = [...formattedHls, ...extFormatted];
        setSubtitleTracks(combined);
        if (hls.subtitleTrack >= 0) {
          setCurrentSubtitleTrack(hls.subtitleTrack);
          hls.subtitleDisplay = true;
        } else {
          const def = formattedHls.find((s) => s.isDefault);
          if (def) {
            hls.subtitleTrack = def.id;
            hls.subtitleDisplay = true;
            setCurrentSubtitleTrack(def.id);
          }
        }
        onSubtitleTracksLoaded?.(combined);
      };

      if (extFormatted.length > 0) {
        setSubtitleTracks(extFormatted);
        onSubtitleTracksLoaded?.(extFormatted);
      }

      hls.on(Hls.Events.MANIFEST_PARSED, (event, data) => {
        const availableLevels = data.levels.map((lvl, index) => ({
          id: index,
          name: `${lvl.height}p`,
        }));
        setLevels(availableLevels);

        if (Array.isArray(hls.audioTracks) && hls.audioTracks.length > 0) {
          syncAudioTracks(hls.audioTracks);
        }
        if (Array.isArray(hls.subtitleTracks) && hls.subtitleTracks.length > 0) {
          syncSubtitleTracks(hls.subtitleTracks);
        }

        // Resume Playback Position
        engagementService.getResumeProgress(effectiveUserId, videoId).then((res) => {
          if (res.seconds > 0 && video && !hasResumed) {
            video.currentTime = res.seconds;
            setHasResumed(true);
          }
        }).catch(() => {});
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (event, data) => {
        if (Array.isArray(data.audioTracks)) {
          syncAudioTracks(data.audioTracks);
        }
      });

      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (event, data) => {
        setCurrentAudioTrack(data.id);
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (event, data) => {
        if (Array.isArray(data.subtitleTracks)) {
          syncSubtitleTracks(data.subtitleTracks);
        }
      });

      hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, (event, data) => {
        setCurrentSubtitleTrack(data.id);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (event, data) => {
        setActiveAutoLevel(data.level);
        if (hls.bandwidthEstimate > 0) {
          try {
            localStorage.setItem('velorix_abr_bw_bps', String(Math.round(hls.bandwidthEstimate)));
          } catch {}
        }
      });

      hls.on(Hls.Events.FRAG_LOADED, () => {
        if (hls.bandwidthEstimate > 0) {
          try {
            localStorage.setItem('velorix_abr_bw_bps', String(Math.round(hls.bandwidthEstimate)));
          } catch {}
        }
      });

      hls.on(Hls.Events.BUFFER_APPENDED, () => {
        if (video.buffered.length > 0) {
          const lastIndex = video.buffered.length - 1;
          const end = video.buffered.end(lastIndex);
          setBufferedEnd(end);
          const ahead = end - video.currentTime;
          setBufferHealth(ahead > 10 ? 'Optimal' : ahead > 3 ? 'Stable' : 'Buffering');
        }
      });

      let networkErrorRetries = 0;
      let keyRefreshAttempted = false;
      let isRefreshingKeyAuth = false;
      let isDestroyed = false;

      hls.on(Hls.Events.ERROR, (event, data) => {
        if (isDestroyed) return;

        // Handle unauthorized/expired key fetch immediately instead of spamming retries
        if (
          data.details === Hls.ErrorDetails.KEY_LOAD_ERROR &&
          (data.response?.code === 401 || data.response?.code === 403)
        ) {
          if (isRefreshingKeyAuth) return;

          if (!keyRefreshAttempted && import.meta.env.MODE !== 'admin') {
            keyRefreshAttempted = true;
            isRefreshingKeyAuth = true;
            hls.stopLoad();

            const refreshToken = localStorage.getItem('user_refresh_token');
            fetch(`${API_BASE_URL}/user-auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify(refreshToken ? { refreshToken } : {}),
            })
              .then(async (res) => {
                if (!res.ok) throw new Error('Refresh failed');
                const refreshData = await res.json();
                if (!refreshData?.token) throw new Error('No access token returned');
                localStorage.setItem('user_token', refreshData.token);
                if (refreshData.refreshToken) {
                  localStorage.setItem('user_refresh_token', refreshData.refreshToken);
                }
                useUserAuthStore.setState({
                  userToken: refreshData.token,
                  isAuthenticated: true,
                });
                if (!isDestroyed) {
                  isRefreshingKeyAuth = false;
                  hls.startLoad();
                }
              })
              .catch(() => {
                if (isDestroyed) return;
                isRefreshingKeyAuth = false;
                localStorage.removeItem('user_refresh_token');
                useUserAuthStore.getState().logout();
                video.pause();
                setIsPlaying(false);
                hls.destroy();
                setAuthRequiredError(
                  'Your session expired or is signed out. Please sign in to stream AES-128 encrypted videos.'
                );
              });
            return;
          }

          video.pause();
          setIsPlaying(false);
          hls.destroy();
          if (data.response?.code === 403) {
            setScreenLimitError(
              'Access denied for this encrypted stream (Kids Safe Mode or account restriction).'
            );
          } else {
            setAuthRequiredError('Sign in to your Velorix account to stream encrypted videos.');
          }
          return;
        }

        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              if (networkErrorRetries < 2) {
                networkErrorRetries += 1;
                hls.startLoad();
              } else {
                hls.destroy();
                setScreenLimitError('Playback Error: Unable to load video stream or decryption key. Please verify you are signed in.');
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              hls.destroy();
              setScreenLimitError("Playback Error: Video stream could not be loaded or is still transcoding.");
              break;
          }
        }
      });

      return () => {
        isDestroyed = true;
        hls.destroy();
      };
    } else {
      // Direct MP4 or native HLS video element playback
      video.src = src;
      setLevels([{ id: 0, name: '1080p' }, { id: 1, name: '720p' }]);
      setCurrentLevel(0);
    }
  }, [src, videoId, effectiveUserId, userToken]);

  const ensureActiveSession = useCallback(() => {
    const video = videoRef.current;
    if (sessionIdRef.current || startingSessionRef.current) return;
    startingSessionRef.current = true;
    sessionService
      .startSession(videoId, effectiveUserId)
      .then((sessionRes) => {
        if (sessionRes && !sessionRes.success && sessionRes.error?.includes('Active Screen Limit Exceeded')) {
          video?.pause();
          setIsPlaying(false);
          setScreenLimitError(sessionRes.error);
        } else if (sessionRes?.sessionId) {
          sessionIdRef.current = sessionRes.sessionId;
        }
      })
      .catch(() => {})
      .finally(() => {
        startingSessionRef.current = false;
      });
  }, [videoId, effectiveUserId]);

  const endActiveSession = useCallback(() => {
    if (!sessionIdRef.current) return;
    const idToEnd = sessionIdRef.current;
    sessionIdRef.current = null;
    sessionService.endSession(idToEnd, effectiveUserId).catch(() => {});
  }, [effectiveUserId]);

  // Telemetry Heartbeat
  useEffect(() => {
    const engagementInterval = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused && video.currentTime > 0) {
        engagementService
          .trackProgress(
            effectiveUserId,
            videoId,
            Math.floor(video.currentTime),
            Math.floor(video.duration || 0)
          )
          .catch(() => {});
      }
    }, 4000);

    const sessionInterval = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused && sessionIdRef.current) {
        sessionService.heartbeat(sessionIdRef.current, videoId, effectiveUserId).then((res) => {
          if (!res.success) {
            video.pause();
            setIsPlaying(false);
            setScreenLimitError(res.error || 'Active playback session expired or limit reached.');
          }
        }).catch(() => {});
      }
    }, 10000);

    return () => {
      clearInterval(engagementInterval);
      clearInterval(sessionInterval);
      endActiveSession();
    };
  }, [videoId, effectiveUserId, endActiveSession]);

  // -------------------------------------------------------------
  // Player Controls Actions
  // -------------------------------------------------------------
  const triggerPlayBurst = useCallback((action: 'play' | 'pause') => {
    setPlayBurst({ action, key: Date.now() });
    if (playBurstTimeoutRef.current) clearTimeout(playBurstTimeoutRef.current);
    playBurstTimeoutRef.current = setTimeout(() => {
      setPlayBurst(null);
    }, 520);
  }, []);

  const triggerToast = useCallback((message: string, ms = 2600) => {
    setQualityToast(message);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setQualityToast(null);
    }, ms);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      setScreenLimitError(null);
      triggerPlayBurst('play');

      // Play video directly on user click (preserves transient gesture activation)
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
          })
          .catch((err) => {
            console.warn('Playback gesture error, attempting muted fallback:', err);
            // If browser blocked unmuted autoplay, unmute or notify
            video.muted = true;
            setIsMuted(true);
            video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
          });
      }

      // Background asynchronous session registration (non-blocking)
      ensureActiveSession();
    } else {
      video.pause();
      setIsPlaying(false);
      triggerPlayBurst('pause');
      endActiveSession();
    }
  };

  const skip = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.min(Math.max(video.currentTime + seconds, 0), duration || 10000);
    setCurrentTime(video.currentTime);

    const dir = seconds < 0 ? 'left' : 'right';
    if (dir === 'left') {
      setRewindAnimKey((k) => k + 1);
    } else {
      setForwardAnimKey((k) => k + 1);
    }
    setSkipFeedback({ dir, key: Date.now() });
    if (skipFeedbackTimeoutRef.current) clearTimeout(skipFeedbackTimeoutRef.current);
    skipFeedbackTimeoutRef.current = setTimeout(() => {
      setSkipFeedback(null);
    }, 580);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLVideoElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < rect.width / 2) {
      skip(-10);
    } else {
      skip(10);
    }
  };

  const triggerVolumeOsd = useCallback(() => {
    setShowVolumeOsd(true);
    if (volumeOsdTimeoutRef.current) {
      clearTimeout(volumeOsdTimeoutRef.current);
    }
    volumeOsdTimeoutRef.current = setTimeout(() => {
      setShowVolumeOsd(false);
    }, 1350);
  }, []);

  const applyVolume = useCallback((rawVol: number, showOsd = false) => {
    const newVol = Math.min(Math.max(rawVol, 0), 1);
    if (newVol > 0.02) {
      lastNonZeroVolumeRef.current = newVol;
    }
    setVolume(newVol);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
    }
    setIsMuted(newVol === 0);
    if (newVol === 0) {
      setMuteAnimKey((k) => k + 1);
    }
    if (showOsd) {
      triggerVolumeOsd();
    }
  }, [triggerVolumeOsd]);

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const currentlyMuted = video.muted || video.volume === 0;
    if (currentlyMuted) {
      const restoreVol = lastNonZeroVolumeRef.current > 0.05 ? lastNonZeroVolumeRef.current : 0.85;
      video.muted = false;
      video.volume = restoreVol;
      setVolume(restoreVol);
      setIsMuted(false);
    } else {
      if (video.volume > 0.02) {
        lastNonZeroVolumeRef.current = video.volume;
      }
      video.muted = true;
      setIsMuted(true);
      setMuteAnimKey((k) => k + 1);
    }
    triggerVolumeOsd();
  };

  const adjustVolume = (delta: number) => {
    if (!videoRef.current) return;
    const current = videoRef.current.muted ? 0 : videoRef.current.volume;
    applyVolume(current + delta, true);
  };

  const updateVolumeFromClientX = useCallback((clientX: number) => {
    if (!volumeBarRef.current) return;
    const rect = volumeBarRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (clientX - rect.left) / rect.width;
    applyVolume(ratio, false);
  }, [applyVolume]);

  useEffect(() => {
    if (!isDraggingVolume) return;
    const handleMouseMove = (e: MouseEvent) => {
      updateVolumeFromClientX(e.clientX);
      resetControlsTimeout();
    };
    const handleMouseUp = () => {
      setIsDraggingVolume(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingVolume, updateVolumeFromClientX, resetControlsTimeout]);

  const handleSpeedChange = (speed: number) => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
      setPlaybackSpeed(speed);
      setShowSpeedMenu(false);
      triggerToast(`Speed: ${speed}x`);
    }
  };

  const updateDragPreviewFromClientX = useCallback((clientX: number) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pos = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    const newTime = pos * duration;
    dragSeekTimeRef.current = newTime;
    setDragSeekTime(newTime);
    setHoverTime(newTime);
    setHoverPosition(Math.min(Math.max(clientX - rect.left, 0), rect.width));
  }, [duration]);

  useEffect(() => {
    if (!isDraggingSeek) return;
    const handleMouseMove = (e: MouseEvent) => {
      updateDragPreviewFromClientX(e.clientX);
      resetControlsTimeout();
    };
    const handleMouseUp = () => {
      const targetTime = dragSeekTimeRef.current;
      if (videoRef.current && targetTime !== null) {
        videoRef.current.currentTime = targetTime;
        setCurrentTime(targetTime);
      }
      dragSeekTimeRef.current = null;
      setDragSeekTime(null);
      setHoverTime(null);
      setIsDraggingSeek(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSeek, updateDragPreviewFromClientX, resetControlsTimeout]);

  const handleMouseMoveProgress = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const pos = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    setHoverTime(pos * duration);
    setHoverPosition(e.clientX - rect.left);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch (err) {
      console.error('PiP error:', err);
    }
  };

  const changeLevel = (levelId: number) => {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelId;
      setCurrentLevel(levelId);
      setShowQualityMenu(false);

      const label = levelId === -1 
        ? 'Auto (ABR)' 
        : levels.find(l => l.id === levelId)?.name || `${levelId}p`;
      triggerToast(`Quality: ${label}`, 3000);

      if (hlsRef.current) {
        hlsRef.current.nextLevel = levelId;
        hlsRef.current.loadLevel = levelId;
      }
    }
  };

  const changeAudioTrack = (trackId: number) => {
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
      setCurrentAudioTrack(trackId);
      setShowAudioMenu(false);

      const selected = audioTracks.find((t) => t.id === trackId);
      const label = selected?.name || `Track ${trackId + 1}`;
      triggerToast(`Audio: ${label}`, 3000);
    }
  };

  const changeSubtitleTrack = (trackId: number) => {
    const isExternal = trackId >= 1000;
    const extTarget = isExternal ? externalSubtitles[trackId - 1000] : null;

    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = !isExternal && trackId >= 0 ? trackId : -1;
      hlsRef.current.subtitleDisplay = !isExternal && trackId >= 0;
    }

    const videoEl = videoRef.current;
    if (videoEl?.textTracks) {
      for (let i = 0; i < videoEl.textTracks.length; i++) {
        const tt = videoEl.textTracks[i];
        const matchesAnyExternal = externalSubtitles.some(
          (ext) => (ext.label || ext.language) === tt.label && ext.language === tt.language
        );
        if (matchesAnyExternal) {
          const matchesTarget =
            extTarget &&
            (extTarget.label || extTarget.language) === tt.label &&
            extTarget.language === tt.language;
          tt.mode = matchesTarget ? 'showing' : 'disabled';
        }
      }
    }

    setCurrentSubtitleTrack(trackId);
    setShowSubtitleMenu(false);

    if (trackId === -1) {
      triggerToast('Subtitles: Off', 2400);
    } else {
      const selected = subtitleTracks.find((t) => t.id === trackId);
      triggerToast(`Subtitles: ${selected?.name || `Track ${trackId + 1}`}`, 2600);
    }
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    }
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);
  const isVolumeExpanded = isVolumeHovered || isDraggingVolume;

  const renderAnimatedSpeaker = (sizeClass = 'w-5 h-5') => {
    const mutedState = isMuted || volume === 0;
    const lowWaveVisible = !mutedState && volume > 0;
    const highWaveVisible = !mutedState && volume >= 0.5;

    return (
      <svg
        key={mutedState ? `muted-${muteAnimKey}` : 'unmuted'}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`${sizeClass} transition-transform duration-200 ${
          mutedState ? 'text-rose-400 animate-mute-shake' : 'text-rose-100'
        }`}
      >
        {/* Speaker Body */}
        <polygon
          points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"
          className={`transition-colors duration-200 ${
            mutedState ? 'fill-rose-500/20 stroke-rose-400' : 'fill-purple-400/15 stroke-current'
          }`}
        />

        {/* Inner Wave Arc */}
        <path
          d="M15.54 8.46a5 5 0 0 1 0 7.07"
          className={`transition-all duration-300 origin-left ${
            lowWaveVisible
              ? 'opacity-100 scale-100 stroke-purple-300'
              : 'opacity-0 scale-50'
          }`}
        />

        {/* Outer Wave Arc */}
        <path
          d="M19.07 4.93a10 10 0 0 1 0 14.14"
          className={`transition-all duration-300 origin-left ${
            highWaveVisible
              ? 'opacity-100 scale-100 stroke-fuchsia-300'
              : 'opacity-0 scale-50'
          }`}
        />

        {/* Animated Mute Diagonal Slash */}
        <line
          x1="4"
          y1="4"
          x2="21"
          y2="21"
          strokeDasharray="26"
          strokeDashoffset={mutedState ? 0 : 26}
          className="stroke-rose-400 transition-all duration-300 ease-out"
          strokeWidth="2.2"
        />
      </svg>
    );
  };

  const effectiveScrubTime = dragSeekTime !== null ? dragSeekTime : currentTime;
  const progressPercent = duration > 0 ? (effectiveScrubTime / duration) * 100 : 0;
  const bufferPercent = duration > 0 ? (bufferedEnd / duration) * 100 : 0;

  const activePreviewTime = dragSeekTime !== null ? dragSeekTime : hoverTime;
  const activeThumbnailCue = React.useMemo(() => {
    if (activePreviewTime === null || thumbnailCues.length === 0) return null;
    for (let i = 0; i < thumbnailCues.length; i++) {
      const cue = thumbnailCues[i];
      if (activePreviewTime >= cue.start && activePreviewTime <= cue.end) {
        return cue;
      }
    }
    return activePreviewTime > thumbnailCues[thumbnailCues.length - 1].end
      ? thumbnailCues[thumbnailCues.length - 1]
      : thumbnailCues[0];
  }, [activePreviewTime, thumbnailCues]);

  return (
    <div
      ref={containerRef}
      onMouseMove={resetControlsTimeout}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      className={`relative w-full aspect-video rounded-3xl overflow-hidden shadow-2xl bg-black select-none group border border-purple-900/30 ${
        !showControls && isPlaying ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* 1. Ambient Glow Aura behind video (Theatrical Ambilight Reflection) */}
      <div className="absolute inset-0 bg-gradient-to-tr from-purple-900/10 via-transparent to-rose-900/10 pointer-events-none -z-10" />

      {/* 2. Main HTML5 Video Tag with Double Click Seek Detection */}
      <video
        ref={videoRef}
        poster={posterUrl}
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        onDoubleClick={handleDoubleClick}
        onTimeUpdate={() => videoRef.current && setCurrentTime(videoRef.current.currentTime)}
        onLoadedMetadata={() => videoRef.current && setDuration(videoRef.current.duration)}
        onPlay={() => {
          setIsPlaying(true);
          ensureActiveSession();
          if (viewRecordedForIdRef.current !== videoId) {
            viewRecordedForIdRef.current = videoId;
            videoService
              .recordView(videoId)
              .then((res) => {
                if (res?.success && onViewRecorded) {
                  onViewRecorded(res.views);
                }
              })
              .catch(() => {});
          }
        }}
        onPause={() => {
          setIsPlaying(false);
          endActiveSession();
        }}
        onEnded={() => {
          setIsPlaying(false);
          endActiveSession();
          if (onEnded) onEnded();
        }}
      >
        {externalSubtitles.map((ext) => (
          <track
            key={`${ext.language}:${ext.fileKey}`}
            kind="subtitles"
            src={ext.url}
            srcLang={ext.language}
            label={ext.label || ext.language}
          />
        ))}
      </video>

      {/* Center Play / Pause Burst Feedback (Triggers on Canvas Click / Space / Button Toggle) */}
      {playBurst && (
        <div
          key={playBurst.key}
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
        >
          <div className="relative flex items-center justify-center">
            <div className="absolute w-24 h-24 rounded-full border-2 border-purple-400/70 animate-ripple-ring" />
            <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-purple-700/85 via-fuchsia-700/80 to-rose-700/85 backdrop-blur-md border border-purple-300/40 flex items-center justify-center shadow-2xl shadow-purple-950/90 animate-center-burst">
              {playBurst.action === 'play' ? (
                <Play className="w-8 h-8 fill-current ml-1 text-white" />
              ) : (
                <Pause className="w-8 h-8 fill-current text-white" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Directional Skip Ripple Feedback (-10s / +10s) on Button Click, Double-Click & Keyboard */}
      {skipFeedback && (
        <div
          key={skipFeedback.key}
          className={`absolute top-1/2 -translate-y-1/2 z-20 pointer-events-none ${
            skipFeedback.dir === 'left' ? 'left-8 sm:left-16' : 'right-8 sm:right-16'
          }`}
        >
          <div
            className={`relative flex items-center gap-2 px-5 py-3.5 rounded-3xl bg-[#16071f]/85 backdrop-blur-xl border border-purple-400/40 shadow-2xl shadow-purple-950/90 ${
              skipFeedback.dir === 'left' ? 'animate-skip-trail-left' : 'animate-skip-trail-right'
            }`}
          >
            <div className="absolute inset-0 rounded-3xl border border-rose-400/50 animate-ripple-ring" />
            {skipFeedback.dir === 'left' ? (
              <>
                <span className="text-sm font-black tracking-tighter text-purple-300">«</span>
                <RotateCcw className="w-6 h-6 text-rose-300 animate-skip-left" />
                <span className="text-sm font-extrabold text-white">-10s</span>
              </>
            ) : (
              <>
                <span className="text-sm font-extrabold text-white">+10s</span>
                <RotateCw className="w-6 h-6 text-rose-300 animate-skip-right" />
                <span className="text-sm font-black tracking-tighter text-purple-300">»</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating Cinema Volume OSD HUD (Keyboard / Wheel / Mute Feedback) */}
      <div
        className={`absolute top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          showVolumeOsd
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 -translate-y-2 scale-90'
        }`}
      >
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#140719]/90 backdrop-blur-xl border border-purple-500/35 shadow-2xl shadow-purple-950/80 ring-1 ring-rose-500/20">
          {renderAnimatedSpeaker('w-5 h-5')}
          <div className="w-24 sm:w-28 h-2 rounded-full bg-white/15 overflow-hidden relative">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                volumePercent === 0
                  ? 'bg-rose-500/60'
                  : 'bg-gradient-to-r from-purple-500 via-fuchsia-500 to-rose-500 shadow-[0_0_12px_rgba(192,132,252,0.85)]'
              }`}
              style={{ width: `${volumePercent}%` }}
            />
          </div>
          <span
            className={`text-xs font-extrabold tabular-nums min-w-[38px] text-right ${
              volumePercent === 0 ? 'text-rose-400' : 'text-white'
            }`}
          >
            {volumePercent === 0 ? 'MUTE' : `${volumePercent}%`}
          </span>
        </div>
      </div>

      {/* Sign-In Required Overlay for Encrypted Streams */}
      {authRequiredError && (
        <div className="absolute inset-0 z-40 bg-[#0b040e]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
          <div className="w-16 h-16 rounded-full bg-purple-900/35 border border-purple-400/40 flex items-center justify-center text-purple-300 mb-4 shadow-lg shadow-purple-950/60">
            <Shield className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold font-display text-white mb-2">Sign In Required to Stream</h3>
          <p className="text-xs text-rose-200/70 max-w-md mb-6 leading-relaxed">
            {authRequiredError}
          </p>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('velorix:open-consumer-auth'))}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-rose-700 hover:from-purple-600 hover:to-rose-600 text-white font-semibold text-xs transition shadow-lg shadow-purple-950/80 border border-purple-400/30"
          >
            Sign In to Play
          </button>
        </div>
      )}

      {/* Screen Limit Overlay Error */}
      {screenLimitError && !authRequiredError && (
        <div className="absolute inset-0 z-40 bg-[#0b040e]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
          <div className="w-16 h-16 rounded-full bg-rose-900/30 border border-rose-500/40 flex items-center justify-center text-rose-300 mb-4 shadow-lg shadow-rose-950/60">
            <Tv className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold font-display text-white mb-2">Playback Unavailable</h3>
          <p className="text-xs text-rose-200/70 max-w-md mb-6 leading-relaxed">
            {screenLimitError}
          </p>
          <button
            onClick={togglePlay}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-700 to-rose-700 hover:from-purple-600 hover:to-rose-600 text-white font-semibold text-xs transition shadow-lg shadow-purple-950/80 border border-purple-400/30"
          >
            Retry Playback
          </button>
        </div>
      )}

      {/* Overlay Controls Container (Top, Center Cluster & Bottom Vignettes) */}
      <div
        className={`absolute inset-0 z-30 flex flex-col justify-between p-4 sm:p-7 transition-all duration-300 ease-out ${
          showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* TOP CINEMA HEADER */}
        <div
          className={`flex items-center justify-between bg-gradient-to-b from-[#0b040e]/95 via-[#0b040e]/70 to-transparent -mx-4 -mt-4 sm:-mx-7 sm:-mt-7 p-4 sm:p-7 transition-transform duration-300 ease-out ${
            showControls || !isPlaying ? 'translate-y-0' : '-translate-y-3'
          }`}
        >
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                onClick={onBack}
                className="w-10 h-10 rounded-full bg-black/50 hover:bg-purple-950/60 border border-purple-500/20 flex items-center justify-center text-rose-200 hover:text-white transition shadow-md"
                title="Back to Catalog"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black tracking-widest uppercase px-2.5 py-0.5 rounded-full bg-rose-950/60 border border-rose-500/30 text-rose-300">
                  {categoryName}
                </span>
                <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                  <Activity className="w-3 h-3 text-emerald-400" /> ABR {bufferHealth}
                </span>
              </div>
              <h2 className="text-base sm:text-xl font-display font-black text-white drop-shadow-md truncate max-w-md sm:max-w-xl">
                {title}
              </h2>
            </div>
          </div>

          {/* Right Top Badges & Toast */}
          <div className="flex items-center gap-2.5">
            {qualityToast && (
              <div className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-purple-800 to-rose-900 text-white font-semibold text-xs shadow-xl backdrop-blur-md animate-fadeIn flex items-center gap-1.5 border border-purple-400/40">
                <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                <span>{qualityToast}</span>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#180820]/90 backdrop-blur-md border border-purple-500/30 text-xs font-bold text-rose-200">
              <Shield className="w-3.5 h-3.5 text-purple-400" />
              <span>{isEncrypted ? 'AES-128 HLS Encrypted' : 'HLS Adaptive'}</span>
            </div>
          </div>
        </div>

        {/* UNIFIED CENTER CONTROLS CLUSTER: [ -10s ] <--- generous space ---> [ PLAY / PAUSE ] <--- generous space ---> [ +10s ] */}
        <div className="flex items-center justify-center gap-14 sm:gap-24 pointer-events-none select-none my-auto">
          {/* Rewind 10 Seconds */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              skip(-10);
              resetControlsTimeout();
            }}
            className="pointer-events-auto w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/60 hover:bg-purple-950/80 border border-purple-500/30 hover:border-purple-400/60 text-rose-100 hover:text-white flex flex-col items-center justify-center shadow-2xl shadow-black/80 hover:scale-110 active:scale-90 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group/rewind backdrop-blur-md"
            title="Rewind 10 Seconds (Left Arrow / J)"
          >
            <RotateCcw
              key={`center-rw-${rewindAnimKey}`}
              className={`w-6 h-6 sm:w-7 sm:h-7 group-hover/rewind:-rotate-45 transition-transform duration-300 text-rose-200 group-hover/rewind:text-white ${
                rewindAnimKey > 0 ? 'animate-skip-left' : ''
              }`}
            />
            <span className="text-[10px] font-black text-rose-300/80 -mt-0.5">10</span>
          </button>

          {/* Central Play / Pause Button with Breathing Halo */}
          <div className="relative flex items-center justify-center">
            {!isPlaying && (
              <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-purple-600/40 to-rose-600/40 blur-md animate-play-halo pointer-events-none" />
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
                resetControlsTimeout();
              }}
              className="relative pointer-events-auto w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-purple-700 via-fuchsia-700 to-rose-700 hover:from-purple-600 hover:via-fuchsia-600 hover:to-rose-600 text-white flex items-center justify-center shadow-2xl shadow-purple-950/90 border-2 border-purple-300/50 backdrop-blur-xl transform transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-110 active:scale-90 group/playBtn"
              title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
            >
              <span
                key={isPlaying ? 'center-pause' : 'center-play'}
                className="animate-fadeIn flex items-center justify-center"
              >
                {isPlaying ? (
                  <Pause className="w-9 h-9 sm:w-10 sm:h-10 fill-current text-white group-hover/playBtn:scale-105 transition-transform" />
                ) : (
                  <Play className="w-9 h-9 sm:w-10 sm:h-10 fill-current ml-1 text-white group-hover/playBtn:scale-105 transition-transform" />
                )}
              </span>
            </button>
          </div>

          {/* Fast Forward 10 Seconds */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              skip(10);
              resetControlsTimeout();
            }}
            className="pointer-events-auto w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/60 hover:bg-purple-950/80 border border-purple-500/30 hover:border-purple-400/60 text-rose-100 hover:text-white flex flex-col items-center justify-center shadow-2xl shadow-black/80 hover:scale-110 active:scale-90 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group/fwd backdrop-blur-md"
            title="Fast Forward 10 Seconds (Right Arrow / L)"
          >
            <RotateCw
              key={`center-fw-${forwardAnimKey}`}
              className={`w-6 h-6 sm:w-7 sm:h-7 group-hover/fwd:rotate-45 transition-transform duration-300 text-rose-200 group-hover/fwd:text-white ${
                forwardAnimKey > 0 ? 'animate-skip-right' : ''
              }`}
            />
            <span className="text-[10px] font-black text-rose-300/80 -mt-0.5">10</span>
          </button>
        </div>

        {/* BOTTOM CINEMA CONTROLS BAR */}
        <div
          className={`bg-gradient-to-t from-[#0b040e]/95 via-[#0b040e]/80 to-transparent -mx-4 -mb-4 sm:-mx-7 sm:-mb-7 p-4 sm:p-7 space-y-3 transition-transform duration-300 ease-out ${
            showControls || !isPlaying ? 'translate-y-0' : 'translate-y-3'
          }`}
        >
          {introStartSec != null &&
            introEndSec != null &&
            introEndSec > introStartSec &&
            currentTime >= introStartSec &&
            currentTime < introEndSec - 0.5 && (
              <div className="flex justify-end pb-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (videoRef.current) {
                      videoRef.current.currentTime = introEndSec;
                      setCurrentTime(introEndSec);
                    }
                    resetControlsTimeout();
                  }}
                  className="pointer-events-auto px-4 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-950 font-extrabold text-xs uppercase tracking-wider shadow-2xl border border-white transition transform hover:scale-105 active:scale-95"
                >
                  Skip Intro →
                </button>
              </div>
            )}
          {/* Netflix/Prime Video Interactive Scrubber Bar (Click + Drag) */}
          <div
            ref={progressBarRef}
            onMouseDown={(e) => {
              e.stopPropagation();
              setIsDraggingSeek(true);
              updateDragPreviewFromClientX(e.clientX);
              resetControlsTimeout();
            }}
            onMouseMove={handleMouseMoveProgress}
            onMouseLeave={() => !isDraggingSeek && setHoverTime(null)}
            className="group/seek relative w-full h-4 flex items-center cursor-pointer"
          >
            <div className="relative w-full h-1.5 group-hover/seek:h-2.5 bg-white/20 rounded-full transition-all duration-150 overflow-hidden">
              {/* 1. Buffered Bar (HLS Pre-loaded stream) */}
              <div
                className="absolute left-0 top-0 bottom-0 bg-white/35 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(bufferPercent, 100)}%` }}
              />

              {/* 2. Played Progress Bar (Velvet Purple-Maroon Radiant Gradient) */}
              <div
                className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-purple-500 via-fuchsia-500 to-rose-600 rounded-full shadow-lg shadow-rose-950/80 transition-[width] duration-75"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* 3. Scrubber Thumb Handle */}
            <div
              className={`absolute top-1/2 -translate-y-1/2 -ml-2 w-4 h-4 bg-white rounded-full shadow-[0_0_12px_rgba(244,63,94,0.9)] ring-4 ring-rose-600/70 transition-all duration-150 pointer-events-none ${
                isDraggingSeek
                  ? 'opacity-100 scale-125'
                  : 'opacity-0 group-hover/seek:opacity-100 scale-100'
              }`}
              style={{ left: `${progressPercent}%` }}
            />

            {/* Trick-Play Sprite Frame + Timestamp Hover Tooltip */}
            {activePreviewTime !== null && (() => {
              const barW = progressBarRef.current?.clientWidth || 0;
              const halfPreview = activeThumbnailCue ? activeThumbnailCue.w / 2 + 8 : 36;
              const clampedLeft =
                barW > halfPreview * 2
                  ? Math.min(Math.max(hoverPosition, halfPreview), barW - halfPreview)
                  : hoverPosition;
              return (
                <div
                  className="absolute bottom-6 -translate-x-1/2 flex flex-col items-center pointer-events-none animate-fadeIn z-40"
                  style={{ left: `${clampedLeft}px` }}
                >
                  {activeThumbnailCue ? (
                    <div className="rounded-xl overflow-hidden bg-[#120416]/95 border border-purple-400/50 shadow-2xl shadow-black/90 p-1">
                      <div
                        className="rounded-lg overflow-hidden bg-black"
                        style={{
                          width: `${activeThumbnailCue.w}px`,
                          height: `${activeThumbnailCue.h}px`,
                          backgroundImage: `url(${activeThumbnailCue.src})`,
                          backgroundPosition: `-${activeThumbnailCue.x}px -${activeThumbnailCue.y}px`,
                          backgroundRepeat: 'no-repeat',
                        }}
                      />
                      <div className="pt-1 pb-0.5 text-center text-[11px] font-extrabold text-white tracking-wide">
                        {formatTime(activePreviewTime)}
                      </div>
                    </div>
                  ) : (
                    <div className="px-2.5 py-1 rounded-lg bg-[#180820]/95 backdrop-blur-md border border-purple-400/40 text-[11px] font-extrabold text-white shadow-xl">
                      {formatTime(activePreviewTime)}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Controls Lower Row */}
          <div className="flex items-center justify-between pt-1">
            {/* Left Controls: Play/Pause, 10s skip, Volume & Time */}
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                  resetControlsTimeout();
                }}
                className="p-2.5 rounded-xl text-white hover:bg-purple-950/50 hover:text-purple-300 hover:scale-110 active:scale-90 transition-all duration-200"
                title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
              >
                <span key={isPlaying ? 'btm-pause' : 'btm-play'} className="block animate-fadeIn">
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  skip(-10);
                  resetControlsTimeout();
                }}
                className="p-2 rounded-xl text-rose-200/80 hover:text-white hover:bg-purple-950/50 hover:scale-110 active:scale-90 transition-all duration-200 hidden sm:flex group/btmRw"
                title="Rewind 10s (Left Arrow)"
              >
                <RotateCcw
                  key={`btm-rw-${rewindAnimKey}`}
                  className={`w-4 h-4 group-hover/btmRw:-rotate-45 transition-transform duration-200 ${
                    rewindAnimKey > 0 ? 'animate-skip-left' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  skip(10);
                  resetControlsTimeout();
                }}
                className="p-2 rounded-xl text-rose-200/80 hover:text-white hover:bg-purple-950/50 hover:scale-110 active:scale-90 transition-all duration-200 hidden sm:flex group/btmFw"
                title="Forward 10s (Right Arrow)"
              >
                <RotateCw
                  key={`btm-fw-${forwardAnimKey}`}
                  className={`w-4 h-4 group-hover/btmFw:rotate-45 transition-transform duration-200 ${
                    forwardAnimKey > 0 ? 'animate-skip-right' : ''
                  }`}
                />
              </button>

              {/* Animated Velvet Volume Pill (Spring Drawer + Custom Gradient Bar + Equalizer) */}
              <div
                onMouseEnter={() => setIsVolumeHovered(true)}
                onMouseLeave={() => setIsVolumeHovered(false)}
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  adjustVolume(e.deltaY < 0 ? 0.05 : -0.05);
                  resetControlsTimeout();
                }}
                className={`flex items-center rounded-2xl transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                  isVolumeExpanded
                    ? 'bg-[#190822]/90 border border-purple-500/30 shadow-lg shadow-purple-950/60 pr-3'
                    : 'bg-transparent border border-transparent hover:bg-purple-950/40'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                    resetControlsTimeout();
                  }}
                  className="relative p-2 rounded-xl text-rose-200 hover:text-white transition-transform duration-200 active:scale-90 flex items-center gap-1.5"
                  title={isMuted || volume === 0 ? 'Unmute (M)' : `Mute (M) • ${volumePercent}%`}
                >
                  {renderAnimatedSpeaker('w-5 h-5')}

                  {/* Micro Live Audio Equalizer Bars when actively playing unmuted */}
                  {isPlaying && !isMuted && volume > 0 && (
                    <span className="flex items-end gap-[2px] h-3 w-2.5 overflow-hidden">
                      <span className="w-[2px] h-full bg-purple-400 rounded-full animate-eq-1" />
                      <span className="w-[2px] h-full bg-fuchsia-400 rounded-full animate-eq-2" />
                      <span className="w-[2px] h-full bg-rose-400 rounded-full animate-eq-3" />
                    </span>
                  )}
                </button>

                {/* Spring-Animated Volume Track & Percentage Readout */}
                <div
                  className={`flex items-center gap-2.5 overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                    isVolumeExpanded
                      ? 'max-w-[160px] w-32 sm:w-36 opacity-100 pl-1'
                      : 'max-w-0 w-0 opacity-0 pointer-events-none'
                  }`}
                >
                  {/* Custom Interactive Gradient Track */}
                  <div
                    ref={volumeBarRef}
                    role="slider"
                    aria-label="Volume"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={volumePercent}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setIsDraggingVolume(true);
                      updateVolumeFromClientX(e.clientX);
                      resetControlsTimeout();
                    }}
                    className="group/volbar relative flex-1 h-5 flex items-center cursor-pointer"
                  >
                    {/* Track Background */}
                    <div className="w-full h-1.5 group-hover/volbar:h-2 bg-white/15 rounded-full overflow-hidden transition-all duration-150">
                      {/* Filled Gradient Level */}
                      <div
                        className="h-full bg-gradient-to-r from-purple-500 via-fuchsia-500 to-rose-500 rounded-full transition-[width] duration-75"
                        style={{ width: `${volumePercent}%` }}
                      />
                    </div>

                    {/* Glowing Thumb */}
                    <div
                      className={`absolute top-1/2 -translate-y-1/2 -ml-1.5 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_10px_rgba(192,132,252,0.95)] ring-2 ring-purple-500/70 transition-transform duration-150 pointer-events-none ${
                        isDraggingVolume
                          ? 'scale-125 ring-rose-500/90'
                          : 'scale-90 group-hover/volbar:scale-110'
                      }`}
                      style={{ left: `${volumePercent}%` }}
                    />
                  </div>

                  {/* Live Percentage Badge */}
                  <span
                    className={`text-[11px] font-bold tabular-nums min-w-[30px] text-right transition-colors duration-200 ${
                      volumePercent === 0 ? 'text-rose-400' : 'text-purple-200'
                    }`}
                  >
                    {volumePercent}%
                  </span>
                </div>
              </div>

              {/* Timecode display */}
              <button
                onClick={() => setShowRemainingTime(!showRemainingTime)}
                className="text-xs font-semibold text-rose-200/70 hover:text-white transition tracking-wide"
                title="Click to toggle remaining time"
              >
                {showRemainingTime
                  ? `-${formatTime(Math.max(duration - currentTime, 0))}`
                  : `${formatTime(currentTime)} / ${formatTime(duration)}`}
              </button>
            </div>

            {/* Right Controls: Speed, Audio, Quality, PiP, Fullscreen */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Subtitles / CC Menu */}
              <div className="relative" ref={subtitleMenuRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSubtitleMenu(!showSubtitleMenu);
                    setShowAudioMenu(false);
                    setShowSpeedMenu(false);
                    setShowQualityMenu(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 border active:scale-95 ${
                    showSubtitleMenu || currentSubtitleTrack !== -1
                      ? 'bg-purple-950/70 border-purple-400/50 text-white shadow-md shadow-purple-950/60'
                      : 'border-transparent text-rose-200/80 hover:text-white hover:bg-purple-950/50'
                  }`}
                  title="Subtitles / Captions (C)"
                >
                  <Subtitles
                    className={`w-3.5 h-3.5 transition-transform duration-300 ${
                      currentSubtitleTrack !== -1
                        ? 'text-purple-300 scale-110'
                        : 'text-rose-300/80'
                    }`}
                  />
                  <span className="hidden md:inline">
                    {currentSubtitleTrack === -1
                      ? 'CC Off'
                      : subtitleTracks.find((s) => s.id === currentSubtitleTrack)?.name || 'CC On'}
                  </span>
                </button>

                {showSubtitleMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-52 rounded-2xl p-2 z-50 space-y-1 bg-[#190822]/95 backdrop-blur-xl border border-purple-500/35 shadow-2xl shadow-black/90 animate-menu-pop ring-1 ring-purple-950">
                    <div className="px-3 py-1 text-[10px] font-bold text-rose-300/60 uppercase tracking-wider border-b border-purple-900/20 mb-1 flex items-center justify-between">
                      <span>Subtitles / CC</span>
                      <span className="text-purple-300 font-extrabold">
                        {subtitleTracks.length > 0 ? `${subtitleTracks.length} Track${subtitleTracks.length > 1 ? 's' : ''}` : 'None'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        changeSubtitleTrack(-1);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition-all duration-150 ${
                        currentSubtitleTrack === -1
                          ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                          : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                      }`}
                    >
                      <span>Off</span>
                      {currentSubtitleTrack === -1 && <Check className="w-3.5 h-3.5 text-white animate-fadeIn" />}
                    </button>

                    {subtitleTracks.map((sub) => {
                      const isSelected = currentSubtitleTrack === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            changeSubtitleTrack(sub.id);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition-all duration-150 ${
                            isSelected
                              ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                              : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate">{sub.name}</span>
                            {sub.lang && sub.lang !== 'und' && (
                              <span className="text-[9px] px-1.5 py-0.2 bg-black/30 border border-purple-400/30 rounded text-purple-200 font-bold uppercase shrink-0">
                                {sub.lang}
                              </span>
                            )}
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0 ml-2 animate-fadeIn" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Audio Language Track Switcher */}
              <div className="relative" ref={audioMenuRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowAudioMenu(!showAudioMenu);
                    setShowSubtitleMenu(false);
                    setShowSpeedMenu(false);
                    setShowQualityMenu(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 border active:scale-95 ${
                    showAudioMenu
                      ? 'bg-purple-950/70 border-purple-400/50 text-white shadow-md shadow-purple-950/60'
                      : 'border-transparent text-rose-200/80 hover:text-white hover:bg-purple-950/50'
                  }`}
                  title="Audio Language"
                >
                  <Languages
                    className={`w-3.5 h-3.5 text-rose-400 transition-transform duration-300 ${
                      showAudioMenu ? 'scale-110 text-rose-300' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {audioTracks.find((t) => t.id === currentAudioTrack)?.name || 'Original Audio'}
                  </span>
                </button>

                {showAudioMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-52 rounded-2xl p-2 z-50 space-y-1 bg-[#190822]/95 backdrop-blur-xl border border-purple-500/35 shadow-2xl shadow-black/90 animate-menu-pop ring-1 ring-purple-950">
                    <div className="px-3 py-1 text-[10px] font-bold text-rose-300/60 uppercase tracking-wider border-b border-purple-900/20 mb-1 flex items-center justify-between">
                      <span>Audio Track</span>
                      <span className="text-purple-300 font-extrabold">
                        {audioTracks.length > 0 ? `${audioTracks.length} Track${audioTracks.length > 1 ? 's' : ''}` : 'Default'}
                      </span>
                    </div>

                    {audioTracks.length > 0 ? (
                      audioTracks.map((track) => {
                        const isSelected = currentAudioTrack === track.id;
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              changeAudioTrack(track.id);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition-all duration-150 ${
                              isSelected
                                ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                                : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="truncate">{track.name}</span>
                              {track.lang && track.lang !== 'und' && (
                                <span className="text-[9px] px-1.5 py-0.2 bg-black/30 border border-purple-400/30 rounded text-purple-200 font-bold uppercase shrink-0">
                                  {track.lang}
                                </span>
                              )}
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0 ml-2 animate-fadeIn" />}
                          </button>
                        );
                      })
                    ) : (
                      <div className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-purple-700/80 to-rose-700/80 text-white">
                        <span>Original Audio</span>
                        <Check className="w-3.5 h-3.5 text-white shrink-0 ml-2" />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Playback Speed Menu */}
              <div className="relative" ref={speedMenuRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSpeedMenu(!showSpeedMenu);
                    setShowSubtitleMenu(false);
                    setShowQualityMenu(false);
                    setShowAudioMenu(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 border active:scale-95 ${
                    showSpeedMenu || playbackSpeed !== 1
                      ? 'bg-purple-950/70 border-purple-400/45 text-white shadow-md shadow-purple-950/60'
                      : 'border-transparent text-rose-200/80 hover:text-white hover:bg-purple-950/50'
                  }`}
                  title="Playback Speed"
                >
                  <Gauge
                    className={`w-3.5 h-3.5 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                      playbackSpeed > 1
                        ? 'rotate-12 text-fuchsia-400'
                        : playbackSpeed < 1
                        ? '-rotate-12 text-purple-300'
                        : 'text-purple-400'
                    }`}
                  />
                  <span className="tabular-nums">{playbackSpeed}x</span>
                </button>

                {showSpeedMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-36 rounded-2xl p-1.5 z-50 space-y-1 bg-[#190822]/95 backdrop-blur-xl border border-purple-500/35 shadow-2xl shadow-black/90 animate-menu-pop ring-1 ring-purple-950">
                    <div className="px-3 py-1 text-[10px] font-bold text-rose-300/60 uppercase tracking-wider border-b border-purple-900/20">
                      Speed
                    </div>
                    {speeds.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpeedChange(s);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold rounded-xl transition-all duration-150 ${
                          playbackSpeed === s
                            ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                            : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                        }`}
                      >
                        <span>{s === 1 ? '1x (Normal)' : `${s}x`}</span>
                        {playbackSpeed === s && <Check className="w-3.5 h-3.5 animate-fadeIn" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quality & Level Switcher */}
              <div className="relative" ref={qualityMenuRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowQualityMenu(!showQualityMenu);
                    setShowSubtitleMenu(false);
                    setShowSpeedMenu(false);
                    setShowAudioMenu(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 border active:scale-95 ${
                    showQualityMenu
                      ? 'bg-purple-950/70 border-purple-400/50 text-white shadow-md shadow-purple-950/60'
                      : 'border-transparent text-rose-200/80 hover:text-white hover:bg-purple-950/50'
                  }`}
                  title="Resolution & Bitrate"
                >
                  <Settings
                    className={`w-3.5 h-3.5 text-purple-400 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                      showQualityMenu ? 'rotate-90 text-purple-200' : ''
                    }`}
                  />
                  <span>
                    {currentLevel === -1
                      ? activeAutoLevel !== null && levels[activeAutoLevel]
                        ? `Auto (${levels[activeAutoLevel].name})`
                        : 'Auto'
                      : levels.find((l) => l.id === currentLevel)?.name || 'Quality'}
                  </span>
                </button>

                {showQualityMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-48 rounded-2xl p-2 z-50 space-y-1 bg-[#190822]/95 backdrop-blur-xl border border-purple-500/35 shadow-2xl shadow-black/90 animate-menu-pop ring-1 ring-purple-950">
                    <div className="px-3 py-1 text-[10px] font-bold text-rose-300/60 uppercase tracking-wider border-b border-purple-900/20 mb-1 flex items-center justify-between">
                      <span>Stream Quality</span>
                      <span className="text-emerald-400 font-extrabold">HLS ABR</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        changeLevel(-1);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition-all duration-150 ${
                        currentLevel === -1
                          ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                          : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                      }`}
                    >
                      <span>Auto (Optimal Bitrate)</span>
                      {currentLevel === -1 && <Check className="w-3.5 h-3.5 text-white animate-fadeIn" />}
                    </button>

                    {levels.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          changeLevel(lvl.id);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition-all duration-150 ${
                          currentLevel === lvl.id
                            ? 'bg-gradient-to-r from-purple-700 to-rose-700 text-white shadow-md'
                            : 'text-rose-200/80 hover:bg-purple-950/60 hover:translate-x-0.5 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span>{lvl.name}</span>
                          {parseInt(lvl.name) >= 1080 && (
                            <span className="text-[9px] px-1 py-0.2 bg-purple-900/60 border border-purple-400/40 rounded text-purple-200 font-bold">
                              FHD
                            </span>
                          )}
                          {parseInt(lvl.name) === 720 && (
                            <span className="text-[9px] px-1 py-0.2 bg-rose-950/60 border border-rose-400/40 rounded text-rose-200 font-bold">
                              HD
                            </span>
                          )}
                        </div>
                        {currentLevel === lvl.id && <Check className="w-3.5 h-3.5 text-white animate-fadeIn" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* PiP Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePiP();
                }}
                className="p-2 rounded-xl text-rose-200/80 hover:text-white hover:bg-purple-950/50 hover:scale-110 active:scale-90 transition-all duration-200 hidden sm:flex"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="w-5 h-5" />
              </button>

              {/* Fullscreen Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFullscreen();
                }}
                className="p-2 rounded-xl text-rose-200 hover:text-white hover:bg-purple-950/50 hover:scale-110 active:scale-90 transition-all duration-200"
                title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              >
                {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
