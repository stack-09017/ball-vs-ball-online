import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  getArchetypePhysicsProfile,
  getPhysicsConfigSnapshot,
  PHYSICS_PRESET_LIST,
  type PhysicsPresetId,
} from '../physics/physicsConfig';
import type { BalanceSimResult } from '../physics/balanceSimulator';
import { ArenaLayoutSelector } from './ArenaLayoutSelector';
import {
  ROSTER_SHOWCASE_LABELS,
  type ChaosBenchmarkReport,
  type RosterShowcaseMode,
  type StressTestReport,
  type ViewportPreviewMode,
} from './physicsDebugTypes';
import type {
  AudioAuditionBallOption,
  AudioMixTelemetry,
} from './AudioAuditionDrawer';

const AudioAuditionDrawer = lazy(() => import('./AudioAuditionDrawer'));

export interface BallLabBallOption {
  id: string;
  name: string;
  emoji?: string;
}

export interface FeaturedBallQuickOption {
  id: string;
  emoji: string;
}

export interface BallLabToolbarProps {
  ballLabInfiniteHp: boolean;
  onToggleInfiniteHp: () => void;
  mobileCurveSpin: boolean;
  onToggleCurveSpin: () => void;
  ballLabGhostPath: boolean;
  onToggleGhostPath: () => void;
  ballLabPaused: boolean;
  onTogglePause: () => void;
  onStepTick: () => void;
  onRespawn: () => void;
  ballLabEditLayout: boolean;
  onToggleEditLayout: () => void;
  ballLabMirrorSymmetry: boolean;
  onToggleMirrorSymmetry: () => void;
  ballLabLayoutCopiedFlash: boolean;
  onCopyLayoutJson: () => void;
  onGetArenaCode: () => string | null;
  onApplyArenaCode: (code: string) => { ok: boolean; error?: string };
  onRunHeadOnClash: () => void;
  onRunMaxSpinCurve: () => void;
  onRunPinballChain: () => void;
  onRunSuddenDeathClutch: () => void;
  onRunCornerWhip: () => void;
  onRunSpeedPadDash: () => void;
  rosterShowcaseActive: boolean;
  onToggleRosterShowcase: () => void;
  rosterShowcaseMode: RosterShowcaseMode;
  onCycleRosterShowcaseMode: () => void;
  chaosBenchmarkReport: ChaosBenchmarkReport;
  onRunChaosBenchmark: () => void;
  stressTestReport: StressTestReport;
  onRunStressTest: () => void;
  balanceSimState: {
    running: boolean;
    completedRounds: number;
    totalRounds: number;
    result: BalanceSimResult | null;
  };
  balanceSnapshotCopied: boolean;
  onCopyBalanceSnapshot: () => void;
  onDismissBalanceResult: () => void;
  onRunBalanceSim: () => void;
  hasReplayFrames: boolean;
  isReplayingClash: boolean;
  onToggleReplayClash: () => void;
  ballLabVectorInspector: boolean;
  onToggleVectorInspector: () => void;
  ballLabPauseOnNextHit: boolean;
  onTogglePauseOnNextHit: () => void;
  debugOverlayOpen: boolean;
  onToggleDebugOverlay: () => void;
  roundTelemetry: {
    peakKmh: number;
    maxChain: number;
    clashes: number;
  };
  p1BallType: string;
  p2BallType: string;
  onSelectP1Ball: (id: string) => void;
  onSelectP2Ball: (id: string) => void;
  featuredBalls: readonly FeaturedBallQuickOption[];
  allBalls: readonly BallLabBallOption[];
  viewportPreviewMode: ViewportPreviewMode;
  onSelectViewportPreview: (mode: ViewportPreviewMode) => void;
  activePhysicsPreset: PhysicsPresetId;
  onSelectPhysicsPreset: (presetId: PhysicsPresetId) => void;
  hasSavedCustomPreset: boolean;
  customPresetSavedFlash: boolean;
  onSaveCustomPhysicsPreset: () => void;
  selectedArenaLayout: number | 'auto';
  onSelectArenaLayout: (layout: number | 'auto') => void;
  selectedArenaChoice: string;
  getMixTelemetry: () => AudioMixTelemetry;
  onAuditionLaunchBurst: (ballType: string, pan: number) => void;
  onAuditionImpactTimbre: (ballType: string, pan: number) => void;
  onAuditionDeadlockClash: (typeA: string, typeB: string, pan: number) => void;
  onAuditionWallWhip: (ballType: string, pan: number) => void;
  onAuditionSpeedPadOverdrive: (pan: number) => void;
  onAuditionGrazeWhoosh: (pan: number) => void;
  onAuditionKoShatter: (pan: number) => void;
  onUiClick?: (variant?: 'click' | 'confirm') => void;
}

export const BallLabToolbar: React.FC<BallLabToolbarProps> = ({
  ballLabInfiniteHp,
  onToggleInfiniteHp,
  mobileCurveSpin,
  onToggleCurveSpin,
  ballLabGhostPath,
  onToggleGhostPath,
  ballLabPaused,
  onTogglePause,
  onStepTick,
  onRespawn,
  ballLabEditLayout,
  onToggleEditLayout,
  ballLabMirrorSymmetry,
  onToggleMirrorSymmetry,
  ballLabLayoutCopiedFlash,
  onCopyLayoutJson,
  onGetArenaCode,
  onApplyArenaCode,
  onRunHeadOnClash,
  onRunMaxSpinCurve,
  onRunPinballChain,
  onRunSuddenDeathClutch,
  onRunCornerWhip,
  onRunSpeedPadDash,
  rosterShowcaseActive,
  onToggleRosterShowcase,
  rosterShowcaseMode,
  onCycleRosterShowcaseMode,
  chaosBenchmarkReport,
  onRunChaosBenchmark,
  stressTestReport,
  onRunStressTest,
  balanceSimState,
  balanceSnapshotCopied,
  onCopyBalanceSnapshot,
  onDismissBalanceResult,
  onRunBalanceSim,
  hasReplayFrames,
  isReplayingClash,
  onToggleReplayClash,
  ballLabVectorInspector,
  onToggleVectorInspector,
  ballLabPauseOnNextHit,
  onTogglePauseOnNextHit,
  debugOverlayOpen,
  onToggleDebugOverlay,
  roundTelemetry,
  p1BallType,
  p2BallType,
  onSelectP1Ball,
  onSelectP2Ball,
  featuredBalls,
  allBalls,
  viewportPreviewMode,
  onSelectViewportPreview,
  activePhysicsPreset,
  onSelectPhysicsPreset,
  hasSavedCustomPreset,
  customPresetSavedFlash,
  onSaveCustomPhysicsPreset,
  selectedArenaLayout,
  onSelectArenaLayout,
  selectedArenaChoice,
  getMixTelemetry,
  onAuditionLaunchBurst,
  onAuditionImpactTimbre,
  onAuditionDeadlockClash,
  onAuditionWallWhip,
  onAuditionSpeedPadOverdrive,
  onAuditionGrazeWhoosh,
  onAuditionKoShatter,
  onUiClick,
}) => {
  const [sfxDrawerOpen, setSfxDrawerOpen] = useState(false);
  const [arenaCodeCopied, setArenaCodeCopied] = useState(false);
  const [showLoadArenaCode, setShowLoadArenaCode] = useState(false);
  const [arenaCodeInput, setArenaCodeInput] = useState('');
  const [arenaCodeStatus, setArenaCodeStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const arenaCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (arenaCopyTimerRef.current !== null) {
        window.clearTimeout(arenaCopyTimerRef.current);
      }
    };
  }, []);

  const audioBallOptions = useMemo<AudioAuditionBallOption[]>(
    () =>
      allBalls.map((b) => ({
        id: b.id,
        name: b.name,
        emoji: b.emoji || '⚡',
      })),
    [allBalls]
  );

  const handleCopyArenaCode = async () => {
    const code = onGetArenaCode();
    if (!code) return;
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      onUiClick?.('confirm');
      setArenaCodeCopied(true);
      setArenaCodeStatus({ type: 'success', text: 'Arena code copied to clipboard.' });
      if (arenaCopyTimerRef.current !== null) {
        window.clearTimeout(arenaCopyTimerRef.current);
      }
      arenaCopyTimerRef.current = window.setTimeout(() => {
        setArenaCodeCopied(false);
        arenaCopyTimerRef.current = null;
      }, 1800);
    }
  };

  const handleSubmitArenaCode = () => {
    const res = onApplyArenaCode(arenaCodeInput);
    if (!res.ok) {
      onUiClick?.('click');
      setArenaCodeStatus({
        type: 'error',
        text: res.error || 'Could not load arena code.',
      });
      return;
    }
    onUiClick?.('confirm');
    setArenaCodeStatus({
      type: 'success',
      text: 'Custom arena loaded live!',
    });
    setArenaCodeInput('');
    setShowLoadArenaCode(false);
  };

  return (
    <>
      <div className="w-full mt-2 sm:mt-0 sm:w-auto sm:absolute sm:bottom-3 sm:inset-x-4 pointer-events-none flex flex-col gap-1.5 z-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.2)]">
            <span className="text-[11px] font-black uppercase tracking-wider text-cyan-300 mr-1">
              🧪 Ball Lab
            </span>
            <button
              type="button"
              onClick={onToggleInfiniteHp}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                ballLabInfiniteHp
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
                  : 'bg-slate-800 text-slate-300 border-slate-600'
              }`}
            >
              {ballLabInfiniteHp ? '∞ Infinite HP: ON' : 'HP Damage: ON'}
            </button>
            <button
              type="button"
              onClick={onToggleCurveSpin}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                mobileCurveSpin
                  ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                  : 'bg-slate-800 text-cyan-300 border-cyan-500/40'
              }`}
              title="Apply Magnus curveball spin on slingshot launch (or hold Shift)"
            >
              🌀 Curve: {mobileCurveSpin ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={onToggleGhostPath}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                ballLabGhostPath
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/70'
                  : 'bg-slate-800 text-slate-300 border-slate-600'
              }`}
              title="Toggle persistent speed-color-coded Ghost Path trajectory polyline [Key G]"
            >
              〰️ Ghost Path: {ballLabGhostPath ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                ballLabPaused
                  ? 'bg-amber-500/30 text-amber-200 border-amber-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
              }`}
              title="Freeze or resume physics in Ball Lab [Key P]"
            >
              {ballLabPaused ? '▶ Resume [P]' : '⏸ Pause [P]'}
            </button>
            <button
              type="button"
              onClick={onStepTick}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/60 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Advance physics by exactly 1 fixed 120Hz tick (8.33ms) [Key .]"
            >
              ⏭ +1 Tick [.]
            </button>
            <button
              type="button"
              onClick={onRespawn}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-white border border-white/15 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Reset ball positions & clear floor marks [Key R]"
            >
              🔄 Respawn [R]
            </button>
            <button
              type="button"
              onClick={onToggleEditLayout}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                ballLabEditLayout
                  ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                  : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/55'
              }`}
              title="Pause simulation and drag Pinball Bumpers & Speed Pads directly on the arena canvas"
            >
              {ballLabEditLayout ? '✓ Editing Layout' : '✏️ Edit Layout'}
            </button>
            {ballLabEditLayout && (
              <>
                <button
                  type="button"
                  onClick={onToggleMirrorSymmetry}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    ballLabMirrorSymmetry
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/65'
                      : 'bg-slate-800 text-slate-300 border-slate-600'
                  }`}
                  title="Automatically mirror dragged obstacles symmetrically across arena center"
                >
                  {ballLabMirrorSymmetry ? '🪞 Mirror: ON' : '🪞 Mirror: OFF'}
                </button>
                <button
                  type="button"
                  onClick={onCopyLayoutJson}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    ballLabLayoutCopiedFlash
                      ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400'
                      : 'bg-slate-800 hover:bg-slate-700 text-cyan-200 border-cyan-400/50'
                  }`}
                  title="Copy normalized (0.0–1.0) bumper, speed pad, and spawn coordinates as JSON"
                >
                  {ballLabLayoutCopiedFlash ? '✓ Copied Preset JSON' : '📋 Copy Layout JSON'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyArenaCode}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    arenaCodeCopied
                      ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400'
                      : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-amber-400/50'
                  }`}
                  title="Copy compact shareable custom arena code (bvba1:...)"
                >
                  {arenaCodeCopied ? '✓ Code Copied' : '🔗 Copy Arena Code'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUiClick?.('click');
                    setArenaCodeStatus(null);
                    setShowLoadArenaCode((prev) => !prev);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    showLoadArenaCode
                      ? 'bg-sky-500/30 text-sky-100 border-sky-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-sky-200 border-sky-400/50'
                  }`}
                  title="Paste a bvba1: custom arena code to load obstacles live"
                >
                  📥 Load Arena Code
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onRunHeadOnClash}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Guaranteed Deadlock Clash in the center"
            >
              ⚡ Head-On Clash
            </button>
            <button
              type="button"
              onClick={onRunMaxSpinCurve}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="High Magnus arc bending around a Pinball Bumper"
            >
              🎯 Max-Spin Curve
            </button>
            <button
              type="button"
              onClick={onRunPinballChain}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-200 border border-yellow-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Angled into a multi-bumper ricochet lane"
            >
              🟡 Pinball Chain
            </button>
            <button
              type="button"
              onClick={onRunSuddenDeathClutch}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Both balls at 20% HP inside a tight Sudden Death perimeter"
            >
              🔥 Sudden Death Clutch
            </button>
            <button
              type="button"
              onClick={onRunCornerWhip}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Launch a high-speed ball into a rounded corner arc"
            >
              🌀 Corner Whip
            </button>
            <button
              type="button"
              onClick={onRunSpeedPadDash}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Stage a high-speed dash directly across a Speed Pad into an opponent clash"
            >
              🚀 Speed Pad Dash
            </button>
            <button
              type="button"
              onClick={onToggleRosterShowcase}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer whitespace-nowrap shrink-0 ${
                rosterShowcaseActive
                  ? 'bg-fuchsia-500/35 text-fuchsia-100 border-fuchsia-300 shadow-[0_0_12px_rgba(217,70,239,0.35)]'
                  : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/50'
              }`}
              title="Arrange every ball simultaneously in a live showcase grid"
            >
              {rosterShowcaseActive ? '🎭 Showcase: ON' : '🎭 Roster Showcase'}
            </button>
            {rosterShowcaseActive && (
              <button
                type="button"
                onClick={onCycleRosterShowcaseMode}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-500/25 hover:bg-sky-500/35 text-sky-100 border border-sky-400/60 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Cycle QA mode"
              >
                ↻ {ROSTER_SHOWCASE_LABELS[rosterShowcaseMode]}
              </button>
            )}
            <button
              type="button"
              onClick={onRunChaosBenchmark}
              disabled={chaosBenchmarkReport.status === 'running'}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                chaosBenchmarkReport.status === 'running'
                  ? 'bg-cyan-500/30 text-cyan-100 border-cyan-300 cursor-wait'
                  : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/50'
              }`}
              title="Run deterministic 10-second Peak-Chaos FPS & pool budget benchmark"
            >
              {chaosBenchmarkReport.status === 'running'
                ? `⚡ Chaos ${chaosBenchmarkReport.elapsedSec.toFixed(1)}s`
                : '⚡ 10s Chaos Bench'}
            </button>
            <button
              type="button"
              onClick={onRunStressTest}
              disabled={stressTestReport.status === 'running'}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                stressTestReport.status === 'running'
                  ? 'bg-orange-500/30 text-orange-200 border-orange-400 cursor-wait'
                  : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-400/50'
              }`}
              title="Run 10s automated 4-phase physics & framerate torture test"
            >
              {stressTestReport.status === 'running'
                ? `🔥 Testing ${stressTestReport.elapsedSec.toFixed(1)}s`
                : '🔥 Stress Test'}
            </button>
            <button
              type="button"
              onClick={onRunBalanceSim}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                balanceSimState.running
                  ? 'bg-emerald-500/30 text-emerald-200 border-emerald-400'
                  : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border-indigo-400/50'
              }`}
              title="Fast-forward 50 headless 120Hz rounds across all 5 arena layouts"
            >
              {balanceSimState.running
                ? `📊 Simulating ${balanceSimState.completedRounds}/${balanceSimState.totalRounds}...`
                : '📊 Simulate 50 Rounds'}
            </button>
            <button
              id="ball-lab-replay-clash-btn"
              type="button"
              onClick={onToggleReplayClash}
              disabled={!hasReplayFrames}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                isReplayingClash
                  ? 'bg-fuchsia-500/35 text-fuchsia-100 border-fuchsia-300'
                  : hasReplayFrames
                  ? 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border-purple-400/55'
                  : 'bg-slate-800/60 text-slate-500 border-slate-700 cursor-not-allowed'
              }`}
              title="Play back the last 180 physics frames (3.0s) at 0.5x slow-motion"
            >
              {isReplayingClash ? '⏹️ Stop Replay' : '🎥 Replay Last Clash'}
            </button>
            <button
              type="button"
              onClick={onToggleVectorInspector}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                ballLabVectorInspector
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                  : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border-cyan-500/35'
              }`}
              title="Live Collision-Vector Inspector"
            >
              📐 Vectors
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={ballLabPauseOnNextHit}
              onClick={onTogglePauseOnNextHit}
              className={`esports-btn-sm flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold border transition cursor-pointer select-none whitespace-nowrap shrink-0 ${
                ballLabPauseOnNextHit
                  ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
              }`}
              title="Automatically freeze physics on the very next impact"
            >
              <span
                aria-hidden="true"
                className={`esports-cut-sm inline-block w-2.5 h-2.5 ${
                  ballLabPauseOnNextHit ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.85)]' : 'bg-slate-600'
                }`}
              />
              <span>Pause on Hit: {ballLabPauseOnNextHit ? 'ON' : 'OFF'}</span>
            </button>
            {ballLabPaused && (
              <button
                type="button"
                onClick={onStepTick}
                className="esports-btn-sm px-2.5 py-1 text-[10px] font-mono font-black bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/60 transition cursor-pointer whitespace-nowrap shrink-0"
                title="Step +1 tick"
              >
                ⏭ +1 Tick
              </button>
            )}
            <button
              type="button"
              onClick={onToggleDebugOverlay}
              className={`esports-btn-sm px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                debugOverlayOpen
                  ? 'bg-sky-500/25 text-sky-200 border-sky-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-sky-500/35'
              }`}
              title="Toggle live Physics Tuner sliders [Shift+D]"
            >
              ⚙️ Tuner [Shift+D]
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick?.('click');
                setSfxDrawerOpen((prev) => !prev);
              }}
              className={`esports-btn-sm px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                sfxDrawerOpen
                  ? 'bg-violet-500/30 text-violet-100 border-violet-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-violet-200 border-violet-500/40'
              }`}
              title="Open Spatial Stereo SFX Audition Board & Master Limiter Metering"
            >
              🔊 SFX Board
            </button>

            <div
              className="esports-cut-sm flex items-center gap-1.5 px-2.5 py-1 bg-slate-900/95 border border-cyan-500/35 font-mono text-[10px] font-bold text-slate-200 tabular-nums"
              aria-label="Live Ball Lab Physics Telemetry"
            >
              <span className="text-cyan-300">⚡ PEAK: {roundTelemetry.peakKmh} KM/H</span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-300">🔗 {roundTelemetry.maxChain}× BANK CHAIN</span>
              <span className="text-slate-600">·</span>
              <span className="text-rose-300">
                💥 {roundTelemetry.clashes} {roundTelemetry.clashes === 1 ? 'CLASH' : 'CLASHES'}
              </span>
            </div>
          </div>

          {/* Inline Custom Arena Code Importer Drawer */}
          {ballLabEditLayout && (showLoadArenaCode || arenaCodeStatus) && (
            <div className="pointer-events-auto w-full sm:w-auto esports-cut-sm flex flex-wrap items-center gap-2 bg-slate-950/95 backdrop-blur-md px-3.5 py-2 border border-sky-400/45 shadow-[0_0_24px_rgba(56,189,248,0.2)] text-xs">
              {showLoadArenaCode && (
                <>
                  <input
                    type="text"
                    value={arenaCodeInput}
                    onChange={(e) => {
                      setArenaCodeInput(e.target.value);
                      if (arenaCodeStatus) setArenaCodeStatus(null);
                    }}
                    placeholder="Paste bvba1:... arena code"
                    className="esports-cut-sm w-56 sm:w-72 px-2.5 py-1.5 bg-slate-900 border border-slate-700 focus:border-sky-400 font-mono text-[11px] text-white placeholder:text-slate-500 focus:outline-none select-text"
                  />
                  <div className="esports-frame-sm esports-frame-primary shrink-0">
                    <button
                      type="button"
                      onClick={handleSubmitArenaCode}
                      className="btn-arena-primary esports-btn-sm min-h-[38px] px-4 py-1.5 text-[11px] cursor-pointer whitespace-nowrap leading-none shrink-0"
                    >
                      <span className="relative z-10">Apply Code</span>
                    </button>
                  </div>
                  <div className="esports-frame-sm esports-frame-slab shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowLoadArenaCode(false);
                        setArenaCodeInput('');
                      }}
                      className="btn-arena-utility esports-btn-sm min-h-[38px] px-4 py-1.5 text-[#F8FAFC] text-[11px] cursor-pointer whitespace-nowrap leading-none"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
              {arenaCodeStatus && (
                <span
                  className={`font-semibold text-[11px] ${
                    arenaCodeStatus.type === 'error' ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {arenaCodeStatus.text}
                </span>
              )}
            </div>
          )}

          {/* Compact Auto-Balance Simulator Readout Card */}
          {balanceSimState.result && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-3 bg-slate-950/95 backdrop-blur-md px-3.5 py-2 rounded-xl border border-indigo-400/55 shadow-[0_0_24px_rgba(99,102,241,0.22)] text-[11px]">
              <span className="font-black uppercase tracking-wider text-indigo-300">
                📊 {balanceSimState.result.totalRounds}-Round Matchup
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sky-300">
                  {balanceSimState.result.p1Label}: {balanceSimState.result.p1WinRate.toFixed(0)}%
                </span>
                <span className="text-slate-500 font-bold">vs</span>
                <span className="font-bold text-orange-300">
                  {balanceSimState.result.p2Label}: {balanceSimState.result.p2WinRate.toFixed(0)}%
                </span>
                {balanceSimState.result.draws > 0 && (
                  <span className="text-slate-400">({balanceSimState.result.draws} draw)</span>
                )}
              </div>
              <span className="text-slate-300">
                ⏱ Avg <strong className="text-white">{balanceSimState.result.avgDurationSec.toFixed(1)}s</strong>
              </span>
              <span className="text-rose-300">
                🔥 Sudden Death <strong className="text-white">{balanceSimState.result.suddenDeathRate.toFixed(0)}%</strong>
              </span>
              <span className="text-cyan-300">
                💥 <strong className="text-white">{balanceSimState.result.avgHitsPerRound.toFixed(1)}</strong> hits/rd
              </span>
              <button
                type="button"
                onClick={onCopyBalanceSnapshot}
                className={`px-2 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                  balanceSnapshotCopied
                    ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60'
                    : 'bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-200 border-indigo-400/55'
                }`}
                title="Copy compact Tuning Snapshot"
              >
                {balanceSnapshotCopied ? '✓ Snapshot Copied' : '📦 Copy Snapshot'}
              </button>
              <button
                type="button"
                onClick={onDismissBalanceResult}
                className="ml-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer"
                title="Dismiss simulation readout"
              >
                ✕
              </button>
            </div>
          )}

          {/* Instant P1 vs P2 Physical Archetype Matchup Selector */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/15">
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-black uppercase text-sky-400 mr-0.5">P1</span>
              {featuredBalls.map((arch) => {
                const active = p1BallType === arch.id;
                const profile = getArchetypePhysicsProfile(arch.id);
                return (
                  <button
                    key={`lab_p1_${arch.id}`}
                    type="button"
                    onClick={() => onSelectP1Ball(arch.id)}
                    title={`${profile.label}: ${profile.shortTag}`}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950 border-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.45)]'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {arch.emoji} {profile.label.split('-')[0].split(' ')[0]}
                  </button>
                );
              })}
              <select
                aria-label="Ball Lab P1 Full Roster Selector"
                value={p1BallType}
                onChange={(e) => onSelectP1Ball(e.target.value)}
                className="ml-1 px-1.5 py-0.5 rounded-md bg-slate-900 border border-sky-500/40 text-sky-200 text-[10px] font-bold cursor-pointer max-w-[125px]"
                title="Pick any ball for Slot P1"
              >
                {allBalls.map((b) => (
                  <option key={`lab_p1_all_${b.id}`} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[10px] font-black text-slate-500">VS</span>
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-black uppercase text-orange-400 mr-0.5">P2</span>
              {featuredBalls.map((arch) => {
                const active = p2BallType === arch.id;
                const profile = getArchetypePhysicsProfile(arch.id);
                return (
                  <button
                    key={`lab_p2_${arch.id}`}
                    type="button"
                    onClick={() => onSelectP2Ball(arch.id)}
                    title={`${profile.label}: ${profile.shortTag}`}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-orange-500 text-slate-950 border-orange-200 shadow-[0_0_10px_rgba(249,115,22,0.45)]'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {arch.emoji} {profile.label.split('-')[0].split(' ')[0]}
                  </button>
                );
              })}
              <select
                aria-label="Ball Lab P2 Full Roster Selector"
                value={p2BallType}
                onChange={(e) => onSelectP2Ball(e.target.value)}
                className="ml-1 px-1.5 py-0.5 rounded-md bg-slate-900 border border-orange-500/40 text-orange-200 text-[10px] font-bold cursor-pointer max-w-[125px]"
                title="Pick any ball for Slot P2"
              >
                {allBalls.map((b) => (
                  <option key={`lab_p2_all_${b.id}`} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
              <span className="text-[9px] font-mono font-black uppercase tracking-wider text-cyan-300">
                VIEW:
              </span>
              {(
                [
                  ['auto', 'Auto'],
                  ['mobile_portrait', '📱 Port'],
                  ['mobile_landscape', '📱 Land'],
                  ['desktop_16_9', '🖥 16:9'],
                ] as Array<[ViewportPreviewMode, string]>
              ).map(([modeId, label]) => (
                <button
                  key={`lab_vp_${modeId}`}
                  type="button"
                  onClick={() => onSelectViewportPreview(modeId)}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                    viewportPreviewMode === modeId
                      ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                  title={`Preview arena at ${label} viewport width`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-800 pl-2">
              <span className="text-[9px] font-mono font-black uppercase tracking-wider text-amber-300">
                FEEL PRESET:
              </span>
              {PHYSICS_PRESET_LIST.map((preset) => {
                const isActive = activePhysicsPreset === preset.id;
                return (
                  <button
                    key={`lab_preset_${preset.id}`}
                    type="button"
                    onClick={() => onSelectPhysicsPreset(preset.id)}
                    title={preset.tagline}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                      isActive
                        ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {preset.emoji} {preset.shortLabel}
                  </button>
                );
              })}
              {hasSavedCustomPreset && (
                <button
                  type="button"
                  onClick={() => onSelectPhysicsPreset('custom')}
                  title="Load your custom PHYSICS_CONFIG saved in localStorage"
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                    activePhysicsPreset === 'custom'
                      ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                      : 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  ⭐ Custom
                </button>
              )}
              <button
                type="button"
                onClick={onSaveCustomPhysicsPreset}
                title="Save current live PHYSICS_CONFIG sliders to localStorage as your Custom Preset"
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                  customPresetSavedFlash
                    ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                    : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-cyan-500/40'
                }`}
              >
                {customPresetSavedFlash ? '✓ Saved!' : '💾 Save Custom'}
              </button>
            </div>

            <div className="flex items-center gap-1.5 border-l border-slate-800 pl-2">
              <ArenaLayoutSelector
                selectedLayout={selectedArenaLayout}
                onSelectLayout={onSelectArenaLayout}
                surface={selectedArenaChoice}
                showAutoOption={false}
                compact={true}
              />
            </div>
          </div>
        </div>
      </div>

      {sfxDrawerOpen && (
        <Suspense fallback={null}>
          <AudioAuditionDrawer
            isOpen={sfxDrawerOpen}
            onClose={() => setSfxDrawerOpen(false)}
            p1BallId={p1BallType}
            p2BallId={p2BallType}
            ballOptions={audioBallOptions}
            getMixTelemetry={getMixTelemetry}
            onAuditionLaunchBurst={onAuditionLaunchBurst}
            onAuditionImpactTimbre={onAuditionImpactTimbre}
            onAuditionDeadlockClash={onAuditionDeadlockClash}
            onAuditionWallWhip={onAuditionWallWhip}
            onAuditionSpeedPadOverdrive={onAuditionSpeedPadOverdrive}
            onAuditionGrazeWhoosh={onAuditionGrazeWhoosh}
            onAuditionKoShatter={onAuditionKoShatter}
          />
        </Suspense>
      )}
    </>
  );
};

export { getPhysicsConfigSnapshot };
export default BallLabToolbar;
