import React, { useEffect, useState } from 'react';
import { Activity, ShieldAlert } from 'lucide-react';
import { healthService } from '../../services/health.service';

export const AdminNavbar: React.FC = () => {
  const [healthStatus, setHealthStatus] = useState<'HEALTHY' | 'DEGRADED' | 'DOWN'>('HEALTHY');

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await healthService.getDeepHealth();
        setHealthStatus(res.status);
      } catch (err) {
        setHealthStatus('DOWN');
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="h-16 glass-panel border-b border-white/10 px-6 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <h1 className="text-base font-display font-bold text-white tracking-wide">Velorix Operations Control</h1>
      </div>

      <div className="flex items-center gap-4">
        {/* Real-Time System Health Indicator Pulse */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#180614] border border-white/10 text-xs font-semibold">
          <Activity className="w-3.5 h-3.5 text-[#8B3DFF]" />
          <span className="text-slate-400">Gateway:</span>
          {healthStatus === 'HEALTHY' ? (
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Healthy
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-400">
              <ShieldAlert className="w-3.5 h-3.5" />
              {healthStatus}
            </span>
          )}
        </div>
      </div>
    </header>
  );
};
