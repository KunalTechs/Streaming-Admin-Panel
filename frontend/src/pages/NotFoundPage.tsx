import React from 'react';

export const NotFoundPage: React.FC = () => {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-4">
      <h1 className="text-6xl font-display font-extrabold bg-gradient-to-r from-[#8B3DFF] via-[#E11D48] to-[#FDE7C8] bg-clip-text text-transparent">
        404
      </h1>
      <h2 className="text-xl font-bold text-white">Page Not Found</h2>
      <p className="text-xs text-slate-400 max-w-sm">
        The Velorix stream page or studio route you are looking for does not exist.
      </p>
    </div>
  );
};
