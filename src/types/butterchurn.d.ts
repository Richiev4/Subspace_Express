declare module 'butterchurn' {
  export interface ButterchurnPresetBaseVals {
    [key: string]: number;
  }

  export interface ButterchurnPresetShape {
    baseVals: Record<string, number>;
    init_eqs_str?: string;
    frame_eqs_str?: string;
  }

  export interface ButterchurnPresetWave {
    baseVals: Record<string, number>;
    init_eqs_str?: string;
    frame_eqs_str?: string;
    point_eqs_str?: string;
  }

  export interface ButterchurnPresetData {
    baseVals: ButterchurnPresetBaseVals;
    shapes: ButterchurnPresetShape[];
    waves: ButterchurnPresetWave[];
    init_eqs_str: string;
    frame_eqs_str: string;
    pixel_eqs_str: string;
    warp: string;
    comp: string;
  }

  export interface ButterchurnVisualizerOptions {
    width: number;
    height: number;
    pixelRatio?: number;
    textureRatio?: number;
    meshWidth?: number;
    meshHeight?: number;
    fps?: number;
  }

  export interface ButterchurnVisualizer {
    connectAudio(audioNode: AudioNode): void;
    disconnectAudio(audioNode: AudioNode): void;
    loadPreset(preset: ButterchurnPresetData, blendTime?: number): void;
    setRendererSize(width: number, height: number, opts?: { pixelRatio?: number; textureRatio?: number }): void;
    render(opts?: { elapsedTime?: number }): void;
  }

  export interface ButterchurnModule {
    createVisualizer(
      audioContext: AudioContext,
      canvas: HTMLCanvasElement,
      options: ButterchurnVisualizerOptions,
    ): ButterchurnVisualizer;
    default?: ButterchurnModule;
  }

  const butterchurn: ButterchurnModule;
  export default butterchurn;
}

declare module 'butterchurn-presets' {
  import type { ButterchurnPresetData } from 'butterchurn';

  export interface ButterchurnPresetsModule {
    getPresets(): Record<string, ButterchurnPresetData>;
    default?: ButterchurnPresetsModule;
  }

  const butterchurnPresets: ButterchurnPresetsModule;
  export default butterchurnPresets;
}
