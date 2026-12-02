import React, { useState } from 'react';
import { Check, Copy, Gamepad2, Orbit, Sparkles, Swords, Users, X, Zap } from 'lucide-react';
import {
  type ComfortPreferences,
  inferComfortPreset,
  loadComfortPrefs,
} from '../engine/comfortPrefs';
import { useModalAccessibility } from '../engine/useModalAccessibility';

interface ReleaseHighlightsModalProps {
  isOpen: boolean;
  onClose: () => void;
  comfortPrefs?: ComfortPreferences;
  webAudioState?: string;
}

const RELEASE_HIGHLIGHTS = [
  {
    icon: Sparkles,
    color: 'text-sky-300',
    title: '67-Fighter Autonomous Roster',
    detail:
      'Every legacy and featured archetype fires its own signature passive or timed ability mid-rally with distinct 2.5D lighting and finishers.',
  },
  {
    icon: Orbit,
    color: 'text-violet-300',
    title: 'Magnus Curveballs & Bank Chains',
    detail:
      'Bend launches sideways to curve around bumpers, nail emerald Perfect Launches, and stack wall-bounce multipliers.',
  },
  {
    icon: Swords,
    color: 'text-rose-300',
    title: 'Deadlock Clashes & Photo Finishes',
    detail:
      'Equal head-on impacts lock rims in a rapid clash mash before triggering slow-mo KO shatters and instant clash replays.',
  },
  {
    icon: Users,
    color: 'text-amber-300',
    title: 'Online, Local Solo AI & Local 2P',
    detail:
      'Battle online ranked, test Chill/Tactical/Ace bots, or play same-device 2P with First to 1, Best of 3, Best of 5, or Endless rounds.',
  },
  {
    icon: Gamepad2,
    color: 'text-emerald-300',
    title: 'Keyboard, Split-Touch & Dual Gamepad',
    detail:
      'Full keyboard navigation, dual touch slingshot zones, rumble haptics, and curated arena themes with local profile backup.',
  },
] as const;

export function buildSanitizedDiagnosticsLine(
  prefsInput?: ComfortPreferences,
  webAudioStateInput?: string
): string {
  const prefs = prefsInput ?? loadComfortPrefs();
  const preset = prefs.preset ?? inferComfortPreset(prefs);
  const mix = prefs.muted ? 'muted' : (prefs.audioMix ?? 'full');
  const volPct = mix === 'muted' ? 0 : Math.round((prefs.volume ?? 0.8) * 100);
  const vw = typeof window !== 'undefined' ? Math.round(window.innerWidth || 0) : 0;
  const vh = typeof window !== 'undefined' ? Math.round(window.innerHeight || 0) : 0;
  const dpr =
    typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? Number(window.devicePixelRatio.toFixed(2))
      : 1;
  const audioState = (webAudioStateInput || 'unlocked').replace(/[^a-zA-Z0-9_-]/g, '');
  return [
    'BallVSBall v1.0',
    `Viewport:${vw}x${vh}@${dpr}xDPR`,
    `Theme:${prefs.arenaTheme ?? 'neon_grid'}`,
    `Preset:${preset}`,
    `Audio:${mix}(${volPct}%)`,
    `WebAudio:${audioState}`,
    `Shake:${prefs.screenShake}`,
    `HC:${prefs.highContrastOutlines ? '1' : '0'}`,
    `CB:${prefs.colorblindSafe ? '1' : '0'}`,
    `AutoQ:${prefs.autoQuality ? '1' : '0'}`,
    `Saver:${prefs.batterySaver ? '1' : '0'}`,
    `CleanHUD:${prefs.cleanHud ? '1' : '0'}`,
    `Haptics:${prefs.hapticsEnabled ? '1' : '0'}`,
  ].join(' | ');
}

export const ReleaseHighlightsModal: React.FC<ReleaseHighlightsModalProps> = ({
  isOpen,
  onClose,
  comfortPrefs,
  webAudioState,
}) => {
  const modalRef = useModalAccessibility(isOpen, onClose);
  const [diagCopied, setDiagCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopyDiagnostics = async () => {
    const line = buildSanitizedDiagnosticsLine(comfortPrefs, webAudioState);
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(line);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = line;
        ta.setAttribute('readonly', 'true');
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
      setDiagCopied(true);
      window.setTimeout(() => setDiagCopied(false), 1800);
    }
  };

  return (
    <div
      id="release-highlights-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-highlights-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/78 backdrop-blur-sm p-3 sm:p-5 select-none"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="esports-shadow-wrap w-full max-w-md focus:outline-none"
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="esports-frame-sm esports-frame-primary shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#0E131F] flex items-center justify-center text-[#38BDF8] shrink-0">
                    <Zap className="w-4.5 h-4.5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="release-highlights-title"
                      className="fighting-header font-esports text-xl text-white tracking-wide leading-none truncate"
                    >
                      Ball VS Ball · v1.0
                    </h2>
                    <span className="esports-cut-sm px-2 py-0.5 bg-sky-500/20 border border-sky-400/40 font-mono text-[9px] font-black uppercase tracking-wider text-sky-300 shrink-0">
                      Release
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                    Launch Highlights · Press [Esc] or click outside to close
                  </p>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  data-nav-default="true"
                  onClick={onClose}
                  aria-label="Close Release Highlights"
                  className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer transition shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            <ul className="space-y-2.5 text-xs">
              {RELEASE_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.title}
                    className="esports-cut-sm esports-slab p-3 flex items-start gap-2.5"
                  >
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${item.color}`} />
                    <div>
                      <div className="font-bold text-white">{item.title}</div>
                      <p className="text-[11px] text-slate-300 leading-snug mt-0.5">{item.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-white/10">
              <div className={`esports-frame-sm ${diagCopied ? 'esports-frame-emerald' : 'esports-frame-slab'}`}>
                <button
                  id="copy-diagnostics-btn"
                  type="button"
                  onClick={() => void handleCopyDiagnostics()}
                  title="Copy sanitized, zero-PII 1-line diagnostic summary (version, viewport, DPR, active theme/comfort presets, and Web Audio unlock state)"
                  className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                >
                  {diagCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      <span className="text-[#10B981]">Diagnostics Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span>Copy Diagnostics</span>
                    </>
                  )}
                </button>
              </div>

              <div className="esports-frame-sm esports-frame-primary shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-arena-primary esports-btn-sm min-h-[48px] px-7 py-2 text-xs cursor-pointer whitespace-nowrap leading-none"
                >
                  <span className="relative z-10">Close</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReleaseHighlightsModal;
