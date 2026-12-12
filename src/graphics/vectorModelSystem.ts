import * as THREE from 'three';
import type { CityPathGuide } from './cityFlythroughSystem';
import type { Plane3dGroundGuide } from './plane3dSystem';

import {
  THEME_PALETTES,
  type AudioMetrics,
  type FaceTextureMirrorMode,
  type PaletteConfig,
  type VectorModelDefinition,
  type VectorModelMotionMode,
  type VectorModelPart,
  type VectorModelRenderStyle,
  type VectorPartGroup,
  type VectorPartMaterialStyle,
  type VectorShapeType,
} from '../types/visualizer';

export const DEFAULT_TUBE_POINTS: [number, number, number][] = [
  [-0.9, 0, 0],
  [-0.35, 0.55, 0.15],
  [0.35, -0.35, -0.15],
  [0.9, 0.1, 0],
];

export const BUILTIN_VECTOR_MODELS: VectorModelDefinition[] = [
  {
    id: 'preset-starfighter',
    name: 'Viper Starfighter',
    category: 'preset',
    locomotionType: 'flying',
    groups: [
      {
        id: 'grp-wings',
        name: 'Wing Assembly',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      {
        id: 'grp-engines',
        name: 'Twin Thrusters',
        position: [0, 0, 0.6],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    ],
    parts: [
      {
        id: 'sf-hull',
        name: 'Main Fuselage',
        shape: 'cube',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [0.85, 0.42, 2.5],
        color: '#00f0ff',
        materialStyle: 'vector',
      },
      {
        id: 'sf-nose',
        name: 'Nose Cone',
        shape: 'cone',
        position: [0, -0.02, -1.85],
        rotation: [-90, 0, 0],
        scale: [0.75, 1.35, 0.44],
        color: '#38bdf8',
        materialStyle: 'vector',
        radialSegments: 6,
      },
      {
        id: 'sf-canopy',
        name: 'Cockpit Canopy',
        shape: 'sphere',
        position: [0, 0.28, -0.25],
        rotation: [0, 0, 0],
        scale: [0.54, 0.38, 1.05],
        color: '#ff007f',
        materialStyle: 'glow',
      },
      {
        id: 'sf-wing-l',
        name: 'Port Wing',
        shape: 'prism',
        groupId: 'grp-wings',
        position: [-1.25, -0.04, 0.25],
        rotation: [0, 18, 90],
        scale: [0.16, 1.85, 1.1],
        color: '#00f0ff',
        materialStyle: 'vector',
        radialSegments: 3,
      },
      {
        id: 'sf-wing-r',
        name: 'Starboard Wing',
        shape: 'prism',
        groupId: 'grp-wings',
        position: [1.25, -0.04, 0.25],
        rotation: [0, -18, -90],
        scale: [0.16, 1.85, 1.1],
        color: '#00f0ff',
        materialStyle: 'vector',
        radialSegments: 3,
      },
      {
        id: 'sf-fin',
        name: 'Dorsal Stabilizer',
        shape: 'prism',
        groupId: 'grp-wings',
        position: [0, 0.46, 0.88],
        rotation: [-22, 0, 0],
        scale: [0.12, 0.72, 0.7],
        color: '#a855f7',
        materialStyle: 'vector',
        radialSegments: 3,
      },
      {
        id: 'sf-eng-l',
        name: 'Left Engine Pod',
        shape: 'cylinder',
        groupId: 'grp-engines',
        position: [-0.55, 0.02, 0.35],
        rotation: [90, 0, 0],
        scale: [0.32, 1.05, 0.32],
        color: '#38bdf8',
        materialStyle: 'metallic',
      },
      {
        id: 'sf-eng-r',
        name: 'Right Engine Pod',
        shape: 'cylinder',
        groupId: 'grp-engines',
        position: [0.55, 0.02, 0.35],
        rotation: [90, 0, 0],
        scale: [0.32, 1.05, 0.32],
        color: '#38bdf8',
        materialStyle: 'metallic',
      },
      {
        id: 'sf-ring-l',
        name: 'Left Afterburner',
        shape: 'torus',
        groupId: 'grp-engines',
        position: [-0.55, 0.02, 0.92],
        rotation: [0, 0, 0],
        scale: [0.32, 0.32, 0.32],
        color: '#ff007f',
        materialStyle: 'glow',
        torusTube: 0.22,
      },
      {
        id: 'sf-ring-r',
        name: 'Right Afterburner',
        shape: 'torus',
        groupId: 'grp-engines',
        position: [0.55, 0.02, 0.92],
        rotation: [0, 0, 0],
        scale: [0.32, 0.32, 0.32],
        color: '#ff007f',
        materialStyle: 'glow',
        torusTube: 0.22,
      },
      {
        id: 'sf-strut',
        name: 'Intake Conduit',
        shape: 'tube',
        position: [0, -0.22, 0.15],
        rotation: [0, 0, 0],
        scale: [0.72, 0.45, 0.72],
        color: '#22d3ee',
        materialStyle: 'wireframe',
        tubeRadius: 0.08,
        tubePoints: [
          [-0.85, 0, 0.2],
          [-0.35, -0.2, -0.6],
          [0.35, -0.2, -0.6],
          [0.85, 0, 0.2],
        ],
      },
    ],
  },
  {
    id: 'preset-cyber-car',
    name: 'Cyber Interceptor Car',
    category: 'preset',
    locomotionType: 'vehicle',
    groups: [
      {
        id: 'grp-body',
        name: 'Chassis & Aero',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
      {
        id: 'grp-wheels',
        name: 'Wheel Set',
        position: [0, -0.32, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    ],
    parts: [
      {
        id: 'car-chassis',
        name: 'Lower Chassis',
        shape: 'cube',
        groupId: 'grp-body',
        position: [0, -0.06, 0],
        rotation: [0, 0, 0],
        scale: [1.55, 0.44, 3.3],
        color: '#ff007f',
        materialStyle: 'vector',
      },
      {
        id: 'car-cabin',
        name: 'Glass Cabin',
        shape: 'cube',
        groupId: 'grp-body',
        position: [0, 0.34, 0.15],
        rotation: [6, 0, 0],
        scale: [1.18, 0.42, 1.55],
        color: '#00f0ff',
        materialStyle: 'vector',
      },
      {
        id: 'car-hood',
        name: 'Aero Nose',
        shape: 'prism',
        groupId: 'grp-body',
        position: [0, 0.04, -1.55],
        rotation: [0, 0, 90],
        scale: [0.36, 1.48, 0.9],
        color: '#ff007f',
        materialStyle: 'vector',
        radialSegments: 3,
      },
      {
        id: 'car-spoiler',
        name: 'Rear Wing',
        shape: 'cube',
        groupId: 'grp-body',
        position: [0, 0.48, 1.48],
        rotation: [-10, 0, 0],
        scale: [1.65, 0.08, 0.38],
        color: '#00f0ff',
        materialStyle: 'glow',
      },
      {
        id: 'car-rollbar',
        name: 'Turbo Roll Pipe',
        shape: 'tube',
        groupId: 'grp-body',
        position: [0, 0.18, 0.42],
        rotation: [0, 0, 0],
        scale: [0.75, 0.65, 0.8],
        color: '#ffaa00',
        materialStyle: 'metallic',
        tubeRadius: 0.07,
        tubePoints: [
          [-0.75, -0.1, 0.5],
          [-0.55, 0.58, 0.1],
          [0.55, 0.58, 0.1],
          [0.75, -0.1, 0.5],
        ],
      },
      {
        id: 'car-wheel-fl',
        name: 'Front Left Wheel',
        shape: 'torus',
        groupId: 'grp-wheels',
        position: [-0.84, 0, -1.02],
        rotation: [0, 90, 0],
        scale: [0.68, 0.68, 0.8],
        color: '#00f0ff',
        materialStyle: 'vector',
        torusTube: 0.28,
      },
      {
        id: 'car-wheel-fr',
        name: 'Front Right Wheel',
        shape: 'torus',
        groupId: 'grp-wheels',
        position: [0.84, 0, -1.02],
        rotation: [0, 90, 0],
        scale: [0.68, 0.68, 0.8],
        color: '#00f0ff',
        materialStyle: 'vector',
        torusTube: 0.28,
      },
      {
        id: 'car-wheel-rl',
        name: 'Rear Left Wheel',
        shape: 'torus',
        groupId: 'grp-wheels',
        position: [-0.86, 0, 1.04],
        rotation: [0, 90, 0],
        scale: [0.74, 0.74, 0.9],
        color: '#00f0ff',
        materialStyle: 'vector',
        torusTube: 0.28,
      },
      {
        id: 'car-wheel-rr',
        name: 'Rear Right Wheel',
        shape: 'torus',
        groupId: 'grp-wheels',
        position: [0.86, 0, 1.04],
        rotation: [0, 90, 0],
        scale: [0.74, 0.74, 0.9],
        color: '#00f0ff',
        materialStyle: 'vector',
        torusTube: 0.28,
      },
      {
        id: 'car-headlights',
        name: 'Light Bar',
        shape: 'cylinder',
        groupId: 'grp-body',
        position: [0, -0.02, -1.66],
        rotation: [0, 0, 90],
        scale: [0.1, 1.38, 0.1],
        color: '#fde047',
        materialStyle: 'glow',
      },
    ],
  },
  {
    id: 'preset-orbital-station',
    name: 'Orbital Gyro Station',
    category: 'preset',
    locomotionType: 'flying',
    groups: [
      {
        id: 'grp-rings',
        name: 'Gyro Rings',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
      },
    ],
    parts: [
      {
        id: 'orb-core',
        name: 'Reactor Core',
        shape: 'sphere',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [0.95, 0.95, 0.95],
        color: '#ff007f',
        materialStyle: 'glow',
      },
      {
        id: 'orb-ring-1',
        name: 'Outer Ring',
        shape: 'torus',
        groupId: 'grp-rings',
        position: [0, 0, 0],
        rotation: [68, 12, 0],
        scale: [2.5, 2.5, 2.5],
        color: '#00f0ff',
        materialStyle: 'vector',
        torusTube: 0.1,
      },
      {
        id: 'orb-ring-2',
        name: 'Inner Ring',
        shape: 'torus',
        groupId: 'grp-rings',
        position: [0, 0, 0],
        rotation: [-45, 45, 0],
        scale: [1.75, 1.75, 1.75],
        color: '#a855f7',
        materialStyle: 'vector',
        torusTube: 0.12,
      },
      {
        id: 'orb-spire-top',
        name: 'North Spire',
        shape: 'cone',
        position: [0, 1.35, 0],
        rotation: [0, 0, 0],
        scale: [0.42, 1.5, 0.42],
        color: '#38bdf8',
        materialStyle: 'vector',
      },
      {
        id: 'orb-spire-bot',
        name: 'South Spire',
        shape: 'cone',
        position: [0, -1.35, 0],
        rotation: [180, 0, 0],
        scale: [0.42, 1.5, 0.42],
        color: '#38bdf8',
        materialStyle: 'vector',
      },
      {
        id: 'orb-conduit',
        name: 'Energy Conduit',
        shape: 'tube',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1.1, 1.1, 1.1],
        color: '#fde047',
        materialStyle: 'wireframe',
        tubeRadius: 0.08,
        tubePoints: [
          [-1.3, 0, 0],
          [-0.6, 1.1, 0.6],
          [0.6, -1.1, -0.6],
          [1.3, 0, 0],
        ],
      },
    ],
  },
];

export function createDefaultVectorPart(
  shape: VectorShapeType,
  index = 1,
  color = '#00f0ff',
): VectorModelPart {
  const labels: Record<VectorShapeType, string> = {
    cube: 'Cube',
    cone: 'Cone',
    sphere: 'Sphere',
    cylinder: 'Cylinder',
    torus: 'Torus',
    tube: 'Tube',
    prism: 'Prism',
    frontMarker: 'Front Point',
  };
  const isFrontMarker = shape === 'frontMarker';
  return {
    id: `part-${shape}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: isFrontMarker ? 'Front Point' : `${labels[shape]} ${index}`,
    shape,
    position: isFrontMarker ? [0, 0, -2] : [0, 0, 0],
    rotation: [0, 0, 0],
    scale: isFrontMarker ? [0.45, 0.45, 0.45] : shape === 'tube' ? [1, 1, 1] : [0.9, 0.9, 0.9],
    color: isFrontMarker ? '#a3e635' : color,
    materialStyle: isFrontMarker ? 'wireframe' : 'vector',
    radialSegments: shape === 'prism' ? 3 : 18,
    torusTube: shape === 'torus' ? 0.22 : undefined,
    tubeRadius: shape === 'tube' ? 0.12 : undefined,
    tubePoints: shape === 'tube' ? DEFAULT_TUBE_POINTS.map((p) => [...p] as [number, number, number]) : undefined,
  };
}

export function cloneVectorModel(
  model: VectorModelDefinition,
  overrides?: Partial<VectorModelDefinition>,
): VectorModelDefinition {
  return {
    id: overrides?.id ?? model.id,
    name: overrides?.name ?? model.name,
    category: overrides?.category ?? model.category ?? 'custom',
    locomotionType: overrides?.locomotionType ?? model.locomotionType ?? 'flying',
    faceCamera: overrides?.faceCamera ?? model.faceCamera,
    groups: (model.groups ?? []).map((g) => ({
      ...g,
      position: [...g.position] as [number, number, number],
      rotation: [...g.rotation] as [number, number, number],
      scale: [...g.scale] as [number, number, number],
    })),
    parts: model.parts.map((p) => ({
      ...p,
      position: [...p.position] as [number, number, number],
      rotation: [...p.rotation] as [number, number, number],
      scale: [...p.scale] as [number, number, number],
      tubePoints: p.tubePoints?.map((pt) => [...pt] as [number, number, number]),
      tubePointScales: p.tubePointScales ? [...p.tubePointScales] : undefined,
      tubePointRotations: p.tubePointRotations?.map((r) => [...r] as [number, number, number]),
      faceTextures: p.faceTextures ? { ...p.faceTextures } : undefined,
      faceTextureMirrors: p.faceTextureMirrors ? { ...p.faceTextureMirrors } : undefined,
      faceColors: p.faceColors ? { ...p.faceColors } : undefined,
    })),
    ...overrides,
  };
}

export function getAllAvailableVectorModels(
  customModels: VectorModelDefinition[] = [],
): VectorModelDefinition[] {
  const byId = new Map<string, VectorModelDefinition>();
  for (const preset of BUILTIN_VECTOR_MODELS) {
    byId.set(preset.id, preset);
  }
  for (const custom of customModels) {
    byId.set(custom.id, custom);
  }
  return Array.from(byId.values());
}

export function resolveVectorModel(
  modelId?: string,
  customModels: VectorModelDefinition[] = [],
): VectorModelDefinition {
  if (modelId) {
    const custom = customModels.find((m) => m.id === modelId);
    if (custom) return custom;
    const preset = BUILTIN_VECTOR_MODELS.find((m) => m.id === modelId);
    if (preset) return preset;
  }
  return BUILTIN_VECTOR_MODELS[0];
}

export function buildPartGeometry(part: VectorModelPart): THREE.BufferGeometry {
  const segs = Math.max(3, Math.min(48, Math.round(part.radialSegments ?? (part.shape === 'prism' ? 3 : 18))));
  switch (part.shape) {
    case 'cube':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, segs, 1);
    case 'sphere':
      return new THREE.SphereGeometry(0.5, segs, Math.max(8, Math.round(segs * 0.7)));
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, segs, 1);
    case 'prism':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, Math.max(3, Math.min(8, segs)), 1);
    case 'torus':
      return new THREE.TorusGeometry(
        0.5,
        Math.max(0.05, Math.min(0.45, part.torusTube ?? 0.2)),
        12,
        Math.max(12, segs),
      );
    case 'tube': {
      const pts =
        part.tubePoints && part.tubePoints.length >= 2 ? part.tubePoints : DEFAULT_TUBE_POINTS;
      const curve = new THREE.CatmullRomCurve3(
        pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      );
      const tubularSegments = Math.max(28, pts.length * 8);
      const radialSegments = 10;
      const tubeGeo = new THREE.TubeGeometry(
        curve,
        tubularSegments,
        Math.max(0.03, Math.min(0.45, part.tubeRadius ?? 0.12)),
        radialSegments,
        false,
      );
      const scales = pts.map((_, idx) =>
        Math.max(0.15, Math.min(4, part.tubePointScales?.[idx] ?? 1)),
      );
      const rots = pts.map((_, idx) => part.tubePointRotations?.[idx] ?? [0, 0, 0]);
      const hasCustomScale = scales.some((s) => Math.abs(s - 1) > 0.001);
      const hasCustomRot = rots.some(
        (r) => Math.abs(r[0]) > 0.05 || Math.abs(r[1]) > 0.05 || Math.abs(r[2]) > 0.05,
      );

      if ((hasCustomScale || hasCustomRot) && pts.length >= 2) {
        const ctrlU: number[] = [0];
        let totalChord = 0;
        const chordLens: number[] = [0];
        for (let k = 1; k < pts.length; k++) {
          const dx = pts[k][0] - pts[k - 1][0];
          const dy = pts[k][1] - pts[k - 1][1];
          const dz = pts[k][2] - pts[k - 1][2];
          totalChord += Math.hypot(dx, dy, dz);
          chordLens.push(totalChord);
        }
        for (let k = 1; k < pts.length; k++) {
          ctrlU.push(
            totalChord > 1e-5
              ? chordLens[k] / totalChord
              : k / Math.max(1, pts.length - 1),
          );
        }

        const quats = hasCustomRot
          ? rots.map((r) =>
              new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                  THREE.MathUtils.degToRad(r[0]),
                  THREE.MathUtils.degToRad(r[1]),
                  THREE.MathUtils.degToRad(r[2]),
                ),
              ),
            )
          : [];

        const evalSegmentAtU = (u: number): { k: number; smooth: number } => {
          const last = ctrlU.length - 1;
          if (u <= ctrlU[0]) return { k: 0, smooth: 0 };
          if (u >= ctrlU[last]) return { k: Math.max(0, last - 1), smooth: 1 };
          for (let k = 0; k < last; k++) {
            if (u <= ctrlU[k + 1]) {
              const span = ctrlU[k + 1] - ctrlU[k];
              const t = span > 1e-5 ? (u - ctrlU[k]) / span : 0;
              return { k, smooth: t * t * (3 - 2 * t) };
            }
          }
          return { k: Math.max(0, last - 1), smooth: 1 };
        };

        const posAttr = tubeGeo.getAttribute('position') as THREE.BufferAttribute;
        const ringStride = radialSegments + 1;
        if (posAttr.count === (tubularSegments + 1) * ringStride) {
          const center = new THREE.Vector3();
          const offset = new THREE.Vector3();
          const ringQuat = new THREE.Quaternion();
          for (let i = 0; i <= tubularSegments; i++) {
            const u = i / tubularSegments;
            curve.getPointAt(u, center);
            const { k, smooth } = evalSegmentAtU(u);
            const s = hasCustomScale
              ? scales[k] + (scales[k + 1] - scales[k]) * smooth
              : 1;
            if (hasCustomRot) {
              ringQuat.copy(quats[k]).slerp(quats[k + 1], smooth);
            }
            const baseIdx = i * ringStride;
            for (let j = 0; j < ringStride; j++) {
              const vIdx = baseIdx + j;
              offset.set(
                (posAttr.getX(vIdx) - center.x) * s,
                (posAttr.getY(vIdx) - center.y) * s,
                (posAttr.getZ(vIdx) - center.z) * s,
              );
              if (hasCustomRot) {
                offset.applyQuaternion(ringQuat);
              }
              posAttr.setXYZ(
                vIdx,
                center.x + offset.x,
                center.y + offset.y,
                center.z + offset.z,
              );
            }
          }
          posAttr.needsUpdate = true;
          tubeGeo.computeVertexNormals();
        }
      }
      return tubeGeo;
    }
    case 'frontMarker':
      return new THREE.OctahedronGeometry(0.5, 0);
  }
}

export interface VectorShapeFaceDescriptor {
  index: number;
  label: string;
}

export function getShapeFaceDescriptors(
  shape: VectorShapeType,
): VectorShapeFaceDescriptor[] {
  switch (shape) {
    case 'cube':
      return [
        { index: 0, label: '+X Right' },
        { index: 1, label: '-X Left' },
        { index: 2, label: '+Y Top' },
        { index: 3, label: '-Y Bottom' },
        { index: 4, label: '+Z Front' },
        { index: 5, label: '-Z Back' },
      ];
    case 'cylinder':
    case 'prism':
      return [
        { index: 0, label: 'Side Wrap' },
        { index: 1, label: 'Top Cap' },
        { index: 2, label: 'Bottom Cap' },
      ];
    case 'cone':
      // ConeGeometry extends CylinderGeometry(0, r, ...), keeping bottom cap at materialIndex 2
      return [
        { index: 0, label: 'Cone Wrap' },
        { index: 2, label: 'Base Cap' },
      ];
    case 'sphere':
    case 'torus':
    case 'tube':
      return [{ index: 0, label: 'Surface' }];
    case 'frontMarker':
      return [];
  }
}

const vectorFaceTextureCache = new Map<string, THREE.Texture>();

function getVectorFaceTexture(
  dataUrl: string,
  mirrorMode: FaceTextureMirrorMode = 'none',
): THREE.Texture {
  const cacheKey = `${mirrorMode}|${dataUrl}`;
  const existing = vectorFaceTextureCache.get(cacheKey);
  if (existing) return existing;

  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (mirrorMode === 'mirrorX') {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(2, 1);
  } else if (mirrorMode === 'mirrorY') {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(1, 2);
  } else if (mirrorMode === 'mirrorXY') {
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.MirroredRepeatWrapping;
    tex.repeat.set(2, 2);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(1, 1);
  }
  img.onload = () => {
    tex.needsUpdate = true;
  };
  img.src = dataUrl;
  if (img.complete && img.naturalWidth > 0) {
    tex.needsUpdate = true;
  }

  vectorFaceTextureCache.set(cacheKey, tex);
  return tex;
}

function createPartStyleMaterial(
  style: VectorPartMaterialStyle,
  partCol: THREE.Color,
  isSelected: boolean,
  baseOpacity: number,
  depthTest: boolean,
): THREE.Material {
  if (style === 'wireframe') {
    return new THREE.MeshBasicMaterial({
      color: partCol,
      wireframe: true,
      transparent: true,
      opacity: Math.min(1, 0.35 * baseOpacity),
      depthTest,
      depthWrite: false,
    });
  }
  if (style === 'vector') {
    return new THREE.MeshStandardMaterial({
      color: partCol,
      emissive: partCol,
      emissiveIntensity: isSelected ? 0.65 : 0.28,
      roughness: 0.38,
      metalness: 0.35,
      transparent: true,
      opacity: Math.min(1, 0.42 * baseOpacity),
      depthTest,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  if (style === 'metallic') {
    return new THREE.MeshStandardMaterial({
      color: partCol,
      emissive: partCol,
      emissiveIntensity: isSelected ? 0.45 : 0.08,
      roughness: 0.16,
      metalness: 0.9,
      transparent: baseOpacity < 0.99,
      opacity: baseOpacity,
      depthTest,
    });
  }
  if (style === 'glow') {
    return new THREE.MeshStandardMaterial({
      color: partCol,
      emissive: partCol,
      emissiveIntensity: isSelected ? 2.2 : 1.5,
      roughness: 0.25,
      metalness: 0.2,
      transparent: baseOpacity < 0.99,
      opacity: baseOpacity,
      depthTest,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: partCol,
    emissive: partCol,
    emissiveIntensity: isSelected ? 0.4 : 0.1,
    roughness: 0.45,
    metalness: 0.25,
    transparent: baseOpacity < 0.99,
    opacity: baseOpacity,
    depthTest,
  });
}

function createTexturedFaceMaterial(
  dataUrl: string,
  mirrorMode: FaceTextureMirrorMode,
  style: VectorPartMaterialStyle,
  isSelected: boolean,
  baseOpacity: number,
  depthTest: boolean,
  tintColor?: string,
): THREE.MeshStandardMaterial {
  const tex = getVectorFaceTexture(dataUrl, mirrorMode);
  const isGlow = style === 'glow';
  const baseTint = tintColor ? new THREE.Color(tintColor) : new THREE.Color(0xffffff);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: baseTint,
    emissive: isGlow
      ? baseTint.clone()
      : isSelected
        ? new THREE.Color(0x22d3ee)
        : new THREE.Color(0x000000),
    emissiveMap: isGlow ? tex : null,
    emissiveIntensity: isGlow ? (isSelected ? 1.5 : 1.0) : isSelected ? 0.2 : 0,
    roughness: style === 'metallic' ? 0.22 : 0.45,
    metalness: style === 'metallic' ? 0.35 : 0.08,
    transparent: true,
    opacity: baseOpacity,
    depthTest,
    depthWrite: baseOpacity >= 0.99,
    side: THREE.DoubleSide,
  });
  mat.userData.hasFaceTexture = true;
  return mat;
}

export interface BuiltVectorModelHandle {
  root: THREE.Group;
  partObjects: Map<string, THREE.Object3D>;
  materials: THREE.Material[];
  lineMaterials: THREE.LineBasicMaterial[];
  bottomOffset: number;
  dispose: () => void;
}

export function buildCompositeVectorModel(
  model: VectorModelDefinition,
  options: {
    renderStyle?: VectorModelRenderStyle;
    edgeColorOverride?: string;
    selectedPartId?: string | null;
    opacity?: number;
    depthTest?: boolean;
    renderOrder?: number;
    showHelpers?: boolean;
  } = {},
): BuiltVectorModelHandle {
  const root = new THREE.Group();
  const partObjects = new Map<string, THREE.Object3D>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const lineMaterials: THREE.LineBasicMaterial[] = [];

  const renderStyle = options.renderStyle ?? 'part';
  const baseOpacity = options.opacity ?? 1.0;
  const depthTest = options.depthTest ?? true;
  const renderOrder = options.renderOrder ?? 0;
  const showHelpers = options.showHelpers ?? false;

  const groupMap = new Map<string, THREE.Group>();
  for (const grp of model.groups ?? []) {
    const gObj = new THREE.Group();
    gObj.name = grp.name;
    gObj.position.set(grp.position[0], grp.position[1], grp.position[2]);
    gObj.rotation.set(
      THREE.MathUtils.degToRad(grp.rotation[0]),
      THREE.MathUtils.degToRad(grp.rotation[1]),
      THREE.MathUtils.degToRad(grp.rotation[2]),
    );
    gObj.scale.set(grp.scale[0], grp.scale[1], grp.scale[2]);
    root.add(gObj);
    groupMap.set(grp.id, gObj);
  }

  for (const part of model.parts) {
    if (part.shape === 'frontMarker' && !showHelpers) {
      continue;
    }
    const geo = buildPartGeometry(part);
    geometries.push(geo);

    const effectiveStyle: VectorPartMaterialStyle =
      renderStyle === 'part'
        ? part.materialStyle ?? 'vector'
        : (renderStyle as VectorPartMaterialStyle);

    const partCol = new THREE.Color(part.color || '#00f0ff');
    const edgeCol = options.edgeColorOverride
      ? new THREE.Color(options.edgeColorOverride)
      : partCol.clone().lerp(new THREE.Color('#ffffff'), 0.25);

    const isSelected = Boolean(options.selectedPartId && options.selectedPartId === part.id);
    const partHolder = new THREE.Group();
    partHolder.name = part.name;
    partHolder.userData.partId = part.id;
    partHolder.position.set(part.position[0], part.position[1], part.position[2]);
    partHolder.rotation.set(
      THREE.MathUtils.degToRad(part.rotation[0]),
      THREE.MathUtils.degToRad(part.rotation[1]),
      THREE.MathUtils.degToRad(part.rotation[2]),
    );
    partHolder.scale.set(
      Math.max(0.05, part.scale[0]),
      Math.max(0.05, part.scale[1]),
      Math.max(0.05, part.scale[2]),
    );

    const faceTexMap = part.faceTextures ?? {};
    const faceMirrorMap = part.faceTextureMirrors ?? {};
    const faceColorMap = part.faceColors ?? {};
    const validFaces = getShapeFaceDescriptors(part.shape);
    const hasAnyFaceTexture = validFaces.some((f) => Boolean(faceTexMap[f.index]));
    const hasAnyFaceColor = validFaces.some((f) => Boolean(faceColorMap[f.index]));
    const hasAnyFaceOverride = hasAnyFaceTexture || hasAnyFaceColor;

    let meshMaterial: THREE.Material | THREE.Material[];
    if (hasAnyFaceOverride && geo.groups.length > 0) {
      const maxMatIndex = geo.groups.reduce(
        (acc, g) => Math.max(acc, g.materialIndex ?? 0),
        0,
      );
      const matArray: THREE.Material[] = [];
      for (let i = 0; i <= maxMatIndex; i++) {
        const texUrl = faceTexMap[i];
        const mirrorMode = faceMirrorMap[i] ?? 'none';
        const faceColorHex = faceColorMap[i];
        const faceCol = faceColorHex ? new THREE.Color(faceColorHex) : partCol;
        const m = texUrl
          ? createTexturedFaceMaterial(
              texUrl,
              mirrorMode,
              effectiveStyle,
              isSelected,
              baseOpacity,
              depthTest,
              faceColorHex,
            )
          : createPartStyleMaterial(effectiveStyle, faceCol, isSelected, baseOpacity, depthTest);
        materials.push(m);
        matArray.push(m);
      }
      meshMaterial = matArray;
    } else if (hasAnyFaceOverride && (faceTexMap[0] || faceColorMap[0])) {
      const m = faceTexMap[0]
        ? createTexturedFaceMaterial(
            faceTexMap[0],
            faceMirrorMap[0] ?? 'none',
            effectiveStyle,
            isSelected,
            baseOpacity,
            depthTest,
            faceColorMap[0],
          )
        : createPartStyleMaterial(
            effectiveStyle,
            new THREE.Color(faceColorMap[0]),
            isSelected,
            baseOpacity,
            depthTest,
          );
      materials.push(m);
      meshMaterial = m;
    } else {
      const m = createPartStyleMaterial(
        effectiveStyle,
        partCol,
        isSelected,
        baseOpacity,
        depthTest,
      );
      materials.push(m);
      meshMaterial = m;
    }

    const bodyMesh = new THREE.Mesh(geo, meshMaterial);
    bodyMesh.userData.partId = part.id;
    bodyMesh.renderOrder = renderOrder;
    partHolder.add(bodyMesh);

    if (
      effectiveStyle === 'wireframe' ||
      effectiveStyle === 'vector' ||
      isSelected
    ) {
      const edgeAngle = effectiveStyle === 'vector' ? 16 : 18;
      const edgeGeo = new THREE.EdgesGeometry(geo, edgeAngle);
      geometries.push(edgeGeo);
      const lineMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0xffffff : edgeCol,
        transparent: true,
        opacity: Math.min(1, (effectiveStyle === 'vector' ? 0.96 : 0.95) * baseOpacity),
        depthTest,
      });
      lineMaterials.push(lineMat);
      const edges = new THREE.LineSegments(edgeGeo, lineMat);
      edges.userData.partId = part.id;
      edges.renderOrder = renderOrder + 1;
      partHolder.add(edges);
    }

    partObjects.set(part.id, partHolder);
    const parentGroup = part.groupId ? groupMap.get(part.groupId) : undefined;
    (parentGroup ?? root).add(partHolder);
  }

  root.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(root);
  const bottomOffset = Number.isFinite(bbox.min.y) ? Math.max(0.05, -bbox.min.y) : 0.5;

  return {
    root,
    partObjects,
    materials,
    lineMaterials,
    bottomOffset,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      lineMaterials.forEach((m) => m.dispose());
    },
  };
}

export interface VectorModelTunnelGuide {
  active: boolean;
  radius: number;
  sampleSpineAhead: (
    distanceAhead: number,
    outPos: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
    outForward: THREE.Vector3,
  ) => boolean;
}

export interface VectorModelSystemUpdateParams {
  enabled: boolean;
  camera: THREE.PerspectiveCamera;
  delta: number;
  elapsed: number;
  metrics: AudioMetrics;
  reducedMotion: boolean;
  palette: PaletteConfig;
  customModels: VectorModelDefinition[];
  modelId?: string;
  motionMode?: VectorModelMotionMode;
  renderStyle?: VectorModelRenderStyle;
  scale?: number;
  count?: number;
  speed?: number;
  distance?: number;
  audioPulse?: number;
  intensity?: number;
  reactivity?: number;
  edgeColor?: string;
  faceCamera?: boolean;
  cityGuide?: CityPathGuide;
  planeGuide?: Plane3dGroundGuide;
  tunnelGuide?: VectorModelTunnelGuide;
  renderOrder: number;
  depthTest: boolean;
}

const MAX_VECTOR_INSTANCES = 6;
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _cityFwd = new THREE.Vector3();
const _cityRight = new THREE.Vector3();
const _cityUp = new THREE.Vector3();
const _spinePos = new THREE.Vector3();
const _spineFwd = new THREE.Vector3();
const _spineRight = new THREE.Vector3();
const _spineUp = new THREE.Vector3();
const _wallUp = new THREE.Vector3();
const _wallRight = new THREE.Vector3();
const _cityBasis = new THREE.Matrix4();
const _lookMat = new THREE.Matrix4();
const _frontDir = new THREE.Vector3();
const _negZ = new THREE.Vector3(0, 0, -1);
const _frontAlignQuat = new THREE.Quaternion();
const _groupEuler = new THREE.Euler();

export function resolveModelFrontDirection(
  model: VectorModelDefinition,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const marker = model.parts.find((p) => p.shape === 'frontMarker');
  if (!marker) {
    return out.set(0, 0, -1);
  }
  out.set(marker.position[0], marker.position[1], marker.position[2]);
  if (marker.groupId) {
    const grp = (model.groups ?? []).find((g) => g.id === marker.groupId);
    if (grp) {
      out.multiply(new THREE.Vector3(grp.scale[0], grp.scale[1], grp.scale[2]));
      _groupEuler.set(
        THREE.MathUtils.degToRad(grp.rotation[0]),
        THREE.MathUtils.degToRad(grp.rotation[1]),
        THREE.MathUtils.degToRad(grp.rotation[2]),
      );
      out.applyEuler(_groupEuler);
      out.add(new THREE.Vector3(grp.position[0], grp.position[1], grp.position[2]));
    }
  }
  if (out.lengthSq() > 1e-4) {
    return out.normalize();
  }
  _groupEuler.set(
    THREE.MathUtils.degToRad(marker.rotation[0]),
    THREE.MathUtils.degToRad(marker.rotation[1]),
    THREE.MathUtils.degToRad(marker.rotation[2]),
  );
  return out.set(0, 0, -1).applyEuler(_groupEuler).normalize();
}

export function createVectorModelSystem(scene: THREE.Scene) {
  const container = new THREE.Group();
  container.visible = false;
  scene.add(container);

  let builtHandles: BuiltVectorModelHandle[] = [];
  let lastBuildSig = '';
  let lastOrder = 55;
  let lastDepthTest = true;

  const rebuildInstances = (
    model: VectorModelDefinition,
    count: number,
    renderStyle: VectorModelRenderStyle,
    edgeColor: string | undefined,
  ) => {
    builtHandles.forEach((h) => {
      container.remove(h.root);
      h.dispose();
    });
    builtHandles = [];
    for (let i = 0; i < count; i++) {
      const handle = buildCompositeVectorModel(model, {
        renderStyle,
        edgeColorOverride: edgeColor,
        renderOrder: lastOrder,
        depthTest: lastDepthTest,
      });
      container.add(handle.root);
      builtHandles.push(handle);
    }
  };

  const applyLayerStyling = (renderOrder: number, depthTest: boolean, opacity: number) => {
    for (const h of builtHandles) {
      h.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments) {
          obj.renderOrder = (obj as THREE.LineSegments).isLineSegments
            ? renderOrder + 1
            : renderOrder;
        }
      });
      for (const m of h.materials) {
        m.depthTest = depthTest;
        const std = m as THREE.MeshStandardMaterial;
        const hasFaceTex = Boolean(m.userData?.hasFaceTexture);
        const baseOp = !hasFaceTex && std.depthWrite === false ? 0.42 : 1.0;
        if (hasFaceTex || opacity < 0.99 || std.depthWrite === false) {
          m.transparent = true;
          m.opacity = Math.min(1, baseOp * opacity);
        } else {
          m.transparent = false;
          m.opacity = 1;
        }
      }
      for (const lm of h.lineMaterials) {
        lm.depthTest = depthTest;
        lm.opacity = Math.min(1, 0.95 * opacity);
      }
    }
  };

  return {
    group: container,
    update(params: VectorModelSystemUpdateParams) {
      const {
        enabled,
        camera,
        elapsed,
        metrics,
        reducedMotion,
        customModels,
        modelId,
        motionMode = 'fly',
        renderStyle = 'part',
        scale = 1.0,
        count = 1,
        speed = 1.0,
        distance = 1.0,
        audioPulse = 1.0,
        intensity = 1.0,
        reactivity = 1.0,
        edgeColor,
        faceCamera,
        cityGuide,
        planeGuide,
        tunnelGuide,
        renderOrder,
        depthTest,
      } = params;

      container.visible = enabled && intensity > 0.01;
      if (!container.visible) return;

      const model = resolveVectorModel(modelId, customModels);
      const isVehicle = (model.locomotionType ?? 'flying') === 'vehicle';
      const clampedCount = Math.max(1, Math.min(MAX_VECTOR_INSTANCES, Math.round(count)));
      const sig = `${model.id}|${model.parts.length}|${JSON.stringify(model.parts)}|${JSON.stringify(model.groups ?? [])}|${clampedCount}|${renderStyle}|${edgeColor ?? ''}`;
      if (sig !== lastBuildSig) {
        lastBuildSig = sig;
        rebuildInstances(model, clampedCount, renderStyle, edgeColor);
      }

      if (renderOrder !== lastOrder || depthTest !== lastDepthTest) {
        lastOrder = renderOrder;
        lastDepthTest = depthTest;
      }
      applyLayerStyling(renderOrder, depthTest, Math.min(1, intensity));

      camera.getWorldDirection(_camForward);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

      const shouldFaceCamera = faceCamera ?? model.faceCamera ?? false;
      if (shouldFaceCamera) {
        resolveModelFrontDirection(model, _frontDir);
        _frontAlignQuat.setFromUnitVectors(_frontDir, _negZ);
      }

      const t = (reducedMotion ? 0 : elapsed) * speed;
      const pulse =
        1 +
        (reducedMotion ? 0 : metrics.bassEnergy * 0.24 * reactivity * audioPulse);
      const effectiveScale = scale * pulse;
      const baseDist = 14 * distance;
      const inCity = Boolean(cityGuide?.active);
      const onPlane = !inCity && Boolean(planeGuide?.active);
      const inTunnel = !inCity && !onPlane && Boolean(tunnelGuide?.active);
      const safeLatLimit = inCity && cityGuide ? Math.max(3, cityGuide.avenueHalfWidth * 0.62) : 6;

      for (let i = 0; i < builtHandles.length; i++) {
        const handle = builtHandles[i];
        const root = handle.root;
        const phase = (i / Math.max(1, builtHandles.length)) * Math.PI * 2;
        root.scale.setScalar(effectiveScale);
        const groundClearance = handle.bottomOffset * effectiveScale;
        const suspensionBounce = reducedMotion
          ? 0
          : Math.abs(Math.sin(t * 5.2 + phase)) * 0.04 +
            metrics.bassEnergy * 0.14 * reactivity * audioPulse;

        let placedByEnvironment = false;

        if (inCity && cityGuide) {
          placedByEnvironment = true;
          if (isVehicle) {
            // Grounded vehicle driving flush on the city boulevard street
            let ahead = baseDist;
            let lat = 0;
            let steerYaw = 0;
            let bodyRoll = 0;

            if (motionMode === 'orbit') {
              const angle = t * 0.85 + phase;
              ahead = Math.max(8, baseDist * 1.1 + Math.sin(angle) * 5.0 * distance);
              lat = Math.cos(angle) * Math.min(safeLatLimit, (4.2 + (i % 2) * 1.8) * distance);
              steerYaw = Math.sin(angle) * 0.28;
              bodyRoll = Math.sin(angle) * 0.06;
            } else if (motionMode === 'hover') {
              const spreadX =
                builtHandles.length === 1
                  ? 0
                  : (i - (builtHandles.length - 1) / 2) * 3.8 * scale;
              lat = Math.max(-safeLatLimit, Math.min(safeLatLimit, spreadX));
              steerYaw = Math.sin(t * 0.55 + phase) * 0.12;
            } else if (motionMode === 'spin') {
              const spreadX =
                builtHandles.length === 1
                  ? 0
                  : (i - (builtHandles.length - 1) / 2) * 4.0 * scale;
              lat = Math.max(-safeLatLimit, Math.min(safeLatLimit, spreadX));
              steerYaw = t * 1.15 + phase;
            } else if (motionMode === 'formation') {
              const rank = Math.ceil(i / 2);
              const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
              ahead = baseDist * 1.1 + rank * 4.8;
              lat = Math.max(
                -safeLatLimit,
                Math.min(safeLatLimit, side * rank * 3.0 * scale + Math.sin(t * 0.8) * 1.1),
              );
              steerYaw = -Math.cos(t * 0.8) * 0.14;
              bodyRoll = -Math.cos(t * 0.8) * 0.04;
            } else {
              // 'fly' -> street-cruising lane weave down the boulevard
              const driveCycle = (t * 0.24 + i / Math.max(1, builtHandles.length)) % 1;
              ahead = Math.max(8.5, baseDist * (0.88 + Math.sin(driveCycle * Math.PI) * 1.1));
              lat = Math.sin(t * 1.05 + phase) * safeLatLimit * 0.78;
              steerYaw = Math.cos(t * 1.05 + phase) * -0.22;
              bodyRoll = Math.cos(t * 1.05 + phase) * -0.06;
            }

            cityGuide.sampleAhead(ahead, lat, 0, _targetPos, _cityFwd, _cityRight, _cityUp);
            _targetPos.y = cityGuide.groundY + groundClearance + suspensionBounce;
            root.position.copy(_targetPos);
            _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
            root.quaternion.setFromRotationMatrix(_cityBasis);
            root.rotateY(steerYaw);
            if (bodyRoll !== 0) root.rotateZ(bodyRoll);
          } else {
            // Flying model: cruise and bank dynamically through the city canyon above the street
            const minFlyY = cityGuide.groundY + groundClearance + 2.6;
            if (motionMode === 'orbit') {
              const angle = t * 0.9 + phase;
              const ahead = baseDist * 1.15 + Math.sin(angle) * 5.0 * distance;
              const lat = Math.cos(angle) * Math.min(safeLatLimit, (4.2 + (i % 2) * 2.0) * distance);
              const vert = Math.sin(angle * 0.8) * 2.6;
              cityGuide.sampleAhead(ahead, lat, vert, _targetPos, _cityFwd, _cityRight, _cityUp);
              _targetPos.y = Math.max(minFlyY, _targetPos.y);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateZ(-Math.cos(angle) * 0.42);
            } else if (motionMode === 'hover') {
              const spreadX =
                builtHandles.length === 1
                  ? 0
                  : (i - (builtHandles.length - 1) / 2) * 3.8 * scale;
              const bob = Math.sin(t * 1.4 + phase) * 0.75;
              cityGuide.sampleAhead(
                baseDist,
                Math.max(-safeLatLimit, Math.min(safeLatLimit, spreadX)),
                bob,
                _targetPos,
                _cityFwd,
                _cityRight,
                _cityUp,
              );
              _targetPos.y = Math.max(minFlyY, _targetPos.y);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(Math.sin(t * 0.55 + phase) * 0.3);
            } else if (motionMode === 'spin') {
              const spreadX =
                builtHandles.length === 1
                  ? 0
                  : (i - (builtHandles.length - 1) / 2) * 4.0 * scale;
              cityGuide.sampleAhead(
                baseDist,
                Math.max(-safeLatLimit, Math.min(safeLatLimit, spreadX)),
                0,
                _targetPos,
                _cityFwd,
                _cityRight,
                _cityUp,
              );
              _targetPos.y = Math.max(minFlyY, _targetPos.y);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(t * 0.9 + phase);
              root.rotateX(t * 0.45 + phase * 0.5);
            } else if (motionMode === 'formation') {
              const rank = Math.ceil(i / 2);
              const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
              const ahead = baseDist * 1.15 + rank * 4.4;
              const lat = side * rank * 3.2 * scale + Math.sin(t * 0.85) * 1.4;
              const vert = Math.sin(t * 1.6 + i * 0.9) * 0.55 - rank * 0.3;
              cityGuide.sampleAhead(
                ahead,
                Math.max(-safeLatLimit, Math.min(safeLatLimit, lat)),
                vert,
                _targetPos,
                _cityFwd,
                _cityRight,
                _cityUp,
              );
              _targetPos.y = Math.max(minFlyY, _targetPos.y);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateZ(Math.cos(t * 0.85) * 0.25);
            } else {
              // 'fly': dynamic canyon weave ahead of the camera, banking into turns
              const flyCycle = (t * 0.28 + i / Math.max(1, builtHandles.length)) % 1;
              const ahead = Math.max(9.0, baseDist * (0.85 + Math.sin(flyCycle * Math.PI) * 1.35));
              const lat = Math.sin(t * 1.25 + phase) * safeLatLimit * 0.82;
              const vert = Math.cos(t * 0.92 + phase) * 3.2;
              cityGuide.sampleAhead(ahead, lat, vert, _targetPos, _cityFwd, _cityRight, _cityUp);
              _targetPos.y = Math.max(minFlyY, _targetPos.y);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(Math.cos(t * 1.25 + phase) * -0.22);
              root.rotateZ(Math.cos(t * 1.25 + phase) * -0.45);
            }
          }
        } else if (onPlane && planeGuide) {
          let ahead = baseDist;
          let lat = 0;
          let yaw = 0;
          let roll = 0;
          let flyAltitude = Math.min(
            planeGuide.mirror ? Math.max(2.2, planeGuide.elevation * 0.65) : 7.5,
            Math.max(3.2, planeGuide.elevation * 0.58),
          );

          if (motionMode === 'orbit') {
            const angle = t * 0.85 + phase;
            const orbitR = (4.2 + (i % 2) * 2.0) * distance;
            ahead = Math.max(7.5, baseDist * 1.15 + Math.sin(angle) * orbitR * 0.6);
            lat = Math.cos(angle) * orbitR;
            yaw = isVehicle ? Math.sin(angle) * 0.35 : -angle + Math.PI * 0.5;
            roll = isVehicle ? Math.sin(angle) * 0.05 : -Math.cos(angle) * 0.36;
            flyAltitude += Math.sin(angle * 0.8) * 1.6;
          } else if (motionMode === 'hover') {
            const spreadX =
              builtHandles.length === 1
                ? 0
                : (i - (builtHandles.length - 1) / 2) * 4.2 * scale;
            lat = spreadX;
            yaw = Math.sin(t * 0.55 + phase) * (isVehicle ? 0.15 : 0.35);
            flyAltitude += Math.sin(t * 1.4 + phase) * 0.7;
          } else if (motionMode === 'spin') {
            const spreadX =
              builtHandles.length === 1
                ? 0
                : (i - (builtHandles.length - 1) / 2) * 4.4 * scale;
            lat = spreadX;
            yaw = t * 1.05 + phase;
          } else if (motionMode === 'formation') {
            const rank = Math.ceil(i / 2);
            const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
            ahead = baseDist * 1.1 + rank * 4.6;
            lat = side * rank * 3.4 * scale + Math.sin(t * 0.8) * 1.4;
            yaw = -Math.cos(t * 0.8) * 0.16;
            roll = isVehicle ? -Math.cos(t * 0.8) * 0.04 : Math.cos(t * 0.8) * 0.24;
            flyAltitude += Math.sin(t * 1.5 + i * 0.9) * 0.65;
          } else {
            // 'fly'
            const cycle = (t * 0.26 + i / Math.max(1, builtHandles.length)) % 1;
            ahead = Math.max(8.0, baseDist * (0.9 + Math.sin(cycle * Math.PI) * 1.15));
            lat = Math.sin(t * 1.05 + phase) * (4.6 + i * 0.7);
            yaw = Math.cos(t * 1.05 + phase) * -0.24;
            roll = Math.cos(t * 1.05 + phase) * (isVehicle ? -0.06 : -0.42);
            flyAltitude += Math.cos(t * 0.85 + phase) * 1.8;
          }

          if (planeGuide.sampleSurface(ahead, lat, _targetPos, _cityFwd, _cityRight, _cityUp)) {
            placedByEnvironment = true;
            if (isVehicle) {
              // Sit flush on the 3D Horizon Plane and tilt smoothly with terrain waves
              _targetPos.addScaledVector(_cityUp, groundClearance + suspensionBounce * 0.5);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(yaw);
              if (roll !== 0) root.rotateZ(roll);
            } else {
              // Fly dynamically above the 3D Horizon Plane surface
              const clampedAlt = Math.max(2.0, flyAltitude);
              _targetPos.addScaledVector(_cityUp, groundClearance + clampedAlt);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_cityRight, _cityUp, _cityFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(yaw);
              if (motionMode === 'spin') {
                root.rotateX(t * 0.45 + phase * 0.5);
              } else if (roll !== 0) {
                root.rotateZ(roll);
              }
            }
          }
        } else if (inTunnel && tunnelGuide) {
          let ahead = Math.max(8.5, baseDist * 1.05);
          if (motionMode === 'formation') {
            ahead = Math.max(9.0, baseDist + Math.ceil(i / 2) * 4.2);
          } else if (motionMode === 'orbit') {
            ahead = Math.max(8.0, baseDist + Math.sin(t * 0.85 + phase) * 4.0);
          } else if (motionMode === 'fly') {
            const cycle = (t * 0.28 + i / Math.max(1, builtHandles.length)) % 1;
            ahead = Math.max(8.5, baseDist * (0.85 + Math.sin(cycle * Math.PI) * 1.05));
          }

          if (
            tunnelGuide.sampleSpineAhead(ahead, _spinePos, _spineRight, _spineUp, _spineFwd)
          ) {
            placedByEnvironment = true;
            if (isVehicle) {
              // Ride along the curved lower floor wall of the tunnel
              let wallAngle = 0;
              let steerYaw = 0;
              if (motionMode === 'orbit') {
                wallAngle = Math.sin(t * 0.95 + phase) * 0.58;
                steerYaw = -Math.cos(t * 0.95 + phase) * 0.18;
              } else if (motionMode === 'hover') {
                wallAngle =
                  builtHandles.length === 1
                    ? 0
                    : (i - (builtHandles.length - 1) / 2) * 0.28;
              } else if (motionMode === 'spin') {
                wallAngle =
                  builtHandles.length === 1
                    ? 0
                    : (i - (builtHandles.length - 1) / 2) * 0.28;
                steerYaw = t * 1.15 + phase;
              } else if (motionMode === 'formation') {
                const rank = Math.ceil(i / 2);
                const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
                wallAngle = Math.max(-0.55, Math.min(0.55, side * rank * 0.24));
              } else {
                wallAngle = Math.sin(t * 1.05 + phase) * 0.44;
                steerYaw = -Math.cos(t * 1.05 + phase) * 0.18;
              }

              _wallUp
                .copy(_spineUp)
                .multiplyScalar(Math.cos(wallAngle))
                .addScaledVector(_spineRight, -Math.sin(wallAngle))
                .normalize();
              _wallRight.crossVectors(_spineFwd, _wallUp).normalize();
              const floorDist = Math.max(1.0, tunnelGuide.radius - groundClearance - 0.15);
              _targetPos
                .copy(_spinePos)
                .addScaledVector(_wallUp, -floorDist + suspensionBounce * 0.4);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_wallRight, _wallUp, _spineFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(steerYaw);
            } else {
              // Flying model: soar and bank freely inside the tunnel corridor
              const safeTubeR = Math.max(1.2, tunnelGuide.radius * 0.48);
              let offX = 0;
              let offY = 0;
              let bankZ = 0;
              let yawY = 0;
              if (motionMode === 'orbit') {
                const angle = t * 1.05 + phase;
                offX = Math.cos(angle) * safeTubeR;
                offY = Math.sin(angle) * safeTubeR * 0.82;
                bankZ = -Math.cos(angle) * 0.48;
              } else if (motionMode === 'hover') {
                offX =
                  builtHandles.length === 1
                    ? 0
                    : Math.max(
                        -safeTubeR,
                        Math.min(safeTubeR, (i - (builtHandles.length - 1) / 2) * 2.4 * scale),
                      );
                offY = Math.sin(t * 1.4 + phase) * 0.65;
                yawY = Math.sin(t * 0.55 + phase) * 0.28;
              } else if (motionMode === 'spin') {
                offX =
                  builtHandles.length === 1
                    ? 0
                    : Math.max(
                        -safeTubeR,
                        Math.min(safeTubeR, (i - (builtHandles.length - 1) / 2) * 2.5 * scale),
                      );
                yawY = t * 0.95 + phase;
              } else if (motionMode === 'formation') {
                const rank = Math.ceil(i / 2);
                const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
                offX = Math.max(
                  -safeTubeR,
                  Math.min(safeTubeR, side * rank * 1.9 * scale + Math.sin(t * 0.9) * 0.7),
                );
                offY = Math.sin(t * 1.6 + i * 0.9) * 0.55 - rank * 0.22;
                bankZ = Math.cos(t * 0.9) * 0.25;
              } else {
                offX = Math.sin(t * 1.15 + phase) * safeTubeR;
                offY = Math.cos(t * 0.88 + phase) * safeTubeR * 0.72;
                yawY = Math.cos(t * 1.15 + phase) * -0.2;
                bankZ = Math.cos(t * 1.15 + phase) * -0.42;
              }
              _targetPos
                .copy(_spinePos)
                .addScaledVector(_spineRight, offX)
                .addScaledVector(_spineUp, offY);
              root.position.copy(_targetPos);
              _cityBasis.makeBasis(_spineRight, _spineUp, _spineFwd.clone().negate());
              root.quaternion.setFromRotationMatrix(_cityBasis);
              root.rotateY(yawY);
              if (motionMode === 'spin') {
                root.rotateX(t * 0.45 + phase * 0.5);
              } else if (bankZ !== 0) {
                root.rotateZ(bankZ);
              }
            }
          }
        }

        if (!placedByEnvironment) {
          if (motionMode === 'orbit') {
            const orbitRadius = (4.2 + (i % 2) * 2.2) * distance;
            const angle = t * 0.85 + phase;
            const depthOffset = baseDist + Math.sin(angle) * orbitRadius * 0.55;
            _targetPos
              .copy(camera.position)
              .addScaledVector(_camForward, depthOffset)
              .addScaledVector(_camRight, Math.cos(angle) * orbitRadius)
              .addScaledVector(_camUp, Math.sin(angle * 0.7) * (isVehicle ? 0.5 : 2.2));
            root.position.copy(_targetPos);
            root.quaternion.copy(camera.quaternion);
            root.rotateY(-angle + Math.PI * 0.5);
            root.rotateZ(Math.sin(angle) * (isVehicle ? 0.08 : 0.28));
          } else if (motionMode === 'hover') {
            const spreadX =
              builtHandles.length === 1
                ? 0
                : (i - (builtHandles.length - 1) / 2) * 4.5 * scale;
            const bob = Math.sin(t * 1.4 + phase) * (isVehicle ? 0.22 : 0.65);
            _targetPos
              .copy(camera.position)
              .addScaledVector(_camForward, baseDist)
              .addScaledVector(_camRight, spreadX)
              .addScaledVector(_camUp, bob);
            root.position.copy(_targetPos);
            root.quaternion.copy(camera.quaternion);
            root.rotateY(Math.sin(t * 0.55 + phase) * 0.45);
            if (!isVehicle) root.rotateX(Math.cos(t * 0.75 + phase) * 0.14);
          } else if (motionMode === 'spin') {
            const spreadX =
              builtHandles.length === 1
                ? 0
                : (i - (builtHandles.length - 1) / 2) * 4.8 * scale;
            _targetPos
              .copy(camera.position)
              .addScaledVector(_camForward, baseDist)
              .addScaledVector(_camRight, spreadX);
            root.position.copy(_targetPos);
            root.quaternion.copy(camera.quaternion);
            root.rotateY(t * 0.9 + phase);
            if (!isVehicle) root.rotateX(t * 0.45 + phase * 0.5);
          } else if (motionMode === 'formation') {
            const rank = Math.ceil(i / 2);
            const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
            const bob = Math.sin(t * 1.6 + i * 0.9) * (isVehicle ? 0.15 : 0.45);
            _targetPos
              .copy(camera.position)
              .addScaledVector(_camForward, baseDist + rank * 3.8)
              .addScaledVector(_camRight, side * rank * 3.6 * scale + Math.sin(t * 0.8) * 1.1)
              .addScaledVector(_camUp, bob - (isVehicle ? 0 : rank * 0.35));
            root.position.copy(_targetPos);
            root.quaternion.copy(camera.quaternion);
            root.rotateY(Math.PI + Math.sin(t * 0.8) * 0.12);
            root.rotateZ(Math.cos(t * 0.8) * (isVehicle ? 0.05 : 0.22));
          } else {
            // 'fly': swoop ahead & bank smoothly in 3D space
            const flyProgress = (t * 0.32 + i / Math.max(1, builtHandles.length)) % 1;
            const zSpan = baseDist * 2.4 - flyProgress * baseDist * 1.9;
            const swayX = Math.sin(t * 0.95 + phase) * (3.6 + i * 0.8);
            const swayY = Math.cos(t * 0.72 + phase) * (isVehicle ? 0.45 : 2.1);
            _targetPos
              .copy(camera.position)
              .addScaledVector(_camForward, Math.max(5.5, zSpan))
              .addScaledVector(_camRight, swayX)
              .addScaledVector(_camUp, swayY);
            root.position.copy(_targetPos);
            _lookMat.lookAt(_targetPos, camera.position, _camUp);
            root.quaternion.setFromRotationMatrix(_lookMat);
            root.rotateY(Math.PI * 0.82);
            root.rotateZ(Math.sin(t * 1.2 + phase) * (isVehicle ? 0.08 : 0.38));
          }
        }

        if (shouldFaceCamera) {
          _lookMat.lookAt(root.position, camera.position, _camUp);
          root.quaternion.setFromRotationMatrix(_lookMat).multiply(_frontAlignQuat);
        }

        // Subtle emissive beat flash
        for (const m of handle.materials) {
          const std = m as THREE.MeshStandardMaterial;
          if ('emissiveIntensity' in std && std.emissiveIntensity > 0.15) {
            std.emissiveIntensity = Math.min(
              2.5,
              0.28 + metrics.highEnergy * 0.55 * reactivity * audioPulse,
            );
          }
        }
      }
    },
    dispose() {
      builtHandles.forEach((h) => {
        container.remove(h.root);
        h.dispose();
      });
      builtHandles = [];
      scene.remove(container);
    },
  };
}

export function getVectorPaletteFallback(): PaletteConfig {
  return THEME_PALETTES.cyberpunk;
}
