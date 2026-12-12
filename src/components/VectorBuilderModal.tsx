import {
  Box,
  Car,
  Check,
  Circle,
  Copy,
  Crosshair,
  Cylinder,
  FlipHorizontal2,
  FolderPlus,
  ImagePlus,
  Layers,
  Move,
  Pencil,
  Plane,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  Sparkles,
  Trash2,
  Triangle,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls, type TransformControlsMode } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  buildCompositeVectorModel,
  buildPartGeometry,
  BUILTIN_VECTOR_MODELS,
  cloneVectorModel,
  createDefaultVectorPart,
  DEFAULT_TUBE_POINTS,
  getAllAvailableVectorModels,
  getShapeFaceDescriptors,
  type BuiltVectorModelHandle,
} from '../graphics/vectorModelSystem';
import type {
  FaceTextureMirrorMode,
  VectorModelDefinition,
  VectorModelPart,
  VectorPartGroup,
  VectorPartMaterialStyle,
  VectorShapeType,
} from '../types/visualizer';

interface VectorBuilderModalProps {
  isOpen: boolean;
  customModels: VectorModelDefinition[];
  initialModelId?: string;
  onSaveCustomModel: (model: VectorModelDefinition) => void;
  onDeleteCustomModel: (modelId: string) => void;
  onApplyModelToVisualizer?: (modelId: string) => void;
  onClose: () => void;
}

const SHAPE_PALETTE: {
  shape: VectorShapeType;
  label: string;
  icon: typeof Box;
}[] = [
  { shape: 'cube', label: 'Cube', icon: Box },
  { shape: 'cone', label: 'Cone', icon: Triangle },
  { shape: 'sphere', label: 'Sphere', icon: Circle },
  { shape: 'cylinder', label: 'Cylinder', icon: Cylinder },
  { shape: 'torus', label: 'Torus', icon: Circle },
  { shape: 'tube', label: 'Tube', icon: Sparkles },
  { shape: 'prism', label: 'Prism', icon: Triangle },
  { shape: 'frontMarker', label: 'Front Pt', icon: Crosshair },
];

const PART_STYLES: { id: VectorPartMaterialStyle; label: string }[] = [
  { id: 'vector', label: 'Vector' },
  { id: 'wireframe', label: 'Wire' },
  { id: 'solid', label: 'Solid' },
  { id: 'metallic', label: 'Chrome' },
  { id: 'glow', label: 'Glow' },
];

const COLOR_SWATCHES = [
  '#00f0ff',
  '#ff007f',
  '#a855f7',
  '#38bdf8',
  '#ffaa00',
  '#34d399',
  '#fde047',
  '#f8fafc',
];

type CameraProjection = 'perspective' | 'orthographic';
type OrthoViewPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

interface HistorySnapshot {
  draft: VectorModelDefinition;
  selectedPartId: string | null;
  selectedGroupId: string | null;
}

const MAX_UNDO_HISTORY = 50;
const UNDO_COALESCE_MS = 700;
const ORTHO_FRUSTUM_HEIGHT = 6;

const ORTHO_VIEW_PRESETS: {
  id: OrthoViewPreset;
  label: string;
  title: string;
  direction: [number, number, number];
}[] = [
  { id: 'front', label: 'Front', title: 'Front orthographic view (+Z)', direction: [0, 0, 1] },
  { id: 'back', label: 'Back', title: 'Back orthographic view (-Z)', direction: [0, 0, -1] },
  { id: 'left', label: 'Left', title: 'Left orthographic view (-X)', direction: [-1, 0, 0] },
  { id: 'right', label: 'Right', title: 'Right orthographic view (+X)', direction: [1, 0, 0] },
  { id: 'top', label: 'Top', title: 'Top orthographic view (+Y)', direction: [0, 1, 0.0001] },
  { id: 'bottom', label: 'Bot', title: 'Bottom orthographic view (-Y)', direction: [0, -1, 0.0001] },
];

function createBlankModel(): VectorModelDefinition {
  const stamp = Date.now();
  return {
    id: `custom-model-${stamp}`,
    name: 'Custom Vector Craft',
    category: 'custom',
    locomotionType: 'flying',
    groups: [],
    parts: [
      createDefaultVectorPart('cube', 1, '#00f0ff'),
    ],
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

async function resizeImageFileToDataUrl(
  file: File,
  maxDim = 512,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image file'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Image has zero dimensions');
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const preserveAlpha =
      file.type === 'image/png' || file.type === 'image/webp';
    return preserveAlpha
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function VectorBuilderModal({
  isOpen,
  customModels,
  initialModelId,
  onSaveCustomModel,
  onDeleteCustomModel,
  onApplyModelToVisualizer,
  onClose,
}: VectorBuilderModalProps) {
  const allModels = useMemo(
    () => getAllAvailableVectorModels(customModels),
    [customModels],
  );

  const [draft, setDraft] = useState<VectorModelDefinition>(() => {
    const found =
      allModels.find((m) => m.id === initialModelId) ?? BUILTIN_VECTOR_MODELS[0];
    return cloneVectorModel(found);
  });
  const [selectedPartId, setSelectedPartId] = useState<string | null>(
    () => draft.parts[0]?.id ?? null,
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedTubePointIndex, setSelectedTubePointIndex] = useState<number | null>(null);
  const [checkedPartIds, setCheckedPartIds] = useState<string[]>([]);
  const [gizmoMode, setGizmoMode] = useState<TransformControlsMode>('translate');
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [cameraProjection, setCameraProjection] =
    useState<CameraProjection>('perspective');
  const [orthoViewPreset, setOrthoViewPreset] =
    useState<OrthoViewPreset | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [renamingTarget, setRenamingTarget] = useState<{
    kind: 'part' | 'group';
    id: string;
  } | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const [mobileStudioTab, setMobileStudioTab] = useState<
    'parts' | 'viewport' | 'inspector'
  >('viewport');

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const selectedPartIdRef = useRef(selectedPartId);
  selectedPartIdRef.current = selectedPartId;
  const selectedGroupIdRef = useRef(selectedGroupId);
  selectedGroupIdRef.current = selectedGroupId;
  const selectedTubePointIndexRef = useRef<number | null>(selectedTubePointIndex);
  selectedTubePointIndexRef.current = selectedTubePointIndex;
  const gizmoModeRef = useRef<TransformControlsMode>(gizmoMode);
  gizmoModeRef.current = gizmoMode;
  const undoStackRef = useRef<HistorySnapshot[]>(undoStack);
  undoStackRef.current = undoStack;
  const lastHistoryMetaRef = useRef<{ key: string; time: number } | null>(null);
  const cameraProjectionRef = useRef<CameraProjection>(cameraProjection);
  cameraProjectionRef.current = cameraProjection;
  const orthoViewPresetRef = useRef<OrthoViewPreset | null>(orthoViewPreset);
  orthoViewPresetRef.current = orthoViewPreset;
  const isGizmoDraggingRef = useRef(false);
  const rebuildSceneModelRef = useRef<(() => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const setProjectionModeRef = useRef<((mode: CameraProjection) => void) | null>(null);
  const applyOrthoPresetRef = useRef<((preset: OrthoViewPreset) => void) | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);

  const clearUndoHistory = () => {
    lastHistoryMetaRef.current = null;
    undoStackRef.current = [];
    setUndoStack([]);
  };

  const pushUndoSnapshot = (
    snapshotDraft: VectorModelDefinition,
    coalesceKey?: string,
  ) => {
    const now = Date.now();
    if (
      coalesceKey &&
      lastHistoryMetaRef.current &&
      lastHistoryMetaRef.current.key === coalesceKey &&
      now - lastHistoryMetaRef.current.time < UNDO_COALESCE_MS
    ) {
      lastHistoryMetaRef.current.time = now;
      return;
    }
    lastHistoryMetaRef.current = coalesceKey ? { key: coalesceKey, time: now } : null;
    const entry: HistorySnapshot = {
      draft: cloneVectorModel(snapshotDraft),
      selectedPartId: selectedPartIdRef.current,
      selectedGroupId: selectedGroupIdRef.current,
    };
    const nextStack = [...undoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)), entry];
    undoStackRef.current = nextStack;
    setUndoStack(nextStack);
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialModelId) {
      const found = allModels.find((m) => m.id === initialModelId);
      if (found) {
        const cloned = cloneVectorModel(found);
        draftRef.current = cloned;
        setDraft(cloned);
        setSelectedPartId(cloned.parts[0]?.id ?? null);
        setSelectedGroupId(null);
        setCheckedPartIds([]);
        setRenamingTarget(null);
        clearUndoHistory();
      }
    }
  }, [isOpen, initialModelId]); // eslint-disable-line react-hooks/exhaustive-deps

  const ensureEditableDraft = (model: VectorModelDefinition): VectorModelDefinition => {
    if (model.category !== 'preset') return model;
    return cloneVectorModel(model, {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${model.name} Custom`,
      category: 'custom',
    });
  };

  const commitDraftUpdate = (
    updater: (prev: VectorModelDefinition) => VectorModelDefinition,
    forceEditable = true,
    coalesceKey?: string,
  ) => {
    const current = draftRef.current;
    const base = forceEditable ? ensureEditableDraft(current) : current;
    const next = updater(base);
    if (next === current) return;
    pushUndoSnapshot(current, coalesceKey);
    draftRef.current = next;
    setDraft(next);
  };

  const commitDraftUpdateRef = useRef(commitDraftUpdate);
  commitDraftUpdateRef.current = commitDraftUpdate;

  const handleUndo = () => {
    if (isGizmoDraggingRef.current) return;
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    lastHistoryMetaRef.current = null;
    undoStackRef.current = nextStack;
    setUndoStack(nextStack);
    draftRef.current = previous.draft;
    setDraft(previous.draft);
    setSelectedPartId(previous.selectedPartId);
    setSelectedGroupId(previous.selectedGroupId);
    setSelectedTubePointIndex((prevIdx) => {
      if (prevIdx === null || !previous.selectedPartId) return null;
      const restoredPart = previous.draft.parts.find(
        (p) => p.id === previous.selectedPartId,
      );
      if (!restoredPart || restoredPart.shape !== 'tube') return null;
      const ptsLen = (restoredPart.tubePoints ?? DEFAULT_TUBE_POINTS).length;
      return prevIdx < ptsLen ? prevIdx : null;
    });
    setCheckedPartIds((prev) =>
      prev.filter((id) => previous.draft.parts.some((p) => p.id === id)),
    );
  };

  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;

  const loadModelIntoEditor = (model: VectorModelDefinition) => {
    const cloned = cloneVectorModel(model);
    draftRef.current = cloned;
    setDraft(cloned);
    setSelectedPartId(cloned.parts[0]?.id ?? null);
    setSelectedGroupId(null);
    setSelectedTubePointIndex(null);
    setCheckedPartIds([]);
    setRenamingTarget(null);
    clearUndoHistory();
  };

  const handleSave = (): string => {
    const toSave = ensureEditableDraft({
      ...draft,
      name: draft.name.trim() || 'Untitled Vector Model',
      category: 'custom',
    });
    setDraft(toSave);
    onSaveCustomModel(toSave);
    setSavedNotice('Saved');
    window.setTimeout(() => setSavedNotice(null), 1600);
    return toSave.id;
  };

  const handleApplyAndUse = () => {
    const modelId =
      draft.category === 'preset' ? draft.id : handleSave();
    onApplyModelToVisualizer?.(modelId);
    onClose();
  };

  const handleAddShape = (shape: VectorShapeType) => {
    if (shape === 'frontMarker') {
      const existing = draft.parts.find((p) => p.shape === 'frontMarker');
      if (existing) {
        setSelectedGroupId(null);
        setSelectedPartId(existing.id);
        return;
      }
    }
    const part = createDefaultVectorPart(
      shape,
      draft.parts.length + 1,
      COLOR_SWATCHES[draft.parts.length % COLOR_SWATCHES.length],
    );
    commitDraftUpdate((prev) => ({
      ...prev,
      faceCamera: shape === 'frontMarker' ? true : prev.faceCamera,
      parts: [...prev.parts, part],
    }));
    setSelectedGroupId(null);
    setSelectedPartId(part.id);
  };

  const handleDuplicatePart = (partId: string) => {
    const src = draft.parts.find((p) => p.id === partId);
    if (!src) return;
    const copy: VectorModelPart = {
      ...src,
      id: `part-${src.shape}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${src.name} Copy`,
      position: [round2(src.position[0] + 0.4), src.position[1], src.position[2]],
      rotation: [...src.rotation] as [number, number, number],
      scale: [...src.scale] as [number, number, number],
      tubePoints: src.tubePoints?.map((pt) => [...pt] as [number, number, number]),
      tubePointScales: src.tubePointScales ? [...src.tubePointScales] : undefined,
      tubePointRotations: src.tubePointRotations?.map(
        (r) => [...r] as [number, number, number],
      ),
      faceTextures: src.faceTextures ? { ...src.faceTextures } : undefined,
      faceTextureMirrors: src.faceTextureMirrors ? { ...src.faceTextureMirrors } : undefined,
      faceColors: src.faceColors ? { ...src.faceColors } : undefined,
    };
    commitDraftUpdate((prev) => ({
      ...prev,
      parts: [...prev.parts, copy],
    }));
    setSelectedGroupId(null);
    setSelectedPartId(copy.id);
  };

  const handleMirrorPartX = (partId: string) => {
    const src = draft.parts.find((p) => p.id === partId);
    if (!src) return;
    const mirrored: VectorModelPart = {
      ...src,
      id: `part-${src.shape}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${src.name} Mirror`,
      position: [round2(-src.position[0]), src.position[1], src.position[2]],
      rotation: [src.rotation[0], round1(-src.rotation[1]), round1(-src.rotation[2])],
      scale: [...src.scale] as [number, number, number],
      tubePoints: src.tubePoints?.map((pt) => [-pt[0], pt[1], pt[2]] as [number, number, number]),
      tubePointScales: src.tubePointScales ? [...src.tubePointScales] : undefined,
      tubePointRotations: src.tubePointRotations?.map(
        (r) => [r[0], round1(-r[1]), round1(-r[2])] as [number, number, number],
      ),
      faceTextures: src.faceTextures ? { ...src.faceTextures } : undefined,
      faceTextureMirrors: src.faceTextureMirrors ? { ...src.faceTextureMirrors } : undefined,
      faceColors: src.faceColors ? { ...src.faceColors } : undefined,
    };
    commitDraftUpdate((prev) => ({
      ...prev,
      parts: [...prev.parts, mirrored],
    }));
    setSelectedGroupId(null);
    setSelectedPartId(mirrored.id);
  };

  const handleDeletePart = (partId: string) => {
    commitDraftUpdate((prev) => {
      const remaining = prev.parts.filter((p) => p.id !== partId);
      return {
        ...prev,
        parts: remaining,
      };
    });
    setCheckedPartIds((prev) => prev.filter((id) => id !== partId));
    if (selectedPartId === partId) {
      const next = draft.parts.find((p) => p.id !== partId);
      setSelectedPartId(next?.id ?? null);
    }
  };

  const handleCombineCheckedIntoGroup = () => {
    const idsToCombine =
      checkedPartIds.length > 0
        ? checkedPartIds
        : selectedPartId
          ? [selectedPartId]
          : [];
    if (idsToCombine.length === 0) return;

    const newGroup: VectorPartGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `Assembly ${(draft.groups?.length ?? 0) + 1}`,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };

    const idSet = new Set(idsToCombine);
    commitDraftUpdate((prev) => ({
      ...prev,
      groups: [...(prev.groups ?? []), newGroup],
      parts: prev.parts.map((p) =>
        idSet.has(p.id) ? { ...p, groupId: newGroup.id } : p,
      ),
    }));
    setCheckedPartIds([]);
    setSelectedPartId(null);
    setSelectedGroupId(newGroup.id);
  };

  const handleUngroup = (groupId: string) => {
    commitDraftUpdate((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).filter((g) => g.id !== groupId),
      parts: prev.parts.map((p) =>
        p.groupId === groupId ? { ...p, groupId: undefined } : p,
      ),
    }));
    if (selectedGroupId === groupId) {
      setSelectedGroupId(null);
    }
  };

  const updateSelectedPart = (
    patch: Partial<VectorModelPart>,
    coalesceKey?: string,
  ) => {
    if (!selectedPartId) return;
    commitDraftUpdate(
      (prev) => ({
        ...prev,
        parts: prev.parts.map((p) => (p.id === selectedPartId ? { ...p, ...patch } : p)),
      }),
      true,
      coalesceKey ? `part:${selectedPartId}:${coalesceKey}` : undefined,
    );
  };

  const updateSelectedGroup = (
    patch: Partial<VectorPartGroup>,
    coalesceKey?: string,
  ) => {
    if (!selectedGroupId) return;
    commitDraftUpdate(
      (prev) => ({
        ...prev,
        groups: (prev.groups ?? []).map((g) =>
          g.id === selectedGroupId ? { ...g, ...patch } : g,
        ),
      }),
      true,
      coalesceKey ? `group:${selectedGroupId}:${coalesceKey}` : undefined,
    );
  };

  const beginInlineRename = (
    kind: 'part' | 'group',
    id: string,
    currentName: string,
  ) => {
    setRenamingTarget({ kind, id });
    setRenamingValue(currentName);
  };

  const cancelInlineRename = () => {
    setRenamingTarget(null);
    setRenamingValue('');
  };

  const commitInlineRename = () => {
    if (!renamingTarget) return;
    const trimmed = renamingValue.trim();
    const { kind, id } = renamingTarget;
    setRenamingTarget(null);
    if (!trimmed) return;

    if (kind === 'part') {
      const existing = draftRef.current.parts.find((p) => p.id === id);
      if (!existing || existing.name === trimmed) return;
      commitDraftUpdate((prev) => ({
        ...prev,
        parts: prev.parts.map((p) =>
          p.id === id ? { ...p, name: trimmed } : p,
        ),
      }));
    } else {
      const existing = (draftRef.current.groups ?? []).find((g) => g.id === id);
      if (!existing || existing.name === trimmed) return;
      commitDraftUpdate((prev) => ({
        ...prev,
        groups: (prev.groups ?? []).map((g) =>
          g.id === id ? { ...g, name: trimmed } : g,
        ),
      }));
    }
  };

  // Studio Three.js Viewport
  useEffect(() => {
    if (!isOpen) return;
    const container = viewportRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060914);
    const sceneFog = new THREE.FogExp2(0x060914, 0.024);
    scene.fog = cameraProjectionRef.current === 'orthographic' ? null : sceneFog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xa5f3fc, 0x1e1b4b, 0.95);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff1e6, 1.9);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(16, 32, 0x0ea5e9, 0x1e293b);
    grid.position.y = -1.2;
    scene.add(grid);

    const aspect = width / height;
    const perspCamera = new THREE.PerspectiveCamera(48, aspect, 0.1, 200);
    perspCamera.position.set(4.5, 3.2, 5.2);

    const orthoCamera = new THREE.OrthographicCamera(
      (-ORTHO_FRUSTUM_HEIGHT * aspect) / 2,
      (ORTHO_FRUSTUM_HEIGHT * aspect) / 2,
      ORTHO_FRUSTUM_HEIGHT / 2,
      -ORTHO_FRUSTUM_HEIGHT / 2,
      -40,
      200,
    );
    orthoCamera.position.set(0, 0, 14);
    orthoCamera.zoom = 1;
    orthoCamera.updateProjectionMatrix();

    let activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera =
      cameraProjectionRef.current === 'orthographic' ? orthoCamera : perspCamera;
    let activePresetDir: THREE.Vector3 | null = null;

    const orbit = new OrbitControls(activeCamera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0, 0);

    const transformControls = new TransformControls(activeCamera, renderer.domElement);
    transformControls.setSize(0.85);
    transformControlsRef.current = transformControls;
    const gizmoHelper = transformControls.getHelper();
    scene.add(gizmoHelper);

    const syncControlsCamera = (
      nextCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
    ) => {
      activeCamera = nextCamera;
      orbit.object = nextCamera;
      transformControls.camera = nextCamera;
      orbit.update();
    };

    const setProjectionMode = (mode: CameraProjection) => {
      const prevMode = activeCamera === orthoCamera ? 'orthographic' : 'perspective';
      const halfFovRad = THREE.MathUtils.degToRad(perspCamera.fov * 0.5);
      if (mode === 'orthographic' && prevMode !== 'orthographic') {
        const dist = Math.max(0.5, perspCamera.position.distanceTo(orbit.target));
        const visibleHeight = 2 * dist * Math.tan(halfFovRad);
        orthoCamera.zoom = THREE.MathUtils.clamp(
          ORTHO_FRUSTUM_HEIGHT / Math.max(0.4, visibleHeight),
          0.25,
          8,
        );
        const dir = perspCamera.position.clone().sub(orbit.target);
        if (dir.lengthSq() < 1e-6) dir.set(4.5, 3.2, 5.2);
        dir.normalize();
        orthoCamera.position.copy(orbit.target).addScaledVector(dir, 14);
        orthoCamera.up.set(0, 1, 0);
        orthoCamera.updateProjectionMatrix();
        scene.fog = null;
        syncControlsCamera(orthoCamera);
        activePresetDir = null;
        setOrthoViewPreset(null);
        setCameraProjection('orthographic');
      } else if (mode === 'perspective' && prevMode !== 'perspective') {
        const visibleHeight = ORTHO_FRUSTUM_HEIGHT / Math.max(0.1, orthoCamera.zoom);
        const newDist = THREE.MathUtils.clamp(
          visibleHeight / (2 * Math.tan(halfFovRad)),
          1.5,
          60,
        );
        const dir = orthoCamera.position.clone().sub(orbit.target);
        if (dir.lengthSq() < 1e-6) dir.set(4.5, 3.2, 5.2);
        dir.normalize();
        perspCamera.position.copy(orbit.target).addScaledVector(dir, newDist);
        perspCamera.up.set(0, 1, 0);
        perspCamera.updateProjectionMatrix();
        scene.fog = sceneFog;
        syncControlsCamera(perspCamera);
        activePresetDir = null;
        setOrthoViewPreset(null);
        setCameraProjection('perspective');
      }
    };
    setProjectionModeRef.current = setProjectionMode;

    const applyOrthoPreset = (presetId: OrthoViewPreset) => {
      const preset = ORTHO_VIEW_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      if (activeCamera !== orthoCamera) {
        const halfFovRad = THREE.MathUtils.degToRad(perspCamera.fov * 0.5);
        const dist = Math.max(0.5, perspCamera.position.distanceTo(orbit.target));
        const visibleHeight = 2 * dist * Math.tan(halfFovRad);
        orthoCamera.zoom = THREE.MathUtils.clamp(
          ORTHO_FRUSTUM_HEIGHT / Math.max(0.4, visibleHeight),
          0.25,
          8,
        );
      }
      const dir = new THREE.Vector3(...preset.direction).normalize();
      orthoCamera.position.copy(orbit.target).addScaledVector(dir, 14);
      orthoCamera.up.set(0, 1, 0);
      orthoCamera.updateProjectionMatrix();
      scene.fog = null;
      syncControlsCamera(orthoCamera);
      activePresetDir = dir.clone();
      setCameraProjection('orthographic');
      setOrthoViewPreset(presetId);
    };
    applyOrthoPresetRef.current = applyOrthoPreset;

    if (cameraProjectionRef.current === 'orthographic' && orthoViewPresetRef.current) {
      applyOrthoPreset(orthoViewPresetRef.current);
    }

    const handleOrbitChange = () => {
      if (activeCamera === orthoCamera && activePresetDir && orthoViewPresetRef.current) {
        const curDir = orthoCamera.position.clone().sub(orbit.target);
        if (curDir.lengthSq() > 1e-6) {
          curDir.normalize();
          if (curDir.dot(activePresetDir) < 0.999) {
            activePresetDir = null;
            setOrthoViewPreset(null);
          }
        }
      }
    };
    orbit.addEventListener('change', handleOrbitChange);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);
    let currentHandle: BuiltVectorModelHandle | null = null;
    let tubeHelperGroup: THREE.Group | null = null;
    let tubePointHandles: THREE.Mesh[] = [];
    let tubeControlLine: THREE.Line | null = null;
    let tubeHelperGeometries: THREE.BufferGeometry[] = [];
    let tubeHelperMaterials: THREE.Material[] = [];
    let liveDragTempGeos: THREE.BufferGeometry[] = [];

    const disposeLiveDragTempGeos = () => {
      for (const g of liveDragTempGeos) {
        g.dispose();
      }
      liveDragTempGeos = [];
    };

    const disposeTubeHelpers = () => {
      if (tubeHelperGroup && tubeHelperGroup.parent) {
        tubeHelperGroup.parent.remove(tubeHelperGroup);
      }
      tubeHelperGroup = null;
      tubePointHandles = [];
      tubeControlLine = null;
      for (const g of tubeHelperGeometries) g.dispose();
      for (const m of tubeHelperMaterials) m.dispose();
      tubeHelperGeometries = [];
      tubeHelperMaterials = [];
    };

    const buildTubePointHelpers = () => {
      if (!currentHandle || !selectedPartIdRef.current) return;
      const selPart = draftRef.current.parts.find(
        (p) => p.id === selectedPartIdRef.current,
      );
      if (!selPart || selPart.shape !== 'tube') return;
      const partHolder = currentHandle.partObjects.get(selPart.id);
      if (!partHolder) return;

      const pts =
        selPart.tubePoints && selPart.tubePoints.length >= 2
          ? selPart.tubePoints
          : DEFAULT_TUBE_POINTS;

      const helperGroup = new THREE.Group();
      helperGroup.name = '__tubeControlHelpers';
      helperGroup.userData.isTubeHelper = true;

      const linePositions = new Float32Array(pts.length * 3);
      pts.forEach((pt, idx) => {
        linePositions[idx * 3] = pt[0];
        linePositions[idx * 3 + 1] = pt[1];
        linePositions[idx * 3 + 2] = pt[2];
      });
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.6,
        depthTest: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.userData.isTubeHelper = true;
      line.renderOrder = 19;
      helperGroup.add(line);
      tubeControlLine = line;
      tubeHelperGeometries.push(lineGeo);
      tubeHelperMaterials.push(lineMat);

      const sphereGeo = new THREE.SphereGeometry(0.11, 14, 10);
      tubeHelperGeometries.push(sphereGeo);

      const invScaleX = 1 / Math.max(0.15, partHolder.scale.x);
      const invScaleY = 1 / Math.max(0.15, partHolder.scale.y);
      const invScaleZ = 1 / Math.max(0.15, partHolder.scale.z);
      const scales = selPart.tubePointScales ?? [];
      const rots = selPart.tubePointRotations ?? [];

      pts.forEach((pt, idx) => {
        const isActive = selectedTubePointIndexRef.current === idx;
        const ptScale = Math.max(0.15, Math.min(4, scales[idx] ?? 1));
        const ptRot = rots[idx] ?? [0, 0, 0];
        const mat = new THREE.MeshBasicMaterial({
          color: isActive ? 0xfde047 : 0x38bdf8,
          transparent: true,
          opacity: isActive ? 1.0 : 0.85,
          depthTest: false,
        });
        tubeHelperMaterials.push(mat);
        const node = new THREE.Mesh(sphereGeo, mat);
        node.position.set(pt[0], pt[1], pt[2]);
        node.rotation.set(
          THREE.MathUtils.degToRad(ptRot[0]),
          THREE.MathUtils.degToRad(ptRot[1]),
          THREE.MathUtils.degToRad(ptRot[2]),
        );
        const mult = (isActive ? 1.25 : 1.0) * (0.55 + 0.45 * ptScale);
        node.scale.set(invScaleX * mult, invScaleY * mult, invScaleZ * mult);
        node.renderOrder = isActive ? 22 : 20;
        node.userData.isTubeHelper = true;
        node.userData.partId = selPart.id;
        node.userData.tubePointIndex = idx;
        node.userData.baseNodeScale = [invScaleX * mult, invScaleY * mult, invScaleZ * mult];
        node.userData.initialPointScale = ptScale;
        helperGroup.add(node);
        tubePointHandles.push(node);
      });

      partHolder.add(helperGroup);
      tubeHelperGroup = helperGroup;
    };

    const attachGizmoToSelection = () => {
      if (!currentHandle) {
        transformControls.detach();
        return;
      }
      if (
        selectedPartIdRef.current &&
        selectedTubePointIndexRef.current !== null &&
        tubePointHandles[selectedTubePointIndexRef.current]
      ) {
        transformControls.setMode(gizmoModeRef.current);
        transformControls.attach(
          tubePointHandles[selectedTubePointIndexRef.current],
        );
        return;
      }
      transformControls.setMode(gizmoModeRef.current);
      if (selectedPartIdRef.current) {
        const obj = currentHandle.partObjects.get(selectedPartIdRef.current);
        if (obj) {
          transformControls.attach(obj);
          return;
        }
      }
      if (selectedGroupIdRef.current) {
        const grp = (draftRef.current.groups ?? []).find(
          (g) => g.id === selectedGroupIdRef.current,
        );
        if (grp) {
          const found = currentHandle.root.children.find(
            (c) => c.name === grp.name,
          );
          if (found) {
            transformControls.attach(found);
            return;
          }
        }
      }
      transformControls.detach();
    };

    const rebuildSceneModel = () => {
      if (isGizmoDraggingRef.current) return;
      transformControls.detach();
      disposeLiveDragTempGeos();
      disposeTubeHelpers();
      if (currentHandle) {
        modelHolder.remove(currentHandle.root);
        currentHandle.dispose();
        currentHandle = null;
      }
      currentHandle = buildCompositeVectorModel(draftRef.current, {
        renderStyle: 'part',
        selectedPartId: selectedPartIdRef.current,
        showHelpers: true,
      });
      modelHolder.add(currentHandle.root);
      buildTubePointHelpers();
      attachGizmoToSelection();
    };
    rebuildSceneModelRef.current = rebuildSceneModel;

    resetCameraRef.current = () => {
      orbit.target.set(0, 0, 0);
      if (activeCamera === orthoCamera) {
        orthoCamera.zoom = 1;
        orthoCamera.updateProjectionMatrix();
        if (orthoViewPresetRef.current) {
          applyOrthoPreset(orthoViewPresetRef.current);
        } else {
          const dir = new THREE.Vector3(4.5, 3.2, 5.2).normalize();
          orthoCamera.position.copy(dir.multiplyScalar(14));
          orthoCamera.up.set(0, 1, 0);
          orbit.update();
        }
      } else {
        perspCamera.position.set(4.5, 3.2, 5.2);
        perspCamera.up.set(0, 1, 0);
        orbit.update();
      }
    };

    rebuildSceneModel();

    const computeDraggedPointScale = (attached: THREE.Object3D): number => {
      const baseScale = (attached.userData?.baseNodeScale as
        | [number, number, number]
        | undefined) ?? [1, 1, 1];
      const initialPtScale =
        typeof attached.userData?.initialPointScale === 'number'
          ? attached.userData.initialPointScale
          : 1;
      const rx = attached.scale.x / Math.max(1e-4, baseScale[0]);
      const ry = attached.scale.y / Math.max(1e-4, baseScale[1]);
      const rz = attached.scale.z / Math.max(1e-4, baseScale[2]);
      const dx = Math.abs(rx - 1);
      const dy = Math.abs(ry - 1);
      const dz = Math.abs(rz - 1);
      let ratio = (rx + ry + rz) / 3;
      if (dx > 0.001 && dy < 0.001 && dz < 0.001) ratio = rx;
      else if (dy > 0.001 && dx < 0.001 && dz < 0.001) ratio = ry;
      else if (dz > 0.001 && dx < 0.001 && dy < 0.001) ratio = rz;
      return Math.max(0.15, Math.min(4, initialPtScale * ratio));
    };

    transformControls.addEventListener('objectChange', () => {
      if (!isGizmoDraggingRef.current) return;
      const ptIdx = selectedTubePointIndexRef.current;
      const pid = selectedPartIdRef.current;
      if (ptIdx === null || !pid || !currentHandle) return;
      const attached = transformControls.object;
      if (!attached || attached.userData?.tubePointIndex !== ptIdx) return;

      const selPart = draftRef.current.parts.find((p) => p.id === pid);
      if (!selPart || selPart.shape !== 'tube') return;
      const partHolder = currentHandle.partObjects.get(pid);
      if (!partHolder) return;

      const nextPts = (
        selPart.tubePoints && selPart.tubePoints.length >= 2
          ? selPart.tubePoints
          : DEFAULT_TUBE_POINTS
      ).map((row) => [...row] as [number, number, number]);

      if (!nextPts[ptIdx]) return;

      const nextScales = nextPts.map((_, i) =>
        Math.max(0.15, Math.min(4, selPart.tubePointScales?.[i] ?? 1)),
      );
      const nextRotations = nextPts.map(
        (_, i) =>
          [...(selPart.tubePointRotations?.[i] ?? [0, 0, 0])] as [
            number,
            number,
            number,
          ],
      );

      if (transformControls.mode === 'scale') {
        nextScales[ptIdx] = computeDraggedPointScale(attached);
      } else if (transformControls.mode === 'rotate') {
        nextRotations[ptIdx] = [
          round1(THREE.MathUtils.radToDeg(attached.rotation.x)),
          round1(THREE.MathUtils.radToDeg(attached.rotation.y)),
          round1(THREE.MathUtils.radToDeg(attached.rotation.z)),
        ];
      } else {
        nextPts[ptIdx] = [
          attached.position.x,
          attached.position.y,
          attached.position.z,
        ];

        if (tubeControlLine) {
          const posAttr = tubeControlLine.geometry.getAttribute(
            'position',
          ) as THREE.BufferAttribute;
          posAttr.setXYZ(
            ptIdx,
            attached.position.x,
            attached.position.y,
            attached.position.z,
          );
          posAttr.needsUpdate = true;
        }
      }

      const bodyMesh = partHolder.children.find(
        (c): c is THREE.Mesh =>
          (c as THREE.Mesh).isMesh && !c.userData?.isTubeHelper,
      );
      if (bodyMesh) {
        const nextGeo = buildPartGeometry({
          ...selPart,
          tubePoints: nextPts,
          tubePointScales: nextScales,
          tubePointRotations: nextRotations,
        });
        disposeLiveDragTempGeos();
        liveDragTempGeos.push(nextGeo);
        bodyMesh.geometry = nextGeo;

        const edgesObj = partHolder.children.find(
          (c): c is THREE.LineSegments =>
            (c as THREE.LineSegments).isLineSegments &&
            !c.userData?.isTubeHelper,
        );
        if (edgesObj) {
          const edgeAngle =
            (selPart.materialStyle ?? 'vector') === 'vector' ? 16 : 18;
          const nextEdgeGeo = new THREE.EdgesGeometry(nextGeo, edgeAngle);
          liveDragTempGeos.push(nextEdgeGeo);
          edgesObj.geometry = nextEdgeGeo;
        }
      }
    });

    transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      orbit.enabled = !dragging;
      isGizmoDraggingRef.current = dragging;
      if (!dragging) {
        const attached = transformControls.object;
        if (attached) {
          if (
            selectedPartIdRef.current &&
            selectedTubePointIndexRef.current !== null &&
            attached.userData?.tubePointIndex === selectedTubePointIndexRef.current
          ) {
            const pid = selectedPartIdRef.current;
            const ptIdx = selectedTubePointIndexRef.current;
            const prevPart = draftRef.current.parts.find((p) => p.id === pid);
            const basePts = (
              prevPart?.tubePoints && prevPart.tubePoints.length >= 2
                ? prevPart.tubePoints
                : DEFAULT_TUBE_POINTS
            ).map((row) => [...row] as [number, number, number]);

            if (transformControls.mode === 'scale') {
              const nextScales = basePts.map((_, i) =>
                round2(Math.max(0.15, Math.min(4, prevPart?.tubePointScales?.[i] ?? 1))),
              );
              const nextScale = round2(computeDraggedPointScale(attached));
              const prevScale = nextScales[ptIdx] ?? 1;
              if (nextScale !== prevScale) {
                nextScales[ptIdx] = nextScale;
                commitDraftUpdateRef.current((base) => ({
                  ...base,
                  parts: base.parts.map((p) =>
                    p.id === pid ? { ...p, tubePointScales: nextScales } : p,
                  ),
                }));
              } else if (liveDragTempGeos.length > 0) {
                rebuildSceneModel();
              }
              return;
            }

            if (transformControls.mode === 'rotate') {
              const nextRotations = basePts.map(
                (_, i) =>
                  [...(prevPart?.tubePointRotations?.[i] ?? [0, 0, 0])] as [
                    number,
                    number,
                    number,
                  ],
              );
              const nextRot: [number, number, number] = [
                round1(THREE.MathUtils.radToDeg(attached.rotation.x)),
                round1(THREE.MathUtils.radToDeg(attached.rotation.y)),
                round1(THREE.MathUtils.radToDeg(attached.rotation.z)),
              ];
              const prevRot = nextRotations[ptIdx] ?? [0, 0, 0];
              const rotChanged =
                prevRot[0] !== nextRot[0] ||
                prevRot[1] !== nextRot[1] ||
                prevRot[2] !== nextRot[2];
              if (rotChanged) {
                nextRotations[ptIdx] = nextRot;
                commitDraftUpdateRef.current((base) => ({
                  ...base,
                  parts: base.parts.map((p) =>
                    p.id === pid
                      ? { ...p, tubePointRotations: nextRotations }
                      : p,
                  ),
                }));
              } else if (liveDragTempGeos.length > 0) {
                rebuildSceneModel();
              }
              return;
            }

            const nextPt: [number, number, number] = [
              round2(attached.position.x),
              round2(attached.position.y),
              round2(attached.position.z),
            ];
            const prevPt = basePts[ptIdx];
            const changed =
              !prevPt ||
              prevPt[0] !== nextPt[0] ||
              prevPt[1] !== nextPt[1] ||
              prevPt[2] !== nextPt[2];
            if (changed && prevPt) {
              basePts[ptIdx] = nextPt;
              commitDraftUpdateRef.current((base) => ({
                ...base,
                parts: base.parts.map((p) =>
                  p.id === pid ? { ...p, tubePoints: basePts } : p,
                ),
              }));
            } else if (liveDragTempGeos.length > 0) {
              rebuildSceneModel();
            }
            return;
          }

          const pos: [number, number, number] = [
            round2(attached.position.x),
            round2(attached.position.y),
            round2(attached.position.z),
          ];
          const rot: [number, number, number] = [
            round1(THREE.MathUtils.radToDeg(attached.rotation.x)),
            round1(THREE.MathUtils.radToDeg(attached.rotation.y)),
            round1(THREE.MathUtils.radToDeg(attached.rotation.z)),
          ];
          const scl: [number, number, number] = [
            round2(Math.max(0.05, attached.scale.x)),
            round2(Math.max(0.05, attached.scale.y)),
            round2(Math.max(0.05, attached.scale.z)),
          ];

          if (selectedPartIdRef.current) {
            const pid = selectedPartIdRef.current;
            const prevPart = draftRef.current.parts.find((p) => p.id === pid);
            const changed =
              !prevPart ||
              prevPart.position[0] !== pos[0] ||
              prevPart.position[1] !== pos[1] ||
              prevPart.position[2] !== pos[2] ||
              prevPart.rotation[0] !== rot[0] ||
              prevPart.rotation[1] !== rot[1] ||
              prevPart.rotation[2] !== rot[2] ||
              prevPart.scale[0] !== scl[0] ||
              prevPart.scale[1] !== scl[1] ||
              prevPart.scale[2] !== scl[2];
            if (changed) {
              commitDraftUpdateRef.current((base) => ({
                ...base,
                parts: base.parts.map((p) =>
                  p.id === pid
                    ? { ...p, position: pos, rotation: rot, scale: scl }
                    : p,
                ),
              }));
            }
          } else if (selectedGroupIdRef.current) {
            const gid = selectedGroupIdRef.current;
            const prevGroup = (draftRef.current.groups ?? []).find((g) => g.id === gid);
            const changed =
              !prevGroup ||
              prevGroup.position[0] !== pos[0] ||
              prevGroup.position[1] !== pos[1] ||
              prevGroup.position[2] !== pos[2] ||
              prevGroup.rotation[0] !== rot[0] ||
              prevGroup.rotation[1] !== rot[1] ||
              prevGroup.rotation[2] !== rot[2] ||
              prevGroup.scale[0] !== scl[0] ||
              prevGroup.scale[1] !== scl[1] ||
              prevGroup.scale[2] !== scl[2];
            if (changed) {
              commitDraftUpdateRef.current((base) => ({
                ...base,
                groups: (base.groups ?? []).map((g) =>
                  g.id === gid
                    ? { ...g, position: pos, rotation: rot, scale: scl }
                    : g,
                ),
              }));
            }
          }
        }
      }
    });

    // Click to select tube control point or part via Raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downOnGizmo = false;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downOnGizmo = transformControls.axis !== null;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (downOnGizmo || isGizmoDraggingRef.current) {
        downOnGizmo = false;
        return;
      }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (!currentHandle) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, activeCamera);

      if (tubePointHandles.length > 0) {
        const pointHits = raycaster.intersectObjects(tubePointHandles, false);
        if (pointHits.length > 0) {
          const idx = pointHits[0].object.userData?.tubePointIndex;
          if (typeof idx === 'number') {
            setSelectedTubePointIndex(idx);
            return;
          }
        }
      }

      const hits = raycaster.intersectObjects(currentHandle.root.children, true);
      for (const hit of hits) {
        if (hit.object.userData?.isTubeHelper) continue;
        const pid = hit.object.userData?.partId as string | undefined;
        if (pid) {
          setSelectedGroupId(null);
          setSelectedPartId(pid);
          setSelectedTubePointIndex(null);
          break;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    let resizeRaf = 0;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 0 && h > 0) {
          const nextAspect = w / h;
          perspCamera.aspect = nextAspect;
          perspCamera.updateProjectionMatrix();
          orthoCamera.left = (-ORTHO_FRUSTUM_HEIGHT * nextAspect) / 2;
          orthoCamera.right = (ORTHO_FRUSTUM_HEIGHT * nextAspect) / 2;
          orthoCamera.top = ORTHO_FRUSTUM_HEIGHT / 2;
          orthoCamera.bottom = -ORTHO_FRUSTUM_HEIGHT / 2;
          orthoCamera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        }
      });
    });
    resizeObserver.observe(container);

    let raf = 0;
    const tick = () => {
      orbit.update();
      renderer.render(scene, activeCamera);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);

    return () => {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      window.cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      orbit.removeEventListener('change', handleOrbitChange);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      transformControls.dispose();
      transformControlsRef.current = null;
      orbit.dispose();
      disposeLiveDragTempGeos();
      disposeTubeHelpers();
      if (currentHandle) {
        currentHandle.dispose();
      }
      envTex.dispose();
      renderer.dispose();
      container.innerHTML = '';
      rebuildSceneModelRef.current = null;
      resetCameraRef.current = null;
      setProjectionModeRef.current = null;
      applyOrthoPresetRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    setSelectedTubePointIndex(null);
  }, [selectedPartId, selectedGroupId]);

  useEffect(() => {
    if (!isOpen) return;
    rebuildSceneModelRef.current?.();
  }, [isOpen, draft, selectedPartId, selectedGroupId, selectedTubePointIndex]);

  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;
    tc.setMode(gizmoMode);
    tc.setTranslationSnap(snapEnabled ? 0.25 : null);
    tc.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    tc.setScaleSnap(snapEnabled ? 0.1 : null);
  }, [gizmoMode, snapEnabled, isOpen, selectedTubePointIndex]);

  // Keyboard shortcuts for gizmo, undo & camera modes inside builder
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isModifierUndo =
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z';
      if (isModifierUndo) {
        if (tag === 'TEXTAREA') return;
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (inputType === 'text' || inputType === 'number') return;
        }
        e.preventDefault();
        handleUndoRef.current();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'g' || e.key === 'G') setGizmoMode('translate');
      else if (e.key === 'r' || e.key === 'R') {
        setGizmoMode('rotate');
      } else if (e.key === 's' || e.key === 'S') {
        setGizmoMode('scale');
      } else if (e.key === '5') {
        setProjectionModeRef.current?.(
          cameraProjectionRef.current === 'perspective'
            ? 'orthographic'
            : 'perspective',
        );
      } else if (e.key === '1') applyOrthoPresetRef.current?.('front');
      else if (e.key === '3') applyOrthoPresetRef.current?.('right');
      else if (e.key === '7') applyOrthoPresetRef.current?.('top');
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedPart =
    selectedPartId !== null
      ? draft.parts.find((p) => p.id === selectedPartId) ?? null
      : null;
  const selectedGroup =
    selectedGroupId !== null
      ? (draft.groups ?? []).find((g) => g.id === selectedGroupId) ?? null
      : null;

  const isCustomSaved = customModels.some((m) => m.id === draft.id);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="3D Vector Model Builder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-[1260px] h-[96dvh] sm:h-[90dvh] max-h-[820px] rounded-2xl bg-slate-950 border border-cyan-500/40 shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Top Bar */}
        <header className="shrink-0 max-h-[26dvh] sm:max-h-[34dvh] overflow-y-auto lg:max-h-none lg:overflow-visible flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-slate-800 bg-slate-900/95">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-lime-400 shrink-0" />
              <h2 className="text-sm font-bold text-white tracking-wide whitespace-nowrap">
                3D Vector Builder
              </h2>
            </div>

            <select
              aria-label="Select preset or saved 3D vector model"
              value={allModels.some((m) => m.id === draft.id) ? draft.id : ''}
              onChange={(e) => {
                const chosen = allModels.find((m) => m.id === e.target.value);
                if (chosen) loadModelIntoEditor(chosen);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-cyan-200 max-w-[165px] sm:max-w-none focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <optgroup label="Built-in Presets">
                {BUILTIN_VECTOR_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.parts.length} parts)
                  </option>
                ))}
              </optgroup>
              {customModels.length > 0 && (
                <optgroup label="Custom Models">
                  {customModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.parts.length} parts)
                    </option>
                  ))}
                </optgroup>
              )}
              {!allModels.some((m) => m.id === draft.id) && (
                <option value="">{draft.name} (Unsaved)</option>
              )}
            </select>

            <input
              type="text"
              aria-label="Vector model name"
              value={draft.name}
              onChange={(e) =>
                commitDraftUpdate(
                  (prev) => ({ ...prev, name: e.target.value }),
                  true,
                  'model-name',
                )
              }
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white w-32 sm:w-44 focus-visible:outline-2 focus-visible:outline-cyan-400"
              placeholder="Model name"
            />

            <button
              type="button"
              onClick={() => loadModelIntoEditor(createBlankModel())}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              New Blank
            </button>

            <button
              type="button"
              onClick={() =>
                commitDraftUpdate((prev) => ({
                  ...prev,
                  faceCamera: !prev.faceCamera,
                }))
              }
              title="Lock the model's designated Front Point (or -Z front) to face the camera"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition ${
                draft.faceCamera
                  ? 'bg-lime-500/25 border-lime-400/60 text-lime-200'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Face Camera: {draft.faceCamera ? 'On' : 'Off'}
            </button>

            <div
              role="group"
              aria-label="Model locomotion type"
              className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5"
              title="Designate whether this 3D model flies in the air or sits on ground surfaces (City streets, 3D Plane, Tunnel floor)"
            >
              <button
                type="button"
                onClick={() =>
                  commitDraftUpdate((prev) => ({
                    ...prev,
                    locomotionType: 'flying',
                  }))
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer transition ${
                  (draft.locomotionType ?? 'flying') === 'flying'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Plane className="w-3 h-3" />
                Flying
              </button>
              <button
                type="button"
                onClick={() =>
                  commitDraftUpdate((prev) => ({
                    ...prev,
                    locomotionType: 'vehicle',
                  }))
                }
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium cursor-pointer transition ${
                  draft.locomotionType === 'vehicle'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Car className="w-3 h-3" />
                Vehicle
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isCustomSaved && (
              <button
                type="button"
                onClick={() => {
                  onDeleteCustomModel(draft.id);
                  loadModelIntoEditor(BUILTIN_VECTOR_MODELS[0]);
                }}
                title="Delete this custom model"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-medium text-rose-200 cursor-pointer transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-xs font-semibold text-cyan-100 cursor-pointer transition"
            >
              {savedNotice ? <Check className="w-3.5 h-3.5 text-lime-300" /> : <Save className="w-3.5 h-3.5" />}
              {savedNotice ?? 'Save Model'}
            </button>

            {onApplyModelToVisualizer && (
              <button
                type="button"
                onClick={handleApplyAndUse}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-lime-500/25 hover:bg-lime-500/35 border border-lime-400/60 text-xs font-semibold text-lime-100 cursor-pointer transition"
              >
                Use in Visualizer
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close 3D Vector Builder"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Studio Tab Bar */}
        <div
          role="tablist"
          aria-label="3D Vector Builder panels"
          className="lg:hidden shrink-0 grid grid-cols-3 gap-1 p-1.5 border-b border-slate-800 bg-slate-900/90"
        >
          {(
            [
              { id: 'viewport', label: '3D View' },
              { id: 'parts', label: `Parts (${draft.parts.length})` },
              { id: 'inspector', label: 'Inspector' },
            ] as const
          ).map((tab) => {
            const active = mobileStudioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileStudioTab(tab.id)}
                className={`py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/25 border border-cyan-400/55 text-cyan-100'
                    : 'bg-slate-950/70 border border-slate-800 text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Main 3-Column Studio Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[260px_1fr_290px] overflow-hidden">
          {/* Left: Primitive Palette & Parts Hierarchy */}
          <aside
            className={`${
              mobileStudioTab === 'parts'
                ? 'flex flex-1 min-h-0 overflow-y-auto'
                : 'hidden lg:flex'
            } border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/75 flex-col lg:min-h-0 lg:overflow-hidden`}
          >
            <div className="p-3 border-b border-slate-800">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Add 3D Primitive
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SHAPE_PALETTE.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.shape}
                      type="button"
                      onClick={() => handleAddShape(item.shape)}
                      className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg bg-slate-950/90 hover:bg-slate-800 border border-slate-700/70 hover:border-cyan-400/50 text-[10px] font-medium text-slate-200 cursor-pointer transition"
                    >
                      <Icon className="w-3.5 h-3.5 text-cyan-300" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Parts & Assemblies ({draft.parts.length})
              </span>
              <button
                type="button"
                onClick={handleCombineCheckedIntoGroup}
                disabled={checkedPartIds.length === 0 && !selectedPartId}
                title="Combine checked parts (or active part) into a shared 3D assembly group"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 text-[10px] font-semibold text-fuchsia-200 disabled:opacity-40 cursor-pointer transition"
              >
                <FolderPlus className="w-3 h-3" />
                Combine
              </button>
            </div>

            <div className="flex-1 lg:max-h-none overflow-y-auto p-2 flex flex-col gap-1.5">
              {/* Groups */}
              {(draft.groups ?? []).map((grp) => {
                const groupParts = draft.parts.filter((p) => p.groupId === grp.id);
                const isGroupSelected = selectedGroupId === grp.id;
                const isRenamingGroup =
                  renamingTarget?.kind === 'group' && renamingTarget.id === grp.id;
                return (
                  <div
                    key={grp.id}
                    className={`rounded-xl border p-1.5 ${
                      isGroupSelected
                        ? 'border-fuchsia-400/70 bg-fuchsia-500/10'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 px-1 pb-1">
                      {isRenamingGroup ? (
                        <input
                          type="text"
                          autoFocus
                          aria-label={`Rename ${grp.name}`}
                          value={renamingValue}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => setRenamingValue(e.target.value)}
                          onBlur={commitInlineRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlineRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              cancelInlineRename();
                            }
                          }}
                          className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-slate-900 border border-fuchsia-400/70 text-[11px] font-semibold text-fuchsia-100 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPartId(null);
                            setSelectedGroupId(grp.id);
                          }}
                          onDoubleClick={() =>
                            beginInlineRename('group', grp.id, grp.name)
                          }
                          title="Click to select assembly · Double-click to rename"
                          className="text-left text-[11px] font-semibold text-fuchsia-200 truncate cursor-pointer flex-1"
                        >
                          ▸ {grp.name} ({groupParts.length})
                        </button>
                      )}
                      {!isRenamingGroup && (
                        <button
                          type="button"
                          onClick={() =>
                            beginInlineRename('group', grp.id, grp.name)
                          }
                          title="Rename assembly"
                          aria-label={`Rename ${grp.name}`}
                          className="p-0.5 rounded text-slate-400 hover:text-fuchsia-200 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUngroup(grp.id)}
                        title="Ungroup parts"
                        className="p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Unlink className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="flex flex-col gap-1 pl-2">
                      {groupParts.map((part) => (
                        <PartListRow
                          key={part.id}
                          part={part}
                          selected={selectedPartId === part.id}
                          checked={checkedPartIds.includes(part.id)}
                          isRenaming={
                            renamingTarget?.kind === 'part' &&
                            renamingTarget.id === part.id
                          }
                          renamingValue={renamingValue}
                          onStartRename={() =>
                            beginInlineRename('part', part.id, part.name)
                          }
                          onChangeRename={setRenamingValue}
                          onCommitRename={commitInlineRename}
                          onCancelRename={cancelInlineRename}
                          onToggleCheck={() =>
                            setCheckedPartIds((prev) =>
                              prev.includes(part.id)
                                ? prev.filter((id) => id !== part.id)
                                : [...prev, part.id],
                            )
                          }
                          onSelect={() => {
                            setSelectedGroupId(null);
                            setSelectedPartId(part.id);
                          }}
                          onDuplicate={() => handleDuplicatePart(part.id)}
                          onDelete={() => handleDeletePart(part.id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Ungrouped Parts */}
              {draft.parts
                .filter((p) => !p.groupId)
                .map((part) => (
                  <PartListRow
                    key={part.id}
                    part={part}
                    selected={selectedPartId === part.id}
                    checked={checkedPartIds.includes(part.id)}
                    isRenaming={
                      renamingTarget?.kind === 'part' &&
                      renamingTarget.id === part.id
                    }
                    renamingValue={renamingValue}
                    onStartRename={() =>
                      beginInlineRename('part', part.id, part.name)
                    }
                    onChangeRename={setRenamingValue}
                    onCommitRename={commitInlineRename}
                    onCancelRename={cancelInlineRename}
                    onToggleCheck={() =>
                      setCheckedPartIds((prev) =>
                        prev.includes(part.id)
                          ? prev.filter((id) => id !== part.id)
                          : [...prev, part.id],
                      )
                    }
                    onSelect={() => {
                      setSelectedGroupId(null);
                      setSelectedPartId(part.id);
                    }}
                    onDuplicate={() => handleDuplicatePart(part.id)}
                    onDelete={() => handleDeletePart(part.id)}
                  />
                ))}
            </div>
          </aside>

          {/* Center: 3D Interactive Studio Canvas */}
          <div
            className={`${
              mobileStudioTab === 'viewport'
                ? 'flex flex-1 min-h-[240px]'
                : 'hidden lg:block'
            } relative bg-[#060914] lg:h-auto lg:min-h-[300px]`}
          >
            <div ref={viewportRef} className="w-full h-full touch-none" />

            {/* Top Overlays: Gizmo + Camera Projection Toolbars */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-start justify-between gap-1.5">
              {/* Gizmo Mode Toolbar */}
              <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-950/90 border border-slate-700/80 p-1">
              <button
                type="button"
                onClick={() => setGizmoMode('translate')}
                title="Move tool (G)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                  gizmoMode === 'translate'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                <Move className="w-3.5 h-3.5" />
                Move
              </button>
              <button
                type="button"
                onClick={() => setGizmoMode('rotate')}
                title="Rotate tool (R)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                  gizmoMode === 'rotate'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setGizmoMode('scale')}
                title="Scale tool (S)"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                  gizmoMode === 'scale'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                <Scaling className="w-3.5 h-3.5" />
                Scale
              </button>

              <div className="w-px h-4 bg-slate-700 mx-0.5" />

              <button
                type="button"
                onClick={() => setSnapEnabled((s) => !s)}
                className={`px-2 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                  snapEnabled
                    ? 'bg-lime-500/25 text-lime-200 border border-lime-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                Snap
              </button>

              <button
                type="button"
                onClick={() => resetCameraRef.current?.()}
                title="Reset camera view"
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="w-px h-4 bg-slate-700 mx-0.5" />

              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title={
                  undoStack.length > 0
                    ? `Undo last change (Ctrl+Z · ${undoStack.length} step${undoStack.length === 1 ? '' : 's'})`
                    : 'Nothing to undo (Ctrl+Z)'
                }
                aria-label="Undo last change"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
            </div>

              {/* Camera Projection & Orthographic Axis Views */}
              <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 rounded-xl bg-slate-950/90 border border-slate-700/80 p-1">
              <button
                type="button"
                onClick={() => setProjectionModeRef.current?.('perspective')}
                title="Perspective camera (5)"
                className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                  cameraProjection === 'perspective'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                Persp
              </button>
              <button
                type="button"
                onClick={() => setProjectionModeRef.current?.('orthographic')}
                title="Orthographic camera (5)"
                className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                  cameraProjection === 'orthographic'
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                Ortho
              </button>

              <div className="w-px h-4 bg-slate-700 mx-0.5" />

              {ORTHO_VIEW_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyOrthoPresetRef.current?.(preset.id)}
                  title={preset.title}
                  className={`px-1.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                    cameraProjection === 'orthographic' && orthoViewPreset === preset.id
                      ? 'bg-lime-500/25 text-lime-200 border border-lime-400/50'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            </div>

            <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-auto px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-800 text-[11px] text-slate-400">
              Drag to orbit · Scroll to zoom · Click shape to select · G / R / S gizmo · 5 Persp/Ortho · Ctrl+Z undo
            </div>
          </div>

          {/* Right: Part / Group Inspector */}
          <aside
            className={`${
              mobileStudioTab === 'inspector'
                ? 'flex flex-1 min-h-0 overflow-y-auto'
                : 'hidden lg:flex'
            } border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900/75 p-3 lg:overflow-y-auto flex-col gap-3`}
          >
            {selectedPart ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    aria-label="Part name"
                    value={selectedPart.name}
                    onChange={(e) => updateSelectedPart({ name: e.target.value }, 'name')}
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleMirrorPartX(selectedPart.id)}
                    title="Mirror across X axis to create symmetric twin"
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicatePart(selectedPart.id)}
                    title="Duplicate part"
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Group Assignment */}
                {(draft.groups?.length ?? 0) > 0 && (
                  <label className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">Assembly</span>
                    <select
                      value={selectedPart.groupId ?? ''}
                      onChange={(e) =>
                        updateSelectedPart({
                          groupId: e.target.value || undefined,
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                    >
                      <option value="">None (Root)</option>
                      {(draft.groups ?? []).map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {selectedPart.shape === 'frontMarker' ? (
                  <div className="rounded-xl bg-lime-500/10 border border-lime-400/40 p-2.5 text-[11px] text-lime-200 leading-relaxed">
                    <strong>Invisible Front Marker:</strong> Position this guide where the front of your build is. It stays invisible in the visualizer and points toward the camera when <strong>Face Camera</strong> is toggled on.
                  </div>
                ) : (
                  <>
                    {/* Color & Style */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Color & Material
                        </span>
                        <input
                          type="color"
                          aria-label="Part color"
                          value={selectedPart.color}
                          onChange={(e) => updateSelectedPart({ color: e.target.value }, 'color')}
                          className="w-6 h-5 rounded border border-slate-600 bg-transparent cursor-pointer p-0"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Color ${hex}`}
                            onClick={() => updateSelectedPart({ color: hex })}
                            className={`w-5 h-5 rounded-md border cursor-pointer ${
                              selectedPart.color.toLowerCase() === hex
                                ? 'border-white scale-110'
                                : 'border-slate-700'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="grid grid-cols-5 gap-1 pt-1">
                        {PART_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => updateSelectedPart({ materialStyle: st.id })}
                            className={`py-1 rounded-md text-[10px] font-medium cursor-pointer transition ${
                              (selectedPart.materialStyle ?? 'vector') === st.id
                                ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Face Colors & Graphics (PNG / JPG) */}
                    <FaceTexturesEditor
                      shape={selectedPart.shape}
                      partColor={selectedPart.color}
                      faceTextures={selectedPart.faceTextures}
                      faceTextureMirrors={selectedPart.faceTextureMirrors}
                      faceColors={selectedPart.faceColors}
                      onChange={(nextTextures, nextMirrors, nextColors) =>
                        updateSelectedPart({
                          faceTextures: nextTextures,
                          faceTextureMirrors: nextMirrors,
                          faceColors: nextColors,
                        })
                      }
                    />
                  </>
                )}

                {/* Transform Controls */}
                <TransformTripleInputs
                  label="Position"
                  values={selectedPart.position}
                  min={-6}
                  max={6}
                  step={0.05}
                  onChange={(pos) => updateSelectedPart({ position: pos }, 'position')}
                />
                <TransformTripleInputs
                  label="Rotation (°)"
                  values={selectedPart.rotation}
                  min={-180}
                  max={180}
                  step={1}
                  onChange={(rot) => updateSelectedPart({ rotation: rot }, 'rotation')}
                />
                <TransformTripleInputs
                  label="Scale"
                  values={selectedPart.scale}
                  min={0.05}
                  max={5}
                  step={0.05}
                  onChange={(scl) => updateSelectedPart({ scale: scl }, 'scale')}
                />

                {/* Shape Specific Settings */}
                {selectedPart.shape === 'torus' && (
                  <label className="flex items-center justify-between gap-2 text-xs bg-slate-950/70 p-2 rounded-xl border border-slate-800">
                    <span className="text-slate-400">Ring Tube</span>
                    <input
                      type="range"
                      min={0.06}
                      max={0.42}
                      step={0.02}
                      value={selectedPart.torusTube ?? 0.2}
                      onChange={(e) =>
                        updateSelectedPart(
                          { torusTube: parseFloat(e.target.value) },
                          'torusTube',
                        )
                      }
                      className="subspace-range w-24"
                    />
                    <span className="font-mono-tabular text-cyan-300 w-9 text-right">
                      {(selectedPart.torusTube ?? 0.2).toFixed(2)}
                    </span>
                  </label>
                )}

                {(selectedPart.shape === 'cone' ||
                  selectedPart.shape === 'cylinder' ||
                  selectedPart.shape === 'sphere' ||
                  selectedPart.shape === 'torus' ||
                  selectedPart.shape === 'prism') && (
                  <label className="flex items-center justify-between gap-2 text-xs bg-slate-950/70 p-2 rounded-xl border border-slate-800">
                    <span className="text-slate-400">
                      {selectedPart.shape === 'prism' ? 'Sides' : 'Segments'}
                    </span>
                    <input
                      type="range"
                      min={3}
                      max={selectedPart.shape === 'prism' ? 8 : 36}
                      step={1}
                      value={
                        selectedPart.radialSegments ??
                        (selectedPart.shape === 'prism' ? 3 : 18)
                      }
                      onChange={(e) =>
                        updateSelectedPart(
                          {
                            radialSegments: parseInt(e.target.value, 10),
                          },
                          'radialSegments',
                        )
                      }
                      className="subspace-range w-24"
                    />
                    <span className="font-mono-tabular text-cyan-300 w-7 text-right">
                      {selectedPart.radialSegments ??
                        (selectedPart.shape === 'prism' ? 3 : 18)}
                    </span>
                  </label>
                )}

                {selectedPart.shape === 'tube' && (() => {
                  const tubePts =
                    selectedPart.tubePoints && selectedPart.tubePoints.length >= 2
                      ? selectedPart.tubePoints
                      : DEFAULT_TUBE_POINTS;
                  const activeIdx =
                    selectedTubePointIndex !== null &&
                    selectedTubePointIndex < tubePts.length
                      ? selectedTubePointIndex
                      : null;
                  const activePoint =
                    activeIdx !== null ? tubePts[activeIdx] : null;
                  const activeScale =
                    activeIdx !== null
                      ? Math.max(0.15, Math.min(4, selectedPart.tubePointScales?.[activeIdx] ?? 1))
                      : 1;
                  const activeRotation: [number, number, number] =
                    activeIdx !== null
                      ? selectedPart.tubePointRotations?.[activeIdx] ?? [0, 0, 0]
                      : [0, 0, 0];

                  const handleAddTubePoint = () => {
                    const basePts = tubePts.map(
                      (row) => [...row] as [number, number, number],
                    );
                    const baseScales = tubePts.map((_, i) =>
                      round2(selectedPart.tubePointScales?.[i] ?? 1),
                    );
                    const baseRots = tubePts.map(
                      (_, i) =>
                        [
                          ...(selectedPart.tubePointRotations?.[i] ?? [0, 0, 0]),
                        ] as [number, number, number],
                    );

                    let insertIdx: number;
                    if (activeIdx !== null && activeIdx < basePts.length - 1) {
                      insertIdx = activeIdx + 1;
                      const a = basePts[activeIdx];
                      const b = basePts[activeIdx + 1];
                      const rA = baseRots[activeIdx];
                      const rB = baseRots[activeIdx + 1];
                      basePts.splice(insertIdx, 0, [
                        round2((a[0] + b[0]) * 0.5),
                        round2((a[1] + b[1]) * 0.5),
                        round2((a[2] + b[2]) * 0.5),
                      ]);
                      baseScales.splice(
                        insertIdx,
                        0,
                        round2((baseScales[activeIdx] + baseScales[activeIdx + 1]) * 0.5),
                      );
                      baseRots.splice(insertIdx, 0, [
                        round1((rA[0] + rB[0]) * 0.5),
                        round1((rA[1] + rB[1]) * 0.5),
                        round1((rA[2] + rB[2]) * 0.5),
                      ]);
                    } else {
                      insertIdx = basePts.length;
                      const last = basePts[basePts.length - 1];
                      const prev = basePts[basePts.length - 2];
                      const dx = last[0] - prev[0];
                      const dy = last[1] - prev[1];
                      const dz = last[2] - prev[2];
                      const len = Math.hypot(dx, dy, dz);
                      const step = 0.65;
                      const dir: [number, number, number] =
                        len > 1e-4
                          ? [(dx / len) * step, (dy / len) * step, (dz / len) * step]
                          : [step, 0, 0];
                      basePts.push([
                        round2(last[0] + dir[0]),
                        round2(last[1] + dir[1]),
                        round2(last[2] + dir[2]),
                      ]);
                      baseScales.push(baseScales[baseScales.length - 1] ?? 1);
                      baseRots.push([
                        ...(baseRots[baseRots.length - 1] ?? [0, 0, 0]),
                      ]);
                    }

                    updateSelectedPart({
                      tubePoints: basePts,
                      tubePointScales: baseScales,
                      tubePointRotations: baseRots,
                    });
                    setSelectedTubePointIndex(insertIdx);
                  };

                  const handleDeleteTubePoint = () => {
                    if (activeIdx === null || tubePts.length <= 2) return;
                    const basePts = tubePts
                      .filter((_, i) => i !== activeIdx)
                      .map((row) => [...row] as [number, number, number]);
                    const baseScales = tubePts
                      .map((_, i) => round2(selectedPart.tubePointScales?.[i] ?? 1))
                      .filter((_, i) => i !== activeIdx);
                    const baseRots = tubePts
                      .map(
                        (_, i) =>
                          [
                            ...(selectedPart.tubePointRotations?.[i] ?? [0, 0, 0]),
                          ] as [number, number, number],
                      )
                      .filter((_, i) => i !== activeIdx);

                    updateSelectedPart({
                      tubePoints: basePts,
                      tubePointScales: baseScales,
                      tubePointRotations: baseRots,
                    });
                    setSelectedTubePointIndex(
                      Math.min(activeIdx, basePts.length - 1),
                    );
                  };

                  return (
                    <div className="flex flex-col gap-2 bg-slate-950/70 p-2 rounded-xl border border-slate-800">
                      <label className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">Tube Radius</span>
                        <input
                          type="range"
                          min={0.03}
                          max={0.4}
                          step={0.01}
                          value={selectedPart.tubeRadius ?? 0.12}
                          onChange={(e) =>
                            updateSelectedPart(
                              {
                                tubeRadius: parseFloat(e.target.value),
                              },
                              'tubeRadius',
                            )
                          }
                          className="subspace-range w-24"
                        />
                        <span className="font-mono-tabular text-cyan-300 w-9 text-right">
                          {(selectedPart.tubeRadius ?? 0.12).toFixed(2)}
                        </span>
                      </label>

                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Curve Points ({tubePts.length})
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleAddTubePoint}
                            title={
                              activeIdx !== null && activeIdx < tubePts.length - 1
                                ? `Split section after P${activeIdx + 1}`
                                : 'Extend curve with a new point'
                            }
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-lime-500/20 hover:bg-lime-500/30 text-lime-200 border border-lime-400/45 cursor-pointer transition"
                          >
                            <Plus className="w-3 h-3" />
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteTubePoint}
                            disabled={activeIdx === null || tubePts.length <= 2}
                            title={
                              tubePts.length <= 2
                                ? 'At least 2 points required'
                                : activeIdx === null
                                  ? 'Select a point to delete'
                                  : `Delete P${activeIdx + 1}`
                            }
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                          >
                            <Trash2 className="w-3 h-3" />
                            Del
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTubePointIndex(null)}
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition ${
                              activeIdx === null
                                ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                                : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                            }`}
                          >
                            Whole
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {tubePts.map((_, idx) => {
                          const isSelectedPt = activeIdx === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setSelectedTubePointIndex(
                                  isSelectedPt ? null : idx,
                                )
                              }
                              className={`py-1 rounded-lg text-[11px] font-mono-tabular font-semibold cursor-pointer transition border ${
                                isSelectedPt
                                  ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                                  : 'bg-slate-900 text-slate-300 hover:text-white border-slate-700 hover:border-cyan-400/50'
                              }`}
                            >
                              P{idx + 1}
                            </button>
                          );
                        })}
                      </div>

                      {activeIdx !== null && activePoint ? (
                        <>
                          <label className="flex items-center justify-between gap-2 text-xs bg-slate-900/80 p-2 rounded-xl border border-slate-800">
                            <span className="text-slate-300">
                              Point P{activeIdx + 1} Scale
                            </span>
                            <input
                              type="range"
                              min={0.15}
                              max={3}
                              step={0.05}
                              value={activeScale}
                              onChange={(e) => {
                                const nextScales = tubePts.map((_, i) =>
                                  round2(
                                    selectedPart.tubePointScales?.[i] ?? 1,
                                  ),
                                );
                                nextScales[activeIdx] = round2(
                                  parseFloat(e.target.value),
                                );
                                updateSelectedPart(
                                  { tubePointScales: nextScales },
                                  `tubePointScale:${activeIdx}`,
                                );
                              }}
                              className="subspace-range w-24"
                            />
                            <span className="font-mono-tabular text-amber-300 w-10 text-right">
                              {activeScale.toFixed(2)}×
                            </span>
                          </label>
                          <TransformTripleInputs
                            label={`Point P${activeIdx + 1} Position (G)`}
                            values={activePoint}
                            min={-4}
                            max={4}
                            step={0.05}
                            onChange={(nextPt) => {
                              const pts = tubePts.map(
                                (row) => [...row] as [number, number, number],
                              );
                              pts[activeIdx] = [
                                round2(nextPt[0]),
                                round2(nextPt[1]),
                                round2(nextPt[2]),
                              ];
                              updateSelectedPart(
                                { tubePoints: pts },
                                `tubePoint:${activeIdx}`,
                              );
                            }}
                          />
                          <TransformTripleInputs
                            label={`Point P${activeIdx + 1} Rotation ° (R)`}
                            values={activeRotation}
                            min={-180}
                            max={180}
                            step={5}
                            onChange={(nextRot) => {
                              const rots = tubePts.map(
                                (_, i) =>
                                  [
                                    ...(selectedPart.tubePointRotations?.[i] ?? [
                                      0, 0, 0,
                                    ]),
                                  ] as [number, number, number],
                              );
                              rots[activeIdx] = [
                                round1(nextRot[0]),
                                round1(nextRot[1]),
                                round1(nextRot[2]),
                              ];
                              updateSelectedPart(
                                { tubePointRotations: rots },
                                `tubePointRot:${activeIdx}`,
                              );
                            }}
                          />
                        </>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          Select a point above or click a sphere in 3D view to Move (G), Rotate (R), or Scale (S) it, or click + Add to split/extend.
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            ) : selectedGroup ? (
              <>
                <div className="text-xs font-semibold text-fuchsia-200">
                  Combined Assembly
                </div>
                <input
                  type="text"
                  aria-label="Assembly group name"
                  value={selectedGroup.name}
                  onChange={(e) => updateSelectedGroup({ name: e.target.value }, 'name')}
                  className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white"
                />
                <TransformTripleInputs
                  label="Group Position"
                  values={selectedGroup.position}
                  min={-6}
                  max={6}
                  step={0.05}
                  onChange={(pos) => updateSelectedGroup({ position: pos }, 'position')}
                />
                <TransformTripleInputs
                  label="Group Rotation (°)"
                  values={selectedGroup.rotation}
                  min={-180}
                  max={180}
                  step={1}
                  onChange={(rot) => updateSelectedGroup({ rotation: rot }, 'rotation')}
                />
                <TransformTripleInputs
                  label="Group Scale"
                  values={selectedGroup.scale}
                  min={0.1}
                  max={5}
                  step={0.05}
                  onChange={(scl) => updateSelectedGroup({ scale: scl }, 'scale')}
                />
              </>
            ) : (
              <div className="text-xs text-slate-400 py-8 text-center">
                Select a 3D shape or click one in the viewport to edit its transform, color, and material.
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function PartListRow({
  part,
  selected,
  checked,
  isRenaming,
  renamingValue,
  onStartRename,
  onChangeRename,
  onCommitRename,
  onCancelRename,
  onToggleCheck,
  onSelect,
  onDuplicate,
  onDelete,
}: {
  part: VectorModelPart;
  selected: boolean;
  checked: boolean;
  isRenaming: boolean;
  renamingValue: string;
  onStartRename: () => void;
  onChangeRename: (val: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onToggleCheck: () => void;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-1 px-1.5 py-1 rounded-lg border transition ${
        selected
          ? 'bg-cyan-500/20 border-cyan-400/60 text-white'
          : 'bg-slate-950/75 border-slate-800 text-slate-300 hover:border-slate-700'
      }`}
    >
      <input
        type="checkbox"
        aria-label={`Select ${part.name} for combining`}
        checked={checked}
        onChange={onToggleCheck}
        className="accent-fuchsia-400 cursor-pointer shrink-0"
      />
      <span
        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
        style={{ backgroundColor: part.color }}
      />
      {isRenaming ? (
        <input
          type="text"
          autoFocus
          aria-label={`Rename ${part.name}`}
          value={renamingValue}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChangeRename(e.target.value)}
          onBlur={onCommitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onCommitRename();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onCancelRename();
            }
          }}
          className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-slate-900 border border-cyan-400/70 text-[11px] font-medium text-white focus:outline-none"
        />
      ) : (
        <>
          <button
            type="button"
            onClick={onSelect}
            onDoubleClick={onStartRename}
            title="Click to select · Double-click to rename"
            className="flex-1 min-w-0 text-left text-[11px] font-medium truncate cursor-pointer"
          >
            {part.name}
          </button>
          <button
            type="button"
            onClick={onStartRename}
            title="Rename"
            aria-label={`Rename ${part.name}`}
            className="p-0.5 rounded text-slate-400 hover:text-cyan-200 cursor-pointer shrink-0"
          >
            <Pencil className="w-3 h-3" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={onDuplicate}
        title="Duplicate"
        className="p-0.5 rounded text-slate-400 hover:text-cyan-200 cursor-pointer shrink-0"
      >
        <Copy className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="Delete"
        className="p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );
}

function TransformTripleInputs({
  label,
  values,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  values: [number, number, number];
  min: number;
  max: number;
  step: number;
  onChange: (next: [number, number, number]) => void;
}) {
  const axes = ['X', 'Y', 'Z'] as const;
  const axisColors = ['text-rose-300', 'text-lime-300', 'text-sky-300'];

  return (
    <div className="flex flex-col gap-1.5 bg-slate-950/70 p-2 rounded-xl border border-slate-800">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </div>
      {axes.map((axis, idx) => (
        <div key={axis} className="flex items-center gap-2">
          <span className={`text-[11px] font-bold w-3 ${axisColors[idx]}`}>
            {axis}
          </span>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={values[idx]}
            onChange={(e) => {
              const next: [number, number, number] = [...values];
              next[idx] = parseFloat(e.target.value);
              onChange(next);
            }}
            className="subspace-range flex-1"
          />
          <input
            type="number"
            step={step}
            value={values[idx]}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isFinite(parsed)) return;
              const next: [number, number, number] = [...values];
              next[idx] = parsed;
              onChange(next);
            }}
            className="w-14 px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono-tabular text-slate-100 text-right"
          />
        </div>
      ))}
    </div>
  );
}

const FACE_MIRROR_OPTIONS: {
  id: FaceTextureMirrorMode;
  label: string;
  title: string;
}[] = [
  { id: 'none', label: 'Off', title: 'Single non-mirrored graphic' },
  { id: 'mirrorX', label: 'Mirror X', title: 'Mirror horizontally (2×1) for clean horizontal wrap' },
  { id: 'mirrorY', label: 'Mirror Y', title: 'Mirror vertically (1×2) for clean vertical wrap' },
  { id: 'mirrorXY', label: '2×2 Grid', title: 'Mirror both axes (2×2) for seamless tiling' },
];

function FaceTexturesEditor({
  shape,
  partColor,
  faceTextures,
  faceTextureMirrors,
  faceColors,
  onChange,
}: {
  shape: VectorShapeType;
  partColor: string;
  faceTextures?: Record<number, string>;
  faceTextureMirrors?: Record<number, FaceTextureMirrorMode>;
  faceColors?: Record<number, string>;
  onChange: (
    nextTextures: Record<number, string> | undefined,
    nextMirrors: Record<number, FaceTextureMirrorMode> | undefined,
    nextColors: Record<number, string> | undefined,
  ) => void;
}) {
  const faces = useMemo(() => getShapeFaceDescriptors(shape), [shape]);
  const assignedCount = faces.filter(
    (f) => Boolean(faceTextures?.[f.index]) || Boolean(faceColors?.[f.index]),
  ).length;

  const handleUploadForFace = async (faceIndex: number, file: File) => {
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 512);
      onChange(
        {
          ...(faceTextures ?? {}),
          [faceIndex]: dataUrl,
        },
        faceTextureMirrors,
        faceColors,
      );
    } catch {
      // Ignore unreadable files gracefully
    }
  };

  const handleMirrorChange = (faceIndex: number, mode: FaceTextureMirrorMode) => {
    const nextMirrors = { ...(faceTextureMirrors ?? {}) };
    if (mode === 'none') {
      delete nextMirrors[faceIndex];
    } else {
      nextMirrors[faceIndex] = mode;
    }
    onChange(
      faceTextures,
      Object.keys(nextMirrors).length > 0 ? nextMirrors : undefined,
      faceColors,
    );
  };

  const handleColorChange = (faceIndex: number, hex: string) => {
    onChange(faceTextures, faceTextureMirrors, {
      ...(faceColors ?? {}),
      [faceIndex]: hex,
    });
  };

  const handleClearColor = (faceIndex: number) => {
    if (!faceColors) return;
    const nextColors = { ...faceColors };
    delete nextColors[faceIndex];
    onChange(
      faceTextures,
      faceTextureMirrors,
      Object.keys(nextColors).length > 0 ? nextColors : undefined,
    );
  };

  const handleClearFace = (faceIndex: number) => {
    if (!faceTextures) return;
    const nextTextures = { ...faceTextures };
    delete nextTextures[faceIndex];
    const nextMirrors = faceTextureMirrors ? { ...faceTextureMirrors } : undefined;
    if (nextMirrors) {
      delete nextMirrors[faceIndex];
    }
    onChange(
      Object.keys(nextTextures).length > 0 ? nextTextures : undefined,
      nextMirrors && Object.keys(nextMirrors).length > 0 ? nextMirrors : undefined,
      faceColors,
    );
  };

  const handleApplyToAllFaces = (dataUrl: string, mirrorMode: FaceTextureMirrorMode) => {
    const nextTextures: Record<number, string> = {};
    const nextMirrors: Record<number, FaceTextureMirrorMode> = {};
    for (const f of faces) {
      nextTextures[f.index] = dataUrl;
      if (mirrorMode !== 'none') {
        nextMirrors[f.index] = mirrorMode;
      }
    }
    onChange(
      nextTextures,
      Object.keys(nextMirrors).length > 0 ? nextMirrors : undefined,
      faceColors,
    );
  };

  return (
    <div className="flex flex-col gap-1.5 bg-slate-950/70 p-2 rounded-xl border border-slate-800">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Face Colors & Graphics
        </span>
        {assignedCount > 0 && (
          <button
            type="button"
            onClick={() => onChange(undefined, undefined, undefined)}
            className="text-[10px] text-rose-300 hover:text-rose-200 cursor-pointer"
          >
            Clear All
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1">
        {faces.map((face) => {
          const url = faceTextures?.[face.index];
          const faceColor = faceColors?.[face.index];
          const mirrorMode: FaceTextureMirrorMode = faceTextureMirrors?.[face.index] ?? 'none';
          return (
            <div
              key={face.index}
              className="flex flex-col gap-1.5 px-1.5 py-1 rounded-lg bg-slate-900/90 border border-slate-800"
            >
              <div className="flex items-center gap-1.5">
                {url ? (
                  <img
                    src={url}
                    alt={face.label}
                    className="w-6 h-6 rounded object-cover border border-cyan-400/50 shrink-0 bg-slate-950"
                  />
                ) : (
                  <div className="w-6 h-6 rounded border border-dashed border-slate-700 flex items-center justify-center shrink-0 text-slate-500">
                    <ImagePlus className="w-3 h-3" />
                  </div>
                )}

                <span className="text-[11px] text-slate-200 truncate flex-1">
                  {face.label}
                </span>

                <div className="flex items-center gap-0.5 shrink-0">
                  <input
                    type="color"
                    aria-label={`${face.label} color`}
                    title={
                      faceColor
                        ? `Custom color for ${face.label} (${faceColor})`
                        : `Set custom color for ${face.label}`
                    }
                    value={faceColor ?? partColor}
                    onChange={(e) => handleColorChange(face.index, e.target.value)}
                    className={`w-5 h-5 rounded border bg-transparent cursor-pointer p-0 ${
                      faceColor ? 'border-cyan-400' : 'border-slate-700 opacity-75 hover:opacity-100'
                    }`}
                  />
                  {faceColor && (
                    <button
                      type="button"
                      onClick={() => handleClearColor(face.index)}
                      title={`Reset ${face.label} color to part default`}
                      className="p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>

                {url && faces.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleApplyToAllFaces(url, mirrorMode)}
                    title="Apply this image and tile setting to all faces of this shape"
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-cyan-300 cursor-pointer"
                  >
                    All
                  </button>
                )}

                <label
                  title={url ? `Replace image for ${face.label}` : `Upload PNG or JPG for ${face.label}`}
                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[10px] font-medium text-cyan-200 cursor-pointer shrink-0"
                >
                  {url ? 'Change' : 'Upload'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        void handleUploadForFace(face.index, file);
                      }
                    }}
                  />
                </label>

                {url && (
                  <button
                    type="button"
                    onClick={() => handleClearFace(face.index)}
                    title={`Remove image from ${face.label}`}
                    className="p-0.5 rounded text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {url && (
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                  <span className="text-[10px] text-slate-400 shrink-0">
                    Mirror Tile
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {FACE_MIRROR_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.title}
                        onClick={() => handleMirrorChange(face.index, opt.id)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-medium cursor-pointer transition ${
                          mirrorMode === opt.id
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                            : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
