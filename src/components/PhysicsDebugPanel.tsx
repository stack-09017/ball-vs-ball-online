import React, { useEffect, useRef, useState } from 'react';
import {
  PHYSICS_CONFIG,
  PhysicsConfig,
  PhysicsPresetId,
  PHYSICS_PRESET_LIST,
  applyPhysicsPreset,
  saveCustomPhysicsPreset,
  hasCustomPhysicsPreset,
  resetPhysicsConfig,
  getPhysicsConfigSnapshot,
  validateAndFormatPhysicsConfigExport,
} from '../physics/physicsConfig';

import type {
  BalanceSimResult,
  FullRosterMatrixResult,
  FullRosterMatrixProgress,
  FullRosterFuzzResult,
  FullRosterFuzzProgress,
} from '../physics/balanceSimulator';
import type { DeterminismCheckResult } from '../physics/determinismVerifier';
import {
  ROSTER_SHOWCASE_LABELS,
  type ViewportPreviewMode,
  type StressTestReport,
  type ChaosBenchmarkReport,
  type RosterShowcaseMode,
  type CollisionLogEntry,
  type ResetLeakReport,
  type FullHealthCheckItem,
  type FullHealthCheckReport,
} from './physicsDebugTypes';

export {
  ROSTER_SHOWCASE_LABELS,
  type ViewportPreviewMode,
  type StressTestReport,
  type ChaosBenchmarkReport,
  type RosterShowcaseMode,
  type CollisionLogEntry,
  type ResetLeakReport,
  type FullHealthCheckItem,
  type FullHealthCheckReport,
};

interface PhysicsDebugPanelProps {
  isOpen: boolean;
  onClose: () => void;
  isBallLabActive: boolean;
  onToggleBallLab: () => void;
  onResetLab: () => void;
  onTriggerDeadlockTest: () => void;
  onTriggerCornerWhipTest?: () => void;
  onTriggerMagnusCurveTest?: () => void;
  onTriggerPinballChainTest?: () => void;
  onTriggerSpeedPadTest?: () => void;
  onTriggerLowHpComebackTest?: () => void;
  rosterShowcaseActive?: boolean;
  rosterShowcaseMode?: RosterShowcaseMode;
  onToggleRosterShowcase?: () => void;
  onCycleRosterShowcaseMode?: () => void;
  onRunStressTest?: () => void;
  stressTestReport?: StressTestReport;
  onRunChaosBenchmark?: () => void;
  chaosBenchmarkReport?: ChaosBenchmarkReport;
  onRunRapidResetTest?: () => void;
  resetLeakReport?: ResetLeakReport;
  onRunDeterminismCheck?: () => void;
  determinismReport?: DeterminismCheckResult | null;
  onRunFullHealthCheck?: () => void;
  fullHealthCheckReport?: FullHealthCheckReport | null;
  onLoadReproSeed?: (seed: number) => void;
  activePresetId?: PhysicsPresetId;
  onSelectPreset?: (presetId: PhysicsPresetId) => void;
  onSaveCustomPreset?: () => void;
  hasSavedCustomPreset?: boolean;
  ghostPathEnabled?: boolean;
  onToggleGhostPath?: () => void;
  onClearGhostPath?: () => void;
  isLabPaused?: boolean;
  onToggleLabPause?: () => void;
  onStepLabTick?: () => void;
  labTickCount?: number;
  collisionLog?: CollisionLogEntry[];
  onClearCollisionLog?: () => void;
  balanceSimResult?: BalanceSimResult | null;
  isLayoutEditMode?: boolean;
  onToggleLayoutEdit?: () => void;
  mirrorSymmetryEnabled?: boolean;
  onToggleMirrorSymmetry?: () => void;
  onGetLayoutPresetJson?: () => string | null;
  comparePathsEnabled?: boolean;
  onToggleComparePaths?: () => void;
  onSlotsChanged?: (info: {
    activeSlot: 'A' | 'B';
    inactiveConfig: PhysicsConfig;
    hasDiffs: boolean;
  }) => void;
  onRunRosterMatrix?: (mode: 'full' | 'featured') => void;
  rosterMatrixRunning?: boolean;
  rosterMatrixProgress?: FullRosterMatrixProgress | null;
  rosterMatrixResult?: FullRosterMatrixResult | null;
  onSelectBallMatchup?: (p1Id: string, p2Id?: string) => void;
  onRunFullRosterFuzz?: () => void;
  fullRosterFuzzRunning?: boolean;
  fullRosterFuzzProgress?: FullRosterFuzzProgress | null;
  fullRosterFuzzResult?: FullRosterFuzzResult | null;
  viewportPreviewMode?: ViewportPreviewMode;
  onChangeViewportPreviewMode?: (mode: ViewportPreviewMode) => void;
  vectorInspectorEnabled?: boolean;
  onToggleVectorInspector?: () => void;
  pauseOnNextHitEnabled?: boolean;
  onTogglePauseOnNextHit?: () => void;
  liveStats: {
    fps: number;
    low1PctFps: number;
    maxFrameMs: number;
    fixedHz: number;
    roundSeed: number;
  };
}

interface SliderSpec {
  key: keyof PhysicsConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const TUNING_SLIDERS: SliderSpec[] = [
  {
    key: 'NORMAL_BASE_SPEED',
    label: 'Base Launch Speed',
    min: 10,
    max: 30,
    step: 0.2,
    format: (v) => v.toFixed(1),
  },
  {
    key: 'MAGNUS_COEFFICIENT',
    label: 'Magnus Curve Strength',
    min: 0,
    max: 0.0024,
    step: 0.00004,
    format: (v) => (v * 1000).toFixed(2) + 'e-3',
  },
  {
    key: 'BASE_WALL_RESTITUTION',
    label: 'Wall Restitution',
    min: 0.65,
    max: 1.15,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'HITSTOP_MIN_SEC',
    label: 'Hit-Stop Base (ms)',
    min: 0,
    max: 0.14,
    step: 0.005,
    format: (v) => `${Math.round(v * 1000)} ms`,
  },
  {
    key: 'BASE_FLOOR_FRICTION',
    label: 'Floor Drag (Retention)',
    min: 0.985,
    max: 0.9995,
    step: 0.0002,
    format: (v) => v.toFixed(4),
  },
  {
    key: 'ARENA_CORNER_RADIUS',
    label: 'Rounded Corner Radius',
    min: 0,
    max: 110,
    step: 2,
    format: (v) => `${Math.round(v)} px`,
  },
  {
    key: 'SPIN_TRANSFER_RATIO',
    label: 'Oblique Spin Transfer',
    min: 0,
    max: 0.75,
    step: 0.02,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'DAMAGE_SINGLE_HIT_CAP',
    label: 'Single-Hit Damage Cap',
    min: 12,
    max: 45,
    step: 1,
    format: (v) => `${Math.round(v)} HP`,
  },
  {
    key: 'SUDDEN_DEATH_START_SEC',
    label: 'Sudden Death Start',
    min: 8,
    max: 45,
    step: 1,
    format: (v) => `${Math.round(v)}s`,
  },
  {
    key: 'SUDDEN_DEATH_SHRINK_RATE_PX_PER_SEC',
    label: 'Sudden Death Shrink Rate',
    min: 4,
    max: 34,
    step: 1,
    format: (v) => `${Math.round(v)} px/s`,
  },
  {
    key: 'SWEET_SPOT_FORGIVENESS_SEC',
    label: 'Launch Sweet-Spot Buffer',
    min: 0,
    max: 0.08,
    step: 0.004,
    format: (v) => `±${Math.round(v * 1000)} ms`,
  },
];

export const PhysicsDebugPanel: React.FC<PhysicsDebugPanelProps> = ({
  isOpen,
  onClose,
  isBallLabActive,
  onToggleBallLab,
  onResetLab,
  onTriggerDeadlockTest,
  onTriggerCornerWhipTest,
  onTriggerMagnusCurveTest,
  onTriggerPinballChainTest,
  onTriggerSpeedPadTest,
  onTriggerLowHpComebackTest,
  rosterShowcaseActive = false,
  rosterShowcaseMode = 'idle_spin',
  onToggleRosterShowcase,
  onCycleRosterShowcaseMode,
  onRunStressTest,
  stressTestReport,
  onRunChaosBenchmark,
  chaosBenchmarkReport,
  onRunRapidResetTest,
  resetLeakReport,
  onRunDeterminismCheck,
  determinismReport = null,
  onRunFullHealthCheck,
  fullHealthCheckReport = null,
  onLoadReproSeed,
  activePresetId = 'balanced',
  onSelectPreset,
  onSaveCustomPreset,
  hasSavedCustomPreset,
  ghostPathEnabled = true,
  onToggleGhostPath,
  onClearGhostPath,
  isLabPaused = false,
  onToggleLabPause,
  onStepLabTick,
  labTickCount = 0,
  collisionLog = [],
  onClearCollisionLog,
  balanceSimResult = null,
  isLayoutEditMode = false,
  onToggleLayoutEdit,
  mirrorSymmetryEnabled = true,
  onToggleMirrorSymmetry,
  onGetLayoutPresetJson,
  comparePathsEnabled = true,
  onToggleComparePaths,
  onSlotsChanged,
  onRunRosterMatrix,
  rosterMatrixRunning = false,
  rosterMatrixProgress = null,
  rosterMatrixResult = null,
  onSelectBallMatchup,
  onRunFullRosterFuzz,
  fullRosterFuzzRunning = false,
  fullRosterFuzzProgress = null,
  fullRosterFuzzResult = null,
  viewportPreviewMode = 'auto',
  onChangeViewportPreviewMode,
  vectorInspectorEnabled = false,
  onToggleVectorInspector,
  pauseOnNextHitEnabled = false,
  onTogglePauseOnNextHit,
  liveStats,
}) => {
  const [, setVersion] = useState(0);
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'outliers'>('all');
  const [copiedMode, setCopiedMode] = useState<'none' | 'config' | 'snapshot' | 'layout' | 'seed' | 'ab_diff' | 'ts_export'>('none');
  const [exportStatusMsg, setExportStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [abDiffCountFlash, setAbDiffCountFlash] = useState<number>(0);
  const [copyAtoBFlash, setCopyAtoBFlash] = useState(false);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');
  const slotAConfigRef = useRef<PhysicsConfig>(getPhysicsConfigSnapshot());
  const slotBConfigRef = useRef<PhysicsConfig>(getPhysicsConfigSnapshot());
  const [savedFlash, setSavedFlash] = useState(false);
  const [resetFlash, setResetFlash] = useState(false);
  const [seedInput, setSeedInput] = useState<string>(() => String(liveStats.roundSeed >>> 0));
  const [localPreset, setLocalPreset] = useState<PhysicsPresetId>(activePresetId);
  const [localHasCustom, setLocalHasCustom] = useState<boolean>(() => hasCustomPhysicsPreset());

  useEffect(() => {
    setSeedInput(String(liveStats.roundSeed >>> 0));
  }, [liveStats.roundSeed]);

  // Strict Unmount Teardown: track all UI feedback timers so closing/unmounting leaves zero ghost timers
  const uiTimersRef = useRef<Set<number>>(new Set());
  const scheduleUiTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      uiTimersRef.current.delete(id);
      fn();
    }, ms);
    uiTimersRef.current.add(id);
  };
  useEffect(() => {
    return () => {
      uiTimersRef.current.forEach((id) => window.clearTimeout(id));
      uiTimersRef.current.clear();
    };
  }, []);

  if (!isOpen) return null;

  const currentPreset = onSelectPreset ? activePresetId : localPreset;
  const customAvailable = typeof hasSavedCustomPreset === 'boolean' ? hasSavedCustomPreset : localHasCustom;

  const emitSlotSync = (nextActiveSlot: 'A' | 'B' = activeSlot) => {
    if (!onSlotsChanged) return;
    const aCfg = nextActiveSlot === 'A' ? getPhysicsConfigSnapshot() : slotAConfigRef.current;
    const bCfg = nextActiveSlot === 'B' ? getPhysicsConfigSnapshot() : slotBConfigRef.current;
    let hasDiffs = false;
    for (const key of Object.keys(aCfg) as Array<keyof PhysicsConfig>) {
      const av = aCfg[key];
      const bv = bCfg[key];
      if (typeof av === 'number' && typeof bv === 'number' && Math.abs(av - bv) > 1e-7) {
        hasDiffs = true;
        break;
      }
    }
    onSlotsChanged({
      activeSlot: nextActiveSlot,
      inactiveConfig: nextActiveSlot === 'A' ? { ...bCfg } : { ...aCfg },
      hasDiffs,
    });
  };

  const syncActiveSlotFromLive = () => {
    const snap = getPhysicsConfigSnapshot();
    if (activeSlot === 'A') {
      slotAConfigRef.current = snap;
    } else {
      slotBConfigRef.current = snap;
    }
    emitSlotSync(activeSlot);
  };

  const handleSwitchSlot = (slot: 'A' | 'B', e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (slot === activeSlot) return;
    syncActiveSlotFromLive();
    const targetConfig = slot === 'A' ? slotAConfigRef.current : slotBConfigRef.current;
    Object.assign(PHYSICS_CONFIG, targetConfig);
    setActiveSlot(slot);
    emitSlotSync(slot);
    setVersion((v) => v + 1);
  };

  const handleCopySlotAToB = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    syncActiveSlotFromLive();
    slotBConfigRef.current = { ...slotAConfigRef.current };
    if (activeSlot === 'B') {
      Object.assign(PHYSICS_CONFIG, slotBConfigRef.current);
    }
    emitSlotSync(activeSlot);
    setCopyAtoBFlash(true);
    scheduleUiTimer(() => setCopyAtoBFlash(false), 1400);
    setVersion((v) => v + 1);
  };

  const getSlotDiffEntries = (): Array<{
    key: keyof PhysicsConfig;
    label: string;
    aVal: number;
    bVal: number;
    aText: string;
    bText: string;
  }> => {
    const aCfg = activeSlot === 'A' ? PHYSICS_CONFIG : slotAConfigRef.current;
    const bCfg = activeSlot === 'B' ? PHYSICS_CONFIG : slotBConfigRef.current;
    const sliderByKey = new Map<keyof PhysicsConfig, SliderSpec>();
    for (const spec of TUNING_SLIDERS) {
      sliderByKey.set(spec.key, spec);
    }
    const diffs: Array<{
      key: keyof PhysicsConfig;
      label: string;
      aVal: number;
      bVal: number;
      aText: string;
      bText: string;
    }> = [];
    for (const key of Object.keys(aCfg) as Array<keyof PhysicsConfig>) {
      const aVal = aCfg[key];
      const bVal = bCfg[key];
      if (typeof aVal !== 'number' || typeof bVal !== 'number') continue;
      if (Math.abs(aVal - bVal) > 1e-7) {
        const spec = sliderByKey.get(key);
        const fmt = (v: number) =>
          spec ? spec.format(v) : Number.isInteger(v) ? String(v) : Number(v.toFixed(4)).toString();
        diffs.push({
          key,
          label: spec ? spec.label : key,
          aVal,
          bVal,
          aText: fmt(aVal),
          bText: fmt(bVal),
        });
      }
    }
    return diffs;
  };

  const handleCopyABDiff = async (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    syncActiveSlotFromLive();
    const diffs = getSlotDiffEntries();
    setAbDiffCountFlash(diffs.length);
    const text =
      diffs.length === 0
        ? 'Slot A vs Slot B Diff: No differences (identical PHYSICS_CONFIG).'
        : [
            `Slot A → Slot B Physics Diff (${diffs.length} modified):`,
            ...diffs.map((d) =>
              d.label !== d.key
                ? `${d.label} (${d.key}): ${d.aText} → ${d.bText}`
                : `${d.key}: ${d.aText} → ${d.bText}`
            ),
          ].join('\n');
    await copyTextToClipboard(text, 'ab_diff');
  };

  const handleSliderChange = (key: keyof PhysicsConfig, value: number) => {
    PHYSICS_CONFIG[key] = value;
    if (key === 'HITSTOP_MIN_SEC' && PHYSICS_CONFIG.HITSTOP_MAX_SEC < value + 0.02) {
      PHYSICS_CONFIG.HITSTOP_MAX_SEC = Number((value + 0.04).toFixed(3));
    }
    syncActiveSlotFromLive();
    setVersion((v) => v + 1);
  };

  const handlePresetClick = (presetId: PhysicsPresetId) => {
    if (onSelectPreset) {
      onSelectPreset(presetId);
    } else {
      applyPhysicsPreset(presetId);
      setLocalPreset(presetId);
    }
    syncActiveSlotFromLive();
    setVersion((v) => v + 1);
  };

  const handleSaveCustom = () => {
    if (onSaveCustomPreset) {
      onSaveCustomPreset();
    } else {
      saveCustomPhysicsPreset(PHYSICS_CONFIG);
      setLocalHasCustom(true);
      setLocalPreset('custom');
    }
    setSavedFlash(true);
    scheduleUiTimer(() => setSavedFlash(false), 1600);
    setVersion((v) => v + 1);
  };

  const copyTextToClipboard = async (
    text: string,
    mode: 'config' | 'snapshot' | 'layout' | 'seed' | 'ab_diff' | 'ts_export'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      scheduleUiTimer(() => setCopiedMode((prev) => (prev === mode ? 'none' : prev)), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedMode(mode);
        scheduleUiTimer(() => setCopiedMode((prev) => (prev === mode ? 'none' : prev)), 1800);
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
  };

  const handleCopyJson = async () => {
    const json = JSON.stringify(getPhysicsConfigSnapshot(), null, 2);
    await copyTextToClipboard(json, 'config');
  };

  const handleExportCleanPhysicsConfig = async () => {
    const report = validateAndFormatPhysicsConfigExport();
    if (!report.valid) {
      setExportStatusMsg({
        ok: false,
        text: `Sanity check failed (${report.errors.length}): ${report.errors[0]}`,
      });
      scheduleUiTimer(() => setExportStatusMsg(null), 4500);
      return;
    }
    await copyTextToClipboard(report.code, 'ts_export');
    setExportStatusMsg({
      ok: true,
      text: `✓ Verified 0 NaN/neg · ${report.rosterCount}/${report.expectedRosterCount} balls · Copied TS`,
    });
    scheduleUiTimer(() => setExportStatusMsg(null), 3200);
  };

  const handleCopyTuningSnapshot = async () => {
    const snapshot = {
      schema: 'ball-vs-ball-tuning-snapshot-v1',
      exportedAt: new Date().toISOString(),
      preset: currentPreset,
      physicsConfig: getPhysicsConfigSnapshot(),
      autoBalanceSummary: balanceSimResult
        ? {
            matchup: `${balanceSimResult.p1Label} vs ${balanceSimResult.p2Label}`,
            p1Type: balanceSimResult.p1Type,
            p2Type: balanceSimResult.p2Type,
            totalRounds: balanceSimResult.totalRounds,
            p1Wins: balanceSimResult.p1Wins,
            p2Wins: balanceSimResult.p2Wins,
            draws: balanceSimResult.draws,
            p1WinRatePct: Number(balanceSimResult.p1WinRate.toFixed(1)),
            p2WinRatePct: Number(balanceSimResult.p2WinRate.toFixed(1)),
            avgDurationSec: Number(balanceSimResult.avgDurationSec.toFixed(2)),
            suddenDeathRatePct: Number(balanceSimResult.suddenDeathRate.toFixed(1)),
            avgHitsPerRound: Number(balanceSimResult.avgHitsPerRound.toFixed(2)),
          }
        : null,
    };
    await copyTextToClipboard(JSON.stringify(snapshot, null, 2), 'snapshot');
  };

  const handleCopyLayoutPresetJson = async () => {
    const json = onGetLayoutPresetJson?.();
    if (!json) return;
    await copyTextToClipboard(json, 'layout');
  };

  const handleResetDefaults = () => {
    resetPhysicsConfig();
    if (onSelectPreset) {
      onSelectPreset('balanced');
    } else {
      setLocalPreset('balanced');
    }
    syncActiveSlotFromLive();
    setResetFlash(true);
    scheduleUiTimer(() => setResetFlash(false), 1400);
    setVersion((v) => v + 1);
  };

  const hasAnomalies =
    !!stressTestReport &&
    (stressTestReport.nanCount > 0 || stressTestReport.oobCount > 0);

  return (
    <aside className="fixed right-3 top-16 z-50 w-[316px] max-h-[84vh] overflow-y-auto rounded-2xl bg-slate-950/92 backdrop-blur-md border border-cyan-500/40 shadow-[0_18px_50px_rgba(2,6,23,0.85)] p-3.5 text-slate-100 select-none">
      <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-800">
        <div className="min-w-0">
          <div className="text-[11px] font-black uppercase tracking-widest text-cyan-300 flex items-center gap-1.5">
            <span>⚙️ Physics Live Tuner</span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 tabular-nums">
            {liveStats.fps} FPS · {liveStats.fixedHz}Hz Sim · Seed #{liveStats.roundSeed}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[9.5px] font-mono tabular-nums">
            <span
              className={`px-1.5 py-0.5 rounded border ${
                liveStats.low1PctFps >= 52
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : liveStats.low1PctFps >= 38
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
              }`}
              title="1% Low FPS across the rolling 120-frame window (reveals micro-stutters)"
            >
              1% Low: {liveStats.low1PctFps}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded border ${
                liveStats.maxFrameMs <= 20
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                  : liveStats.maxFrameMs <= 33
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/20 border-rose-500/50 text-rose-200'
              }`}
              title="Peak single-frame duration (ms) in the rolling 120-frame window (catches GC spikes)"
            >
              Max: {liveStats.maxFrameMs.toFixed(1)}ms
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono font-bold cursor-pointer shrink-0 self-start"
          title="Close Debug Overlay [Shift + D]"
        >
          ESC / ✕
        </button>
      </div>

      {/* One-Click Physics Feel Presets (A/B Feel Testing) */}
      <div className="mb-3 pb-2.5 border-b border-slate-800/90 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
            One-Click Feel Presets
          </span>
          <button
            type="button"
            onClick={handleSaveCustom}
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
              savedFlash
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-400/45'
            }`}
            title="Persist current live slider values as your Custom Preset in localStorage"
          >
            {savedFlash ? '✓ Saved Custom' : '💾 Save Custom Preset'}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {PHYSICS_PRESET_LIST.map((preset) => {
            const isActive = currentPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePresetClick(preset.id)}
                title={`${preset.label}: ${preset.tagline}`}
                className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer truncate ${
                  isActive
                    ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {preset.emoji} {preset.shortLabel}
              </button>
            );
          })}
        </div>
        {customAvailable && (
          <button
            type="button"
            onClick={() => handlePresetClick('custom')}
            className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
              currentPreset === 'custom'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                : 'bg-slate-900 hover:bg-slate-800 text-amber-300 border-amber-500/40'
            }`}
            title="Apply your saved Custom Preset from localStorage"
          >
            ⭐ Custom Saved Preset {currentPreset === 'custom' ? '(ACTIVE)' : '(Load)'}
          </button>
        )}
      </div>

      {/* Instant A/B Physics Slot Switcher + Copy A -> B + Copy A vs B Diff */}
      <div className="mb-3 pb-2.5 border-b border-slate-800/90 space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
            ⚡ A/B Physics Slots
          </span>
          {(() => {
            const diffCount = getSlotDiffEntries().length;
            return (
              <span
                className={`text-[9.5px] font-mono tabular-nums ${
                  diffCount > 0 ? 'text-amber-300 font-bold' : 'text-slate-500'
                }`}
              >
                {diffCount > 0 ? `${diffCount} diff${diffCount === 1 ? '' : 's'}` : 'Identical'}
              </span>
            );
          })()}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={(e) => handleSwitchSlot('A', e)}
            className={`px-2 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
              activeSlot === 'A'
                ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
            }`}
            title="Switch live PHYSICS_CONFIG immediately to Slot A (Baseline)"
          >
            Slot A {activeSlot === 'A' ? '●' : ''}
          </button>
          <button
            type="button"
            onClick={(e) => handleSwitchSlot('B', e)}
            className={`px-2 py-1.5 rounded-lg text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
              activeSlot === 'B'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
            }`}
            title="Switch live PHYSICS_CONFIG immediately to Slot B (Variant)"
          >
            Slot B {activeSlot === 'B' ? '●' : ''}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={(e) => handleCopySlotAToB(e)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
              copyAtoBFlash
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-600/80'
            }`}
            title="Clone Slot A's current PHYSICS_CONFIG into Slot B as a clean starting point"
          >
            {copyAtoBFlash ? '✓ Copied A → B' : 'Copy A → B'}
          </button>
          <button
            type="button"
            onClick={(e) => void handleCopyABDiff(e)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
              copiedMode === 'ab_diff'
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/45'
            }`}
            title="Copy only the keys modified between Slot A and Slot B as clean human-readable tuning notes"
          >
            {copiedMode === 'ab_diff'
              ? abDiffCountFlash > 0
                ? `✓ Diff (${abDiffCountFlash})`
                : '✓ No Diffs'
              : 'Copy A vs B Diff'}
          </button>
        </div>
        {isBallLabActive && onToggleComparePaths && getSlotDiffEntries().length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleComparePaths();
            }}
            className={`w-full px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
              comparePathsEnabled
                ? 'bg-violet-500/25 text-violet-200 border-violet-400/70 shadow-[0_0_10px_rgba(167,139,250,0.3)]'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Show the inactive physics slot's predicted Magnus curve and first-bounce reflection as a dashed ghost arc during Launch Phase & slingshot aiming"
          >
            {comparePathsEnabled
              ? `〰️ Compare Paths: ON (Ghost Slot ${activeSlot === 'A' ? 'B' : 'A'})`
              : '〰️ Compare Paths: OFF'}
          </button>
        )}
      </div>

      {/* Live Sliders bound directly to PHYSICS_CONFIG */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
          PHYSICS_CONFIG · Slot {activeSlot}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            handleResetDefaults();
          }}
          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
            resetFlash
              ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
              : 'bg-slate-800 hover:bg-slate-700 text-cyan-200 border-slate-600/80'
          }`}
          title="Snap active slot's PHYSICS_CONFIG sliders immediately back to baseline defaults"
        >
          {resetFlash ? '✓ Defaults Restored' : '↺ Reset to Defaults'}
        </button>
      </div>
      <div className="space-y-2.5">
        {TUNING_SLIDERS.map((s) => {
          const val = PHYSICS_CONFIG[s.key];
          const aVal = activeSlot === 'A' ? val : slotAConfigRef.current[s.key];
          const bVal = activeSlot === 'B' ? val : slotBConfigRef.current[s.key];
          const differsAB = Math.abs(aVal - bVal) > 1e-7;
          return (
            <div key={s.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <span>{s.label}</span>
                  {differsAB && (
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.95)]"
                      title={`Differs between slots — Slot A: ${s.format(aVal)} · Slot B: ${s.format(bVal)}`}
                    />
                  )}
                </span>
                <span className="font-mono font-bold text-cyan-300 tabular-nums">
                  {s.format(val)}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={val}
                onChange={(e) => handleSliderChange(s.key, parseFloat(e.target.value))}
                onPointerUp={(e) => e.currentTarget.blur()}
                onMouseUp={(e) => e.currentTarget.blur()}
                className="esports-range"
              />
            </div>
          );
        })}
      </div>

      {/* Action Buttons: Config JSON + Compact Tuning Snapshot Export */}
      <div className="mt-3.5 pt-3 border-t border-slate-800 space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleCopyJson}
            className={`px-2 py-2 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
              copiedMode === 'config'
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/50'
            }`}
            title="Copy raw PHYSICS_CONFIG JSON to clipboard"
          >
            {copiedMode === 'config' ? '✓ Copied JSON' : '📋 Copy Config'}
          </button>
          <button
            type="button"
            onClick={handleCopyTuningSnapshot}
            className={`px-2 py-2 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
              copiedMode === 'snapshot'
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                : 'bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border-indigo-400/55'
            }`}
            title="Copy compact Tuning Snapshot (PHYSICS_CONFIG + latest 50-round Auto-Balance Simulator summary)"
          >
            {copiedMode === 'snapshot' ? '✓ Snapshot Copied' : '📦 Tuning Snapshot'}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleExportCleanPhysicsConfig()}
          className={`w-full px-2.5 py-2 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
            copiedMode === 'ts_export'
              ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400/70'
              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
          }`}
          title="Runs zero-NaN / non-negative & 70-ball roster completeness validation, then copies a clean paste-ready TypeScript PHYSICS_CONFIG + ARCHETYPE_PHYSICS_PROFILES block"
        >
          {copiedMode === 'ts_export' ? '✓ Exported Clean PHYSICS_CONFIG' : '🚀 Export PHYSICS_CONFIG (TS)'}
        </button>
        {exportStatusMsg && (
          <div
            className={`px-2 py-1 rounded-lg border text-[9px] font-mono leading-snug ${
              exportStatusMsg.ok
                ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                : 'bg-rose-950/70 border-rose-400/60 text-rose-200'
            }`}
          >
            {exportStatusMsg.text}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 px-1 text-[9.5px] font-mono text-slate-400">
          {balanceSimResult ? (
            <span className="truncate text-indigo-300">
              ✓ {balanceSimResult.totalRounds}-rd sim ready: {balanceSimResult.p1WinRate.toFixed(0)}% / {balanceSimResult.p2WinRate.toFixed(0)}%
            </span>
          ) : (
            <span className="truncate text-slate-500">
              Run 50-rd sim to bundle win-rate telemetry
            </span>
          )}
          <button
            type="button"
            onClick={handleResetDefaults}
            className="text-slate-300 hover:text-white underline decoration-slate-600 cursor-pointer shrink-0"
          >
            ↺ Reset
          </button>
        </div>
      </div>

      {/* Quick Ball Lab Sandbox & Automated 10s Stress Test Controls */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-800 space-y-1.5">
        <button
          type="button"
          onClick={onToggleBallLab}
          className={`w-full px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition cursor-pointer ${
            isBallLabActive
              ? 'bg-amber-500/25 hover:bg-amber-500/35 text-amber-200 border-amber-400/60'
              : 'bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border-indigo-400/50'
          }`}
        >
          {isBallLabActive ? '🧪 Exit Ball Lab Sandbox' : '🧪 Launch Ball Lab Sandbox'}
        </button>
        {isBallLabActive && (
          <>
            <button
              type="button"
              onClick={onResetLab}
              className="w-full px-2 py-1.5 rounded-lg text-[10px] font-bold uppercase bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
            >
              🔄 Respawn Arena [R]
            </button>

            {/* Responsive QA: Viewport Form-Factor Previewer */}
            {onChangeViewportPreviewMode && (
              <div className="rounded-xl bg-slate-900/90 border border-sky-500/35 p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                    📱 Viewport Preview
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 uppercase">
                    {viewportPreviewMode.replace('_', ' ')}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['auto', 'Auto'],
                      ['mobile_portrait', 'Mobile Port.'],
                      ['mobile_landscape', 'Mobile Land.'],
                      ['desktop_16_9', '16:9 Desktop'],
                    ] as Array<[ViewportPreviewMode, string]>
                  ).map(([modeId, label]) => (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => onChangeViewportPreviewMode(modeId)}
                      className={`px-1.5 py-1 rounded-lg text-[9.5px] font-bold border transition cursor-pointer ${
                        viewportPreviewMode === modeId
                          ? 'bg-sky-400 text-slate-950 border-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.4)]'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Interactive Arena Layout Editor (Drag-to-Place Obstacles + Mirror Symmetry + JSON Export) */}
            {onToggleLayoutEdit && (
              <div className="rounded-xl bg-slate-900/90 border border-emerald-500/35 p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                    📐 Interactive Layout Editor
                  </span>
                  <span className="text-[9px] font-mono text-slate-400">
                    {isLayoutEditMode ? 'DRAG ON CANVAS' : 'PAUSES SIM'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleLayoutEdit}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                      isLayoutEditMode
                        ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.4)]'
                        : 'bg-slate-800 hover:bg-slate-700 text-emerald-200 border-emerald-500/40'
                    }`}
                    title="Pause round and drag Pinball Bumpers & Speed Pads directly on the arena canvas"
                  >
                    {isLayoutEditMode ? '✓ Editing Layout' : '✏️ Edit Layout'}
                  </button>
                  {onToggleMirrorSymmetry && (
                    <button
                      type="button"
                      onClick={onToggleMirrorSymmetry}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                        mirrorSymmetryEnabled
                          ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/65'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                      title="Mirror dragged obstacles across arena center automatically"
                    >
                      {mirrorSymmetryEnabled ? '🪞 Mirror: ON' : '🪞 Mirror: OFF'}
                    </button>
                  )}
                </div>
                {onGetLayoutPresetJson && (
                  <button
                    type="button"
                    onClick={handleCopyLayoutPresetJson}
                    className={`w-full px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                      copiedMode === 'layout'
                        ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400'
                        : 'bg-slate-800 hover:bg-slate-700 text-cyan-200 border-cyan-500/40'
                    }`}
                    title="Copy normalized (0.0–1.0) bumper, speed pad, and spawn coordinates as JSON"
                  >
                    {copiedMode === 'layout' ? '✓ Layout Preset JSON Copied' : '📋 Copy Layout Preset JSON'}
                  </button>
                )}
              </div>
            )}

            {/* 1-Click Deterministic Quick Scenarios */}
            <div className="rounded-xl bg-slate-900/85 border border-amber-500/35 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  🎯 Quick Scenarios (1-Click)
                </span>
                <span className="text-[9px] font-mono text-slate-400">Deterministic</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={onTriggerDeadlockTest}
                  className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 border border-orange-400/50 transition cursor-pointer truncate"
                  title="Guaranteed Deadlock Clash in the center"
                >
                  ⚡ Head-On Clash
                </button>
                <button
                  type="button"
                  onClick={onTriggerMagnusCurveTest}
                  className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/50 transition cursor-pointer truncate"
                  title="High Magnus arc bending around a Pinball Bumper"
                >
                  🎯 Max-Spin Curve
                </button>
                {onTriggerPinballChainTest && (
                  <button
                    type="button"
                    onClick={onTriggerPinballChainTest}
                    className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-200 border border-yellow-400/50 transition cursor-pointer truncate"
                    title="Angled into a multi-bumper ricochet lane"
                  >
                    🟡 Pinball Chain
                  </button>
                )}
                {onTriggerLowHpComebackTest && (
                  <button
                    type="button"
                    onClick={onTriggerLowHpComebackTest}
                    className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/50 transition cursor-pointer truncate"
                    title="Both balls at 20% HP inside a tight Sudden Death perimeter"
                  >
                    🔥 Sudden Death Clutch
                  </button>
                )}
                {onTriggerCornerWhipTest && (
                  <button
                    type="button"
                    onClick={onTriggerCornerWhipTest}
                    className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 transition cursor-pointer truncate"
                    title="Rounded corner whip & drift sparks"
                  >
                    🌀 Corner Whip
                  </button>
                )}
                {onTriggerSpeedPadTest && (
                  <button
                    type="button"
                    onClick={onTriggerSpeedPadTest}
                    className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 transition cursor-pointer truncate"
                    title="Stage a high-speed Speed Pad overdrive trajectory"
                  >
                    🚀 Speed Pad Dash
                  </button>
                )}
              </div>
              {onToggleRosterShowcase && (
                <div className="pt-1 border-t border-slate-800/90 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleRosterShowcase}
                    className={`flex-1 px-2 py-1.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
                      rosterShowcaseActive
                        ? 'bg-fuchsia-500/30 text-fuchsia-100 border-fuchsia-400'
                        : 'bg-slate-800 hover:bg-slate-700 text-fuchsia-200 border-fuchsia-400/40'
                    }`}
                    title="Arrange every legacy and new ball simultaneously in a live visual QA showcase grid"
                  >
                    {rosterShowcaseActive ? '🎭 Roster Showcase: ON' : '🎭 Roster Showcase'}
                  </button>
                  {rosterShowcaseActive && onCycleRosterShowcaseMode && (
                    <button
                      type="button"
                      onClick={onCycleRosterShowcaseMode}
                      className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold bg-sky-500/25 hover:bg-sky-500/35 text-sky-100 border border-sky-400/60 transition cursor-pointer whitespace-nowrap"
                      title="Cycle QA state: Idle Spin → Launch Burst → Power Trigger → Low-HP Fractures → Colorblind Mode"
                    >
                      ↻ {ROSTER_SHOWCASE_LABELS[rosterShowcaseMode]}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Ball Lab Ghost Path & Single-Tick Frame Stepper Controls */}
            <div className="rounded-xl bg-slate-900/85 border border-cyan-500/30 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  🧭 Trajectory &amp; Frame Stepper
                </span>
                <span className="text-[9.5px] font-mono text-slate-400 tabular-nums">
                  Tick #{labTickCount}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {onToggleGhostPath && (
                  <button
                    type="button"
                    onClick={onToggleGhostPath}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                      ghostPathEnabled
                        ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                    title="Draw persistent speed-coded trajectory polyline of the last shot [Key G]"
                  >
                    {ghostPathEnabled ? '〰️ Ghost Path: ON' : '〰️ Ghost Path: OFF'}
                  </button>
                )}
                {onClearGhostPath && (
                  <button
                    type="button"
                    onClick={onClearGhostPath}
                    className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                    title="Clear recorded Ghost Path trajectory polyline"
                  >
                    🧹 Clear Path
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {onToggleLabPause && (
                  <button
                    type="button"
                    onClick={onToggleLabPause}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold uppercase border transition cursor-pointer ${
                      isLabPaused
                        ? 'bg-amber-500/30 text-amber-200 border-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.3)]'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                    title="Freeze or resume 120Hz physics simulation in Ball Lab [Key P]"
                  >
                    {isLabPaused ? '▶ Resume [P]' : '⏸ Pause Sim [P]'}
                  </button>
                )}
                {onStepLabTick && (
                  <button
                    type="button"
                    onClick={onStepLabTick}
                    className="px-2 py-1.5 rounded-lg text-[10px] font-bold uppercase bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/60 transition cursor-pointer"
                    title="Advance physics by exactly 1 fixed 120Hz tick (8.33ms) [Key .]"
                  >
                    ⏭ Step +1 Tick [.]
                  </button>
                )}
              </div>

              {/* Live Collision-Vector Inspector (Physics X-Ray) */}
              {onToggleVectorInspector && (
                <div className="pt-1.5 mt-1 border-t border-slate-800/90 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleVectorInspector}
                      className={`flex-1 px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                        vectorInspectorEnabled
                          ? 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/70 shadow-[0_0_10px_rgba(232,121,249,0.28)]'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                      title="Render live Velocity (cyan), Magnus Force (magenta), and Collision Normal/Reflection (amber/green) vectors on canvas"
                    >
                      {vectorInspectorEnabled ? '📐 Vector Inspector: ON' : '📐 Vector Inspector: OFF'}
                    </button>
                  </div>
                  {onTogglePauseOnNextHit && (
                    <div className={`esports-frame-sm p-[1px] ${pauseOnNextHitEnabled ? 'bg-amber-400/60' : 'bg-slate-800'}`}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={pauseOnNextHitEnabled}
                        onClick={onTogglePauseOnNextHit}
                        className="esports-cut-sm w-full min-h-[38px] flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-950/90 hover:bg-slate-900 text-left cursor-pointer select-none transition-colors"
                      >
                        <span className="flex items-center gap-1.5 text-[10px] font-bold text-amber-200">
                          <span>Pause on Next Hit</span>
                          <span className="text-[8.5px] font-mono text-slate-400">(350ms HOLD)</span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[9px] font-mono font-black uppercase tracking-widest ${
                              pauseOnNextHitEnabled ? 'text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            {pauseOnNextHitEnabled ? 'ON · ARMED' : 'OFF'}
                          </span>
                          <div
                            className={`esports-cut-sm w-8 h-4 p-0.5 transition-colors flex items-center ${
                              pauseOnNextHitEnabled
                                ? 'bg-amber-400/30 border border-amber-400/70 justify-end'
                                : 'bg-slate-900 border border-slate-700 justify-start'
                            }`}
                          >
                            <div
                              className={`esports-cut-sm w-3 h-2.5 transition-colors ${
                                pauseOnNextHitEnabled
                                  ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                                  : 'bg-slate-500'
                              }`}
                            />
                          </div>
                        </div>
                      </button>
                    </div>
                  )}
                  {vectorInspectorEnabled && (
                    <div className="flex flex-wrap items-center gap-2 px-1 text-[8.5px] font-mono text-slate-300">
                      <span className="text-cyan-300">● Vel</span>
                      <span className="text-fuchsia-300">● Magnus</span>
                      <span className="text-amber-300">● Normal</span>
                      <span className="text-emerald-300">● Reflect</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Ball Lab Live Collision Inspector (Compact 3-Line Readout) */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  💥 Last Collisions
                </span>
                {onClearCollisionLog && collisionLog.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearCollisionLog}
                    className="text-[9.5px] font-mono font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
                    title="Clear collision inspector log"
                  >
                    Clear
                  </button>
                )}
              </div>
              {collisionLog.length === 0 ? (
                <div className="text-[9.5px] font-mono text-slate-500 py-1 text-center">
                  Slingshot balls to inspect Type · Speed · Dmg · ΔSpin
                </div>
              ) : (
                <div className="space-y-1">
                  {collisionLog.slice(0, 3).map((entry) => {
                    const badgeClass =
                      entry.type === 'Deadlock'
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                        : entry.type === 'Bank'
                          ? 'bg-yellow-500/25 text-yellow-200 border-yellow-400/60'
                          : entry.type === 'Glancing'
                            ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                            : 'bg-rose-500/25 text-rose-200 border-rose-400/60';
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-md bg-slate-950/75 border border-slate-800/90 text-[9.5px] font-mono tabular-nums"
                      >
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${badgeClass}`}>
                          {entry.type}
                        </span>
                        <span className="text-sky-300" title="Closing Speed (px/tick)">
                          {entry.closingSpeed.toFixed(1)}v
                        </span>
                        <span className="text-rose-300" title="Computed Collision Damage (HP)">
                          {entry.damage.toFixed(1)}hp
                        </span>
                        <span className="text-emerald-300" title="Total Angular Spin Transferred (rad/s)">
                          Δ{entry.spinTransferred.toFixed(1)}ω
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Full-Roster Matchup Matrix (70 Balls + 4x4 Featured) & Outlier Spotter */}
            {onRunRosterMatrix && (
              <div className="rounded-xl bg-slate-900/90 border border-violet-500/40 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-violet-300">
                    📊 Full-Roster Matrix &amp; Outliers
                  </span>
                  {rosterMatrixResult && (
                    <span className="text-[9px] font-mono text-slate-400 tabular-nums">
                      {rosterMatrixResult.totalRoundsSimulated} rds · {rosterMatrixResult.elapsedWallMs}ms
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={rosterMatrixRunning}
                    onClick={() => onRunRosterMatrix('full')}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                      rosterMatrixRunning
                        ? 'bg-violet-500/30 text-violet-100 border-violet-400 animate-pulse cursor-wait'
                        : 'bg-violet-600/25 hover:bg-violet-500/35 text-violet-200 border-violet-400/60'
                    }`}
                    title="Simulate all 70 balls (66 legacy + 4 featured) across a stratified 10-archetype gauntlet and flag balance outliers"
                  >
                    {rosterMatrixRunning ? '⏳ Simulating...' : '⚡ Full 70-Ball'}
                  </button>
                  <button
                    type="button"
                    disabled={rosterMatrixRunning}
                    onClick={() => onRunRosterMatrix('featured')}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                      rosterMatrixRunning
                        ? 'bg-slate-800 text-slate-500 border-slate-700 cursor-wait'
                        : 'bg-cyan-600/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/50'
                    }`}
                    title="Run symmetric pairwise 4x4 grid across Cyber-Striker, Molten Brawler, Void Phantom, and Tesla Spark"
                  >
                    4×4 Featured
                  </button>
                </div>

                {rosterMatrixRunning && rosterMatrixProgress && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[9px] font-mono text-violet-200 tabular-nums">
                      <span className="truncate max-w-[165px]">
                        Testing: {rosterMatrixProgress.currentBallLabel}
                      </span>
                      <span>
                        {rosterMatrixProgress.completedRounds}/{rosterMatrixProgress.totalRounds}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-violet-400 transition-all duration-100"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (rosterMatrixProgress.completedRounds /
                                Math.max(1, rosterMatrixProgress.totalRounds)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {rosterMatrixResult && !rosterMatrixRunning && (
                  <div className="space-y-2">
                    {/* Optional 4x4 Pairwise Grid */}
                    {rosterMatrixResult.featuredGrid && rosterMatrixResult.rosterIds.length === 4 && (
                      <div className="rounded-lg bg-slate-950/85 border border-slate-800 p-1.5">
                        <div className="grid grid-cols-5 gap-1 text-[8.5px] font-mono text-center tabular-nums">
                          <div className="text-slate-500 font-bold text-left px-1">vs</div>
                          {rosterMatrixResult.rows.map((r) => (
                            <div key={`h-${r.id}`} className="text-slate-300 font-bold truncate" title={r.label}>
                              {r.label.slice(0, 5)}
                            </div>
                          ))}
                          {rosterMatrixResult.rows.map((row, ri) => (
                            <React.Fragment key={`r-${row.id}`}>
                              <button
                                type="button"
                                onClick={() => onSelectBallMatchup?.(row.id)}
                                className="text-left text-slate-200 font-bold truncate px-1 hover:text-cyan-300 cursor-pointer"
                                title={`Load ${row.label} as P1`}
                              >
                                {row.label.slice(0, 6)}
                              </button>
                              {rosterMatrixResult.featuredGrid![ri].map((pct, ci) => {
                                if (ri === ci) {
                                  return (
                                    <div key={`c-${ri}-${ci}`} className="rounded bg-slate-900 text-slate-600 py-0.5">
                                      —
                                    </div>
                                  );
                                }
                                const tone =
                                  pct > 55
                                    ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                                    : pct < 45
                                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                                      : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35';
                                return (
                                  <button
                                    key={`c-${ri}-${ci}`}
                                    type="button"
                                    onClick={() =>
                                      onSelectBallMatchup?.(
                                        rosterMatrixResult.rosterIds[ri],
                                        rosterMatrixResult.rosterIds[ci]
                                      )
                                    }
                                    className={`rounded py-0.5 font-bold cursor-pointer hover:brightness-125 ${tone}`}
                                    title={`Load ${row.label} vs ${rosterMatrixResult.rows[ci].label} (${pct.toFixed(0)}%)`}
                                  >
                                    {Math.round(pct)}%
                                  </button>
                                );
                              })}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Filter & Scrollable Roster Table */}
                    {rosterMatrixResult.rows.length > 0 && (() => {
                      const sortedRows = [...rosterMatrixResult.rows].sort(
                        (a, b) => b.winRatePct - a.winRatePct
                      );
                      const displayedRows =
                        matrixFilter === 'outliers'
                          ? sortedRows.filter((r) => !r.inTargetBand)
                          : sortedRows;
                      const outlierCount = sortedRows.filter((r) => !r.inTargetBand).length;
                      return (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[9px] font-mono">
                            <span className="text-slate-400">
                              Band 45–55%:{' '}
                              <span className="text-emerald-300 font-bold">
                                {rosterMatrixResult.outliers.inBandCount}/{rosterMatrixResult.outliers.totalBalls}
                              </span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setMatrixFilter('all')}
                                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                                  matrixFilter === 'all'
                                    ? 'bg-violet-500/30 border-violet-400 text-violet-100 font-bold'
                                    : 'bg-slate-900 border-slate-700 text-slate-400'
                                }`}
                              >
                                All ({sortedRows.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setMatrixFilter('outliers')}
                                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                                  matrixFilter === 'outliers'
                                    ? 'bg-amber-500/30 border-amber-400 text-amber-100 font-bold'
                                    : 'bg-slate-900 border-slate-700 text-slate-400'
                                }`}
                              >
                                Outliers ({outlierCount})
                              </button>
                            </div>
                          </div>
                          <div className="max-h-40 overflow-y-auto rounded-lg bg-slate-950/80 border border-slate-800 divide-y divide-slate-800/70">
                            {displayedRows.length === 0 ? (
                              <div className="py-2 text-center text-[9.5px] font-mono text-emerald-300">
                                ✓ All {sortedRows.length} balls inside 45%–55% target band!
                              </div>
                            ) : (
                              displayedRows.map((row) => {
                                const wrTone =
                                  row.winRatePct > 55
                                    ? 'text-rose-300'
                                    : row.winRatePct < 45
                                      ? 'text-amber-300'
                                      : 'text-emerald-300';
                                return (
                                  <button
                                    key={row.id}
                                    type="button"
                                    onClick={() => onSelectBallMatchup?.(row.id)}
                                    className="w-full px-1.5 py-1 flex items-center justify-between gap-1 text-[9px] font-mono hover:bg-slate-800/80 transition cursor-pointer text-left tabular-nums"
                                    title={`Click to spawn ${row.label} in Ball Lab · ${row.playstyleTag} · ${row.wins}W-${row.losses}L-${row.draws}D`}
                                  >
                                    <span className="truncate font-bold text-slate-200 max-w-[92px]">
                                      {row.label}
                                    </span>
                                    <span className="text-[8px] px-1 py-0.2 rounded bg-slate-800 text-slate-400 shrink-0">
                                      {row.playstyleTag.slice(0, 4)}
                                    </span>
                                    <span className={`font-black w-8 text-right shrink-0 ${wrTone}`}>
                                      {Math.round(row.winRatePct)}%
                                    </span>
                                    <span className="text-sky-300 w-9 text-right shrink-0" title="Avg Damage per Hit">
                                      {row.avgDmgPerHit.toFixed(1)}d
                                    </span>
                                    <span className="text-violet-300 w-7 text-right shrink-0" title="Avg Ability Triggers / Round">
                                      {row.avgAbilityTriggersPerRound.toFixed(1)}a
                                    </span>
                                    <span className="text-slate-400 w-8 text-right shrink-0" title="Avg Peak Speed">
                                      {row.avgPeakSpeed.toFixed(0)}v
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Compact Outlier Spotter Summary Strip */}
                    {(() => {
                      const out = rosterMatrixResult.outliers;
                      const renderOutlierCard = (
                        roleLabel: string,
                        row: typeof out.strongest,
                        isFlagged: boolean,
                        hint: string,
                        isStrong: boolean
                      ) => {
                        const cardClass = isFlagged
                          ? isStrong
                            ? 'bg-rose-950/55 border-rose-400/55'
                            : 'bg-amber-950/55 border-amber-400/55'
                          : 'bg-emerald-950/45 border-emerald-500/40';
                        const badgeClass = isFlagged
                          ? isStrong
                            ? 'text-rose-300'
                            : 'text-amber-300'
                          : 'text-emerald-300';
                        return (
                          <button
                            type="button"
                            onClick={() => onSelectBallMatchup?.(row.id)}
                            className={`w-full text-left rounded-lg border px-2 py-1.5 space-y-0.5 hover:brightness-110 transition cursor-pointer ${cardClass}`}
                            title={`Load ${row.label} into Ball Lab`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono tabular-nums">
                              <span className={`font-black uppercase ${badgeClass}`}>
                                {roleLabel}: {row.label}
                              </span>
                              <span className={`font-black ${badgeClass}`}>
                                {row.winRatePct.toFixed(0)}% {isFlagged ? '⚠' : '✓'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[8.5px] font-mono text-slate-300 tabular-nums">
                              <span>Dmg/Hit: {row.avgDmgPerHit.toFixed(1)}</span>
                              <span>Abil/Rd: {row.avgAbilityTriggersPerRound.toFixed(1)}</span>
                              <span>Peak: {row.avgPeakSpeed.toFixed(1)}v</span>
                            </div>
                            <div className="text-[8.5px] text-slate-300/90 leading-snug">
                              {isFlagged ? `Hint: ${hint}` : 'Within 45%–55% healthy balance band.'}
                            </div>
                          </button>
                        );
                      };
                      return (
                        <div className="space-y-1 pt-0.5">
                          <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">
                            Outlier Spotter Summary
                          </div>
                          {renderOutlierCard(
                            'Strongest',
                            out.strongest,
                            out.strongestIsOutlier,
                            out.strongestHint,
                            true
                          )}
                          {renderOutlierCard(
                            'Weakest',
                            out.weakest,
                            out.weakestIsOutlier,
                            out.weakestHint,
                            false
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* Full-Roster Edge-Case Fuzz Runner (All 70 Balls) */}
            {onRunFullRosterFuzz && (
              <div className="rounded-xl bg-slate-900/90 border border-amber-500/35 p-2 space-y-1.5">
                <button
                  type="button"
                  disabled={fullRosterFuzzRunning}
                  onClick={onRunFullRosterFuzz}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition cursor-pointer ${
                    fullRosterFuzzRunning
                      ? 'bg-amber-500/30 text-amber-100 border-amber-400 animate-pulse cursor-wait'
                      : 'bg-amber-600/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/55'
                  }`}
                  title="Runs deterministic high-chaos 120Hz fuzzing across all 70 balls (extreme speed, max Magnus spin, corner whips, bumpers, pads, Sudden Death)"
                >
                  {fullRosterFuzzRunning
                    ? `🧪 Fuzzing 70 Balls (${fullRosterFuzzProgress?.completedPairs ?? 0}/${fullRosterFuzzProgress?.totalPairs ?? 35})...`
                    : '🧪 Edge-Case Fuzz All 70 Balls'}
                </button>
                {fullRosterFuzzRunning && fullRosterFuzzProgress && (
                  <div className="text-[9px] font-mono text-amber-200/90 truncate">
                    Pair: {fullRosterFuzzProgress.currentPairLabel}
                  </div>
                )}
                {fullRosterFuzzResult && !fullRosterFuzzRunning && (
                  <div
                    className={`rounded-lg p-2 border text-[9.5px] font-mono space-y-1 tabular-nums ${
                      fullRosterFuzzResult.passed
                        ? 'bg-emerald-950/55 border-emerald-400/55 text-emerald-200'
                        : 'bg-rose-950/60 border-rose-400/60 text-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        {fullRosterFuzzResult.passed
                          ? `✓ PASS (${fullRosterFuzzResult.ballsTested}/70 Balls)`
                          : '⚠ FUZZ ANOMALY'}
                      </span>
                      <span>{fullRosterFuzzResult.wallMs}ms</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px] text-slate-300">
                      <span>NaN/Inf: {fullRosterFuzzResult.nanCount}</span>
                      <span>OOB: {fullRosterFuzzResult.oobCount}</span>
                      <span>Impacts: {fullRosterFuzzResult.totalImpacts}</span>
                      <span>MaxV: {fullRosterFuzzResult.maxSpeedObserved.toFixed(1)}</span>
                      <span>Stuck Fixes: {fullRosterFuzzResult.stuckFixes}</span>
                      <span>Ticks: {fullRosterFuzzResult.totalTicks}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 10-Second Peak-Chaos FPS & Pool Benchmark (Final Release Sign-Off) */}
            {onRunChaosBenchmark && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={onRunChaosBenchmark}
                  disabled={chaosBenchmarkReport?.status === 'running'}
                  className={`w-full px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition cursor-pointer ${
                    chaosBenchmarkReport?.status === 'running'
                      ? 'bg-fuchsia-500/30 text-fuchsia-100 border-fuchsia-400 animate-pulse cursor-wait'
                      : 'bg-fuchsia-600/25 hover:bg-fuchsia-500/35 text-fuchsia-200 border-fuchsia-400/60'
                  }`}
                  title="Runs a deterministic 10-second high-velocity showcase packed with Deadlock Clashes, Speed Pad overdrives, floor-grid shockwaves, and wall flexes to verify frame-budget readiness"
                >
                  {chaosBenchmarkReport?.status === 'running'
                    ? `⚡ Chaos Benchmark (${chaosBenchmarkReport.elapsedSec.toFixed(1)}s / ${chaosBenchmarkReport.durationSec}s)`
                    : '⚡ Run 10s Chaos Benchmark'}
                </button>
                {chaosBenchmarkReport && chaosBenchmarkReport.status !== 'idle' && (
                  <div
                    className={`rounded-xl p-2.5 border text-[10px] font-mono space-y-1.5 tabular-nums ${
                      chaosBenchmarkReport.status === 'running'
                        ? 'bg-slate-900/90 border-fuchsia-500/50 text-slate-200'
                        : chaosBenchmarkReport.verdict === 'RELEASE READY'
                          ? 'bg-emerald-950/60 border-emerald-400/65 text-emerald-100'
                          : 'bg-amber-950/60 border-amber-400/65 text-amber-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black uppercase tracking-wider text-[10px]">
                        {chaosBenchmarkReport.status === 'running'
                          ? '⚡ BENCHMARKING...'
                          : '10S CHAOS SIGN-OFF'}
                      </span>
                      {chaosBenchmarkReport.status === 'complete' ? (
                        <span
                          className={`px-1.5 py-0.5 rounded font-black text-[9px] tracking-wider border ${
                            chaosBenchmarkReport.verdict === 'RELEASE READY'
                              ? 'bg-emerald-400/20 text-emerald-200 border-emerald-300/70'
                              : 'bg-amber-400/20 text-amber-200 border-amber-300/70'
                          }`}
                        >
                          {chaosBenchmarkReport.verdict}
                        </span>
                      ) : (
                        <span>
                          {chaosBenchmarkReport.elapsedSec.toFixed(1)}s / {chaosBenchmarkReport.durationSec}s
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10 text-[9.5px]">
                      <div className="rounded bg-slate-950/65 px-1.5 py-1 text-center">
                        <div className="text-[8px] text-slate-400 uppercase">Avg FPS</div>
                        <div className="font-black text-white text-[11px]">
                          {chaosBenchmarkReport.avgFps.toFixed(1)}
                        </div>
                      </div>
                      <div className="rounded bg-slate-950/65 px-1.5 py-1 text-center">
                        <div className="text-[8px] text-slate-400 uppercase">1% Low ms</div>
                        <div className="font-black text-cyan-200 text-[11px]">
                          {chaosBenchmarkReport.low1PctFrameMs.toFixed(1)}ms
                        </div>
                      </div>
                      <div className="rounded bg-slate-950/65 px-1.5 py-1 text-center">
                        <div className="text-[8px] text-slate-400 uppercase">Peak Pool</div>
                        <div className="font-black text-amber-200 text-[11px]">
                          {chaosBenchmarkReport.peakPoolUsagePct.toFixed(0)}%
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[8.5px] text-slate-300">
                      <span>Clashes: {chaosBenchmarkReport.clashesTriggered}</span>
                      <span>Wall Flexes: {chaosBenchmarkReport.wallFlexesTriggered}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick 1-Click Staging Scenario Triggers (Inside Panel) */}
            {(onTriggerSpeedPadTest || onTriggerLowHpComebackTest) && (
              <div className="grid grid-cols-2 gap-1.5">
                {onTriggerSpeedPadTest && (
                  <button
                    type="button"
                    onClick={onTriggerSpeedPadTest}
                    className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 transition cursor-pointer"
                    title="Stage a high-speed Speed Pad overdrive trajectory"
                  >
                    🚀 Speed Pad Dash
                  </button>
                )}
                {onTriggerLowHpComebackTest && (
                  <button
                    type="button"
                    onClick={onTriggerLowHpComebackTest}
                    className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/50 transition cursor-pointer"
                    title="Stage a Low-HP Comeback Crunch scenario (P1 at 20% HP vs P2)"
                  >
                    🔥 Low-HP Clutch
                  </button>
                )}
              </div>
            )}

            {onRunStressTest && (
              <button
                type="button"
                onClick={onRunStressTest}
                className={`w-full px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition cursor-pointer ${
                  stressTestReport?.status === 'running'
                    ? 'bg-rose-500/30 text-rose-100 border-rose-400 animate-pulse'
                    : 'bg-rose-600/25 hover:bg-rose-500/35 text-rose-200 border-rose-400/60'
                }`}
              >
                {stressTestReport?.status === 'running'
                  ? `🔥 Stress Testing (${stressTestReport.elapsedSec.toFixed(1)}s / ${stressTestReport.durationSec}s)`
                  : '🔥 Run 10s Physics Stress Test'}
              </button>
            )}
            {stressTestReport && stressTestReport.status !== 'idle' && (
              <div
                className={`rounded-xl p-2.5 border text-[10px] font-mono space-y-1 ${
                  stressTestReport.status === 'running'
                    ? 'bg-slate-900/90 border-rose-500/50 text-slate-200'
                    : hasAnomalies
                      ? 'bg-amber-950/50 border-amber-400/60 text-amber-200'
                      : 'bg-emerald-950/50 border-emerald-400/60 text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {stressTestReport.status === 'running'
                      ? '⚡ RUNNING'
                      : hasAnomalies
                        ? '⚠ ANOMALIES LOGGED'
                        : '✓ STRESS TEST PASSED'}
                  </span>
                  <span>
                    {stressTestReport.elapsedSec.toFixed(1)}s / {stressTestReport.durationSec}s
                  </span>
                </div>
                <div className="text-[9px] text-slate-300 truncate">{stressTestReport.phaseLabel}</div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 border-t border-white/10 text-[9.5px]">
                  <span>NaN/Inf: {stressTestReport.nanCount}</span>
                  <span>OOB: {stressTestReport.oobCount}</span>
                  <span>Stuck fixes: {stressTestReport.stuckCount}</span>
                  <span>Min FPS: {stressTestReport.minFps}</span>
                  <span>FPS&lt;55: {stressTestReport.fpsDropsBelow55}</span>
                  <span>Hits: {stressTestReport.collisionsTested}</span>
                </div>
              </div>
            )}

            {/* Rapid Reset (5x) Leak & Audio Teardown Verifier */}
            {onRunRapidResetTest && (
              <button
                type="button"
                onClick={onRunRapidResetTest}
                disabled={resetLeakReport?.status === 'running'}
                className={`w-full px-3 py-2 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer ${
                  resetLeakReport?.status === 'running'
                    ? 'bg-cyan-500/30 text-cyan-100 border-cyan-400 animate-pulse cursor-wait'
                    : 'bg-teal-600/25 hover:bg-teal-500/35 text-teal-200 border-teal-400/55'
                }`}
                title="Cycles 5 rapid resets with active hits, Sudden Death, and audio cues, then verifies pools, timers, and Web Audio nodes return cleanly to baseline"
              >
                {resetLeakReport?.status === 'running'
                  ? `🧪 Rapid Reset Audit (${resetLeakReport.cyclesCompleted} / ${resetLeakReport.totalCycles})...`
                  : '🧪 Test Rapid Resets (5x)'}
              </button>
            )}
            {resetLeakReport && resetLeakReport.status !== 'idle' && (
              <div
                className={`rounded-xl p-2.5 border text-[10px] font-mono space-y-1 ${
                  resetLeakReport.status === 'running'
                    ? 'bg-slate-900/90 border-cyan-500/50 text-slate-200'
                    : resetLeakReport.status === 'leaks'
                      ? 'bg-rose-950/60 border-rose-400/60 text-rose-200'
                      : 'bg-emerald-950/55 border-emerald-400/60 text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {resetLeakReport.status === 'running'
                      ? '🔄 AUDITING RESETS'
                      : resetLeakReport.status === 'leaks'
                        ? '⚠ LEAK DETECTED'
                        : '✓ ZERO LEAKS VERIFIED'}
                  </span>
                  <span>
                    {resetLeakReport.cyclesCompleted}/{resetLeakReport.totalCycles}×
                  </span>
                </div>
                <div className="text-[9px] text-slate-300 truncate">{resetLeakReport.summary}</div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 border-t border-white/10 text-[9.5px] tabular-nums">
                  <span>Pools: {resetLeakReport.activePoolItems}</span>
                  <span>Scars: {resetLeakReport.activeBattleScars}</span>
                  <span>Timers: {resetLeakReport.activeTimers}</span>
                  <span>Audio Nodes: {resetLeakReport.activeAudioNodes}</span>
                  <span className="col-span-2">
                    Master Filter: {Math.round(resetLeakReport.masterFilterHz)} Hz
                  </span>
                </div>
              </div>
            )}

            {/* Strict 120Hz Physics Determinism Verifier (2x Seeded 5s High-Chaos Runs) */}
            {onRunDeterminismCheck && (
              <button
                type="button"
                onClick={onRunDeterminismCheck}
                className="w-full px-3 py-2 rounded-xl text-[10.5px] font-black uppercase tracking-wider border transition cursor-pointer bg-indigo-600/25 hover:bg-indigo-500/35 text-indigo-200 border-indigo-400/55"
                title="Runs a fixed, seeded 5-second high-chaos scenario (curveballs, bumper hits, wall banks & clashes) twice back-to-back and verifies bit-identical x, y, vx, vy, spin & hp"
              >
                🔬 Verify Determinism (2× 5s)
              </button>
            )}
            {determinismReport && (
              <div
                className={`rounded-xl p-2.5 border text-[10px] font-mono space-y-1 ${
                  determinismReport.status === 'passed'
                    ? 'bg-emerald-950/60 border-emerald-400/65 text-emerald-200'
                    : 'bg-rose-950/65 border-rose-400/70 text-rose-200'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {determinismReport.status === 'passed'
                      ? '✓ PASS (100% Identical)'
                      : '⚠ DRIFT DETECTED'}
                  </span>
                  <span>{determinismReport.wallMs.toFixed(1)}ms</span>
                </div>
                <div className="text-[9px] text-slate-300 leading-snug">
                  {determinismReport.summary}
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 border-t border-white/10 text-[9.5px] tabular-nums">
                  <span>Max Δ: {determinismReport.maxDelta === 0 ? '0.000' : determinismReport.maxDelta.toExponential(1)}</span>
                  <span>Ticks: {determinismReport.ticksPerRun}×2</span>
                  <span>P1 HP: {determinismReport.p1Final.hp.toFixed(1)}</span>
                  <span>P2 HP: {determinismReport.p2Final.hp.toFixed(1)}</span>
                </div>
              </div>
            )}
            {/* Reproducible Seed Loader */}
            {onLoadReproSeed && (
              <div className="rounded-xl bg-slate-900/80 border border-sky-500/35 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider">
                  <span className="text-sky-300 font-bold">🌱 Repro Seed Loader</span>
                  <button
                    type="button"
                    onClick={() => void copyTextToClipboard(String(liveStats.roundSeed >>> 0), 'seed')}
                    className="text-[9px] text-slate-400 hover:text-sky-300 cursor-pointer"
                  >
                    {copiedMode === 'seed' ? '✓ Copied' : `Copy #${liveStats.roundSeed >>> 0}`}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const raw = seedInput.trim();
                        const parsed = raw.startsWith('0x') || raw.startsWith('0X')
                          ? Number.parseInt(raw, 16)
                          : Number.parseInt(raw, 10);
                        if (Number.isFinite(parsed)) {
                          onLoadReproSeed(parsed >>> 0);
                        }
                      }
                    }}
                    placeholder="Seed (dec or 0x...)"
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[10.5px] font-mono text-white focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const raw = seedInput.trim();
                      const parsed = raw.startsWith('0x') || raw.startsWith('0X')
                        ? Number.parseInt(raw, 16)
                        : Number.parseInt(raw, 10);
                      if (Number.isFinite(parsed)) {
                        onLoadReproSeed(parsed >>> 0);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 border border-sky-400/50 text-[10px] font-bold uppercase cursor-pointer"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSeed = ((Math.random() * 0xffffffff) >>> 0) || 1337;
                      setSeedInput(String(nextSeed));
                      onLoadReproSeed(nextSeed);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-[10px] font-bold cursor-pointer"
                    title="Load a fresh random seed"
                  >
                    🎲
                  </button>
                </div>
              </div>
            )}

            {/* Unified Release Audit: Run Full Health Check (Determinism + 5x Rapid Reset Leak + Zero-NaN/Bounds Stress) */}
            {onRunFullHealthCheck && (
              <div className="rounded-xl bg-slate-900/90 border border-emerald-400/45 p-2.5 space-y-2">
                <button
                  type="button"
                  onClick={onRunFullHealthCheck}
                  disabled={fullHealthCheckReport?.status === 'running'}
                  className={`w-full px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition cursor-pointer ${
                    fullHealthCheckReport?.status === 'running'
                      ? 'bg-emerald-500/30 text-emerald-100 border-emerald-300 animate-pulse cursor-wait'
                      : 'bg-gradient-to-r from-emerald-500/30 via-teal-500/30 to-sky-500/30 hover:brightness-110 text-emerald-100 border-emerald-400/70'
                  }`}
                  title="Sequentially verifies 120Hz Determinism, 5x Rapid Reset Leak Teardown, and Zero-NaN / Bounds Stress Invariants"
                >
                  {fullHealthCheckReport?.status === 'running'
                    ? '🩺 Running Full Health Check...'
                    : '🩺 Run Full Health Check'}
                </button>
                {fullHealthCheckReport && fullHealthCheckReport.status !== 'idle' && (
                  <div className="space-y-1.5 text-[10px] font-mono">
                    <div className="flex items-center justify-between font-bold pb-1 border-b border-white/10">
                      <span
                        className={
                          fullHealthCheckReport.status === 'passed'
                            ? 'text-emerald-300'
                            : fullHealthCheckReport.status === 'failed'
                              ? 'text-rose-300'
                              : 'text-sky-300'
                        }
                      >
                        {fullHealthCheckReport.status === 'passed'
                          ? '✓ RELEASE AUDIT PASSED (3/3)'
                          : fullHealthCheckReport.status === 'failed'
                            ? '⚠ AUDIT FAILURE DETECTED'
                            : '⏳ EXECUTING SUITE...'}
                      </span>
                      {fullHealthCheckReport.elapsedMs > 0 && (
                        <span className="text-slate-400 tabular-nums">
                          {fullHealthCheckReport.elapsedMs.toFixed(0)}ms
                        </span>
                      )}
                    </div>
                    {(
                      [
                        ['Determinism (2×5s)', fullHealthCheckReport.determinism],
                        ['Rapid Reset Leak (5×)', fullHealthCheckReport.rapidReset],
                        ['Zero-NaN / Bounds Stress', fullHealthCheckReport.stressAudit],
                      ] as Array<[string, FullHealthCheckItem]>
                    ).map(([label, item]) => {
                      const badgeStyle =
                        item.status === 'passed'
                          ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                          : item.status === 'failed'
                            ? 'bg-rose-500/25 text-rose-200 border-rose-400/60'
                            : item.status === 'running'
                              ? 'bg-sky-500/25 text-sky-200 border-sky-400/60'
                              : 'bg-slate-800 text-slate-400 border-slate-700';
                      const badgeText =
                        item.status === 'passed'
                          ? 'PASS'
                          : item.status === 'failed'
                            ? 'FAIL'
                            : item.status === 'running'
                              ? 'RUN'
                              : 'WAIT';
                      return (
                        <div
                          key={label}
                          className="rounded-lg bg-slate-950/80 border border-white/10 px-2 py-1.5 space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-200 font-bold truncate">{label}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border shrink-0 ${badgeStyle}`}
                            >
                              {badgeText}
                            </span>
                          </div>
                          {item.detail && (
                            <div className="text-[9px] text-slate-400 truncate" title={item.detail}>
                              {item.detail}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <p className="mt-2.5 text-[10px] text-slate-500 leading-snug">
        Toggle anytime with <span className="font-mono text-slate-300">Shift+D</span> or{' '}
        <span className="font-mono text-slate-300">?debug=1</span>. Hitboxes, graze rings, and velocity vectors render live on canvas.
      </p>
    </aside>
  );
};
