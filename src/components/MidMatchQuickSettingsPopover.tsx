import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  BatteryCharging,
  Eye,
  HelpCircle,
  LogOut,
  Mic,
  Palette,
  RotateCcw,
  Settings2,
  Smartphone,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ARENA_VISUAL_THEMES,
  inferComfortPreset,
  resetComfortPrefsToDefault,
  type ArenaVisualThemeId,
  type AudioMixMode,
  type ComfortPreferences,
} from '../engine/comfortPrefs';

interface MidMatchQuickSettingsPopoverProps {
  open: boolean;
  prefs: ComfortPreferences;
  onChangePrefs: (next: ComfortPreferences) => void;
  onToggleOpen: () => void;
  onClose: () => void;
  onUiClick?: (variant: 'click' | 'confirm' | 'cancel') => void;
  activeMutatorName?: string | null;
  activeLocalMutatorLabels?: string[];
  sessionStatsSummary?: string;
  onQuitToMenu?: () => void;
  onOpenCareerStats?: () => void;
  onOpenControlsHelp?: () => void;
  hideTriggerButton?: boolean;
}

interface ToggleRowProps {
  id: string;
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

const SettingsToggleRow: React.FC<ToggleRowProps> = ({
  id,
  icon,
  label,
  checked,
  onToggle,
  disabled = false,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={onToggle}
    className={`w-full min-h-[44px] py-2 px-1.5 flex items-center justify-between gap-3 text-left transition cursor-pointer select-none ${
      disabled ? 'opacity-42 cursor-not-allowed' : 'hover:text-white'
    }`}
  >
    <span className="flex items-center gap-2.5 text-xs font-medium text-[#F8FAFC] min-w-0">
      {icon}
      <span className="truncate">{label}</span>
    </span>
    <span className="inline-flex items-center gap-2 shrink-0">
      <span
        aria-hidden="true"
        className={`font-mono text-[10px] font-bold tracking-wider uppercase tabular-nums ${
          checked ? 'text-[#38BDF8]' : 'text-[#64748B]'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
      <span
        aria-hidden="true"
        className={`esports-cut-sm relative inline-flex h-5 w-10 shrink-0 items-center transition-all duration-150 ${
          checked
            ? 'bg-gradient-to-r from-[#38BDF8] to-[#2563EB] shadow-[0_0_12px_rgba(56,189,248,0.45)]'
            : 'bg-[#07090E] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)]'
        }`}
      >
        <span
          className={`esports-cut-sm inline-block h-3.5 w-3.5 transition-transform duration-150 ${
            checked
              ? 'translate-x-[22px] bg-[#F8FAFC] shadow-[0_0_6px_rgba(255,255,255,0.65)]'
              : 'translate-x-[3px] bg-[#64748B]'
          }`}
        />
      </span>
    </span>
  </button>
);

export const MidMatchQuickSettingsPopover: React.FC<MidMatchQuickSettingsPopoverProps> = ({
  open,
  prefs,
  onChangePrefs,
  onToggleOpen,
  onClose,
  onUiClick,
  onQuitToMenu,
  onOpenCareerStats,
  onOpenControlsHelp,
  hideTriggerButton = false,
}) => {
  const modalCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onUiClick?.('cancel');
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, onUiClick]);

  const emitPrefs = (next: ComfortPreferences) => {
    onChangePrefs({
      ...next,
      preset: inferComfortPreset(next),
    });
  };

  const activeAudioMix: AudioMixMode = prefs.muted ? 'muted' : (prefs.audioMix ?? 'full');
  const isMuted = activeAudioMix === 'muted';
  const isImpactsOnly = activeAudioMix === 'impacts';
  const volumePercent = Math.round((isMuted ? 0 : prefs.volume) * 100);
  const activeArenaTheme: ArenaVisualThemeId = prefs.arenaTheme ?? 'neon_grid';

  return (
    <>
      {!hideTriggerButton && (
        <div className="esports-frame-sm esports-frame-slab shrink-0">
          <button
            type="button"
            onClick={() => {
              onUiClick?.(open ? 'cancel' : 'click');
              onToggleOpen();
            }}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label="Open Settings"
            title="Settings"
            className={`esports-btn-sm btn-arena-utility min-w-[44px] min-h-[44px] px-3 py-2 text-xs font-medium transition flex items-center justify-center gap-1.5 cursor-pointer select-none ${
              open
                ? 'text-[#38BDF8] shadow-[inset_0_0_0_1px_rgba(56,189,248,0.65)]'
                : 'text-[#F8FAFC]'
            }`}
          >
            <Settings2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
          </button>
        </div>
      )}

      {open && (
        <div
          id="unified-settings-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Settings & Controls"
          onClick={() => {
            onUiClick?.('cancel');
            onClose();
          }}
          className="fixed inset-0 z-50 flex justify-end bg-[#07090E]/75 backdrop-blur-[4px] select-none"
        >
          <div
            ref={modalCardRef}
            onClick={(e) => e.stopPropagation()}
            className="arena-drawer-slide-in app-safe-area-root esports-surface relative w-full max-w-sm h-[100dvh] overflow-y-auto border-l border-white/15 p-5 sm:p-6 shadow-[-24px_0_64px_rgba(0,0,0,0.92)] text-xs text-[#F8FAFC] flex flex-col gap-3.5"
          >
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#38BDF8] via-[#2563EB] to-transparent pointer-events-none"
            />
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/12 pb-3">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span className="font-esports font-bold text-[#F8FAFC] text-base">
                  Settings
                </span>
              </div>
              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onUiClick?.('cancel');
                    onClose();
                  }}
                  aria-label="Close Settings"
                  className="esports-btn-sm btn-arena-utility w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            {/* Single Clean Vertical List Layout */}
            <div className="flex flex-col divide-y divide-white/10">
              {/* Master Volume Slider Row */}
              <div className="py-2.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-medium text-[#F8FAFC]">
                    <Volume1 className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span>Master Volume</span>
                  </span>
                  <span className="font-mono text-xs font-bold text-[#38BDF8] tabular-nums">
                    {volumePercent}%
                  </span>
                </div>
                <input
                  id="settings-master-volume-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volumePercent}
                  onChange={(e) => {
                    const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                    const nextVolume = pct / 100;
                    const nextMuted = nextVolume <= 0.005;
                    emitPrefs({
                      ...prefs,
                      volume: nextVolume,
                      muted: nextMuted,
                      audioMix: nextMuted
                        ? 'muted'
                        : prefs.audioMix === 'muted'
                          ? 'full'
                          : prefs.audioMix,
                    });
                  }}
                  aria-label="Master Volume"
                  className="esports-range"
                />
              </div>

              {/* Mute All Audio Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-mute"
                icon={<VolumeX className="w-4 h-4 text-rose-400 shrink-0" />}
                label="Mute Audio"
                checked={isMuted}
                onToggle={() => {
                  onUiClick?.('click');
                  const nextMuted = !isMuted;
                  const nextVol = !nextMuted && prefs.volume <= 0.01 ? 0.8 : prefs.volume;
                  emitPrefs({
                    ...prefs,
                    muted: nextMuted,
                    volume: nextVol,
                    audioMix: nextMuted ? 'muted' : 'full',
                  });
                }}
              />

              {/* Impacts-Only Audio Mix Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-impacts-only"
                icon={<Volume2 className="w-4 h-4 text-sky-400 shrink-0" />}
                label="Impacts-Only Audio"
                checked={isImpactsOnly}
                disabled={isMuted}
                onToggle={() => {
                  onUiClick?.('click');
                  const nextMix: AudioMixMode = isImpactsOnly ? 'full' : 'impacts';
                  emitPrefs({
                    ...prefs,
                    muted: false,
                    audioMix: nextMix,
                  });
                }}
              />

              {/* Spoken Ball Voices Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-ball-voices"
                icon={<Mic className="w-4 h-4 text-sky-400 shrink-0" />}
                label="Ball Voices"
                checked={prefs.ballVoicesEnabled ?? true}
                disabled={isMuted}
                onToggle={() => {
                  onUiClick?.('click');
                  emitPrefs({
                    ...prefs,
                    ballVoicesEnabled: !(prefs.ballVoicesEnabled ?? true),
                  });
                }}
              />

              {/* Reduced Motion Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-reduced-motion"
                icon={<Sparkles className="w-4 h-4 text-amber-400 shrink-0" />}
                label="Reduced Motion"
                checked={prefs.reducedMotion}
                onToggle={() => {
                  onUiClick?.('click');
                  const nextReduced = !prefs.reducedMotion;
                  emitPrefs({
                    ...prefs,
                    reducedMotion: nextReduced,
                    screenShake: nextReduced
                      ? 'off'
                      : prefs.screenShake === 'off'
                        ? 'reduced'
                        : prefs.screenShake,
                  });
                }}
              />

              {/* Colorblind Shapes Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-colorblind"
                icon={<Eye className="w-4 h-4 text-emerald-400 shrink-0" />}
                label="Colorblind Shapes"
                checked={prefs.colorblindSafe}
                onToggle={() => {
                  onUiClick?.('click');
                  emitPrefs({
                    ...prefs,
                    colorblindSafe: !prefs.colorblindSafe,
                  });
                }}
              />

              {/* Haptics Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-haptics"
                icon={<Smartphone className="w-4 h-4 text-sky-400 shrink-0" />}
                label="Haptics & Rumble"
                checked={prefs.hapticsEnabled}
                onToggle={() => {
                  onUiClick?.('click');
                  emitPrefs({
                    ...prefs,
                    hapticsEnabled: !prefs.hapticsEnabled,
                  });
                }}
              />

              {/* 60fps Battery Saver Toggle Switch */}
              <SettingsToggleRow
                id="settings-toggle-battery-saver"
                icon={<BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />}
                label="60fps Battery Saver"
                checked={Boolean(prefs.batterySaver)}
                onToggle={() => {
                  onUiClick?.('click');
                  emitPrefs({
                    ...prefs,
                    batterySaver: !prefs.batterySaver,
                  });
                }}
              />

              {/* Compact Arena Theme Row */}
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-medium text-[#F8FAFC] shrink-0">
                  <Palette className="w-4 h-4 text-[#38BDF8] shrink-0" />
                  <span>Arena Theme</span>
                </span>
                <div
                  className="esports-frame-sm esports-frame-slab shrink-0"
                  role="radiogroup"
                  aria-label="Arena Visual Theme"
                >
                  <div className="esports-cut-sm inline-flex items-center gap-1 bg-[#07090E] p-1">
                    {ARENA_VISUAL_THEMES.map((spec) => {
                      const active = activeArenaTheme === spec.id;
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            onUiClick?.('click');
                            emitPrefs({
                              ...prefs,
                              arenaTheme: spec.id,
                            });
                          }}
                          title={spec.description}
                          className={`esports-btn-sm min-h-[36px] px-3 py-1.5 font-esports text-[11px] font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                            active
                              ? 'bg-gradient-to-r from-[#38BDF8] to-[#2563EB] text-[#FFFFFF] shadow-[0_0_10px_rgba(56,189,248,0.45)]'
                              : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                          }`}
                        >
                          {spec.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Controls Help */}
            <div className="esports-slab esports-cut-sm p-3 space-y-1.5 text-[11px] text-[#94A3B8]">
              <div className="flex items-center justify-between gap-2">
                <span>Aim &amp; Curve</span>
                <span className="font-mono text-[#F8FAFC]">Drag / Space · Shift</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Power / Parry / Dodge</span>
                <span className="font-mono text-[#F8FAFC]">E or R-Click / Q / Shift</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Pause / Mute / Fullscreen</span>
                <span className="font-mono text-[#F8FAFC]">Esc / M / F</span>
              </div>
            </div>

            {/* Optional Shortcuts: Career Stats & Controls Cheat Sheet */}
            {(onOpenCareerStats || onOpenControlsHelp) && (
              <div className="grid grid-cols-2 gap-2.5">
                {onOpenCareerStats && (
                  <div className="esports-frame-sm esports-frame-slab">
                    <button
                      type="button"
                      onClick={() => {
                        onUiClick?.('click');
                        onClose();
                        onOpenCareerStats();
                      }}
                      className="esports-btn-sm btn-arena-utility w-full min-h-[44px] px-4 py-2 text-xs text-[#F8FAFC] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span>Career Stats</span>
                    </button>
                  </div>
                )}
                {onOpenControlsHelp && (
                  <div className="esports-frame-sm esports-frame-slab">
                    <button
                      type="button"
                      onClick={() => {
                        onUiClick?.('click');
                        onClose();
                        onOpenControlsHelp();
                      }}
                      className="esports-btn-sm btn-arena-utility w-full min-h-[44px] px-4 py-2 text-xs text-[#F8FAFC] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                      <span>Controls Guide</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Footer: Reset Defaults & Optional Exit to Menu */}
            <div className="flex items-center justify-between gap-2.5 pt-2.5 border-t border-white/12 mt-auto">
              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onUiClick?.('confirm');
                    const defaults = resetComfortPrefsToDefault();
                    onChangePrefs(defaults);
                  }}
                  className="esports-btn-sm btn-arena-utility min-h-[44px] px-5 py-2 text-xs text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                  <span>Reset</span>
                </button>
              </div>

              {onQuitToMenu && (
                <div className="esports-frame-sm esports-frame-crimson shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick?.('cancel');
                      onClose();
                      onQuitToMenu();
                    }}
                    className="esports-btn-sm btn-arena-danger min-h-[44px] px-5 py-2 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
                    <span>Exit to Menu</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MidMatchQuickSettingsPopover;
