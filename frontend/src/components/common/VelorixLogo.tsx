import React, { useId } from 'react';

interface VelorixLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'badge' | 'mark';
  showText?: boolean;
  showProgressLine?: boolean;
  subtitle?: string;
  className?: string;
  glow?: boolean;
}

const PETAL_PATH = 'M0 -7 L3 -11 C8 -4 6 4 0 10 C-6 4 -8 -4 -3 -11 Z';

const PETAL_ARC: Array<{
  x: number;
  y: number;
  rotate: number;
  scale: number;
  opacity: number;
  tone: 'top' | 'right' | 'gold';
}> = [
  { x: 6.9, y: 66.2, rotate: -56, scale: 0.32, opacity: 0.27, tone: 'top' },
  { x: 13.1, y: 78.4, rotate: -36, scale: 0.39, opacity: 0.34, tone: 'right' },
  { x: 25.1, y: 81.7, rotate: -73, scale: 0.46, opacity: 0.4, tone: 'gold' },
  { x: 32.7, y: 90.3, rotate: -56, scale: 0.53, opacity: 0.46, tone: 'top' },
  { x: 43.4, y: 88.4, rotate: -96, scale: 0.6, opacity: 0.53, tone: 'right' },
  { x: 53.1, y: 92.9, rotate: -81, scale: 0.67, opacity: 0.59, tone: 'gold' },
  { x: 62.0, y: 86.6, rotate: -122, scale: 0.73, opacity: 0.66, tone: 'top' },
  { x: 73.6, y: 86.4, rotate: -104, scale: 0.8, opacity: 0.72, tone: 'right' },
  { x: 81.3, y: 76.2, rotate: -141, scale: 0.87, opacity: 0.79, tone: 'gold' },
  { x: 94.3, y: 70.8, rotate: -120, scale: 0.94, opacity: 0.85, tone: 'top' },
  { x: 101.3, y: 56.9, rotate: -153, scale: 1.01, opacity: 0.91, tone: 'gold' },
  { x: 115.1, y: 46.4, rotate: -130, scale: 1.08, opacity: 0.98, tone: 'gold' },
];

export const VelorixWordmark: React.FC<{
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showProgressLine?: boolean;
  subtitle?: string;
}> = ({ size = 'md', showProgressLine = true, subtitle }) => {
  const uid = useId().replace(/:/g, '');
  const ringGradId = `vx-ring-${uid}`;

  const config = {
    sm: { text: 'text-base tracking-[0.14em]', oSize: 16, barW: 'w-24' },
    md: { text: 'text-lg tracking-[0.16em]', oSize: 18, barW: 'w-28' },
    lg: { text: 'text-2xl tracking-[0.18em]', oSize: 23, barW: 'w-36' },
    xl: { text: 'text-3xl tracking-[0.2em]', oSize: 29, barW: 'w-44' },
  }[size];

  return (
    <div className="flex flex-col leading-none select-none">
      <div
        className={`flex items-center font-display font-extrabold ${config.text} bg-gradient-to-r from-white via-[#EBD9FF] to-[#FDA4AF] bg-clip-text text-transparent drop-shadow-sm`}
      >
        <span>VEL</span>
        <svg
          width={config.oSize}
          height={config.oSize}
          viewBox="0 0 64 64"
          className="mx-[1px] shrink-0"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={ringGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#A855F7" />
              <stop offset="0.55" stopColor="#E11D48" />
              <stop offset="1" stopColor="#7A0F2E" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="24" fill="none" stroke={`url(#${ringGradId})`} strokeWidth="8.5" />
          <polygon
            points="27,22 27,42 43,32"
            fill="#FDE7C8"
            stroke="#FDE7C8"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </svg>
        <span>RIX</span>
      </div>

      {showProgressLine && (
        <div className={`relative ${config.barW} h-[2.5px] rounded-full bg-white/15 mt-1.5`}>
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#8B3DFF] via-[#C026D3] to-[#E11D48]"
            style={{ width: '64%' }}
          />
          <div
            className="absolute top-1/2 -translate-y-1/2 -ml-[4px] w-2 h-2 rounded-full bg-[#FDE7C8] shadow-[0_0_8px_#FDE7C8]"
            style={{ left: '64%' }}
          />
        </div>
      )}

      {subtitle && (
        <span className="text-[9px] font-extrabold tracking-[0.22em] uppercase text-rose-200/60 mt-1">
          {subtitle}
        </span>
      )}
    </div>
  );
};

export const VelorixLogo: React.FC<VelorixLogoProps> = ({
  size = 'md',
  variant = 'badge',
  showText = true,
  showProgressLine = true,
  subtitle,
  className = '',
  glow = true,
}) => {
  const uid = useId().replace(/:/g, '');
  const topGradId = `vx-top-${uid}`;
  const leftGradId = `vx-left-${uid}`;
  const rightGradId = `vx-right-${uid}`;
  const edgeGradId = `vx-edge-${uid}`;

  const dimensions = {
    sm: { box: 'w-9 h-9 rounded-xl p-1', markBox: 'w-9 h-9', spacing: 'gap-2.5' },
    md: { box: 'w-11 h-11 rounded-2xl p-1.5', markBox: 'w-11 h-11', spacing: 'gap-3' },
    lg: { box: 'w-14 h-14 rounded-2xl p-2', markBox: 'w-14 h-14', spacing: 'gap-3.5' },
    xl: { box: 'w-20 h-20 rounded-3xl p-2.5', markBox: 'w-20 h-20', spacing: 'gap-4' },
  }[size];

  const markContainerClass =
    variant === 'badge'
      ? `${dimensions.box} bg-gradient-to-br from-[#1b0617] via-[#120410] to-[#0b0208] border border-purple-500/30 group-hover/logo:border-rose-400/50 shadow-lg`
      : `${dimensions.markBox}`;

  return (
    <div className={`flex items-center ${dimensions.spacing} select-none group/logo ${className}`}>
      <div
        className={`relative flex items-center justify-center shrink-0 transition-all duration-300 group-hover/logo:scale-105 ${markContainerClass} ${
          glow ? 'drop-shadow-[0_0_16px_rgba(139,61,255,0.45)] group-hover/logo:drop-shadow-[0_0_22px_rgba(225,29,72,0.55)]' : ''
        }`}
      >
        <svg viewBox="0 0 120 120" role="img" aria-label="Velorix logo mark" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={topGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F3E8FF" />
              <stop offset="1" stopColor="#B57BFF" />
            </linearGradient>
            <linearGradient id={leftGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8B3DFF" />
              <stop offset="1" stopColor="#3B1280" />
            </linearGradient>
            <linearGradient id={rightGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#E11D48" />
              <stop offset="1" stopColor="#4A0620" />
            </linearGradient>
            <linearGradient id={edgeGradId} x1="13" y1="25" x2="107" y2="25" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.65" />
              <stop offset="0.5" stopColor="#F3E8FF" stopOpacity="0.9" />
              <stop offset="1" stopColor="#FDE7C8" stopOpacity="0.65" />
            </linearGradient>
          </defs>

          {/* Faceted 3D Velvet V-Gem */}
          <g strokeLinejoin="round" strokeWidth="7">
            <polygon points="13,25 60,59 60,100" fill={`url(#${leftGradId})`} stroke={`url(#${leftGradId})`} />
            <polygon points="107,25 60,59 60,100" fill={`url(#${rightGradId})`} stroke={`url(#${rightGradId})`} />
            <polygon points="13,25 107,25 60,59" fill={`url(#${topGradId})`} stroke={`url(#${topGradId})`} />
          </g>

          {/* Subtle Top Specular Edge */}
          <line
            x1="15"
            y1="23"
            x2="105"
            y2="23"
            stroke={`url(#${edgeGradId})`}
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Inner Maroon Play Core */}
          <polygon
            points="53,29 53,46 69,37.5"
            fill="#6B0F2E"
            stroke="#6B0F2E"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Swirling 12-Petal Orbit */}
          <g className="transition-transform duration-500 origin-center group-hover/logo:scale-[1.03]">
            {PETAL_ARC.map((petal, idx) => {
              const fill =
                petal.tone === 'top'
                  ? `url(#${topGradId})`
                  : petal.tone === 'right'
                  ? `url(#${rightGradId})`
                  : '#FDE7C8';
              return (
                <g
                  key={idx}
                  transform={`translate(${petal.x} ${petal.y}) rotate(${petal.rotate}) scale(${petal.scale})`}
                  opacity={petal.opacity}
                >
                  <path d={PETAL_PATH} fill={fill} />
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {showText && <VelorixWordmark size={size} showProgressLine={showProgressLine} subtitle={subtitle} />}
    </div>
  );
};
