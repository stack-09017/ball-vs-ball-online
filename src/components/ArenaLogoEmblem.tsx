import React from 'react';

interface ArenaLogoEmblemProps {
  subtitle?: string;
  align?: 'center' | 'left' | 'responsive';
  size?: 'default' | 'hero';
}

export const ArenaLogoEmblem: React.FC<ArenaLogoEmblemProps> = ({
  subtitle = '1V1 PHYSICS ARENA',
  align = 'center',
  size = 'default',
}) => {
  const wrapperAlign =
    align === 'left'
      ? 'items-start text-left'
      : align === 'responsive'
      ? 'items-center text-center md:items-start md:text-left'
      : 'items-center text-center';

  const rowJustify =
    align === 'left'
      ? 'justify-start'
      : align === 'responsive'
      ? 'justify-center md:justify-start'
      : 'justify-center';

  const ruleAlign =
    align === 'center'
      ? 'mx-auto'
      : align === 'responsive'
      ? 'mx-auto md:mx-0'
      : '';

  const wordSizeClass =
    size === 'hero'
      ? 'text-[2.05rem] sm:text-[2.55rem]'
      : 'text-[1.75rem] sm:text-[2.2rem]';

  const shieldSizeClass =
    size === 'hero'
      ? 'w-[42px] h-[38px] sm:w-[48px] sm:h-[44px]'
      : 'w-[36px] h-[33px] sm:w-[42px] sm:h-[38px]';

  const vsTextSizeClass =
    size === 'hero'
      ? 'text-[15px] sm:text-[17px]'
      : 'text-[13px] sm:text-[15px]';

  const slashSizeClass =
    size === 'hero'
      ? 'h-14 sm:h-16'
      : 'h-12 sm:h-14';

  const metallicWordFaceStyle: React.CSSProperties = {
    fontFamily: "'Chakra Petch', system-ui, sans-serif",
    backgroundImage:
      'linear-gradient(180deg, #FFFFFF 12%, #F1F5F9 44%, #94A3B8 72%, #E2E8F0 98%)',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  };

  const leftExtrusionStyle: React.CSSProperties = {
    fontFamily: "'Chakra Petch', system-ui, sans-serif",
    color: '#030712',
    transform: 'translate(1.5px, 2.5px)',
    textShadow:
      '0 2px 0 rgba(56, 189, 248, 0.92), 0 4px 12px rgba(56, 189, 248, 0.45), 0 6px 14px rgba(0, 0, 0, 0.95)',
  };

  const rightExtrusionStyle: React.CSSProperties = {
    fontFamily: "'Chakra Petch', system-ui, sans-serif",
    color: '#030712',
    transform: 'translate(1.5px, 2.5px)',
    textShadow:
      '0 2px 0 rgba(244, 63, 94, 0.92), 0 4px 12px rgba(244, 63, 94, 0.45), 0 6px 14px rgba(0, 0, 0, 0.95)',
  };

  return (
    <div
      className={`arena-logo-emblem flex flex-col ${wrapperAlign} max-w-full select-none`}
    >
      {/* Primary Kinetic Clash Lockup */}
      <h1
        aria-label="BALL VS BALL"
        className={`relative inline-flex items-center ${rowJustify} gap-2.5 sm:gap-3.5 whitespace-nowrap`}
      >
        {/* Left BALL — Metallic Silver + Electric Sky (#38BDF8) Rim */}
        <span className="arena-logo-ball-left relative inline-block -mx-1">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 font-bold italic uppercase tracking-tight ${wordSizeClass} leading-none px-1`}
            style={leftExtrusionStyle}
          >
            BALL
          </span>
          <span
            aria-hidden="true"
            className={`relative z-10 inline-block font-bold italic uppercase tracking-tight ${wordSizeClass} leading-none px-1`}
            style={metallicWordFaceStyle}
          >
            BALL
          </span>
        </span>

        {/* Center VS Clash Core */}
        <span className="relative inline-flex items-center justify-center shrink-0 mx-0.5">
          {/* Breathing Dual-Color Cyan/Crimson Clash Aura */}
          <span
            aria-hidden="true"
            className="arena-logo-vs-aura-wrap pointer-events-none absolute -inset-3.5 flex items-center justify-center"
          >
            <span
              className="arena-logo-vs-aura relative block w-full h-full rounded-full"
              style={{
                background:
                  'radial-gradient(circle at 28% 50%, rgba(56, 189, 248, 0.56) 0%, transparent 62%), radial-gradient(circle at 72% 50%, rgba(244, 63, 94, 0.56) 0%, transparent 62%)',
                filter: 'blur(8px)',
              }}
            />
          </span>

          {/* On-Mount Impact Flash & Expanding Shockwave Ring */}
          <span
            aria-hidden="true"
            className="arena-logo-clash-flash pointer-events-none absolute -inset-5 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255, 255, 255, 0.92) 0%, rgba(56, 189, 248, 0.52) 34%, rgba(244, 63, 94, 0.42) 60%, transparent 78%)',
              filter: 'blur(3px)',
            }}
          />
          <span
            aria-hidden="true"
            className="arena-logo-clash-ring pointer-events-none absolute -inset-2.5 rounded-full"
            style={{
              border: '1.5px solid rgba(255, 255, 255, 0.85)',
              boxShadow:
                '0 0 12px rgba(56, 189, 248, 0.8), 0 0 12px rgba(244, 63, 94, 0.8)',
            }}
          />

          {/* Razor-Thin Diagonal White Energy Slash Behind Shield */}
          <span
            aria-hidden="true"
            className={`arena-logo-slash pointer-events-none absolute z-0 w-[2px] ${slashSizeClass}`}
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(224, 242, 254, 0.92) 24%, #FFFFFF 50%, rgba(255, 228, 230, 0.92) 76%, transparent 100%)',
              boxShadow:
                '0 0 8px rgba(255, 255, 255, 0.88), -2px 0 8px rgba(56, 189, 248, 0.55), 2px 0 8px rgba(244, 63, 94, 0.55)',
            }}
          />

          {/* 3 Subtle Drifting Clash Spark Motes */}
          <span
            aria-hidden="true"
            className="arena-logo-spark-a pointer-events-none absolute -top-1 right-1 w-[2.5px] h-[2.5px] rounded-full bg-[#7DD3FC]"
            style={{ boxShadow: '0 0 6px #38BDF8' }}
          />
          <span
            aria-hidden="true"
            className="arena-logo-spark-b pointer-events-none absolute -bottom-1 left-1 w-[2.5px] h-[2.5px] rounded-full bg-[#FDA4AF]"
            style={{ boxShadow: '0 0 6px #F43F5E' }}
          />
          <span
            aria-hidden="true"
            className="arena-logo-spark-c pointer-events-none absolute top-1/2 -right-0.5 w-[2px] h-[2px] rounded-full bg-white"
            style={{ boxShadow: '0 0 5px #FFFFFF' }}
          />

          {/* Skewed Chamfered Diamond/Shield Emblem */}
          <span
            className={`arena-logo-vs-shield-outer relative z-10 inline-flex items-center justify-center p-[1.5px] ${shieldSizeClass}`}
            style={{
              background:
                'linear-gradient(135deg, #E0F2FE 0%, #38BDF8 34%, #FFFFFF 50%, #F43F5E 68%, #FFE4E6 100%)',
              filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.85))',
            }}
          >
            <span
              className="arena-logo-vs-shield-inner relative flex items-center justify-center w-full h-full"
              style={{
                background:
                  'linear-gradient(135deg, #38BDF8 0%, #2563EB 36%, #E11D48 68%, #F43F5E 100%)',
                boxShadow:
                  'inset 0 1px 0 rgba(255, 255, 255, 0.55), inset 0 -2px 0 rgba(7, 9, 14, 0.45)',
              }}
            >
              {/* Subtle Inner Top-Sheen */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, transparent 100%)',
                }}
              />
              <span
                aria-hidden="true"
                className="relative z-10 font-bold italic uppercase leading-none text-white tracking-tight pr-0.5"
                style={{
                  fontFamily: "'Chakra Petch', system-ui, sans-serif",
                  textShadow:
                    '0 1px 2px rgba(2, 6, 23, 0.95), 0 0 8px rgba(255, 255, 255, 0.35)',
                }}
              >
                <span className={vsTextSizeClass}>VS</span>
              </span>
            </span>
          </span>
        </span>

        {/* Right BALL — Metallic Silver + Solar Crimson (#F43F5E) Rim */}
        <span className="arena-logo-ball-right relative inline-block -mx-1">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 font-bold italic uppercase tracking-tight ${wordSizeClass} leading-none px-1`}
            style={rightExtrusionStyle}
          >
            BALL
          </span>
          <span
            aria-hidden="true"
            className={`relative z-10 inline-block font-bold italic uppercase tracking-tight ${wordSizeClass} leading-none px-1`}
            style={metallicWordFaceStyle}
          >
            BALL
          </span>
        </span>

        {/* Polished Metallic Specular Light-Sweep (Idle Loop every 4.5s) */}
        <span
          aria-hidden="true"
          className="arena-logo-sweep-mask pointer-events-none absolute -inset-y-2 -inset-x-2 z-20 overflow-hidden"
          style={{ mixBlendMode: 'overlay' }}
        >
          <span
            className="arena-logo-sweep block w-12 h-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.72) 50%, transparent 100%)',
            }}
          />
        </span>
      </h1>

      {/* Tapered Dual-Tone Energy Underline (Cyan Left -> Crimson Right) */}
      <div
        aria-hidden="true"
        className={`relative mt-2.5 w-52 sm:w-64 ${ruleAlign}`}
      >
        <div
          className="arena-logo-energy-rule h-[2.5px] w-full"
          style={{
            background:
              'linear-gradient(90deg, rgba(56, 189, 248, 0.15) 0%, #38BDF8 26%, #F8FAFC 50%, #F43F5E 74%, rgba(244, 63, 94, 0.15) 100%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-x-3 -bottom-0.5 h-[3px] opacity-55"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(56, 189, 248, 0.65) 26%, rgba(244, 63, 94, 0.65) 74%, transparent 100%)',
            filter: 'blur(3px)',
          }}
        />
      </div>

      {/* Tracked-Out Esports Subtitle */}
      <p className="mt-2 text-[11px] font-semibold tracking-[0.32em] text-slate-300 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] whitespace-nowrap">
        {subtitle}
      </p>
    </div>
  );
};

export default ArenaLogoEmblem;
