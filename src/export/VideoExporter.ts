export type VideoExportMode = 'full' | 'live';
export type VideoExportFps = 30 | 60;
export type VideoExportResolution = 'viewport' | '720p' | '1080p' | '4k';

export interface VideoExportSize {
  width: number;
  height: number;
}

export const VIDEO_RESOLUTION_OPTIONS: {
  id: VideoExportResolution;
  label: string;
  detail: string;
  dimensions: VideoExportSize | null;
}[] = [
  { id: 'viewport', label: 'Viewport', detail: 'Current screen', dimensions: null },
  { id: '720p', label: '720p', detail: '1280×720', dimensions: { width: 1280, height: 720 } },
  { id: '1080p', label: '1080p', detail: '1920×1080', dimensions: { width: 1920, height: 1080 } },
  { id: '4k', label: '4K', detail: '3840×2160', dimensions: { width: 3840, height: 2160 } },
];

export function resolveExportSize(resolution: VideoExportResolution): VideoExportSize | null {
  return VIDEO_RESOLUTION_OPTIONS.find((opt) => opt.id === resolution)?.dimensions ?? null;
}

function getTargetVideoBitrate(resolution: VideoExportResolution, fps: VideoExportFps): number {
  const highFps = fps === 60;
  switch (resolution) {
    case '4k':
      return highFps ? 32_000_000 : 24_000_000;
    case '1080p':
      return highFps ? 14_000_000 : 10_000_000;
    case '720p':
      return highFps ? 8_000_000 : 5_000_000;
    case 'viewport':
    default:
      return highFps ? 12_000_000 : 8_000_000;
  }
}

export interface VideoExporterOptions {
  canvas: HTMLCanvasElement;
  audioStream: MediaStream | null;
  fps: VideoExportFps;
  resolution?: VideoExportResolution;
  title?: string;
  onComplete?: (filename: string, sizeBytes: number) => void;
  onError?: (message: string) => void;
}

interface MimeCandidate {
  mimeType: string;
  extension: 'webm' | 'mp4';
}

const MIME_CANDIDATES: MimeCandidate[] = [
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=h264,opus', extension: 'webm' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/webm', extension: 'webm' },
  { mimeType: 'video/mp4', extension: 'mp4' },
];

function selectSupportedMime(): MimeCandidate | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const candidate of MIME_CANDIDATES) {
    if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

function buildExportFilename(title: string | undefined, extension: 'webm' | 'mp4'): string {
  const slug =
    (title || 'subspace-express')
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'subspace-express';
  return `${slug}.${extension}`;
}

export class VideoExporter {
  private recorder: MediaRecorder | null = null;
  private canvasStream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private extension: 'webm' | 'mp4' = 'webm';
  private mimeType = 'video/webm';
  private cancelled = false;
  private stopped = false;

  public static isSupported(canvas?: HTMLCanvasElement | null): boolean {
    if (typeof MediaRecorder === 'undefined') return false;
    if (canvas && typeof canvas.captureStream !== 'function') return false;
    return typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  }

  public start(options: VideoExporterOptions): boolean {
    const {
      canvas,
      audioStream,
      fps,
      resolution = 'viewport',
      title,
      onComplete,
      onError,
    } = options;

    if (!VideoExporter.isSupported(canvas)) {
      onError?.('Video export is not supported in this browser.');
      return false;
    }

    const mime = selectSupportedMime();
    if (!mime) {
      onError?.('No supported video recording codec was found in this browser.');
      return false;
    }

    try {
      this.cancelled = false;
      this.stopped = false;
      this.chunks = [];
      this.extension = mime.extension;
      this.mimeType = mime.mimeType || 'video/webm';

      const canvasStream = canvas.captureStream(fps);
      this.canvasStream = canvasStream;

      const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
      if (audioStream) {
        for (const audioTrack of audioStream.getAudioTracks()) {
          combinedTracks.push(audioTrack);
        }
      }
      const combinedStream = new MediaStream(combinedTracks);

      const videoBitsPerSecond = getTargetVideoBitrate(resolution, fps);
      let recorder: MediaRecorder;
      try {
        recorder = mime.mimeType
          ? new MediaRecorder(combinedStream, {
              mimeType: mime.mimeType,
              videoBitsPerSecond,
              audioBitsPerSecond: 192_000,
            })
          : new MediaRecorder(combinedStream);
      } catch {
        recorder = new MediaRecorder(combinedStream);
      }

      this.recorder = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      recorder.onerror = () => {
        this.releaseCanvasStream();
        onError?.('Video recording failed due to a browser encoder error.');
      };

      recorder.onstop = () => {
        this.releaseCanvasStream();
        if (this.cancelled) {
          this.chunks = [];
          return;
        }
        const blob = new Blob(this.chunks, { type: recorder.mimeType || this.mimeType });
        this.chunks = [];
        if (blob.size === 0) {
          onError?.('Recorded video was empty. Ensure playback is active and try again.');
          return;
        }

        const filename = buildExportFilename(title, this.extension);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        onComplete?.(filename, blob.size);
      };

      recorder.start(250);
      return true;
    } catch {
      this.releaseCanvasStream();
      onError?.('Could not initialize video capture for the 3D canvas.');
      return false;
    }
  }

  public stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        this.releaseCanvasStream();
      }
    } else {
      this.releaseCanvasStream();
    }
  }

  public cancel(): void {
    this.cancelled = true;
    this.stop();
  }

  private releaseCanvasStream(): void {
    if (this.canvasStream) {
      for (const track of this.canvasStream.getTracks()) {
        track.stop();
      }
      this.canvasStream = null;
    }
  }
}
