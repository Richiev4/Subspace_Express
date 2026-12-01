import { Layers, X } from 'lucide-react';

interface WelcomeOverlayProps {
  onDismiss: () => void;
}

export function WelcomeOverlay({ onDismiss }: WelcomeOverlayProps) {
  return (
    <section
      aria-label="Subspace Express Splash Screen"
      onClick={onDismiss}
      className="relative self-center my-auto pointer-events-auto max-w-lg w-full max-h-full overflow-y-auto hud-surface p-5 sm:p-9 rounded-2xl text-center cursor-pointer transition hover:border-cyan-400/45"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        aria-label="Dismiss splash screen"
        className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-slate-800/80 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
        <Layers className="w-7 h-7" aria-hidden="true" />
      </div>

      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-300/85 mb-1.5">
        Audio-Reactive 3D Visual Studio
      </p>

      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mb-3 tracking-wider [text-wrap:balance]">
        Subspace <span className="text-cyan-300 font-semibold">Express</span>
      </h2>

      <p className="text-slate-300 text-sm sm:text-[15px] leading-relaxed mb-5">
        Layer audio-reactive 3D tunnels, retro demoscene visuals, modern shaders, and custom 3D
        vector models across a beat-synced multi-track timeline — with cue markers, keyframe
        automation, and direct video export.
      </p>

      <p className="text-xs text-slate-400 border-t border-slate-700/50 pt-4">
        Click <span className="text-cyan-200 font-medium">Load Audio</span> in the bottom right,
        drop an audio or project file anywhere, or click here to begin.
      </p>
    </section>
  );
}
