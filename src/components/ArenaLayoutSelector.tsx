import React from 'react';
import { Shuffle } from 'lucide-react';
import {
  ARENA_LAYOUT_PRESET_COUNT,
  generateRoundObstacles,
} from '../physics/ballPhysics';

interface MiniMapObstacleData {
  variant: number;
  presetName: string;
  shortLabel: string;
  bumpers: { x: number; y: number; r: number }[];
  speedPads: {
    x: number;
    y: number;
    w: number;
    h: number;
    dirX: number;
    dirY: number;
    color: string;
  }[];
  p1Spawn: { x: number; y: number };
  p2Spawn: { x: number; y: number };
}

const SHORT_PRESET_LABELS: Record<number, string> = {
  0: 'Center',
  1: 'Twin Gate',
  2: 'Side Lanes',
  3: 'Diagonal',
  4: 'Open Duel',
};

const PREVIEW_BOUNDS = {
  innerLeft: 0,
  innerRight: 600,
  innerTop: 0,
  innerBottom: 600,
};

// Precomputed once at module load for zero runtime allocation
const ARENA_LAYOUT_PREVIEWS: MiniMapObstacleData[] = Array.from(
  { length: ARENA_LAYOUT_PRESET_COUNT },
  (_, variant) => {
    const layout = generateRoundObstacles(PREVIEW_BOUNDS, variant);
    const scale = 100 / 600;
    return {
      variant,
      presetName: layout.presetName,
      shortLabel: SHORT_PRESET_LABELS[variant] || layout.presetName,
      bumpers: layout.bumpers.map((b) => ({
        x: b.x * scale,
        y: b.y * scale,
        r: Math.max(3.6, b.radius * scale),
      })),
      speedPads: layout.speedPads.map((p) => ({
        x: (p.x - p.width * 0.5) * scale,
        y: (p.y - p.height * 0.5) * scale,
        w: Math.max(5, p.width * scale),
        h: Math.max(5, p.height * scale),
        dirX: p.dirX,
        dirY: p.dirY,
        color: p.color,
      })),
      p1Spawn: { x: layout.p1Spawn.x * scale, y: layout.p1Spawn.y * scale },
      p2Spawn: { x: layout.p2Spawn.x * scale, y: layout.p2Spawn.y * scale },
    };
  }
);

export interface ArenaLayoutMiniMapProps {
  variant: number;
  surface?: string;
  size?: number;
  isActive?: boolean;
}

export const ArenaLayoutMiniMap: React.FC<ArenaLayoutMiniMapProps> = ({
  variant,
  surface = 'Default',
  size = 54,
  isActive = false,
}) => {
  const safeVariant =
    ((Math.floor(variant) % ARENA_LAYOUT_PRESET_COUNT) + ARENA_LAYOUT_PRESET_COUNT) %
    ARENA_LAYOUT_PRESET_COUNT;
  const data = ARENA_LAYOUT_PREVIEWS[safeVariant] || ARENA_LAYOUT_PREVIEWS[0];

  const surfaceBg =
    surface === 'Ice'
      ? '#0b253a'
      : surface === 'Road'
      ? '#211c17'
      : '#0b1324';
  const borderCol = isActive
    ? '#38bdf8'
    : surface === 'Ice'
    ? 'rgba(125, 211, 252, 0.35)'
    : surface === 'Road'
    ? 'rgba(251, 146, 60, 0.35)'
    : 'rgba(148, 163, 184, 0.3)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="shrink-0 block"
    >
      {/* Arena Floor & Rounded Corner Boundary */}
      <rect
        x="3"
        y="3"
        width="94"
        height="94"
        rx="14"
        fill={surfaceBg}
        stroke={borderCol}
        strokeWidth={isActive ? '3.2' : '2.2'}
      />

      {/* Subtle Center Hairlines */}
      <line x1="50" y1="8" x2="50" y2="92" stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
      <line x1="8" y1="50" x2="92" y2="50" stroke="rgba(148,163,184,0.14)" strokeWidth="1" />

      {/* Speed Pads with Boost Direction Arrow */}
      {data.speedPads.map((pad, idx) => {
        const cx = pad.x + pad.w * 0.5;
        const cy = pad.y + pad.h * 0.5;
        const angleDeg = (Math.atan2(pad.dirY, pad.dirX) * 180) / Math.PI;
        return (
          <g key={`pad_${idx}`}>
            <rect
              x={pad.x}
              y={pad.y}
              width={pad.w}
              height={pad.h}
              rx="2.5"
              fill={pad.color}
              fillOpacity="0.34"
              stroke={pad.color}
              strokeWidth="1.4"
            />
            <g transform={`translate(${cx}, ${cy}) rotate(${angleDeg})`}>
              <path
                d="M-3.2 -2.6 L2.4 0 L-3.2 2.6"
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          </g>
        );
      })}

      {/* Pinball Bumpers */}
      {data.bumpers.map((bmp, idx) => (
        <g key={`bmp_${idx}`}>
          <circle
            cx={bmp.x}
            cy={bmp.y}
            r={bmp.r + 1.2}
            fill="rgba(250, 204, 21, 0.24)"
          />
          <circle
            cx={bmp.x}
            cy={bmp.y}
            r={bmp.r}
            fill="#facc15"
            stroke="#fef08a"
            strokeWidth="1.3"
          />
          <circle cx={bmp.x} cy={bmp.y} r={Math.max(1.4, bmp.r * 0.38)} fill="#0f172a" />
        </g>
      ))}

      {/* P1 (Cyan) & P2 (Orange) Spawn Markers */}
      <circle
        cx={data.p1Spawn.x}
        cy={data.p1Spawn.y}
        r="3.2"
        fill="#38bdf8"
        stroke="#e0f2fe"
        strokeWidth="1"
      />
      <circle
        cx={data.p2Spawn.x}
        cy={data.p2Spawn.y}
        r="3.2"
        fill="#fb923c"
        stroke="#ffedd5"
        strokeWidth="1"
      />
    </svg>
  );
};

export interface ArenaLayoutSelectorProps {
  selectedLayout: number | 'auto';
  onSelectLayout: (layout: number | 'auto') => void;
  surface?: string;
  compact?: boolean;
  disabled?: boolean;
  showAutoOption?: boolean;
}

export const ArenaLayoutSelector: React.FC<ArenaLayoutSelectorProps> = ({
  selectedLayout,
  onSelectLayout,
  surface = 'Default',
  compact = false,
  disabled = false,
  showAutoOption = true,
}) => {
  const content = (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        compact ? '' : 'esports-cut-sm esports-surface px-3.5 py-2.5'
      }`}
      role="radiogroup"
      aria-label="Arena Obstacle Layout Presets"
    >
      {!compact && (
        <span className="text-[10px] font-esports font-bold uppercase tracking-wider text-[#94A3B8] mr-1 whitespace-nowrap">
          Stage Layout
        </span>
      )}

      {ARENA_LAYOUT_PREVIEWS.map((preset) => {
        const isActive = selectedLayout === preset.variant;
        return (
          <div
            key={preset.variant}
            className={`esports-frame-sm ${
              isActive ? 'esports-frame-primary' : 'esports-frame-slab'
            }`}
          >
            <button
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={disabled}
              onClick={() => onSelectLayout(preset.variant)}
              title={`${preset.presetName}: ${preset.bumpers.length} Bumper${preset.bumpers.length === 1 ? '' : 's'}, ${preset.speedPads.length} Speed Pads`}
              className={`esports-btn-sm group min-h-[44px] flex flex-col items-center justify-center gap-1 transition cursor-pointer select-none ${
                compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
              } ${
                isActive
                  ? 'bg-[#0F233A] text-[#E0F2FE]'
                  : 'bg-[#0E131F] hover:bg-[#161E2E] text-[#94A3B8]'
              }`}
            >
              <ArenaLayoutMiniMap
                variant={preset.variant}
                surface={surface}
                size={compact ? 34 : 44}
                isActive={isActive}
              />
              <span
                className={`font-mono font-bold leading-none whitespace-nowrap ${
                  compact ? 'text-[8.5px]' : 'text-[9.5px]'
                } ${isActive ? 'text-[#7DD3FC]' : 'text-[#94A3B8] group-hover:text-[#F8FAFC]'}`}
              >
                {preset.shortLabel}
              </span>
            </button>
          </div>
        );
      })}

      {showAutoOption && (
        <div
          className={`esports-frame-sm ${
            selectedLayout === 'auto' ? 'esports-frame-gold' : 'esports-frame-slab'
          }`}
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedLayout === 'auto'}
            disabled={disabled}
            onClick={() => onSelectLayout('auto')}
            title="Auto-rotate seeded obstacle layouts every round"
            className={`esports-btn-sm flex flex-col items-center justify-center gap-1 transition cursor-pointer select-none ${
              compact ? 'px-3 py-1.5 min-h-[50px]' : 'px-3.5 py-2 min-h-[62px]'
            } ${
              selectedLayout === 'auto'
                ? 'bg-[#251A09] text-[#FDE68A]'
                : 'bg-[#0E131F] hover:bg-[#161E2E] text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <Shuffle className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} shrink-0`} />
            <span className="font-mono font-bold text-[9px] leading-none whitespace-nowrap">Auto</span>
          </button>
        </div>
      )}
    </div>
  );

  if (compact) return content;
  return <div className="esports-shadow-wrap">{content}</div>;
};

export default ArenaLayoutSelector;
