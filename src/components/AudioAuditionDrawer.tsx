import React, { useEffect, useState } from 'react';
import { Sliders, Volume2, X } from 'lucide-react';

export interface AudioMixTelemetry {
  compressorReductionDb: number;
  sidechainDuckGain: number;
  contextState: string;
  masterFilterHz: number;
}

export interface AudioAuditionBallOption {
  id: string;
  name: string;
  emoji: string;
}

export interface AudioAuditionDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  p1BallId: string;
  p2BallId: string;
  ballOptions: AudioAuditionBallOption[];
  getMixTelemetry: () => AudioMixTelemetry;
  onAuditionLaunchBurst: (ballType: string, pan: number) => void;
  onAuditionImpactTimbre: (ballType: string, pan: number) => void;
  onAuditionDeadlockClash: (typeA: string, typeB: string, pan: number) => void;
  onAuditionWallWhip: (ballType: string, pan: number) => void;
  onAuditionSpeedPadOverdrive: (pan: number) => void;
  onAuditionGrazeWhoosh: (pan: number) => void;
  onAuditionKoShatter: (pan: number) => void;
}

export const AudioAuditionDrawer: React.FC<AudioAuditionDrawerProps> = ({
  isOpen,
  onClose,
  p1BallId,
  p2BallId,
  ballOptions,
  getMixTelemetry,
  onAuditionLaunchBurst,
  onAuditionImpactTimbre,
  onAuditionDeadlockClash,
  onAuditionWallWhip,
  onAuditionSpeedPadOverdrive,
  onAuditionGrazeWhoosh,
  onAuditionKoShatter,
}) => {
  const [stereoPan, setStereoPan] = useState<number>(0);
  const [selectedBallId, setSelectedBallId] = useState<string>(p1BallId);
  const [telemetry, setTelemetry] = useState<AudioMixTelemetry>(() => getMixTelemetry());

  useEffect(() => {
    setSelectedBallId(p1BallId);
  }, [p1BallId]);

  useEffect(() => {
    if (!isOpen) return;
    setTelemetry(getMixTelemetry());
    const id = window.setInterval(() => {
      setTelemetry(getMixTelemetry());
    }, 65);
    return () => window.clearInterval(id);
  }, [isOpen, getMixTelemetry]);

  if (!isOpen) return null;

  const panLabel =
    Math.abs(stereoPan) < 0.04
      ? 'CENTER (0.00)'
      : stereoPan < 0
      ? `L ${Math.round(Math.abs(stereoPan) * 100)}% (${stereoPan.toFixed(2)})`
      : `R ${Math.round(Math.abs(stereoPan) * 100)}% (+${stereoPan.toFixed(2)})`;

  const duckPct = Math.round(Math.max(0, Math.min(1, telemetry.sidechainDuckGain)) * 100);
  const compDb = Math.max(-24, Math.min(0, telemetry.compressorReductionDb));
  const compPct = Math.min(100, Math.round((Math.abs(compDb) / 18) * 100));

  return (
    <div
      className="pointer-events-auto w-full esports-cut bg-[#07090E]/95 backdrop-blur-md border border-cyan-400/50 shadow-[0_0_28px_rgba(34,211,238,0.22)] p-3.5 flex flex-col gap-2.5 text-xs"
      aria-label="SFX and Stereo Mix Audition Board"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
          <span className="font-esports font-black uppercase tracking-wider text-cyan-200 text-[11px]">
            SFX &amp; Stereo Mix Audition Board
          </span>
          <span className="esports-cut-sm font-mono text-[10px] px-2 py-0.5 bg-[#0E131F] border border-white/10 text-slate-300">
            CTX: {telemetry.contextState.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300">
            <span>TIMBRE:</span>
            <select
              aria-label="Audition Archetype Selector"
              value={selectedBallId}
              onChange={(e) => setSelectedBallId(e.target.value)}
              className="esports-cut-sm px-2.5 py-1 bg-[#0E131F] border border-cyan-500/40 text-cyan-200 text-[10px] font-bold cursor-pointer max-w-[140px]"
            >
              {ballOptions.map((b) => (
                <option key={`aud_${b.id}`} value={b.id}>
                  {b.emoji} {b.name}
                </option>
              ))}
            </select>
          </label>

          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Audio Audition Drawer"
              className="btn-arena-utility esports-btn-sm w-9 h-9 min-h-[36px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* 1-Click Procedural SFX Trigger Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
        <button
          type="button"
          onClick={() => onAuditionLaunchBurst(selectedBallId, stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger selected archetype's stereo-panned Launch Burst"
        >
          🚀 Launch Burst
        </button>
        <button
          type="button"
          onClick={() => onAuditionImpactTimbre(selectedBallId, stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-orange-500/20 hover:bg-orange-500/35 text-orange-200 border border-orange-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger heavy kinetic collision + selected archetype impact timbre"
        >
          💥 Impact Timbre
        </button>
        <button
          type="button"
          onClick={() => onAuditionDeadlockClash(p1BallId, p2BallId, stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/50 transition cursor-pointer whitespace-nowrap"
          title="Preview P1 vs P2 dual-archetype Deadlock Clash grind + release burst"
        >
          ⚡ Deadlock Clash
        </button>
        <button
          type="button"
          onClick={() => onAuditionWallWhip(selectedBallId, stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger high-speed Wall Whip / Corner Drift grind + bank bounce"
        >
          🌀 Wall Whip
        </button>
        <button
          type="button"
          onClick={() => onAuditionSpeedPadOverdrive(stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger turbine Speed Pad Overdrive boost cue"
        >
          ⚡ Speed Pad
        </button>
        <button
          type="button"
          onClick={() => onAuditionGrazeWhoosh(stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border border-indigo-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger high-speed Near-Miss Graze stereo air-zip whoosh"
        >
          💨 Graze Whoosh
        </button>
        <button
          type="button"
          onClick={() => onAuditionKoShatter(stereoPan)}
          className="esports-btn-sm min-h-[38px] px-2.5 py-1.5 font-bold text-[10.5px] bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/50 transition cursor-pointer whitespace-nowrap"
          title="Trigger KO Shatter + sub-bass boom + 600Hz master low-pass sweep"
        >
          💀 KO Shatter
        </button>
      </div>

      {/* Stereo Pan Slider + Live Sidechain & Compressor Reduction Meters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 items-center">
        <div className="md:col-span-5 esports-cut-sm flex items-center gap-2 px-2.5 py-1.5 bg-[#0E131F] border border-white/10">
          <Sliders className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <label htmlFor="audition-stereo-pan" className="text-[10px] font-mono font-bold text-slate-300 whitespace-nowrap">
            PAN
          </label>
          <button
            type="button"
            onClick={() => setStereoPan(-1)}
            className="esports-btn-sm px-2 py-0.5 bg-[#141C2B] hover:bg-[#1E293B] font-mono text-[9px] font-bold text-slate-300 cursor-pointer"
          >
            L
          </button>
          <input
            id="audition-stereo-pan"
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={stereoPan}
            onChange={(e) => setStereoPan(Number(e.target.value))}
            aria-label="Stereo Pan Test Slider"
            className="esports-range flex-1"
          />
          <button
            type="button"
            onClick={() => setStereoPan(0)}
            className="esports-btn-sm px-2 py-0.5 bg-[#141C2B] hover:bg-[#1E293B] font-mono text-[9px] font-bold text-cyan-300 cursor-pointer"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => setStereoPan(1)}
            className="esports-btn-sm px-2 py-0.5 bg-[#141C2B] hover:bg-[#1E293B] font-mono text-[9px] font-bold text-slate-300 cursor-pointer"
          >
            R
          </button>
          <span className="font-mono text-[10px] font-bold text-cyan-200 tabular-nums min-w-[106px] text-right">
            {panLabel}
          </span>
        </div>

        <div className="md:col-span-7 grid grid-cols-2 gap-2">
          {/* Sidechain Ducking Meter */}
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-white/10 flex flex-col gap-1">
            <div className="flex items-center justify-between font-mono text-[9.5px]">
              <span className="text-slate-400 font-bold uppercase">Sidechain Bus</span>
              <span className={`font-black tabular-nums ${duckPct < 92 ? 'text-amber-300' : 'text-emerald-300'}`}>
                {duckPct}% {duckPct < 92 ? '(DUCKING)' : '(UNITY)'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden border border-white/10">
              <div
                className={`h-full transition-all duration-75 ${duckPct < 92 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${duckPct}%` }}
              />
            </div>
          </div>

          {/* Master Compressor Gain Reduction Meter */}
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-white/10 flex flex-col gap-1">
            <div className="flex items-center justify-between font-mono text-[9.5px]">
              <span className="text-slate-400 font-bold uppercase">Compressor GR</span>
              <span className={`font-black tabular-nums ${compDb < -0.5 ? 'text-rose-300' : 'text-cyan-300'}`}>
                {compDb.toFixed(1)} dB
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden border border-white/10 flex justify-end">
              <div
                className="h-full bg-gradient-to-l from-rose-400 to-amber-300 transition-all duration-75"
                style={{ width: `${compPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AudioAuditionDrawer;
