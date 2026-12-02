import React from 'react';
import {
  Crosshair,
  Flame,
  Gamepad2,
  Keyboard,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import { useModalAccessibility } from '../engine/useModalAccessibility';

interface ControlsCheatSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ControlsCheatSheetModal: React.FC<ControlsCheatSheetModalProps> = ({
  isOpen,
  onClose,
}) => {
  const modalRef = useModalAccessibility(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      id="controls-cheat-sheet-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-cheat-sheet-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/78 backdrop-blur-sm p-3 sm:p-5 select-none"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="esports-shadow-wrap w-full max-w-lg focus:outline-none"
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="esports-frame-sm esports-frame-primary shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#0E131F] flex items-center justify-center text-[#38BDF8] shrink-0">
                    <Gamepad2 className="w-4.5 h-4.5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h2
                    id="controls-cheat-sheet-title"
                    className="fighting-header font-esports text-xl sm:text-2xl text-white tracking-wide leading-none truncate"
                  >
                    How to Play &amp; Controls
                  </h2>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                    Quick-reference combat guide · Press [H] or [Esc] to close
                  </p>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  data-nav-default="true"
                  onClick={onClose}
                  aria-label="Close Controls Guide"
                  className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer transition shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            {/* Core Mechanics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="esports-cut-sm esports-slab p-3 flex items-start gap-2.5">
                <Crosshair className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-white">Aim &amp; Magnus Spin</div>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    Drag mouse or touch anywhere (or tilt Left Stick) to aim. Curve sideways while aiming to bend shots around bumpers.
                  </p>
                </div>
              </div>

              <div className="esports-cut-sm esports-slab p-3 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-white">Perfect Launch Timing</div>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    Release or lock inside the glowing <span className="text-emerald-300 font-semibold">Green window</span> for bonus speed and impact force.
                  </p>
                </div>
              </div>

              <div className="esports-cut-sm esports-slab p-3 flex items-start gap-2.5">
                <Zap className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-white">Bank Chains</div>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    Ricochet off walls &amp; bumpers before striking your rival to stack <span className="text-amber-300 font-semibold">×N Chain</span> damage multipliers.
                  </p>
                </div>
              </div>

              <div className="esports-cut-sm esports-slab p-3 flex items-start gap-2.5">
                <Swords className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-white">Deadlock Clashes</div>
                  <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                    Equal head-on hits lock edges — mash <span className="text-rose-300 font-semibold">Space / Tap</span> rapidly to win the pushback burst.
                  </p>
                </div>
              </div>
            </div>

            {/* Hotkeys Bar */}
            <div className="esports-cut-sm bg-[#0E131F] border border-white/10 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                <Keyboard className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Arena Hotkeys</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
                {[
                  ['Space / Enter', 'Lock Launch'],
                  ['E / Right-Click', 'Fighter Ability'],
                  ['Q', 'Guard Parry'],
                  ['Shift', 'Quick Dash'],
                  ['M', 'Cycle Audio / Mute'],
                  ['Esc / H', 'Pause / Controls'],
                ].map(([keyLabel, actionLabel]) => (
                  <div
                    key={keyLabel}
                    className="esports-cut-sm flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#07090E] border border-white/8"
                  >
                    <span className="font-mono font-bold text-cyan-300 text-[10px]">{keyLabel}</span>
                    <span className="text-slate-300 truncate">{actionLabel}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                First to take 3 Hearts wins the set.
              </span>
              <div className="esports-frame-sm esports-frame-primary shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-arena-primary esports-btn-sm min-h-[48px] px-7 py-2 text-xs cursor-pointer whitespace-nowrap leading-none"
                >
                  <span className="relative z-10">Got It</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ControlsCheatSheetModal;
