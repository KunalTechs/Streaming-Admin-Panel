import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface NotFoundPageProps {
  homeTo?: string;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ homeTo = '/' }) => {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center space-y-4 px-6">
      <h1 className="text-6xl font-display font-extrabold bg-gradient-to-r from-[#8B3DFF] via-[#E11D48] to-[#FDE7C8] bg-clip-text text-transparent">
        404
      </h1>
      <h2 className="text-xl font-bold text-white">Page Not Found</h2>
      <p className="text-xs text-slate-400 max-w-sm">
        The Velorix page you are looking for does not exist or has been moved.
      </p>
      <Link
        to={homeTo}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B3DFF] to-[#E11D48] text-xs font-bold text-white shadow-lg hover:scale-105 transition"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Return Home
      </Link>
    </div>
  );
};
