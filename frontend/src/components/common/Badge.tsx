import React from 'react';
import { clsx } from 'clsx';
import { VideoStatus } from '../../types/video.types';

interface BadgeProps {
  status?: VideoStatus | string;
  variant?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
  children?: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ status, variant, children, className }) => {
  let resolvedVariant = variant || 'neutral';

  if (status) {
    switch (status.toUpperCase()) {
      case 'READY':
        resolvedVariant = 'success';
        break;
      case 'TRANSCODING':
        resolvedVariant = 'warning';
        break;
      case 'FAILED':
        resolvedVariant = 'error';
        break;
      case 'PENDING':
        resolvedVariant = 'info';
        break;
    }
  }

  const styles = {
    success: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    warning: 'bg-amber-500/10 text-amber-400 border-amber-500/20 animate-pulse',
    error: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    info: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
    neutral: 'bg-slate-800 text-slate-300 border-slate-700',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full border backdrop-blur-md',
        styles[resolvedVariant],
        className
      )}
    >
      <span className={clsx('w-1.5 h-1.5 rounded-full', {
        'bg-emerald-400': resolvedVariant === 'success',
        'bg-amber-400': resolvedVariant === 'warning',
        'bg-rose-400': resolvedVariant === 'error',
        'bg-indigo-400': resolvedVariant === 'info',
        'bg-slate-400': resolvedVariant === 'neutral',
      })} />
      {children || status}
    </span>
  );
};
