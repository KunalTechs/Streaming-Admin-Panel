import React, { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, AlertTriangle, Cpu } from 'lucide-react';
import { TranscodeProgressMessage } from '../../types/video.types';
import { API_BASE_URL } from '../../services/api.client';

interface TranscodeProgressProps {
  videoId: string;
  onComplete?: () => void;
}

export const TranscodeProgress: React.FC<TranscodeProgressProps> = ({ videoId, onComplete }) => {
  const [progress, setProgress] = useState<number>(0);
  const [status, setStatus] = useState<string>('CONNECTED');
  const [resolution, setResolution] = useState<string>('360p');

  useEffect(() => {
    if (!videoId) return;

    // Connect to Server-Sent Events stream
    const eventSource = new EventSource(`${API_BASE_URL}/videos/transcode-progress/${videoId}`);

    eventSource.onmessage = (event) => {
      try {
        const data: TranscodeProgressMessage = JSON.parse(event.data);
        setStatus(data.status);
        if (data.percent !== undefined) setProgress(data.percent);
        if (data.resolution) setResolution(data.resolution);

        if (data.status === 'COMPLETED') {
          setProgress(100);
          eventSource.close();
          if (onComplete) onComplete();
        } else if (data.status === 'FAILED') {
          eventSource.close();
        }
      } catch (err) {}
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [videoId, onComplete]);

  return (
    <div className="glass-panel rounded-2xl p-4 border border-indigo-500/20 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-indigo-400 animate-pulse" />
          <span className="text-xs font-bold text-white uppercase tracking-wider">
            Worker Transcode Engine
          </span>
        </div>
        <span className="text-xs font-semibold text-indigo-300">{progress}%</span>
      </div>

      {/* Live Percentage Progress Bar */}
      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>Status: <strong className="text-white">{status}</strong></span>
        <span>Resolution Queue: <strong className="text-indigo-400">{resolution}</strong></span>
      </div>
    </div>
  );
};
