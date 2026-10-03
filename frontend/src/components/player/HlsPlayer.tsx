import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Play, Pause, Volume2, VolumeX, Maximize, Settings, AlertTriangle, Tv } from 'lucide-react';
import { engagementService } from '../../services/engagement.service';
import { sessionService } from '../../services/session.service';
import { useUserAuthStore } from '../../store/useUserAuthStore';

interface HlsPlayerProps {
  src: string;
  videoId: string;
  userId?: string;
  posterUrl?: string;
}

export const HlsPlayer: React.FC<HlsPlayerProps> = ({
  src,
  videoId,
  userId = 'default_user_1',
  posterUrl,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [levels, setLevels] = useState<{ id: number; name: string }[]>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [hasResumed, setHasResumed] = useState(false);
  const [screenLimitError, setScreenLimitError] = useState<string | null>(null);

  const hlsRef = useRef<Hls | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const { activeProfile } = useUserAuthStore();
  const effectiveUserId = activeProfile?._id || userId;

  // Initialize HLS.js with Adaptive Bitrate
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    if (Hls.isSupported()) {
      const hls = new Hls({
        debug: false,
        enableWorker: true,
        lowLatencyMode: true,
      });

      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (event, data) => {
        const availableLevels = data.levels.map((lvl, index) => ({
          id: index,
          name: `${lvl.height}p`,
        }));
        setLevels(availableLevels);

        // Resume Playback Position
        engagementService.getResumeProgress(effectiveUserId, videoId).then((res) => {
          if (res.seconds > 0 && video && !hasResumed) {
            video.currentTime = res.seconds;
            setHasResumed(true);
          }
        }).catch(() => {});
      });

      return () => {
        hls.destroy();
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    }
  }, [src, videoId, effectiveUserId]);

  // Telemetry & Playback Session Concurrency Emitter
  useEffect(() => {
    // 4-Second Engagement Watch History Emitter
    const engagementInterval = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused && video.currentTime > 0) {
        engagementService.trackProgress(effectiveUserId, videoId, Math.floor(video.currentTime)).catch(() => {});
      }
    }, 4000);

    // 10-Second Active Session Heartbeat
    const sessionInterval = setInterval(() => {
      const video = videoRef.current;
      if (video && !video.paused && sessionIdRef.current) {
        sessionService.heartbeat(sessionIdRef.current).then((res) => {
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
      if (sessionIdRef.current) {
        sessionService.endSession(sessionIdRef.current).catch(() => {});
      }
    };
  }, [videoId, effectiveUserId]);

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      setScreenLimitError(null);

      // Verify active screen limits before playing
      if (!sessionIdRef.current) {
        const sessionRes = await sessionService.startSession(videoId);
        if (!sessionRes.success) {
          setScreenLimitError(
            sessionRes.error || `Active Screen Limit Exceeded (${sessionRes.activeCount}/${sessionRes.maxAllowed}). Pause video on another screen to watch here.`
          );
          return;
        }
        if (sessionRes.sessionId) {
          sessionIdRef.current = sessionRes.sessionId;
        }
      }

      video.play().then(() => {
        setIsPlaying(true);
      }).catch((err) => {
        console.error('Play failed:', err);
      });
    } else {
      video.pause();
      setIsPlaying(false);
      if (sessionIdRef.current) {
        sessionService.endSession(sessionIdRef.current).catch(() => {});
        sessionIdRef.current = null;
      }
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const seekTime = parseFloat(e.target.value);
    video.currentTime = seekTime;
    setCurrentTime(seekTime);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  const changeLevel = (levelId: number) => {
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelId;
      setCurrentLevel(levelId);
      setShowQualityMenu(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video rounded-3xl overflow-hidden glass-panel border border-white/10 group shadow-2xl bg-black flex items-center justify-center"
    >
      <video
        ref={videoRef}
        poster={posterUrl}
        className="w-full h-full object-contain cursor-pointer"
        onClick={togglePlay}
        onTimeUpdate={() => videoRef.current && setCurrentTime(videoRef.current.currentTime)}
        onLoadedMetadata={() => videoRef.current && setDuration(videoRef.current.duration)}
      />

      {/* Screen Limit Overlay Error */}
      {screenLimitError && (
        <div className="absolute inset-0 z-30 bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
          <div className="w-16 h-16 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-lg shadow-amber-500/20">
            <Tv className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold font-display text-white mb-2">Too Many Active Streams</h3>
          <p className="text-xs text-slate-300 max-w-md mb-6 leading-relaxed">
            {screenLimitError}
          </p>
          <button
            onClick={togglePlay}
            className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition shadow-lg shadow-indigo-600/30"
          >
            Retry Playback
          </button>
        </div>
      )}

      {/* Video Overlay Controls */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-between p-4 sm:p-6">
        
        {/* Top Header Badge */}
        <div className="flex justify-between items-center">
          <span className="px-3 py-1 rounded-full bg-indigo-600/80 backdrop-blur-md text-xs font-bold text-white uppercase tracking-wider">
            HLS ABR Stream
          </span>
        </div>

        {/* Bottom Control Bar */}
        <div className="space-y-3">
          {/* Seek Bar */}
          <input
            type="range"
            min="0"
            max={duration || 100}
            value={currentTime}
            onChange={handleSeek}
            className="w-full h-1.5 bg-white/20 hover:h-2.5 rounded-lg appearance-none cursor-pointer accent-indigo-500 transition-all"
          />

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button onClick={togglePlay} className="p-2 rounded-xl text-white hover:bg-white/20 transition">
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
              </button>

              <button onClick={toggleMute} className="p-2 rounded-xl text-white hover:bg-white/20 transition">
                {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <span className="text-xs font-medium text-slate-300">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-3 relative">
              {/* Resolution Switcher */}
              <div className="relative">
                <button
                  onClick={() => setShowQualityMenu(!showQualityMenu)}
                  className="p-2 rounded-xl text-white hover:bg-white/20 flex items-center gap-1.5 text-xs font-semibold"
                >
                  <Settings className="w-4 h-4" />
                  <span>{currentLevel === -1 ? 'Auto' : `${levels[currentLevel]?.name}`}</span>
                </button>

                {showQualityMenu && (
                  <div className="absolute bottom-full right-0 mb-2 w-32 glass-panel rounded-xl p-1.5 z-50 space-y-1 bg-slate-900/90 backdrop-blur-md">
                    <button
                      onClick={() => changeLevel(-1)}
                      className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg transition ${
                        currentLevel === -1 ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      Auto ABR
                    </button>
                    {levels.map((lvl) => (
                      <button
                        key={lvl.id}
                        onClick={() => changeLevel(lvl.id)}
                        className={`w-full text-left px-3 py-1.5 text-xs font-medium rounded-lg transition ${
                          currentLevel === lvl.id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {lvl.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button onClick={toggleFullscreen} className="p-2 rounded-xl text-white hover:bg-white/20 transition">
                <Maximize className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
