import { UploadCloud } from 'lucide-react';

interface DragDropOverlayProps {
  visible: boolean;
}

export function DragDropOverlay({ visible }: DragDropOverlayProps) {
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Drop audio file to play"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center border-4 border-dashed border-cyan-400 bg-slate-950/85 p-6 pointer-events-none"
    >
      <div className="text-center p-8 hud-surface rounded-2xl max-w-md border-cyan-400/60">
        <UploadCloud className="w-16 h-16 mx-auto text-cyan-300 mb-4" aria-hidden="true" />
        <h3 className="font-display text-2xl font-bold text-cyan-200 tracking-wide mb-2">
          Drop Audio or MilkDrop Preset
        </h3>
        <p className="text-slate-300 text-sm">
          Release an audio track to play, or drop Winamp `.milk` presets to load them into MilkDrop 2.
        </p>
        <p className="text-xs text-cyan-300/80 mt-3 font-mono-tabular">
          Supports MP3, WAV, FLAC, OGG, M4A · MILK, JSON
        </p>
      </div>
    </div>
  );
}
