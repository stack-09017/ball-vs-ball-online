export type ViewportPreviewMode = 'auto' | 'mobile_portrait' | 'mobile_landscape' | 'desktop_16_9';

export interface StressTestReport {
  status: 'idle' | 'running' | 'passed' | 'warnings';
  elapsedSec: number;
  durationSec: number;
  phaseLabel: string;
  nanCount: number;
  oobCount: number;
  stuckCount: number;
  fpsDropsBelow55: number;
  minFps: number;
  collisionsTested: number;
}

export interface ChaosBenchmarkReport {
  status: 'idle' | 'running' | 'complete';
  elapsedSec: number;
  durationSec: number;
  avgFps: number;
  low1PctFrameMs: number;
  peakPoolUsagePct: number;
  clashesTriggered: number;
  wallFlexesTriggered: number;
  verdict: 'RELEASE READY' | 'CHECK FRAME BUDGET';
}

export type RosterShowcaseMode =
  | 'idle_spin'
  | 'launch_burst'
  | 'power_trigger'
  | 'low_hp'
  | 'colorblind';

export const ROSTER_SHOWCASE_LABELS: Record<RosterShowcaseMode, string> = {
  idle_spin: 'Idle Spin',
  launch_burst: 'Launch Burst',
  power_trigger: 'Power Trigger',
  low_hp: 'Low-HP Fractures',
  colorblind: 'Colorblind Mode',
};

export interface CollisionLogEntry {
  id: number;
  type: 'Direct' | 'Glancing' | 'Deadlock' | 'Bank';
  closingSpeed: number;
  damage: number;
  spinTransferred: number;
}

export interface ResetLeakReport {
  status: 'idle' | 'running' | 'passed' | 'leaks';
  cyclesCompleted: number;
  totalCycles: number;
  activePoolItems: number;
  activeBattleScars: number;
  activeTimers: number;
  activeAudioNodes: number;
  masterFilterHz: number;
  summary: string;
}

export interface FullHealthCheckItem {
  status: 'pending' | 'running' | 'passed' | 'failed';
  detail: string;
}

export interface FullHealthCheckReport {
  status: 'idle' | 'running' | 'passed' | 'failed';
  determinism: FullHealthCheckItem;
  rapidReset: FullHealthCheckItem;
  stressAudit: FullHealthCheckItem;
  elapsedMs: number;
}
