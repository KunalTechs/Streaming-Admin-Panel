import React from 'react';
import { DeepHealthWidget } from '../../components/health/DeepHealthWidget';

export const SystemHealthPage: React.FC = () => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Infrastructure Health Observability</h1>
        <p className="text-xs text-slate-400">Real-time status monitoring across microservice dependencies</p>
      </div>

      <DeepHealthWidget />
    </div>
  );
};

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-4">
      <h1 className="text-6xl font-extrabold text-indigo-500">404</h1>
      <h2 className="text-xl font-bold text-white">Page Not Found</h2>
      <p className="text-xs text-slate-400 max-w-sm">
        The stream page or admin route you are looking for does not exist.
      </p>
    </div>
  );
};
