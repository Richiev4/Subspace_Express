# Subspace Express

An audio-reactive 3D WebGL music visualizer, demoscene effect engine, and timeline video sequencer built with React, Three.js, Butterchurn (MilkDrop), and the Web Audio API.

Drop in any audio track—or launch the built-in progressive trance synthesizer—to drive 30+ stackable 3D, shader, retro demoscene, and MilkDrop visual layers in real time, sequence multi-track effect clips along a beat-analyzed timeline, and export recordings directly from the browser up to 4K 60fps.

---

## Features

### Audio Engine & Structural Analysis
- **Local Audio Playback**: Drag-and-drop or browse audio files (`.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`, etc.) directly in the browser—processed 100% client-side.
- **Built-in Demo Synthesizer**: Procedural progressive trance loop generated via Web Audio API for instant previewing with zero external files required.
- **Real-Time FFT & Beat Sync**: Splits bass, mid, high, and overall energy with rolling averages to drive shader uniforms, motion speed, pulses, and camera dynamics.
- **Automatic Track Structure Detection**: Analyzes waveform envelopes, BPM, beat markers, and musical sections (`silence`, `fadeIn`, `beat`, `breakdown`, `buildup`, `fadeOut`) to trigger automatic state transitions between **Hyperspace Tunnel**, **Open Universe**, and **Warp Alignment**.

### 30+ Stackable Visual Effects & Demoscene Layers
Mix, reorder, and automate parameters across modular WebGL/Canvas layers:
- **Hyperspace & Environments**: Procedural cosmic tunnel (hex, circuit, and carbon textures), tunnel rings, warp portals, 3D synthwave/terrain plane, city flythrough, volumetric cloud flythrough, starfield, Milky Way sky, nebula clouds, and speed streaks.
- **Retro & Amiga Demoscene**: Copper bars, Amiga boing ball, Glenz vectors, vector bobs, plasma field, CRT/glitch post-FX, and customizable Amiga text scroller (`scroll`, `bounce`, `static`, `typewriter` with dynamic `{track}` title injection).
- **Modern Shaders & Geometry**: Fractal core, spike ball, laser beams, Tesla arcs, particle swarm, bass shockwaves, bloom glow, chromatic warp aberration, image warp, and neon art.
- **MilkDrop / Butterchurn**: Integrated WebGL MilkDrop preset renderer with bundled `butterchurn-presets`.
- **Audio Meters**: Real-time spectrum analyzer, waveform oscilloscope, and VU meter overlays.
- **Color Palettes**: Switchable themes (`Cyberpunk Neon`, `Cosmic Violet`, `Solar Flare`, `Deep Azure`).

### 3D Vector Model Builder
- Built-in interactive modal for creating and customizing 3D multi-part vector/wireframe/solid/metallic models (`cube`, `cone`, `sphere`, `cylinder`, `torus`, `tube`, `prism`) with part grouping, per-face colors/textures, and locomotion/motion presets (`fly`, `orbit`, `hover`, `spin`, `formation`).

### Timeline Sequencer & Keyframe Automation
- **Auto & Timeline Cue Modes**: Switch between fully automatic audio-driven transitions and precision timeline choreography.
- **Multi-Track Clip Editor**: Place, trim, layer, and preview individual effect clips across the track waveform with per-clip post-FX and keyframeable sliders.
- **Custom Audio Cue Markers**: Place manual markers on the waveform to trigger pulses, spikes, tunnel reversals, or direction shifts.

### In-Browser Video Export
- Record **Full Track** or **Live Session** videos directly from the canvas and audio stream via `MediaRecorder`.
- Supports **Viewport**, **720p**, **1080p**, and **4K (3840×2160)** at **30 FPS** or **60 FPS** in WebM (`vp9`/`vp8`/`h264` + `opus`) or MP4 (depending on browser codec support).

### Performance & Adaptive GPU Scaling
- Automatic GPU tier detection (`software`, `low`, `mid`, `high`) to keep frame rates smooth across integrated and discrete GPUs.

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause audio playback |
| `H` | Toggle HUD / Control Dock visibility |
| `P` | Pause / Resume visual animation |

---

## Tech Stack

- **Framework**: [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vite.dev/)
- **3D & Shaders**: [Three.js](https://threejs.org/), [Butterchurn](https://github.com/jberg/butterchurn) + `butterchurn-presets`
- **Styling & UI**: [Tailwind CSS v4](https://tailwindcss.com/), [Motion](https://motion.dev/), [Lucide Icons](https://lucide.dev/)
- **Audio & Video**: Web Audio API, `HTMLCanvasElement.captureStream()`, `MediaRecorder`

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v20+ (v22 recommended)
- `npm` or `bun`

### Installation & Local Development

```bash
# Clone the repository
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

# Install dependencies
npm install

# Start the development server (http://localhost:3000)
npm run dev
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Vite development server on port `3000` |
| `npm run build` | Builds the production bundle into `dist/` |
| `npm run preview` | Previews the production build locally |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Removes build output (`dist/`) |

---

## Deployment (GitHub Pages)

This repository includes a preconfigured GitHub Actions workflow at `.github/workflows/deploy.yml` and relative asset paths (`base: './'` in `vite.config.ts`).

1. Push your code to the `main` branch.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. The workflow will automatically build and publish `dist/` on every push to `main` (or manually via **Actions → Deploy to GitHub Pages → Run workflow**).

---

## Project Structure

```text
├── .github/workflows/deploy.yml   # GitHub Pages CI/CD pipeline
├── index.html                     # Entry HTML, fonts, and meta tags
├── vite.config.ts                 # Vite + React + Tailwind v4 config
└── src/
    ├── App.tsx                    # Root state, shortcuts, drag-and-drop, export flow
    ├── audio/                     # Web Audio engine, BPM/beat metrics & structure analyzer
    ├── components/                # Canvas host, Control Dock, Timeline Editor, Vector Builder
    ├── export/                    # MediaRecorder WebM/MP4 canvas + audio exporter
    ├── graphics/                  # Modular Three.js, shader, MilkDrop & demoscene systems
    └── types/                     # Visualizer state, effect layer & palette definitions
```

---

## Browser Compatibility

Best experienced in modern Chromium-based browsers (Chrome, Edge, Brave) or Firefox with **WebGL2** and hardware acceleration enabled. Video export codecs (VP9 WebM / H.264 MP4) depend on browser `MediaRecorder` support.
